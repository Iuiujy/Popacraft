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

test("Sipa portal is served without requiring a database connection", async () => {
  const response = await worker.fetch(new Request("https://api.popacraft.example/portal"), {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const html = await response.text();
  assert.match(html, /Pepa 服务器发现/);
  assert.match(html, /不支持上传自定义头像/);
});

test("Pepa public directory is accessible without a player session", async () => {
  const DB = { prepare() { return { bind() { return this; }, async all() { return { results: [] }; } }; } };
  const response = await worker.fetch(new Request("https://api.popacraft.example/v1/servers?version=1.21.11"), { ...env, DB });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { servers: [], limit: 20, offset: 0, filters: { q: "", version: "1.21.11", loader: "", region: "", tag: "" } });
});

test("Tapa privacy endpoints require a valid account session", async () => {
  const DB = { prepare() { return { bind() { return this; }, async first() { return null; } }; } };
  const response = await worker.fetch(new Request("https://api.popacraft.example/v1/me/privacy"), { ...env, DB });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHORIZED");
});

test("Tapa feed and post mutations require authentication", async () => {
  const DB = { prepare() { return { bind() { return this; }, async first() { return null; } }; } };
  const feed = await worker.fetch(new Request("https://api.popacraft.example/v1/feed"), { ...env, DB });
  const post = await worker.fetch(new Request("https://api.popacraft.example/v1/posts", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: "hello" })
  }), { ...env, DB });
  assert.equal(feed.status, 401);
  assert.equal(post.status, 401);
});

test("private server settings require owner authentication", async () => {
  const DB = { prepare() { return { bind() { return this; }, async first() { return null; } }; } };
  const response = await worker.fetch(new Request("https://api.popacraft.example/v1/servers/123e4567-e89b-42d3-a456-426614174000/settings"), { ...env, DB });
  assert.equal(response.status, 401);
});

test("Sipa exposes offline credentials and Minecraft Java sign-in without email onboarding", async () => {
  const response = await worker.fetch(new Request("https://api.popacraft.example/"), {});
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /离线账号登录/);
  assert.match(html, /创建离线账号/);
  assert.match(html, /Microsoft \/ Minecraft Java 正版登录/);
  assert.match(html, /忘记密码后无法找回/);
  assert.doesNotMatch(html, /for="email"/);
  assert.doesNotMatch(html, /linkMinecraft/);
});

test("email verification endpoint is retired", async () => {
  const response = await worker.fetch(new Request("https://api.popacraft.example/v1/auth/verify-email", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: "unused" })
  }), { ...env, DB: {} });
  assert.equal(response.status, 410);
  assert.equal((await response.json()).error, "EMAIL_AUTH_DISABLED");
});
