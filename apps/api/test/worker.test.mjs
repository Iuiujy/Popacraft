import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";

const env = { ALLOWED_ORIGINS: "https://portal.popacraft.example" };

test("health endpoint is public, no-store, and reports API identity", async () => {
  const response = await worker.fetch(new Request("https://api.popacraft.example/health"), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { status: "ok", service: "popacraft-api", apiVersion: 1 });
});

test("health endpoint includes CORS for an allowed portal origin", async () => {
  const response = await worker.fetch(new Request("https://api.popacraft.example/health", {
    headers: { origin: "https://portal.popacraft.example" },
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://portal.popacraft.example");
  assert.equal(response.headers.get("vary"), "Origin");
});

test("health endpoint does not grant CORS to an unlisted origin", async () => {
  const response = await worker.fetch(new Request("https://api.popacraft.example/health", {
    headers: { origin: "https://attacker.example" },
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("preflight is accepted only for configured origins", async () => {
  const allowed = await worker.fetch(new Request("https://api.popacraft.example/v1/me", {
    method: "OPTIONS", headers: { origin: "https://portal.popacraft.example" },
  }), env);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-methods"), "GET,POST,PATCH,PUT,DELETE,OPTIONS");

  const denied = await worker.fetch(new Request("https://api.popacraft.example/v1/me", {
    method: "OPTIONS", headers: { origin: "https://attacker.example" },
  }), env);
  assert.equal(denied.status, 403);
});

test("API fails closed when the D1 binding is missing", async () => {
  const response = await worker.fetch(new Request("https://api.popacraft.example/v1/me"), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "SERVICE_UNAVAILABLE");
});

test("unknown routes return a structured 404 when D1 is configured", async () => {
  const response = await worker.fetch(new Request("https://api.popacraft.example/v1/not-a-route"), { ...env, DB: {} });
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "NOT_FOUND");
});
