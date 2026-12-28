import contextlib
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from update_papers import main


SCHEMA = """
CREATE TABLE collections (collectionID INTEGER, collectionName TEXT, parentCollectionID INTEGER);
CREATE TABLE deletedCollections (collectionID INTEGER);
CREATE TABLE collectionItems (collectionID INTEGER, itemID INTEGER);
CREATE TABLE items (itemID INTEGER, itemTypeID INTEGER);
CREATE TABLE itemTypes (itemTypeID INTEGER, typeName TEXT);
CREATE TABLE deletedItems (itemID INTEGER);
CREATE TABLE itemData (itemID INTEGER, fieldID INTEGER, valueID INTEGER);
CREATE TABLE fields (fieldID INTEGER, fieldName TEXT);
CREATE TABLE itemDataValues (valueID INTEGER PRIMARY KEY, value TEXT);
CREATE TABLE baseFieldMappings (itemTypeID INTEGER, baseFieldID INTEGER, fieldID INTEGER);
CREATE TABLE creators (creatorID INTEGER, firstName TEXT, lastName TEXT);
CREATE TABLE creatorTypes (creatorTypeID INTEGER, creatorType TEXT);
CREATE TABLE itemCreators (itemID INTEGER, creatorID INTEGER, creatorTypeID INTEGER, orderIndex INTEGER);
INSERT INTO collections VALUES (1, ' AI READING（公开） ', NULL), (2, 'Finance', 1),
    (3, 'Accounting', 1), (4, 'Deleted field', 1);
INSERT INTO deletedCollections VALUES (4);
INSERT INTO itemTypes VALUES (1, 'journalArticle'), (2, 'attachment'), (3, 'preprint');
INSERT INTO creatorTypes VALUES (1, 'author'), (2, 'editor');
INSERT INTO creators VALUES (1, 'Given', 'K&uuml;ster'), (2, 'Given', 'Editor');
INSERT INTO fields VALUES (1, 'title'), (2, 'date'), (3, 'publicationTitle'), (4, 'DOI'),
    (5, 'url'), (6, 'extra'), (7, 'abstractNote'), (8, 'repository');
"""


class UpdatePapersTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.db_path = self.root / "zotero.sqlite"
        self.papers_path = self.root / "papers.json"
        self.db = sqlite3.connect(self.db_path)
        self.addCleanup(self.db.close)
        self.db.executescript(SCHEMA)
        self.write_website([])

    def write_website(self, papers):
        self.papers_path.write_text(json.dumps({"updated": "2020-01-01", "papers": papers}),
                                    encoding="utf-8")

    def read_website(self):
        return json.loads(self.papers_path.read_text(encoding="utf-8"))["papers"]

    def add_item(self, item_id, title, *, doi=None, year="2025", venue="The Journal of Finance",
                 url=None, field=2, item_type=1, author=True):
        self.db.execute("INSERT INTO items VALUES (?, ?)", (item_id, item_type))
        self.db.execute("INSERT INTO collectionItems VALUES (?, ?)", (field, item_id))
        self.db.execute("INSERT INTO itemCreators VALUES (?, 2, 2, 0)", (item_id,))
        if author:
            self.db.execute("INSERT INTO itemCreators VALUES (?, 1, 1, 1)", (item_id,))
        values = (title, year, venue, doi, url, "Private note\nWeb note: A &amp; B\nAnother private note",
                  "Private abstract")
        for field_id, value in enumerate(values, 1):
            if value is not None:
                row = self.db.execute("INSERT INTO itemDataValues(value) VALUES (?)", (value,))
                self.db.execute("INSERT INTO itemData VALUES (?, ?, ?)", (item_id, field_id, row.lastrowid))

    def run_update(self, *args, **kwargs):
        self.db.commit()
        output = io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            code = main(["--zotero-db", str(self.db_path), *args], self.papers_path, **kwargs)
        return code, output.getvalue()

    def test_preview_write_idempotence_and_source_unchanged(self):
        self.add_item(1, "An <i>AI</i> &amp; Finance Paper", doi="10.1234/AB")
        self.db.commit()
        source = self.db_path.read_bytes()
        original = self.papers_path.read_bytes()
        code, output = self.run_update()
        self.assertEqual(code, 0, output)
        self.assertIn("Added (1)", output)
        self.assertEqual(self.papers_path.read_bytes(), original)
        self.assertEqual(self.run_update("--write")[0], 0)
        paper, = self.read_website()
        self.assertEqual(paper["authors"], ["Küster"])
        self.assertEqual(paper["title"], "An AI & Finance Paper")
        self.assertEqual(paper["doi"], "10.1234/ab")
        self.assertEqual(paper["url"], "https://doi.org/10.1234/ab")
        self.assertEqual(paper["venueShort"], "JF")
        self.assertEqual(paper["note"], "A & B")
        written = self.papers_path.read_bytes()
        modified = self.papers_path.stat().st_mtime_ns
        self.assertNotIn(b"Private", written)
        self.assertNotIn(b"\r", written)
        self.assertTrue(written.endswith(b"\n"))
        self.assertIn("No changes.", self.run_update("--write")[1])
        self.assertEqual(self.papers_path.read_bytes(), written)
        self.assertEqual(self.papers_path.stat().st_mtime_ns, modified)
        self.assertEqual(self.db_path.read_bytes(), source)

    def test_wal_snapshot_with_open_writer(self):
        self.db.execute("PRAGMA journal_mode=WAL")
        self.add_item(1, "A WAL paper", doi="10.1234/wal")
        self.db.commit()
        files = [self.db_path, self.db_path.with_name("zotero.sqlite-wal")]
        before = [file.read_bytes() for file in files]
        self.add_item(2, "Uncommitted paper", doi="10.1234/uncommitted")
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            code = main(["--zotero-db", str(self.db_path), "--write"], self.papers_path)
        self.assertEqual(code, 0, output.getvalue())
        self.assertEqual([paper["title"] for paper in self.read_website()], ["A WAL paper"])
        self.assertEqual([file.read_bytes() for file in files], before)

    def test_merge_and_prune(self):
        prior = dict(id="old-title", title="Old title", authors=["Old"], year=2021,
                     venue="Existing journal", venueShort="EJ", field="Accounting",
                     status="published", url="https://example.org/canonical", doi=None, note="Old note")
        by_doi = prior | dict(id="10.1234/known", doi="10.1234/known", title="Original DOI title")
        retained = prior | dict(id="website-only", title="Website only")
        self.write_website([prior, by_doi, retained])
        self.add_item(1, "Old title!", doi="10.1234/new", author=False, year=None, venue=None)
        self.add_item(2, "Revised DOI title", doi="10.1234/KNOWN")
        code, output = self.run_update("--write")
        self.assertEqual(code, 0, output)
        self.assertIn("Updated (2)", output)
        self.assertIn("title: 'Old title' -> 'Old title!'", output)
        self.assertIn("Website only (1, keep)", output)
        papers = {p["id"]: p for p in self.read_website()}
        self.assertEqual(papers["10.1234/new"]["authors"], prior["authors"])
        self.assertEqual(papers["10.1234/new"]["year"], prior["year"])
        self.assertEqual(papers["10.1234/new"]["venue"], prior["venue"])
        self.assertEqual(papers["10.1234/new"]["url"], prior["url"])
        self.assertEqual(papers["10.1234/known"]["title"], "Revised DOI title")
        self.assertIn("website-only", papers)
        self.assertIn("Website only (1, remove)", self.run_update("--prune", "--write")[1])
        self.assertNotIn("website-only", {p["id"] for p in self.read_website()})

    def test_skip_reasons_and_url_without_doi(self):
        doi = "10.1234/x"
        self.add_item(1, "Safety & AI", url="https://example.org/paper")
        self.add_item(2, "Trashed", doi=doi)
        self.db.execute("INSERT INTO deletedItems VALUES (2)")
        self.add_item(3, None, doi=doi, year=None, venue=None, author=False)
        self.add_item(4, "Unsafe", url="javascript:alert(1)")
        self.add_item(5, "Root only", doi=doi, field=1)
        self.add_item(6, "Attachment", item_type=2)
        self.add_item(7, "Deleted collection paper", doi=doi, field=4)
        self.db.execute("INSERT INTO collectionItems VALUES (3, 1), (1, 1)")
        code, output = self.run_update("--write")
        self.assertEqual(code, 0, output)
        for message in ("missing or invalid title, authors, year, venue",
                        "Unsafe): missing or invalid url", "needs a field",
                        "attachment without a bibliographic record", "also in Accounting; using Finance"):
            self.assertIn(message, output)
        self.assertNotIn("Trashed", output)
        paper, = self.read_website()
        self.assertEqual(paper["id"], "safety-ai")
        self.assertIsNone(paper["doi"])
        self.assertEqual(paper["url"], "https://example.org/paper")

    def test_unknown_collection_and_field(self):
        before = self.papers_path.read_bytes()
        code, output = self.run_update("--collection", "Missing", "--write", "--prune")
        self.assertNotEqual(code, 0)
        self.assertIn("not found", output)
        self.db.execute("INSERT INTO collections VALUES (5, 'Unexpected', 1)")
        code, output = self.run_update("--write", "--prune")
        self.assertNotEqual(code, 0)
        self.assertIn("Unknown field collections: Unexpected", output)
        self.assertEqual(self.papers_path.read_bytes(), before)

    def test_crossref_reports_only_matching_journal_articles(self):
        self.add_item(1, "AI: working paper", doi="10.2139/ssrn.123", venue=None)
        self.add_item(2, "Offline", doi="10.3386/w1", venue=None)
        before = self.papers_path.read_bytes()

        def fake_lookup(title):
            if title == "Offline":
                raise OSError("offline")
            match = {"title": ["AI working paper"], "author": [{"family": "Küster"}],
                     "type": "journal-article", "DOI": "10.1234/match"}
            return [match, match | {"DOI": "wrong-author", "author": [{"family": "Other"}]},
                    match | {"DOI": "wrong-type", "type": "book"},
                    match | {"DOI": "wrong-title", "title": ["Unrelated"]}]

        code, output = self.run_update("--check-published", lookup=fake_lookup)
        self.assertEqual(code, 0, output)
        self.assertIn("Possibly published: AI: working paper (10.1234/match)", output)
        self.assertIn("Crossref lookup failed for Offline", output)
        self.assertNotIn("wrong-", output)
        self.assertEqual(self.papers_path.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()

