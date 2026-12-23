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
        self.assertTrue({"accounts","email_verification_tokens","email_outbox","auth_sessions","server_claims","servers","server_credentials","api_rate_limits","server_resource_links","external_identities","oauth_states","account_privacy","friend_requests","friendships","account_blocks","direct_conversations","conversation_members","direct_messages","message_reports","account_presence","server_favorites","server_recent_plays","server_reports","account_roles","moderation_actions","social_posts","post_reports","moderation_appeals"}.issubset(names))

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


    def insert_social_account(self, account_id):
        self.db.execute(
            "INSERT INTO accounts (id,email,username,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?)",
            (account_id, f"{account_id}@example.com", account_id, "hash", 1, 1),
        )

    def test_social_privacy_defaults_and_constraints(self):
        self.insert_social_account("alice")
        self.db.execute("INSERT INTO account_privacy (account_id,updated_at) VALUES (?,?)", ("alice", 1))
        row = self.db.execute("SELECT profile_visibility,online_visibility,last_seen_visibility,friend_request_policy,message_policy FROM account_privacy WHERE account_id=?", ("alice",)).fetchone()
        self.assertEqual(row, ("public", "friends", "friends", "everyone", "friends"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE account_privacy SET message_policy='anyone' WHERE account_id='alice'")

    def test_friendships_are_canonical_and_non_reflexive(self):
        self.insert_social_account("alice")
        self.insert_social_account("bob")
        self.db.execute("INSERT INTO friendships VALUES (?,?,?)", ("alice", "bob", 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO friendships VALUES (?,?,?)", ("bob", "alice", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO friendships VALUES (?,?,?)", ("alice", "alice", 3))

    def test_blocks_are_directional_and_non_reflexive(self):
        self.insert_social_account("alice")
        self.insert_social_account("bob")
        self.db.execute("INSERT INTO account_blocks VALUES (?,?,?)", ("alice", "bob", 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO account_blocks VALUES (?,?,?)", ("alice", "bob", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO account_blocks VALUES (?,?,?)", ("alice", "alice", 3))

    def test_direct_conversation_has_one_canonical_pair(self):
        self.insert_social_account("alice")
        self.insert_social_account("bob")
        self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c1", "alice", "bob", 1, 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c2", "bob", "alice", 2, 2))

    def test_messages_require_bounded_nonempty_body(self):
        self.insert_social_account("alice")
        self.insert_social_account("bob")
        self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c1", "alice", "bob", 1, 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO direct_messages (id,conversation_id,sender_id,body,created_at,edited_at,deleted_at) VALUES (?,?,?,?,?,?,?)", ("m1", "c1", "alice", "", 1, None, None))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO direct_messages (id,conversation_id,sender_id,body,created_at,edited_at,deleted_at) VALUES (?,?,?,?,?,?,?)", ("m2", "c1", "alice", "x" * 2001, 1, None, None))

    def test_message_reports_are_unique_per_reporter(self):
        self.insert_social_account("alice")
        self.insert_social_account("bob")
        self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c1", "alice", "bob", 1, 1))
        self.db.execute("INSERT INTO direct_messages (id,conversation_id,sender_id,body,created_at,edited_at,deleted_at) VALUES (?,?,?,?,?,?,?)", ("m1", "c1", "alice", "hello", 1, None, None))
        self.db.execute("INSERT INTO message_reports (id,message_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)", ("r1", "m1", "bob", "spam", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO message_reports (id,message_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)", ("r2", "m1", "bob", "spam", 3))

    def test_message_client_nonce_is_idempotent_per_sender_and_conversation(self):
        self.insert_social_account("alice")
        self.insert_social_account("bob")
        self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c1", "alice", "bob", 1, 1))
        self.db.execute("INSERT INTO direct_messages (id,conversation_id,sender_id,body,created_at,client_nonce) VALUES (?,?,?,?,?,?)", ("m1", "c1", "alice", "hello", 1, "nonce-1234"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO direct_messages (id,conversation_id,sender_id,body,created_at,client_nonce) VALUES (?,?,?,?,?,?)", ("m2", "c1", "alice", "duplicate", 2, "nonce-1234"))

    def test_presence_status_is_bounded(self):
        self.insert_social_account("alice")
        self.db.execute("INSERT INTO account_presence VALUES (?,?,?,?)", ("alice", "online", 1, 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE account_presence SET status='invisible' WHERE account_id='alice'")

    def test_server_favorite_and_recent_play_are_account_scoped_unique(self):
        self.insert_social_account("alice")
        self.db.execute("INSERT INTO servers (id,owner_id,name,created_at,updated_at) VALUES (?,?,?,?,?)", ("s1", "alice", "Example", 1, 1))
        self.db.execute("INSERT INTO server_favorites VALUES (?,?,?)", ("alice", "s1", 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO server_favorites VALUES (?,?,?)", ("alice", "s1", 2))
        self.db.execute("INSERT INTO server_recent_plays VALUES (?,?,?,?)", ("alice", "s1", 2, 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO server_recent_plays VALUES (?,?,?,?)", ("alice", "s1", 3, 1))

    def test_server_listing_loader_and_reports_constraints(self):
        self.insert_social_account("alice")
        self.db.execute("INSERT INTO servers (id,owner_id,name,created_at,updated_at) VALUES (?,?,?,?,?)", ("s1", "alice", "Example", 1, 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE servers SET loader='invalid' WHERE id='s1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE servers SET listing_state='featured' WHERE id='s1'")
        self.db.execute("INSERT INTO server_reports (id,server_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)", ("r1", "s1", "alice", "spam", 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO server_reports (id,server_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)", ("r2", "s1", "alice", "spam", 2))

    def test_social_post_visibility_and_report_uniqueness(self):
        self.insert_social_account("alice")
        self.insert_social_account("bob")
        self.db.execute("INSERT INTO social_posts (id,author_id,body,visibility,created_at) VALUES (?,?,?,?,?)", ("p1", "alice", "hello", "friends", 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO social_posts (id,author_id,body,visibility,created_at) VALUES (?,?,?,?,?)", ("p2", "alice", "bad", "followers", 2))
        self.db.execute("INSERT INTO post_reports (id,post_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)", ("pr1", "p1", "bob", "spam", 3))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO post_reports (id,post_id,reporter_id,reason,created_at) VALUES (?,?,?,?,?)", ("pr2", "p1", "bob", "spam", 4))

    def test_soft_deleted_content_keeps_nonempty_body_constraints(self):
        self.insert_social_account("alice")
        self.insert_social_account("bob")
        self.db.execute("INSERT INTO direct_conversations VALUES (?,?,?,?,?)", ("c1", "alice", "bob", 1, 1))
        self.db.execute("INSERT INTO direct_messages (id,conversation_id,sender_id,body,created_at) VALUES (?,?,?,?,?)", ("m1", "c1", "alice", "hello", 1))
        self.db.execute("UPDATE direct_messages SET body='[deleted]',deleted_at=2,edited_at=2 WHERE id='m1'")
        self.db.execute("INSERT INTO social_posts (id,author_id,body,visibility,created_at) VALUES (?,?,?,?,?)", ("p1", "alice", "hello", "public", 1))
        self.db.execute("UPDATE social_posts SET body='[deleted]',deleted_at=2,edited_at=2 WHERE id='p1'")
        self.assertEqual(self.db.execute("SELECT body FROM direct_messages WHERE id='m1'").fetchone()[0], "[deleted]")
        self.assertEqual(self.db.execute("SELECT body FROM social_posts WHERE id='p1'").fetchone()[0], "[deleted]")

    def test_moderation_appeal_is_unique_per_action_and_account(self):
        self.insert_social_account("alice")
        self.db.execute("INSERT INTO moderation_actions (id,moderator_id,subject_type,subject_id,action,reason,created_at) VALUES (?,?,?,?,?,?,?)", ("act1", "alice", "post", "post1", "delete", "policy", 1))
        self.db.execute("INSERT INTO moderation_appeals (id,action_id,account_id,reason,created_at) VALUES (?,?,?,?,?)", ("ap1", "act1", "alice", "Please review", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO moderation_appeals (id,action_id,account_id,reason,created_at) VALUES (?,?,?,?,?)", ("ap2", "act1", "alice", "Again", 3))

    def test_step5_auth_modes_and_one_time_login_tickets(self):
        columns = {row[1] for row in self.db.execute("PRAGMA table_info(accounts)").fetchall()}
        self.assertIn("auth_method", columns)
        self.db.execute("INSERT INTO accounts (id,email,username,password_hash,created_at,updated_at,auth_method) VALUES (?,?,?,?,?,?,?)",
                        ("offline1","offline+offline1@accounts.popacraft.invalid","OfflineOne","hash",1,1,"offline"))
        self.db.execute("INSERT INTO auth_login_tickets VALUES (?,?,?,?)", ("ticket-hash","offline1",1,2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO auth_login_tickets VALUES (?,?,?,?)", ("ticket-hash","offline1",1,2))
        self.db.execute("INSERT INTO minecraft_login_states VALUES (?,?,?,?)", ("state-hash","pkce-verifier",1,2))
        self.assertEqual(self.db.execute("SELECT auth_method FROM accounts WHERE id='offline1'").fetchone()[0], "offline")

    def test_email_verified_is_boolean(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO accounts (id,email,username,password_hash,email_verified,created_at,updated_at) VALUES (?,?,?,?,?,?,?)", ("a1","a@example.com","PlayerOne","hash",2,1,1))

if __name__ == "__main__":
    unittest.main()
