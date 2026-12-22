import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATIONS = sorted((ROOT / "migrations").glob("*.sql"))

class PopaSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        for migration in MIGRATIONS:
            self.db.executescript(migration.read_text(encoding="utf-8"))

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

    def insert_account(self, account_id):
        self.db.execute(
            "INSERT INTO accounts VALUES (?,?,?,?,?,?,?)",
            (account_id, f"{account_id}@example.com", account_id, "hash", 1, 1, 1),
        )

    def test_social_privacy_defaults_and_constraints(self):
        self.insert_account("alice")
        self.db.execute("INSERT INTO account_privacy (account_id,updated_at) VALUES (?,?)", ("alice", 1))
        row = self.db.execute(
            "SELECT profile_visibility,online_visibility,last_seen_visibility,friend_request_policy,message_policy FROM account_privacy WHERE account_id=?",
            ("alice",),
        ).fetchone()
        self.assertEqual(row, ("public", "friends", "friends", "everyone", "friends"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE account_privacy SET message_policy='anyone' WHERE account_id='alice'")

    def test_friendships_are_canonical_and_non_reflexive(self):
        self.insert_account("alice")
        self.insert_account("bob")
        self.db.execute("INSERT INTO friendships VALUES (?,?,?)", ("alice", "bob", 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO friendships VALUES (?,?,?)", ("bob", "alice", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO friendships VALUES (?,?,?)", ("alice", "alice", 3))

    def test_blocks_are_directional_and_non_reflexive(self):
        self.insert_account("alice")
        self.insert_account("bob")
        self.db.execute("INSERT INTO account_blocks VALUES (?,?,?)", ("alice", "bob", 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO account_blocks VALUES (?,?,?)", ("alice", "bob", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO account_blocks VALUES (?,?,?)", ("alice", "alice", 3))

    def test_direct_conversation_has_one_canonical_pair(self):
        self.insert_account("alice")
        self.insert_account("bob")
        self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c1", "alice", "bob", 1, 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c2", "bob", "alice", 2, 2))

    def test_messages_require_bounded_nonempty_body(self):
        self.insert_account("alice")
        self.insert_account("bob")
        self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c1", "alice", "bob", 1, 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO direct_messages VALUES (?,?,?,?,?,?,?)", ("m1", "c1", "alice", "", 1, None, None))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO direct_messages VALUES (?,?,?,?,?,?,?)", ("m2", "c1", "alice", "x" * 2001, 1, None, None))

    def test_message_reports_are_unique_per_reporter(self):
        self.insert_account("alice")
        self.insert_account("bob")
        self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c1", "alice", "bob", 1, 1))
        self.db.execute("INSERT INTO direct_messages VALUES (?,?,?,?,?,?,?)", ("m1", "c1", "alice", "hello", 1, None, None))
        self.db.execute("INSERT INTO message_reports (id,message_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)", ("r1", "m1", "bob", "spam", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO message_reports (id,message_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)", ("r2", "m1", "bob", "spam", 3))

    def test_email_verified_is_boolean(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO accounts VALUES (?,?,?,?,?,?,?)", ("a1","a@example.com","PlayerOne","hash",2,1,1))

if __name__ == "__main__":
    unittest.main()
