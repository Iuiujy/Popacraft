import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { encryptOutboxToken, deliverOutbox } from "../src/integrations.mjs";

globalThis.crypto ??= webcrypto;

test("verification tokens are not queued without an encryption secret", async () => {
  assert.equal(await encryptOutboxToken({}, "sensitive-token"), null);
});

test("verification tokens are AES-GCM encrypted before entering D1 outbox", async () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const payload = await encryptOutboxToken({ OUTBOX_ENCRYPTION_KEY: key }, "sensitive-token");
  assert.ok(payload);
  assert.equal(payload.includes("sensitive-token"), false);
  const parsed = JSON.parse(payload);
  assert.equal(parsed.version, 1);
  assert.ok(parsed.iv);
  assert.ok(parsed.ciphertext);
});

test("email delivery safely skips when no provider credentials exist", async () => {
  assert.deepEqual(await deliverOutbox({}), { sent: 0, skipped: true });
});
