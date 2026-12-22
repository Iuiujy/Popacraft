import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, isValidEmail, isValidPassword, isValidUsername, normalizeEmail, randomToken, sha256Hex, verifyPassword } from "../src/index.mjs";

test("email normalization and validation", () => {
  assert.equal(normalizeEmail("  Player@Example.COM "), "player@example.com");
  assert.equal(isValidEmail("player@example.com"), true);
  assert.equal(isValidEmail("not-an-email"), false);
});
test("username policy is bounded", () => {
  assert.equal(isValidUsername("Popa_Player7"), true);
  assert.equal(isValidUsername("ab"), false);
  assert.equal(isValidUsername("bad name"), false);
  assert.equal(isValidUsername("player-with-dash"), false);
});
test("password policy rejects weak and oversized values", () => {
  assert.equal(isValidPassword("long-enough-password"), true);
  assert.equal(isValidPassword("short"), false);
  assert.equal(isValidPassword("x".repeat(129)), false);
});
test("password hashes verify without storing plaintext", async () => {
  const password = "a-very-long-test-password";
  const encoded = await hashPassword(password);
  assert.match(encoded, /^pbkdf2-sha256\$210000\$/);
  assert.notEqual(encoded, password);
  assert.equal(await verifyPassword(password, encoded), true);
  assert.equal(await verifyPassword("wrong-password", encoded), false);
});
test("random tokens are URL-safe and digests are stable", async () => {
  const token = randomToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await sha256Hex("popacraft"), await sha256Hex("popacraft"));
  assert.notEqual(await sha256Hex(token), token);
});
