import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATIONS = sorted((ROOT / "migrations").glob("*.sql"))

class PopaSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        for migration in MIGRATIONS:\n            self.db.executescript(migration.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_expected_tables_exist(self):
        rows = self.db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        names = {row[0] for row in rows}
        self.assertTrue({"accounts","email_verification_tokens","email_outbox","auth_sessions","server_claims","servers","server_credentials","api_rate_limits"}.issubset(names))

    def test_username_is_case_insensitive_unique(self):
        self.db.execute("INSERT INTO accounts VALUES (?,?,?,?,?,?,?)", ("a1","a@example.com","PlayerOne","hash",0,1,1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO accounts VALUES (?,?,?,?,?,?,?)", ("a2","b@example.com","playerone","hash",0,1,1))

    def test_foreign_keys_prevent_orphan_sessions(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO auth_sessions VALUES (?,?,?,?)", ("token-hash","missing-account",1,2))

    def test_email_verified_is_boolean(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO accounts VALUES (?,?,?,?,?,?,?)", ("a1","a@example.com","PlayerOne","hash",2,1,1))

if __name__ == "__main__":
    unittest.main()
