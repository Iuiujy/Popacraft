import { handleCommunity } from "./community.mjs";
import { portalResponse } from "./portal.mjs";
import { handleIntegrations, encryptOutboxToken, deliverOutbox } from "./integrations.mjs";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const VERIFY_TTL_MS = 15 * 60 * 1000;
const PASSWORD_ITERATIONS = 210_000;
const PASSWORD_BYTES = 32;
const MAX_BODY_BYTES = 16 * 1024;
const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers,
  }});
}
function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function fromBase64(value) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }

export function randomToken(byteLength = 32) {
  return base64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}
export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}
export async function hashPassword(password, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ITERATIONS }, key, PASSWORD_BYTES * 8,
  );
  return "pbkdf2-sha256$" + PASSWORD_ITERATIONS + "$" + toBase64(salt) + "$" + toBase64(new Uint8Array(bits));
}
export async function verifyPassword(password, encoded) {
  const [algorithm, iterationsText, saltText, expectedText] = String(encoded).split("$");
  if (algorithm !== "pbkdf2-sha256" || Number(iterationsText) !== PASSWORD_ITERATIONS || !saltText || !expectedText) return false;
  const actual = await hashPassword(password, fromBase64(saltText));
  const a = encoder.encode(actual.split("$")[3]), b = encoder.encode(expectedText);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
export function normalizeEmail(value) { return String(value ?? "").trim().toLowerCase(); }
export function isValidEmail(value) {
  const email = normalizeEmail(value);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
export function isValidUsername(value) { return /^[A-Za-z0-9_]{3,16}$/.test(String(value ?? "")); }
export function isValidPassword(value) { return typeof value === "string" && value.length >= 12 && value.length <= 128; }

function corsHeaders(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  const allowed = String(env.ALLOWED_ORIGINS ?? "").split(",").map(s => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
    "access-control-allow-headers": "authorization,content-type,idempotency-key",
    "access-control-max-age": "86400", vary: "Origin",
  };
}
async function readJson(request) {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return { error: "Content-Type must be application/json" };
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return { error: "Request body is too large" };
  const text = await request.text();
  if (encoder.encode(text).byteLength > MAX_BODY_BYTES) return { error: "Request body is too large" };
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value)
      ? { value } : { error: "JSON body must be an object" };
  } catch { return { error: "Malformed JSON body" }; }
}
function bearerToken(request) {
  const match = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
}
async function requireAccount(request, env) {
  const token = bearerToken(request);
  if (!token) return null;
  return env.DB.prepare(
    "SELECT a.id, a.email, a.username, a.email_verified, a.created_at FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>?",
  ).bind(await sha256Hex(token), Date.now()).first();
}
async function requireServer(request, env) {
  const token = bearerToken(request);
  if (!token) return null;
  return env.DB.prepare(
    "SELECT s.id, s.name, s.owner_id, c.scopes_json FROM server_credentials c JOIN servers s ON s.id=c.server_id WHERE c.token_hash=? AND c.revoked_at IS NULL AND s.status='active' AND (c.expires_at IS NULL OR c.expires_at>?)",
  ).bind(await sha256Hex(token), Date.now()).first();
}
async function rateLimited(request, env, bucket, limit, windowMs) {
  // Trust only Cloudflare's edge-provided IP; missing IPs share a conservative bucket.
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const key = await sha256Hex(bucket + ":" + ip);
  const now = Date.now(), windowStart = now - windowMs;
  const row = await env.DB.prepare(
    "INSERT INTO api_rate_limits (bucket_key,window_started_at,request_count,updated_at) VALUES (?,?,1,?) " +
    "ON CONFLICT(bucket_key) DO UPDATE SET " +
    "request_count=CASE WHEN api_rate_limits.window_started_at<=? THEN 1 ELSE api_rate_limits.request_count+1 END, " +
    "window_started_at=CASE WHEN api_rate_limits.window_started_at<=? THEN excluded.window_started_at ELSE api_rate_limits.window_started_at END, " +
    "updated_at=excluded.updated_at " +
    "WHERE api_rate_limits.window_started_at<=? OR api_rate_limits.request_count<? RETURNING request_count"
  ).bind(key, now, now, windowStart, windowStart, windowStart, limit).first();
  return !row;
}
function rateLimitResponse(windowMs) {
  return json({ error: "RATE_LIMITED", message: "Too many requests. Try again later." }, 429, { "retry-after": String(Math.ceil(windowMs / 1000)) });
}
async function register(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "register", 5, rateWindow)) return rateLimitResponse(rateWindow);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const email = normalizeEmail(parsed.value.email);
  const username = String(parsed.value.username ?? "").trim();
  const password = parsed.value.password;
  if (!isValidEmail(email) || !isValidUsername(username) || !isValidPassword(password)) {
    return json({ error: "VALIDATION_FAILED", message: "Provide a valid email, a 3-16 character username, and a 12-128 character password." }, 400);
  }
  const id = crypto.randomUUID(), outboxId = crypto.randomUUID();
  const token = randomToken(), now = Date.now(), expires = now + VERIFY_TTL_MS;
  const encryptedPayload = await encryptOutboxToken(env, token);
  if (!encryptedPayload) return json({ error: "EMAIL_ENCRYPTION_NOT_CONFIGURED", message: "Verification email encryption is not configured; registration is temporarily unavailable." }, 503);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO accounts (id,email,username,password_hash,email_verified,created_at,updated_at) VALUES (?,?,?,?,0,?,?)")
        .bind(id, email, username, await hashPassword(password), now, now),
      env.DB.prepare("INSERT INTO email_verification_tokens (token_hash,account_id,expires_at,created_at) VALUES (?,?,?,?)")
        .bind(await sha256Hex(token), id, expires, now),
      env.DB.prepare("INSERT INTO email_outbox (id,account_id,recipient,template,payload_json,created_at,expires_at) VALUES (?,?,?,'verify_email',?,?,?)")
        .bind(outboxId, id, email, encryptedPayload, now, expires),
    ]);
  } catch {
    console.warn(JSON.stringify({ event: "account_registration_rejected", reason: "unique_constraint" }));
    return json({ error: "ACCOUNT_UNAVAILABLE", message: "This email or username cannot be registered." }, 409);
  }
  return json({ status: "verification_pending", emailDelivery: env.RESEND_API_KEY && env.EMAIL_FROM ? "queued" : "provider_not_configured", message: "Account created. Verification is queued; delivery requires a configured email provider." }, 202);
}
async function verifyEmail(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "verify-email", 10, rateWindow)) return rateLimitResponse(rateWindow);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const token = String(parsed.value.token ?? "");
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return json({ error: "INVALID_OR_EXPIRED_TOKEN" }, 400);
  const hash = await sha256Hex(token), now = Date.now();
  // Conditional update + token deletion in one D1 batch prevents concurrent replay.
  const result = await env.DB.batch([
    env.DB.prepare("UPDATE accounts SET email_verified=1,updated_at=? WHERE id=(SELECT account_id FROM email_verification_tokens WHERE token_hash=? AND expires_at>?)")
      .bind(now, hash, now),
    env.DB.prepare("DELETE FROM email_outbox WHERE account_id=(SELECT account_id FROM email_verification_tokens WHERE token_hash=? AND expires_at>?) AND template='verify_email'").bind(hash, now),
    env.DB.prepare("DELETE FROM email_verification_tokens WHERE token_hash=? AND expires_at>?").bind(hash, now),
  ]);
  if (!result?.[0]?.meta?.changes || !result?.[2]?.meta?.changes) return json({ error: "INVALID_OR_EXPIRED_TOKEN" }, 400);
  return json({ status: "verified", message: "Email address verified. You can now sign in." });
}
async function login(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "login", 10, rateWindow)) return rateLimitResponse(rateWindow);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const email = normalizeEmail(parsed.value.email), password = parsed.value.password;
  if (!isValidEmail(email) || typeof password !== "string" || password.length > 128) return json({ error: "INVALID_CREDENTIALS" }, 401);
  const account = await env.DB.prepare("SELECT id,password_hash,email_verified FROM accounts WHERE email=?").bind(email).first();
  if (!account || !(await verifyPassword(password, account.password_hash))) return json({ error: "INVALID_CREDENTIALS" }, 401);
  if (account.email_verified !== 1) return json({ error: "EMAIL_NOT_VERIFIED", message: "Verify your email before signing in." }, 403);
  const token = randomToken(), sessionId = crypto.randomUUID(), now = Date.now(), expires = now + SESSION_TTL_MS;
  await env.DB.prepare("INSERT INTO auth_sessions (session_id,token_hash,account_id,created_at,expires_at) VALUES (?,?,?,?,?)")
    .bind(sessionId, await sha256Hex(token), account.id, now, expires).run();
  return json({ token, tokenType: "Bearer", sessionId, expiresAt: expires });
}

async function getProfile(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED" }, 401);
  const row = await env.DB.prepare("SELECT id,username,display_name,bio,email_verified,created_at,updated_at FROM accounts WHERE id=?")
    .bind(account.id).first();
  return json({ profile: { id: row.id, username: row.username, displayName: row.display_name ?? row.username,
    bio: row.bio ?? "", emailVerified: row.email_verified === 1, createdAt: row.created_at,
    updatedAt: row.updated_at, avatar: { source: "minecraft-skin", editableUpload: false } } });
}
async function updateProfile(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED" }, 401);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const name = parsed.value.displayName == null ? null : String(parsed.value.displayName).trim();
  const bio = parsed.value.bio == null ? null : String(parsed.value.bio).trim();
  if (name !== null && (!name || name.length > 32 || /[\u0000-\u001f]/.test(name))) return json({ error: "INVALID_DISPLAY_NAME" }, 400);
  if (bio !== null && bio.length > 240) return json({ error: "BIO_TOO_LONG" }, 400);
  if (name === null && bio === null) return json({ error: "NO_PROFILE_FIELDS" }, 400);
  await env.DB.prepare("UPDATE accounts SET display_name=COALESCE(?,display_name),bio=COALESCE(?,bio),updated_at=? WHERE id=?")
    .bind(name,bio,Date.now(),account.id).run();
  return getProfile(request,env);
}
async function listSessions(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED" }, 401);
  const current = await sha256Hex(bearerToken(request));
  const rows = await env.DB.prepare("SELECT session_id,token_hash,created_at,expires_at FROM auth_sessions WHERE account_id=? AND expires_at>? ORDER BY created_at DESC LIMIT 50")
    .bind(account.id,Date.now()).all();
  return json({ sessions: (rows.results ?? []).map(s => ({ id:s.session_id, createdAt:s.created_at, expiresAt:s.expires_at, current:s.token_hash===current })) });
}
async function revokeOtherSessions(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED" }, 401);
  const current = await sha256Hex(bearerToken(request));
  const result = await env.DB.prepare("DELETE FROM auth_sessions WHERE account_id=? AND token_hash<>?")
    .bind(account.id,current).run();
  return json({ revoked: result.meta?.changes ?? 0 });
}
async function revokeSessionById(request, env, sessionId) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED" }, 401);
  const result = await env.DB.prepare("DELETE FROM auth_sessions WHERE session_id=? AND account_id=?")
    .bind(sessionId,account.id).run();
  return result.meta?.changes ? new Response(null,{status:204,headers:{"cache-control":"no-store"}}) : json({error:"SESSION_NOT_FOUND"},404);
}


function safeHttpsUrl(value) {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try { const u = new URL(value); return u.protocol === "https:" && u.hostname && !u.username && !u.password ? u.toString() : undefined; }
  catch { return undefined; }
}
async function listServers(request,env) {
  const u = new URL(request.url);
  const limit = Math.min(50,Math.max(1,Number.parseInt(u.searchParams.get("limit") ?? "20",10)||20));
  const offset = Math.max(0,Number.parseInt(u.searchParams.get("offset") ?? "0",10)||0);
  const rows = await env.DB.prepare("SELECT id,name,cover_url,website_url,qq_group FROM servers WHERE status='active' AND directory_enabled=1 ORDER BY name COLLATE NOCASE LIMIT ? OFFSET ?")
    .bind(limit,offset).all();
  return json({servers:rows.results ?? [],limit,offset});
}
async function serverSettings(request,env,id,update=false) {
  const account = await requireAccount(request,env);
  if (!account) return json({error:"UNAUTHORIZED"},401);
  const exists = await env.DB.prepare("SELECT id FROM servers WHERE id=? AND owner_id=? AND status='active'").bind(id,account.id).first();
  if (!exists) return json({error:"SERVER_NOT_FOUND"},404);
  if (update) {
    const p=await readJson(request);
    if (p.error) return json({error:"INVALID_REQUEST",message:p.error},400);
    const flags=["directoryEnabled","resourcesEnabled","rewardsEnabled","joinBroadcastEnabled"];
    for (const key of flags) if (p.value[key]!==undefined && typeof p.value[key]!=="boolean") return json({error:"INVALID_SETTING",field:key},400);
    const cover=p.value.coverUrl===undefined?null:safeHttpsUrl(p.value.coverUrl);
    const website=p.value.websiteUrl===undefined?null:safeHttpsUrl(p.value.websiteUrl);
    const qq=p.value.qqGroup===undefined?null:String(p.value.qqGroup).trim();
    if (cover===undefined || website===undefined || (qq!==null&&(qq.length>100||/[\u0000-\u001f]/.test(qq)))) return json({error:"INVALID_SERVER_LINK"},400);
    await env.DB.prepare("UPDATE servers SET directory_enabled=COALESCE(?,directory_enabled),resources_enabled=COALESCE(?,resources_enabled),rewards_enabled=COALESCE(?,rewards_enabled),join_broadcast_enabled=COALESCE(?,join_broadcast_enabled),cover_url=COALESCE(?,cover_url),website_url=COALESCE(?,website_url),qq_group=COALESCE(?,qq_group),updated_at=? WHERE id=?")
      .bind(p.value.directoryEnabled??null,p.value.resourcesEnabled??null,p.value.rewardsEnabled??null,p.value.joinBroadcastEnabled??null,cover,website,qq,Date.now(),id).run();
  }
  const row=await env.DB.prepare("SELECT id,name,directory_enabled,resources_enabled,rewards_enabled,join_broadcast_enabled,cover_url,website_url,qq_group FROM servers WHERE id=?").bind(id).first();
  return json({settings:row});
}
async function serverResources(request,env,id,resourceId=null) {
  if (request.method==="GET") {
    const server=await env.DB.prepare("SELECT id FROM servers WHERE id=? AND status='active' AND resources_enabled=1").bind(id).first();
    if (!server) return json({error:"SERVER_NOT_FOUND"},404);
    const rows=await env.DB.prepare("SELECT id,kind,title,version,description,resource_url,pack_url,contact_qq FROM server_resource_links WHERE server_id=? ORDER BY created_at DESC LIMIT 100").bind(id).all();
    return json({resources:rows.results??[]});
  }
  const account=await requireAccount(request,env);
  if (!account) return json({error:"UNAUTHORIZED"},401);
  if (request.method==="DELETE"&&resourceId) {
    const result=await env.DB.prepare("DELETE FROM server_resource_links WHERE id=? AND server_id=? AND server_id IN (SELECT id FROM servers WHERE owner_id=?)").bind(resourceId,id,account.id).run();
    return result.meta?.changes?new Response(null,{status:204,headers:{"cache-control":"no-store"}}):json({error:"RESOURCE_NOT_FOUND"},404);
  }
  const server=await env.DB.prepare("SELECT id FROM servers WHERE id=? AND owner_id=? AND status='active' AND resources_enabled=1").bind(id,account.id).first();
  if (!server) return json({error:"SERVER_NOT_FOUND_OR_DISABLED"},404);
  const p=await readJson(request);
  if (p.error) return json({error:"INVALID_REQUEST",message:p.error},400);
  const kind=String(p.value.kind??""),title=String(p.value.title??"").trim(),version=String(p.value.version??"").trim();
  const description=String(p.value.description??"").trim(),resource=safeHttpsUrl(p.value.resourceUrl),pack=safeHttpsUrl(p.value.packUrl);
  const qq=p.value.contactQq==null?null:String(p.value.contactQq).trim();
  if (!["resource","resource_pack"].includes(kind)||!title||title.length>80||version.length>40||description.length>500||resource===undefined||pack===undefined||(!resource&&!pack)||(qq&&(qq.length>100||/[\u0000-\u001f]/.test(qq)))) return json({error:"INVALID_RESOURCE_LINK"},400);
  const rid=crypto.randomUUID(),now=Date.now();
  await env.DB.prepare("INSERT INTO server_resource_links (id,server_id,kind,title,version,description,resource_url,pack_url,contact_qq,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .bind(rid,id,kind,title,version,description,resource,pack,qq,now,now).run();
  return json({id:rid,kind,title,version,description,resourceUrl:resource,packUrl:pack,contactQq:qq},201);
}

async function logout(request, env) {
  const token = bearerToken(request);
  if (token) await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await sha256Hex(token)).run();
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
async function createServerClaim(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "server-claim-create", 10, rateWindow)) return rateLimitResponse(rateWindow);
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED" }, 401);
  if (account.email_verified !== 1) return json({ error: "EMAIL_NOT_VERIFIED" }, 403);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const name = String(parsed.value.name ?? "").trim();
  if (name.length < 3 || name.length > 64 || /[\u0000-\u001f]/.test(name)) return json({ error: "INVALID_SERVER_NAME" }, 400);
  const code = randomToken(), now = Date.now(), expires = now + 10 * 60 * 1000;
  await env.DB.prepare("INSERT INTO server_claims (token_hash,owner_id,server_name,created_at,expires_at) VALUES (?,?,?,?,?)")
    .bind(await sha256Hex(code), account.id, name, now, expires).run();
  return json({ claimCode: code, expiresAt: expires }, 201);
}
async function completeServerClaim(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "server-claim-redeem", 10, rateWindow)) return rateLimitResponse(rateWindow);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const code = String(parsed.value.claimCode ?? "");
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(code)) return json({ error: "INVALID_OR_EXPIRED_CLAIM" }, 400);
  const serverId = crypto.randomUUID(), credentialId = crypto.randomUUID(), redemptionId = crypto.randomUUID();
  const token = randomToken(), hash = await sha256Hex(code), tokenHash = await sha256Hex(token), now = Date.now();
  const results = await env.DB.batch([
    env.DB.prepare("UPDATE server_claims SET consumed_at=?,redemption_id=? WHERE token_hash=? AND consumed_at IS NULL AND expires_at>?").bind(now, redemptionId, hash, now),
    env.DB.prepare("INSERT INTO servers (id,owner_id,name,status,created_at,updated_at) SELECT ?,owner_id,server_name,'active',?,? FROM server_claims WHERE token_hash=? AND redemption_id=?")
      .bind(serverId, now, now, hash, redemptionId),
    env.DB.prepare("INSERT INTO server_credentials (id,server_id,token_hash,scopes_json,created_at) SELECT ?,?,?, '[\"server:presence\"]',? WHERE EXISTS (SELECT 1 FROM servers WHERE id=?)")
      .bind(credentialId, serverId, tokenHash, now, serverId),
  ]);
  if (!results?.[0]?.meta?.changes || !results?.[1]?.meta?.changes || !results?.[2]?.meta?.changes) {
    return json({ error: "INVALID_OR_EXPIRED_CLAIM" }, 409);
  }
  return json({ server: { id: serverId }, serverToken: token, tokenType: "Bearer", message: "Store this token securely. It will not be shown again." }, 201);
}
async function rotateServerCredential(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "server-credential-rotate", 5, rateWindow)) return rateLimitResponse(rateWindow);
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED" }, 401);
  if (account.email_verified !== 1) return json({ error: "EMAIL_NOT_VERIFIED" }, 403);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const serverId = String(parsed.value.serverId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(serverId)) return json({ error: "INVALID_SERVER_ID" }, 400);
  const server = await env.DB.prepare("SELECT id FROM servers WHERE id=? AND owner_id=? AND status='active'")
    .bind(serverId, account.id).first();
  if (!server) return json({ error: "SERVER_NOT_FOUND" }, 404);
  const token = randomToken(), credentialId = crypto.randomUUID(), now = Date.now();
  const tokenHash = await sha256Hex(token);
  await env.DB.batch([
    env.DB.prepare("UPDATE server_credentials SET revoked_at=? WHERE server_id=? AND revoked_at IS NULL")
      .bind(now, serverId),
    env.DB.prepare("INSERT INTO server_credentials (id,server_id,token_hash,scopes_json,created_at) VALUES (?,?,?,'[\"server:presence\"]',?)")
      .bind(credentialId, serverId, tokenHash, now),
  ]);
  return json({ serverId, serverToken: token, tokenType: "Bearer", message: "All previous credentials have been revoked. Store this token securely." });
}
async function handle(request, env) {
  if (request.method === "OPTIONS") {
    const headers = corsHeaders(request, env);
    return headers["access-control-allow-origin"] ? new Response(null, { status: 204, headers }) : new Response(null, { status: 403 });
  }
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/health") {
    const response = json({ status: "ok", service: "popacraft-api", apiVersion: 1 });
    const headers = corsHeaders(request, env);
    if (!headers["access-control-allow-origin"]) return response;
    const merged = new Headers(response.headers);
    for (const [key, value] of Object.entries(headers)) merged.set(key, value);
    return new Response(response.body, { status: response.status, headers: merged });
  }
  const portal = portalResponse(request);
  if (portal) return portal;
  if (!env.DB) return json({ error: "SERVICE_UNAVAILABLE" }, 503);
  const route = request.method + " " + url.pathname;
  let response = await handleIntegrations(request,env,url);
  if (!response) response = await handleCommunity(request,env,url);
  if (!response) {
  const sessionMatch = /^\/v1\/me\/sessions\/([0-9a-f-]{36})$/i.exec(url.pathname);
  const settingsMatch = /^\/v1\/servers\/([0-9a-f-]{36})\/settings$/i.exec(url.pathname);
  const resourcesMatch = /^\/v1\/servers\/([0-9a-f-]{36})\/resources$/i.exec(url.pathname);
  const resourceMatch = /^\/v1\/servers\/([0-9a-f-]{36})\/resources\/([0-9a-f-]{36})$/i.exec(url.pathname);
  if (request.method==="GET"&&url.pathname==="/v1/servers") response=await listServers(request,env);
  else if (settingsMatch&&request.method==="GET") response=await serverSettings(request,env,settingsMatch[1]);
  else if (settingsMatch&&request.method==="PATCH") response=await serverSettings(request,env,settingsMatch[1],true);
  else if (resourcesMatch&&["GET","POST"].includes(request.method)) response=await serverResources(request,env,resourcesMatch[1]);
  else if (resourceMatch&&request.method==="DELETE") response=await serverResources(request,env,resourceMatch[1],resourceMatch[2]);
  else if (sessionMatch && request.method === "DELETE") response = await revokeSessionById(request,env,sessionMatch[1]);
  else switch (route) {
    case "POST /v1/auth/register": response = await register(request, env); break;
    case "POST /v1/auth/verify-email": response = await verifyEmail(request, env); break;
    case "POST /v1/auth/login": response = await login(request, env); break;
    case "POST /v1/auth/logout": response = await logout(request, env); break;
    case "GET /v1/me/profile": response = await getProfile(request,env); break;
    case "PATCH /v1/me/profile": response = await updateProfile(request,env); break;
    case "GET /v1/me/sessions": response = await listSessions(request,env); break;
    case "POST /v1/me/sessions/revoke-others": response = await revokeOtherSessions(request,env); break;
    case "GET /v1/me": {
      const a = await requireAccount(request, env);
      response = a ? json({ id: a.id, email: a.email, username: a.username, emailVerified: a.email_verified === 1, createdAt: a.created_at }) : json({ error: "UNAUTHORIZED" }, 401);
      break;
    }
    case "POST /v1/servers/claims": response = await createServerClaim(request, env); break;
    case "POST /v1/servers/claims/complete": response = await completeServerClaim(request, env); break;
    case "POST /v1/servers/credentials/rotate": response = await rotateServerCredential(request, env); break;
    case "GET /v1/server/me": {
      const s = await requireServer(request, env);
      response = s ? json({ id: s.id, name: s.name, scopes: JSON.parse(s.scopes_json) }) : json({ error: "UNAUTHORIZED" }, 401);
      break;
    }
    default: response = json({ error: "NOT_FOUND" }, 404);
  }
  }
  const headers = corsHeaders(request, env);
  if (headers["access-control-allow-origin"]) {
    const merged = new Headers(response.headers);
    for (const [key, value] of Object.entries(headers)) merged.set(key, value);
    return new Response(response.body, { status: response.status, headers: merged });
  }
  return response;
}
export default {
  async scheduled(controller, env, ctx) { ctx.waitUntil(deliverOutbox(env)); },
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch (error) {
      const message = error instanceof Error ? error.message : "";
      const quotaOrBusy = /quota|limit exceeded|too many rows|database is busy|SQLITE_BUSY/i.test(message);
      console.error(JSON.stringify({ event: "request_failed", name: error instanceof Error ? error.name : "UnknownError", category: quotaOrBusy ? "capacity" : "internal" }));
      if (quotaOrBusy) return json({ error: "SERVICE_BUSY", message: "服务器繁忙，请稍后重试；不会自动升级或产生额外费用。" }, 503, { "retry-after": "60" });
      return json({ error: "INTERNAL_ERROR" }, 500);
    }
  },
};
