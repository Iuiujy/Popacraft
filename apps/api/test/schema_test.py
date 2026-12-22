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
        self.assertTrue({"accounts","email_verification_tokens","email_outbox","auth_sessions","server_claims","servers","server_credentials","api_rate_limits","server_resource_links","external_identities","oauth_states"}.issubset(names))

    def test_username_is_case_insensitive_unique(self):
        self.db.execute("INSERT INTO accounts (id,email,username,password_hash,email_verified,created_at,updated_at) VALUES (?,?,?,?,?,?,?)", ("a1","a@example.com","PlayerOne","hash",0,1,1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO accounts (id,email,username,password_hash,email_verified,created_at,updated_at) VALUES (?,?,?,?,?,?,?)", ("a2","b@example.com","playerone","hash",0,1,1))

    def test_foreign_keys_prevent_orphan_sessions(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO auth_sessions (token_hash,account_id,created_at,expires_at) VALUES (?,?,?,?)", ("token-hash","missing-account",1,2))

    def test_profile_and_server_directory_defaults(self):
        self.db.execute("INSERT INTO accounts (id,email,username,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?)",
                        ("a1","a@example.com","PlayerOne","hash",1,1))
        self.db.execute("INSERT INTO servers (id,owner_id,name,created_at,updated_at) VALUES (?,?,?,?,?)",
                        ("s1","a1","Example",1,1))
        self.assertEqual(self.db.execute("SELECT bio,display_name FROM accounts WHERE id='a1'").fetchone(), ("", None))
        self.assertEqual(self.db.execute("SELECT directory_enabled,resources_enabled,rewards_enabled,join_broadcast_enabled FROM servers WHERE id='s1'").fetchone(), (0,0,0,0))

    def test_resource_link_constraints(self):
        self.db.execute("INSERT INTO accounts (id,email,username,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?)",
                        ("a1","a@example.com","PlayerOne","hash",1,1))
        self.db.execute("INSERT INTO servers (id,owner_id,name,created_at,updated_at) VALUES (?,?,?,?,?)",
                        ("s1","a1","Example",1,1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO server_resource_links (id,server_id,kind,title,created_at,updated_at) VALUES (?,?,?,?,?,?)",
                            ("r1","s1","resource","No URL",1,1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO server_resource_links (id,server_id,kind,title,resource_url,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
                            ("r2","s1","invalid","Bad kind","https://example.com",1,1))


    def test_external_identity_provider_is_unique_per_account_and_subject(self):
        self.db.execute("INSERT INTO accounts (id,email,username,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?)",
                        ("a1","a@example.com","PlayerOne","hash",1,1))
        self.db.execute("INSERT INTO accounts (id,email,username,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?)",
                        ("a2","b@example.com","PlayerTwo","hash",1,1))
        self.db.execute("INSERT INTO external_identities VALUES (?,?,?,?,?,?)",
                        ("e1","a1","minecraft_java","0123456789abcdef0123456789abcdef","PlayerOne",1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO external_identities VALUES (?,?,?,?,?,?)",
                            ("e2","a2","minecraft_java","0123456789abcdef0123456789abcdef","PlayerOne",2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO external_identities VALUES (?,?,?,?,?,?)",
                            ("e3","a1","minecraft_java","abcdef0123456789abcdef0123456789","PlayerTwo",2))

    def test_oauth_state_is_account_bound_and_provider_checked(self):
        self.db.execute("INSERT INTO accounts (id,email,username,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?)",
                        ("a1","a@example.com","PlayerOne","hash",1,1))
        self.db.execute("INSERT INTO oauth_states VALUES (?,?,?,?,?,?)",
                        ("state-hash","a1","microsoft_minecraft","verifier",1,2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO oauth_states VALUES (?,?,?,?,?,?)",
                            ("bad-state","a1","unknown","verifier",1,2))

    def test_email_verified_is_boolean(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO accounts (id,email,username,password_hash,email_verified,created_at,updated_at) VALUES (?,?,?,?,?,?,?)", ("a1","a@example.com","PlayerOne","hash",2,1,1))

if __name__ == "__main__":
    unittest.main()
