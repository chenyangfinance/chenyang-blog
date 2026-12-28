"""Preview or update the public reading list from a Zotero snapshot."""

import argparse
from contextlib import closing, contextmanager
from datetime import date
import html
import json
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import tempfile
import unicodedata
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen


FIELDS = ("Finance", "Accounting", "Economics", "Management & Marketing")
REQUIRED = ("title", "authors", "year", "venue", "url")
PAPERS_PATH = Path(__file__).resolve().parents[1] / "data" / "papers.json"
VENUES = {
    "journal of finance": "JF",
    "journal of financial economics": "JFE",
    "review of financial studies": "RFS",
    "journal of financial and quantitative analysis": "JFQA",
    "review of finance": "ROF",
    "accounting review": "TAR",
    "journal of accounting research": "JAR",
    "journal of accounting and economics": "JAE",
    "review of accounting studies": "RAST",
    "contemporary accounting research": "CAR",
    "quarterly journal of economics": "QJE",
    "american economic review": "AER",
    "journal of political economy": "JPE",
    "econometrica": "ECMA",
    "review of economic studies": "REStud",
    "management science": "MS",
    "nber working paper": "NBER",
    "ssrn working paper": "SSRN",
    "ssrn electronic journal": "SSRN",
    "science": "Science",
    "american economic journal: applied economics": "AEJ",
    "american economic journal: economic policy": "AEJ",
    "american economic journal: macroeconomics": "AEJ",
    "american economic journal: microeconomics": "AEJ",
    "american economic review: insights": "AERI",
    "economic journal": "EJ",
}
PREPRINTS = {"10.2139": "SSRN Working Paper", "10.3386": "NBER Working Paper",
             "10.48550": "arXiv"}


def clean(value):
    return " ".join(re.sub(r"</?[a-zA-Z][\w:-]*(?:\s[^<>]*)?\s*/?>", "", html.unescape(value or "")).split()) or None


def name_key(value):
    return unicodedata.normalize("NFKC", value).strip().casefold()


def title_key(value):
    return "-".join(re.findall(r"[^\W_]+", name_key(clean(value) or "")))


def normalize_doi(value):
    value = re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", "",
                   (value or "").strip(), flags=re.I).lower()
    return value if re.fullmatch(r"10\.\d{4,}/\S+", value) else None


def public_url(value):
    if not value or re.search(r"[\s\\\x00-\x1f\x7f]", value):
        return None
    try:
        parsed = urlsplit(value)
        if parsed.scheme in ("http", "https") and parsed.hostname:
            _ = parsed.port
            return value
    except ValueError:
        pass
    return None


def file_signature(path):
    try:
        info = path.stat()
        return info.st_size, info.st_mtime_ns, info.st_ino
    except FileNotFoundError:
        return None


@contextmanager
def snapshot(source):
    # SQLite only opens the temporary copy. Retry if Zotero writes during copying.
    wal = source.with_name(source.name + "-wal")
    for _ in range(5):
        with tempfile.TemporaryDirectory() as folder:
            copy = Path(folder) / source.name
            before = file_signature(source), file_signature(wal)
            shutil.copyfile(source, copy)
            if before[1]:
                try:
                    shutil.copyfile(wal, copy.with_name(copy.name + "-wal"))
                except FileNotFoundError:
                    continue
            if before != (file_signature(source), file_signature(wal)):
                continue
            with closing(sqlite3.connect(copy)) as db:
                db.execute("PRAGMA query_only = ON")
                yield db
            return
    raise ValueError("Zotero database changed during copying. Run the command again.")


def read_paper(db, item_id, item_type, field):
    values = dict(db.execute("""
        SELECT COALESCE(base.fieldName, f.fieldName), v.value
        FROM itemData d
        JOIN fields f USING (fieldID)
        JOIN itemDataValues v USING (valueID)
        JOIN items i USING (itemID)
        LEFT JOIN baseFieldMappings m ON m.itemTypeID = i.itemTypeID AND m.fieldID = d.fieldID
        LEFT JOIN fields base ON base.fieldID = m.baseFieldID
        WHERE d.itemID = ? AND (
            COALESCE(base.fieldName, f.fieldName) IN ('title', 'date', 'publicationTitle', 'DOI', 'url', 'extra')
            OR (base.fieldName = 'publisher' AND f.fieldName IN ('repository', 'institution')
                AND ? IN ('preprint', 'report', 'manuscript'))
        )
    """, (item_id, item_type)))
    authors = [name for (surname,) in db.execute("""
        SELECT c.lastName FROM itemCreators ic
        JOIN creators c USING (creatorID)
        JOIN creatorTypes t USING (creatorTypeID)
        WHERE ic.itemID = ? AND t.creatorType = 'author' ORDER BY ic.orderIndex
    """, (item_id,)) if (name := clean(surname))]
    doi = normalize_doi(values.get("DOI"))
    prefix = (doi or "").partition("/")[0]
    working = item_type in ("preprint", "report", "manuscript") or prefix in PREPRINTS
    venue = clean(values.get("publicationTitle"))
    if not venue and working:
        venue = PREPRINTS.get(prefix) or clean(values.get("publisher"))
        venue = {"nber": PREPRINTS["10.3386"], "ssrn": PREPRINTS["10.2139"]}.get(
            name_key(venue or ""), venue)
    year = re.search(r"\b[1-9]\d{3}\b", values.get("date") or "")
    note = next((clean(line[len("Web note:"):]) for line in
                 (values.get("extra") or "").splitlines() if line.startswith("Web note:")), None)
    title = clean(values.get("title"))
    url = f"https://doi.org/{quote(doi, safe='/')}" if doi else public_url((values.get("url") or "").strip())
    return {
        "id": doi or title_key(title), "title": title, "authors": authors or None,
        "year": int(year[0]) if year else None, "venue": venue,
        "venueShort": VENUES.get(name_key(venue).removeprefix("the "), venue) if venue else None,
        "field": field, "status": "working-paper" if working else "published",
        "url": url, "doi": doi, "note": note,
    }


def read_collection(db, name):
    collections = db.execute("""
        SELECT collectionID, collectionName, parentCollectionID FROM collections
        WHERE collectionID NOT IN (SELECT collectionID FROM deletedCollections)
        ORDER BY collectionID
    """).fetchall()
    matches = [ident for ident, label, _ in collections if name_key(label) == name_key(name)]
    if len(matches) != 1:
        reason = "not found" if not matches else "ambiguous"
        raise ValueError(f"Collection {name!r} {reason}. Available: "
                         + ", ".join(sorted({label for _, label, _ in collections})))
    root = matches[0]
    known = {name_key(field): field for field in FIELDS}
    children = [(ident, label) for ident, label, parent in collections if parent == root]
    invalid = [label for _, label in children if name_key(label) not in known]
    if invalid:
        raise ValueError("Unknown field collections: " + ", ".join(invalid)
                         + ". Expected: " + ", ".join(FIELDS))
    children.sort(key=lambda child: FIELDS.index(known[name_key(child[1])]))
    assigned = {}
    papers = []
    skipped = []
    for collection_id, label in [*children, (root, None)]:
        field = known[name_key(label)] if label else None
        for item_id, item_type in db.execute("""
            SELECT i.itemID, t.typeName FROM collectionItems ci
            JOIN items i USING (itemID) JOIN itemTypes t USING (itemTypeID)
            WHERE ci.collectionID = ?
                AND i.itemID NOT IN (SELECT itemID FROM deletedItems)
            ORDER BY i.itemID
        """, (collection_id,)):
            if item_id in assigned:
                if field and field != assigned[item_id]:
                    skipped.append(f"Item {item_id}: also in {field}; using {assigned[item_id]}")
                continue
            if item_type in ("attachment", "note", "annotation"):
                skipped.append(f"Item {item_id}: {item_type} without a bibliographic record")
            elif field is None:
                skipped.append(f"Item {item_id}: needs a field")
            else:
                papers.append((item_id, read_paper(db, item_id, item_type, field)))
            assigned[item_id] = field
    return papers, skipped


def merge(existing, incoming, skipped, prune):
    by_doi = {normalize_doi(p["doi"]): p for p in existing if normalize_doi(p["doi"])}
    by_title = {title_key(p["title"]): p for p in existing if title_key(p["title"])}
    used = set()
    result = []
    added = []
    updated = []
    for item_id, paper in incoming:
        prior = by_doi.get(paper["doi"]) or by_title.get(title_key(paper["title"]))
        if prior and prior["id"] in used:
            skipped.append(f"Item {item_id}: duplicate of {prior['title']}")
            continue
        if prior:
            used.add(prior["id"])
            merged = prior | {key: value for key, value in paper.items()
                              if value is not None and key not in ("id", "url")}
            merged["id"] = merged["doi"] or prior["id"]
        else:
            merged = paper
        missing = [key for key in REQUIRED if not merged.get(key)]
        if not merged["id"]:
            missing.append("id")
        # A legacy entry can have an explicitly unknown year.
        if prior and prior["year"] is None and "year" in missing:
            missing.remove("year")
        if missing:
            skipped.append(f"Item {item_id} ({paper['title'] or 'untitled'}): missing or invalid "
                           + ", ".join(missing))
            if prior:
                result.append(prior)
            continue
        result.append(merged)
        if prior and merged != prior:
            updated.append((prior, merged))
        if not prior:
            added.append(merged["title"])
            if merged["doi"]:
                by_doi[merged["doi"]] = merged
            by_title[title_key(merged["title"])] = merged
            used.add(merged["id"])
    website_only = [p for p in existing if p["id"] not in used]
    if not prune:
        result.extend(website_only)
    if len({p["id"] for p in result}) != len(result):
        raise ValueError("Merge produced duplicate paper IDs. Review the Zotero records.")
    result.sort(key=lambda p: (FIELDS.index(p["field"]), -(p["year"] or 0),
                               p["title"].casefold(), p["id"]))
    return result, added, updated, website_only


def crossref_lookup(title):
    query = urlencode({"query.title": title, "filter": "type:journal-article", "rows": 10})
    request = Request(f"https://api.crossref.org/works?{query}",
                      headers={"User-Agent": "paper-list-updater/1.0"})
    with urlopen(request, timeout=10) as response:
        return json.load(response)["message"]["items"]


def check_published(papers, lookup=crossref_lookup):
    for paper in papers:
        if paper["status"] != "working-paper":
            continue
        try:
            candidates = lookup(paper["title"])
        except (OSError, ValueError, KeyError) as error:
            print(f"Crossref lookup failed for {paper['title']}: {error}")
            continue
        authors = {name_key(author) for author in paper["authors"]}
        for candidate in candidates:
            titles = candidate.get("title") or []
            surnames = {name_key(author.get("family") or "") for author in candidate.get("author", [])}
            if (candidate.get("type") == "journal-article" and titles
                    and title_key(titles[0]) == title_key(paper["title"]) and authors & surnames):
                print(f"Possibly published: {paper['title']} ({candidate.get('DOI', 'DOI unavailable')})")


def atomic_write(path, data):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n",
                                         dir=path.parent, delete=False) as handle:
            temporary = Path(handle.name)
            json.dump(data, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        temporary.replace(path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main(argv=None, papers_path=PAPERS_PATH, lookup=crossref_lookup):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zotero-db", type=Path, default=Path.home() / "Zotero" / "zotero.sqlite")
    parser.add_argument("--collection", default="AI Reading（公开）")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--prune", action="store_true")
    parser.add_argument("--check-published", action="store_true")
    args = parser.parse_args(argv)
    try:
        with snapshot(args.zotero_db) as db:
            incoming, skipped = read_collection(db, args.collection)
        existing = json.loads(papers_path.read_text(encoding="utf-8"))
        papers, added, updated, website_only = merge(existing["papers"], incoming, skipped, args.prune)
        print(f"Added ({len(added)})")
        for title in added:
            print(f"  {title}")
        print(f"Updated ({len(updated)})")
        for before, after in updated:
            print(f"  {before['title']}")
            for key, value in after.items():
                if before.get(key) != value:
                    print(f"    {key}: {before.get(key)!r} -> {value!r}")
        print(f"Skipped or flagged ({len(skipped)})")
        for reason in skipped:
            print(f"  {reason}")
        action = "remove" if args.prune else "keep"
        print(f"Website only ({len(website_only)}, {action})")
        for paper in website_only:
            print(f"  {paper['title']}")
        if args.check_published:
            check_published(papers, lookup)
        if not args.write:
            print("Preview only.")
        elif not (added or updated or (args.prune and website_only)):
            print("No changes.")
        else:
            atomic_write(papers_path, {"updated": date.today().isoformat(), "papers": papers})
            print("Wrote papers.json.")
    except (OSError, sqlite3.Error, ValueError, KeyError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="backslashreplace")
    sys.exit(main())
