import { handleCommunity } from "./community.mjs";
import { handleIntegrations } from "./integrations.mjs";
import { portalResponse } from "./portal.mjs";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 16 * 1024;
const encoder = new TextEncoder();

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  });
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function randomToken(byteLength = 32) {
  return base64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function isValidUsername(value) {
  return /^[A-Za-z0-9_]{3,16}$/.test(String(value ?? ""));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function corsHeaders(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  const allowed = String(env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const requestOrigin = new URL(request.url).origin;
  if (origin !== requestOrigin && !allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
    "access-control-allow-headers": "authorization,content-type,idempotency-key",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

function withCors(response, request, env) {
  const headers = corsHeaders(request, env);
  if (!headers["access-control-allow-origin"]) return response;
  const merged = new Headers(response.headers);
  for (const [key, value] of Object.entries(headers)) merged.set(key, value);
  return new Response(response.body, { status: response.status, headers: merged });
}

async function readJson(request, allowEmpty = false) {
  const ct = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!ct.includes("application/json")) {
    if (allowEmpty) {
      const text = await request.text();
      if (!text.trim()) return { value: {} };
    }
    return { error: "Content-Type 必须为 application/json" };
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return { error: "请求体过大" };
  }
  const text = await request.text();
  if (allowEmpty && !text.trim()) return { value: {} };
  if (encoder.encode(text).byteLength > MAX_BODY_BYTES) {
    return { error: "请求体过大" };
  }
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value)
      ? { value }
      : { error: "请求体必须是 JSON 对象" };
  } catch {
    return { error: "JSON 格式错误" };
  }
}

function bearerToken(request) {
  const match = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(
    request.headers.get("authorization") ?? ""
  );
  return match?.[1] ?? null;
}

async function requireAccount(request, env) {
  const token = bearerToken(request);
  if (!token) return null;
  return env.DB.prepare(
    "SELECT a.id, a.username, a.display_name, a.bio, a.auth_method, a.created_at, a.updated_at FROM auth_sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ?"
  )
    .bind(await sha256Hex(token), Date.now())
    .first();
}

async function requireServer(request, env) {
  const token = bearerToken(request);
  if (!token) return null;
  return env.DB.prepare(
    "SELECT s.id, s.name, s.owner_id, c.scopes_json FROM server_credentials c JOIN servers s ON s.id = c.server_id WHERE c.token_hash = ? AND c.revoked_at IS NULL AND s.status = 'active' AND (c.expires_at IS NULL OR c.expires_at > ?)"
  )
    .bind(await sha256Hex(token), Date.now())
    .first();
}

async function rateLimited(request, env, bucket, limit, windowMs) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const key = await sha256Hex(bucket + ":" + ip);
  const now = Date.now();
  const windowStart = now - windowMs;
  const row = await env.DB.prepare(
    "INSERT INTO api_rate_limits (bucket_key, window_started_at, request_count, updated_at) VALUES (?, ?, 1, ?) " +
      "ON CONFLICT(bucket_key) DO UPDATE SET " +
      "request_count = CASE WHEN api_rate_limits.window_started_at <= ? THEN 1 ELSE api_rate_limits.request_count + 1 END, " +
      "window_started_at = CASE WHEN api_rate_limits.window_started_at <= ? THEN excluded.window_started_at ELSE api_rate_limits.window_started_at END, " +
      "updated_at = excluded.updated_at " +
      "WHERE api_rate_limits.window_started_at <= ? OR api_rate_limits.request_count < ? " +
      "RETURNING request_count"
  )
    .bind(key, now, now, windowStart, windowStart, windowStart, limit)
    .first();
  return !row;
}

function rateLimitResponse(windowMs) {
  return json(
    { error: "RATE_LIMITED", message: "请求过于频繁，请稍后再试。" },
    429,
    { "retry-after": String(Math.ceil(windowMs / 1000)) }
  );
}

function safeHttpsUrl(value) {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.hostname && !u.username && !u.password
      ? u.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function generateGuestUsername() {
  const suffix = randomToken(6).replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toLowerCase();
  return "Guest_" + suffix.padEnd(6, "x");
}

async function guestLogin(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "guest-login", 40, rateWindow)) {
    return rateLimitResponse(rateWindow);
  }
  const parsed = await readJson(request, true);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);

  const requestedName = String(parsed.value.nickname ?? parsed.value.username ?? "").trim();
  let username = "";
  let displayName = null;

  if (requestedName) {
    if (isValidUsername(requestedName)) {
      const taken = await env.DB.prepare(
        "SELECT id FROM accounts WHERE username = ? COLLATE NOCASE"
      )
        .bind(requestedName)
        .first();
      if (!taken) {
        username = requestedName;
      } else {
        displayName = requestedName.slice(0, 32);
        for (let i = 0; i < 8; i++) {
          const suffix = randomToken(3).replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toLowerCase();
          const candidate = requestedName.slice(0, 15 - suffix.length) + "_" + suffix;
          const exists = await env.DB.prepare(
            "SELECT id FROM accounts WHERE username = ? COLLATE NOCASE"
          )
            .bind(candidate)
            .first();
          if (!exists) {
            username = candidate;
            break;
          }
        }
      }
    } else if (requestedName.length <= 32 && !/[\u0000-\u001f]/.test(requestedName)) {
      displayName = requestedName;
    } else {
      return json(
        {
          error: "INVALID_NICKNAME",
          message: "游客昵称最多 32 个字符，且不能包含控制字符。",
        },
        400
      );
    }
  }

  if (!username) {
    for (let i = 0; i < 12; i++) {
      const candidate = generateGuestUsername();
      const exists = await env.DB.prepare(
        "SELECT id FROM accounts WHERE username = ? COLLATE NOCASE"
      )
        .bind(candidate)
        .first();
      if (!exists) {
        username = candidate;
        break;
      }
    }
  }

  if (!username) {
    return json({ error: "USERNAME_GENERATION_FAILED", message: "无法生成游客 ID，请重试。" }, 500);
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const finalDisplayName = displayName ?? username;
  const internalAddress = "guest+" + id + "@accounts.popacraft.invalid";

  await env.DB.prepare(
    "INSERT INTO accounts (id, email, username, display_name, bio, password_hash, email_verified, created_at, updated_at, auth_method) VALUES (?, ?, ?, ?, '', 'guest-only', 0, ?, ?, 'offline')"
  )
    .bind(id, internalAddress, username, finalDisplayName, now, now)
    .run();

  const token = randomToken(32);
  const sessionId = crypto.randomUUID();
  const expiresAt = now + SESSION_TTL_MS;

  await env.DB.prepare(
    "INSERT INTO auth_sessions (session_id, token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(sessionId, await sha256Hex(token), id, now, expiresAt)
    .run();

  await env.DB.prepare(
    "INSERT OR IGNORE INTO account_privacy (account_id, updated_at) VALUES (?, ?)"
  )
    .bind(id, now)
    .run();

  return json(
    {
      status: "authenticated",
      authMethod: "guest",
      isGuest: true,
      token,
      tokenType: "Bearer",
      sessionId,
      expiresAt,
      profile: {
        id,
        username,
        displayName: finalDisplayName,
        bio: "",
        authMethod: "guest",
        isGuest: true,
        createdAt: now,
        updatedAt: now,
      },
      message: "已以游客身份进入 Popacraft。",
    },
    201
  );
}

function disabledAuthMethod() {
  return json(
    {
      error: "AUTH_METHOD_DISABLED",
      message: "已彻底关闭其他登录方式，当前仅支持游客登录。",
    },
    410
  );
}

async function logout(request, env) {
  const token = bearerToken(request);
  if (token) {
    await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash = ?")
      .bind(await sha256Hex(token))
      .run();
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

async function getProfile(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  return json({
    profile: {
      id: account.id,
      username: account.username,
      displayName: account.display_name ?? account.username,
      bio: account.bio ?? "",
      authMethod: "guest",
      isGuest: true,
      emailVerified: false,
      createdAt: account.created_at,
      updatedAt: account.updated_at,
      avatar: { source: "initials", editableUpload: false },
    },
  });
}

async function updateProfile(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);

  const name = parsed.value.displayName == null ? null : String(parsed.value.displayName).trim();
  const bio = parsed.value.bio == null ? null : String(parsed.value.bio).trim();
  if (name !== null && (!name || name.length > 32 || /[\u0000-\u001f]/.test(name))) {
    return json({ error: "INVALID_DISPLAY_NAME", message: "显示名称需为 1–32 个字符。" }, 400);
  }
  if (bio !== null && bio.length > 240) {
    return json({ error: "BIO_TOO_LONG", message: "简介最多 240 个字符。" }, 400);
  }
  if (name === null && bio === null) {
    return json({ error: "NO_PROFILE_FIELDS", message: "未提供可更新的资料字段。" }, 400);
  }
  await env.DB.prepare(
    "UPDATE accounts SET display_name = COALESCE(?, display_name), bio = COALESCE(?, bio), updated_at = ? WHERE id = ?"
  )
    .bind(name, bio, Date.now(), account.id)
    .run();
  return getProfile(request, env);
}

async function listSessions(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  const current = await sha256Hex(bearerToken(request));
  const rows = await env.DB.prepare(
    "SELECT session_id, token_hash, created_at, expires_at FROM auth_sessions WHERE account_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 50"
  )
    .bind(account.id, Date.now())
    .all();
  return json({
    sessions: (rows.results ?? []).map((s) => ({
      id: s.session_id,
      createdAt: s.created_at,
      expiresAt: s.expires_at,
      current: s.token_hash === current,
    })),
  });
}

async function revokeOtherSessions(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  const current = await sha256Hex(bearerToken(request));
  const result = await env.DB.prepare(
    "DELETE FROM auth_sessions WHERE account_id = ? AND token_hash <> ?"
  )
    .bind(account.id, current)
    .run();
  return json({ revoked: result.meta?.changes ?? 0 });
}

async function revokeSessionById(request, env, sessionId) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  const result = await env.DB.prepare(
    "DELETE FROM auth_sessions WHERE session_id = ? AND account_id = ?"
  )
    .bind(sessionId, account.id)
    .run();
  return result.meta?.changes
    ? new Response(null, { status: 204, headers: { "cache-control": "no-store" } })
    : json({ error: "SESSION_NOT_FOUND", message: "会话不存在。" }, 404);
}

async function listMyServers(request, env) {
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  const rows = await env.DB.prepare(
    "SELECT id, name, status, listing_state, directory_enabled, resources_enabled, rewards_enabled, join_broadcast_enabled, server_address, game_version, loader, region, created_at, updated_at FROM servers WHERE owner_id = ? AND status <> 'deleted' ORDER BY updated_at DESC LIMIT 100"
  )
    .bind(account.id)
    .all();
  return json({ servers: rows.results ?? [] });
}

async function serverResources(request, env, id, resourceId = null) {
  if (!UUID_RE.test(id)) return json({ error: "INVALID_SERVER_ID", message: "服务器 ID 格式无效。" }, 400);

  if (request.method === "GET") {
    const account = await requireAccount(request, env);
    const server = await env.DB.prepare(
      "SELECT id, owner_id, resources_enabled, status FROM servers WHERE id = ? AND status = 'active'"
    )
      .bind(id)
      .first();
    if (!server) return json({ error: "SERVER_NOT_FOUND", message: "服务器不存在。" }, 404);
    const isOwner = account && account.id === server.owner_id;
    if (!isOwner && !server.resources_enabled) {
      return json({ error: "RESOURCES_DISABLED", message: "服主未开启资源展示。" }, 404);
    }
    const rows = await env.DB.prepare(
      "SELECT id, kind, title, version, description, resource_url, pack_url, contact_qq, created_at FROM server_resource_links WHERE server_id = ? ORDER BY created_at DESC LIMIT 100"
    )
      .bind(id)
      .all();
    return json({ resources: rows.results ?? [] });
  }

  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);

  if (request.method === "DELETE" && resourceId) {
    if (!UUID_RE.test(resourceId)) return json({ error: "INVALID_RESOURCE_ID" }, 400);
    const result = await env.DB.prepare(
      "DELETE FROM server_resource_links WHERE id = ? AND server_id = ? AND server_id IN (SELECT id FROM servers WHERE owner_id = ?)"
    )
      .bind(resourceId, id, account.id)
      .run();
    return result.meta?.changes
      ? new Response(null, { status: 204, headers: { "cache-control": "no-store" } })
      : json({ error: "RESOURCE_NOT_FOUND", message: "资源链接不存在。" }, 404);
  }

  const server = await env.DB.prepare(
    "SELECT id FROM servers WHERE id = ? AND owner_id = ? AND status = 'active'"
  )
    .bind(id, account.id)
    .first();
  if (!server) {
    return json({ error: "SERVER_NOT_FOUND", message: "未找到你拥有的该服务器。" }, 404);
  }
  const p = await readJson(request);
  if (p.error) return json({ error: "INVALID_REQUEST", message: p.error }, 400);
  const kind = String(p.value.kind ?? "");
  const title = String(p.value.title ?? "").trim();
  const version = String(p.value.version ?? "").trim();
  const description = String(p.value.description ?? "").trim();
  const resource = safeHttpsUrl(p.value.resourceUrl);
  const pack = safeHttpsUrl(p.value.packUrl);
  const qq = p.value.contactQq == null || p.value.contactQq === "" ? null : String(p.value.contactQq).trim();
  if (
    !["resource", "resource_pack"].includes(kind) ||
    !title ||
    title.length > 80 ||
    version.length > 40 ||
    description.length > 500 ||
    resource === undefined ||
    pack === undefined ||
    (!resource && !pack) ||
    (qq && (qq.length > 100 || /[\u0000-\u001f]/.test(qq)))
  ) {
    return json(
      { error: "INVALID_RESOURCE_LINK", message: "请填写名称，并至少提供一个有效的 HTTPS 资源或资源包链接。" },
      400
    );
  }
  const rid = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO server_resource_links (id, server_id, kind, title, version, description, resource_url, pack_url, contact_qq, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(rid, id, kind, title, version, description, resource, pack, qq, now, now)
    .run();
  return json(
    { id: rid, kind, title, version, description, resourceUrl: resource, packUrl: pack, contactQq: qq, createdAt: now },
    201
  );
}

async function createServerClaim(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "server-claim-create", 15, rateWindow)) {
    return rateLimitResponse(rateWindow);
  }
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const name = String(parsed.value.name ?? "").trim();
  if (name.length < 2 || name.length > 64 || /[\u0000-\u001f]/.test(name)) {
    return json({ error: "INVALID_SERVER_NAME", message: "服务器名称需为 2–64 个字符。" }, 400);
  }
  const code = randomToken(32);
  const now = Date.now();
  const expiresAt = now + 10 * 60 * 1000;
  await env.DB.prepare(
    "INSERT INTO server_claims (token_hash, owner_id, server_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(await sha256Hex(code), account.id, name, now, expiresAt)
    .run();
  return json({ claimCode: code, serverName: name, expiresAt }, 201);
}

async function completeServerClaim(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "server-claim-redeem", 15, rateWindow)) {
    return rateLimitResponse(rateWindow);
  }
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const code = String(parsed.value.claimCode ?? "").trim();
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(code)) {
    return json({ error: "INVALID_OR_EXPIRED_CLAIM", message: "认领码无效或已过期。" }, 400);
  }
  const serverId = crypto.randomUUID();
  const credentialId = crypto.randomUUID();
  const redemptionId = crypto.randomUUID();
  const token = randomToken(32);
  const hash = await sha256Hex(code);
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const results = await env.DB.batch([
    env.DB.prepare(
      "UPDATE server_claims SET consumed_at = ?, redemption_id = ? WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > ?"
    ).bind(now, redemptionId, hash, now),
    env.DB.prepare(
      "INSERT INTO servers (id, owner_id, name, status, created_at, updated_at) SELECT ?, owner_id, server_name, 'active', ?, ? FROM server_claims WHERE token_hash = ? AND redemption_id = ?"
    ).bind(serverId, now, now, hash, redemptionId),
    env.DB.prepare(
      "INSERT INTO server_credentials (id, server_id, token_hash, scopes_json, created_at) SELECT ?, ?, ?, '[\"server:presence\"]', ? WHERE EXISTS (SELECT 1 FROM servers WHERE id = ?)"
    ).bind(credentialId, serverId, tokenHash, now, serverId),
  ]);
  if (!results?.[0]?.meta?.changes || !results?.[1]?.meta?.changes || !results?.[2]?.meta?.changes) {
    return json({ error: "INVALID_OR_EXPIRED_CLAIM", message: "认领码无效、已使用或已过期。" }, 409);
  }
  return json(
    {
      server: { id: serverId },
      serverToken: token,
      tokenType: "Bearer",
      message: "服务器已认领成功。请妥善保存凭据，关闭后不会再次显示。",
    },
    201
  );
}

async function rotateServerCredential(request, env) {
  const rateWindow = 15 * 60 * 1000;
  if (await rateLimited(request, env, "server-credential-rotate", 10, rateWindow)) {
    return rateLimitResponse(rateWindow);
  }
  const account = await requireAccount(request, env);
  if (!account) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: "INVALID_REQUEST", message: parsed.error }, 400);
  const serverId = String(parsed.value.serverId ?? "").trim();
  if (!UUID_RE.test(serverId)) {
    return json({ error: "INVALID_SERVER_ID", message: "服务器 ID 格式无效。" }, 400);
  }
  const server = await env.DB.prepare(
    "SELECT id FROM servers WHERE id = ? AND owner_id = ? AND status = 'active'"
  )
    .bind(serverId, account.id)
    .first();
  if (!server) return json({ error: "SERVER_NOT_FOUND", message: "未找到你拥有的该服务器。" }, 404);
  const token = randomToken(32);
  const credentialId = crypto.randomUUID();
  const now = Date.now();
  const tokenHash = await sha256Hex(token);
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE server_credentials SET revoked_at = ? WHERE server_id = ? AND revoked_at IS NULL"
    ).bind(now, serverId),
    env.DB.prepare(
      "INSERT INTO server_credentials (id, server_id, token_hash, scopes_json, created_at) VALUES (?, ?, ?, '[\"server:presence\"]', ?)"
    ).bind(credentialId, serverId, tokenHash, now),
  ]);
  return json({
    serverId,
    serverToken: token,
    tokenType: "Bearer",
    message: "旧凭据已全部撤销，请立即保存新凭据。",
  });
}

async function handle(request, env) {
  if (request.method === "OPTIONS") {
    const headers = corsHeaders(request, env);
    return headers["access-control-allow-origin"]
      ? new Response(null, { status: 204, headers })
      : new Response(null, { status: 403 });
  }

  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/health") {
    return withCors(
      json({
        status: "ok",
        service: "popacraft-api",
        apiVersion: 2,
        authMode: "guest_only",
      }),
      request,
      env
    );
  }

  const portal = portalResponse(request);
  if (portal) return portal;

  if (!env.DB) {
    return json({ error: "SERVICE_UNAVAILABLE", message: "数据库未连接。" }, 503);
  }

  let response = await handleIntegrations(request, env, url);
  if (!response) response = await handleCommunity(request, env, url);

  if (!response) {
    const sessionMatch = /^\/v1\/me\/sessions\/([0-9a-f-]{36})$/i.exec(url.pathname);
    const resourcesMatch = /^\/v1\/servers\/([0-9a-f-]{36})\/resources$/i.exec(url.pathname);
    const resourceMatch = /^\/v1\/servers\/([0-9a-f-]{36})\/resources\/([0-9a-f-]{36})$/i.exec(url.pathname);

    if (resourcesMatch && ["GET", "POST"].includes(request.method)) {
      response = await serverResources(request, env, resourcesMatch[1]);
    } else if (resourceMatch && request.method === "DELETE") {
      response = await serverResources(request, env, resourceMatch[1], resourceMatch[2]);
    } else if (sessionMatch && request.method === "DELETE") {
      response = await revokeSessionById(request, env, sessionMatch[1]);
    } else {
      switch (request.method + " " + url.pathname) {
        case "POST /v1/auth/guest":
          response = await guestLogin(request, env);
          break;
        case "POST /v1/auth/register":
        case "POST /v1/auth/login":
          response = disabledAuthMethod();
          break;
        case "POST /v1/auth/logout":
          response = await logout(request, env);
          break;
        case "GET /v1/me": {
          const a = await requireAccount(request, env);
          response = a
            ? json({
                id: a.id,
                username: a.username,
                displayName: a.display_name ?? a.username,
                authMethod: "guest",
                isGuest: true,
                createdAt: a.created_at,
              })
            : json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
          break;
        }
        case "GET /v1/me/profile":
          response = await getProfile(request, env);
          break;
        case "PATCH /v1/me/profile":
          response = await updateProfile(request, env);
          break;
        case "GET /v1/me/sessions":
          response = await listSessions(request, env);
          break;
        case "POST /v1/me/sessions/revoke-others":
          response = await revokeOtherSessions(request, env);
          break;
        case "GET /v1/me/servers":
          response = await listMyServers(request, env);
          break;
        case "POST /v1/servers/claims":
          response = await createServerClaim(request, env);
          break;
        case "POST /v1/servers/claims/complete":
          response = await completeServerClaim(request, env);
          break;
        case "POST /v1/servers/credentials/rotate":
          response = await rotateServerCredential(request, env);
          break;
        case "GET /v1/server/me": {
          const s = await requireServer(request, env);
          response = s
            ? json({ id: s.id, name: s.name, scopes: JSON.parse(s.scopes_json) })
            : json({ error: "UNAUTHORIZED", message: "服务器凭据无效。" }, 401);
          break;
        }
        default:
          response = json({ error: "NOT_FOUND", message: "接口不存在。" }, 404);
      }
    }
  }

  return withCors(response, request, env);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const quotaOrBusy = /quota|limit exceeded|too many rows|database is busy|SQLITE_BUSY/i.test(message);
      console.error(
        JSON.stringify({
          event: "request_failed",
          name: error instanceof Error ? error.name : "UnknownError",
          category: quotaOrBusy ? "capacity" : "internal",
          message: message.slice(0, 200),
        })
      );
      if (quotaOrBusy) {
        return json(
          { error: "SERVICE_BUSY", message: "服务器繁忙，请稍后重试。" },
          503,
          { "retry-after": "60" }
        );
      }
      return json({ error: "INTERNAL_ERROR", message: "服务器内部错误，请稍后重试。" }, 500);
    }
  },
};
