const encoder = new TextEncoder();
const MAX_BODY = 16 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function reply(data, status = 200, headers = {}) {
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

async function readBody(request) {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return { error: "Content-Type 必须为 application/json" };
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) {
    return { error: "请求体过大" };
  }
  const raw = await request.text();
  if (encoder.encode(raw).byteLength > MAX_BODY) return { error: "请求体过大" };
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value)
      ? { value }
      : { error: "JSON 请求体必须是对象" };
  } catch {
    return { error: "JSON 格式错误" };
  }
}

function bearer(request) {
  const m = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get("authorization") ?? "");
  return m?.[1] ?? null;
}

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function getAccount(request, env) {
  const t = bearer(request);
  if (!t) return null;
  return env.DB.prepare(
    "SELECT a.id, a.username, a.display_name, a.bio FROM auth_sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ?"
  )
    .bind(await digest(t), Date.now())
    .first();
}

async function throttle(request, env, key, limit = 30, windowMs = 60000) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const bucket = await digest("community:" + key + ":" + ip);
  const now = Date.now();
  const start = now - windowMs;
  const row = await env.DB.prepare(
    "INSERT INTO api_rate_limits (bucket_key, window_started_at, request_count, updated_at) VALUES (?, ?, 1, ?) " +
      "ON CONFLICT(bucket_key) DO UPDATE SET " +
      "request_count = CASE WHEN api_rate_limits.window_started_at <= ? THEN 1 ELSE api_rate_limits.request_count + 1 END, " +
      "window_started_at = CASE WHEN api_rate_limits.window_started_at <= ? THEN excluded.window_started_at ELSE api_rate_limits.window_started_at END, " +
      "updated_at = excluded.updated_at " +
      "WHERE api_rate_limits.window_started_at <= ? OR api_rate_limits.request_count < ? " +
      "RETURNING request_count"
  )
    .bind(bucket, now, now, start, start, start, limit)
    .first();
  return !row;
}

const limited = () =>
  reply({ error: "RATE_LIMITED", message: "请求过于频繁，请稍后再试。" }, 429, {
    "retry-after": "60",
  });

function pair(a, b) {
  return a < b ? [a, b] : [b, a];
}

function profileShape(row) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name ?? row.username,
    bio: row.bio ?? "",
  };
}

function validHttps(value) {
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

async function getPrivacy(env, id) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO account_privacy (account_id, updated_at) VALUES (?, ?)"
  )
    .bind(id, Date.now())
    .run();
  return env.DB.prepare("SELECT * FROM account_privacy WHERE account_id = ?").bind(id).first();
}

async function isBlocked(env, a, b) {
  return !!(await env.DB.prepare(
    "SELECT 1 AS yes FROM account_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1"
  )
    .bind(a, b, b, a)
    .first());
}

async function isFriend(env, a, b) {
  const [low, high] = pair(a, b);
  return !!(await env.DB.prepare(
    "SELECT 1 AS yes FROM friendships WHERE account_low = ? AND account_high = ?"
  )
    .bind(low, high)
    .first());
}

async function targetAccount(env, value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  return env.DB.prepare(
    "SELECT id, username, display_name, bio FROM accounts WHERE id = ? OR username = ? COLLATE NOCASE"
  )
    .bind(trimmed, trimmed)
    .first();
}

async function isModerator(env, id) {
  return !!(await env.DB.prepare(
    "SELECT 1 AS yes FROM account_roles WHERE account_id = ? AND role IN ('moderator', 'administrator') LIMIT 1"
  )
    .bind(id)
    .first());
}

async function searchPlayers(request, env, me) {
  const u = new URL(request.url);
  const q = (u.searchParams.get("q") ?? "").trim().slice(0, 40);
  if (!q) return reply({ players: [] });
  const pattern = "%" + q + "%";
  const rows = await env.DB.prepare(
    "SELECT a.id, a.username, a.display_name, a.bio FROM accounts a " +
      "LEFT JOIN account_privacy p ON p.account_id = a.id " +
      "WHERE a.id <> ? AND (a.username LIKE ? OR COALESCE(a.display_name, '') LIKE ?) " +
      "AND COALESCE(p.profile_visibility, 'public') <> 'private' " +
      "AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = a.id) OR (b.blocker_id = a.id AND b.blocked_id = ?)) " +
      "ORDER BY a.username COLLATE NOCASE LIMIT 20"
  )
    .bind(me.id, pattern, pattern, me.id, me.id)
    .all();
  return reply({ players: (rows.results ?? []).map(profileShape) });
}

async function listFriends(env, me) {
  const now = Date.now();
  const rows = await env.DB.prepare(
    "SELECT a.id, a.username, a.display_name, a.bio, f.created_at FROM friendships f JOIN accounts a ON a.id = CASE WHEN f.account_low = ? THEN f.account_high ELSE f.account_low END WHERE f.account_low = ? OR f.account_high = ? ORDER BY a.username COLLATE NOCASE LIMIT 200"
  )
    .bind(me.id, me.id, me.id)
    .all();
  const inbox = await env.DB.prepare(
    "SELECT r.id, r.sender_id, a.username, a.display_name, r.created_at, r.expires_at FROM friend_requests r JOIN accounts a ON a.id = r.sender_id WHERE r.recipient_id = ? AND r.status = 'pending' AND r.expires_at > ? ORDER BY r.created_at DESC LIMIT 50"
  )
    .bind(me.id, now)
    .all();
  const outbox = await env.DB.prepare(
    "SELECT r.id, r.recipient_id, a.username, a.display_name, r.created_at, r.expires_at FROM friend_requests r JOIN accounts a ON a.id = r.recipient_id WHERE r.sender_id = ? AND r.status = 'pending' AND r.expires_at > ? ORDER BY r.created_at DESC LIMIT 50"
  )
    .bind(me.id, now)
    .all();
  return reply({
    friends: (rows.results ?? []).map((r) => ({ ...profileShape(r), since: r.created_at })),
    incoming: inbox.results ?? [],
    outgoing: outbox.results ?? [],
  });
}

async function createFriendRequest(request, env, me) {
  if (await throttle(request, env, "friend-request", 20, DAY)) return limited();
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const target = await targetAccount(env, p.value.accountId ?? p.value.username);
  if (!target) return reply({ error: "ACCOUNT_NOT_FOUND", message: "未找到该玩家。" }, 404);
  if (target.id === me.id) return reply({ error: "CANNOT_ADD_SELF", message: "不能添加自己为好友。" }, 400);
  if (await isBlocked(env, me.id, target.id)) {
    return reply({ error: "INTERACTION_BLOCKED", message: "你与该玩家存在拉黑关系。" }, 403);
  }
  if (await isFriend(env, me.id, target.id)) {
    return reply({ status: "already_friends", message: "你们已经是好友了。" });
  }
  const pref = await getPrivacy(env, target.id);
  if (pref.friend_request_policy === "nobody") {
    return reply({ error: "FRIEND_REQUESTS_DISABLED", message: "对方已关闭好友请求。" }, 403);
  }
  const now = Date.now();
  const reverse = await env.DB.prepare(
    "SELECT id FROM friend_requests WHERE sender_id = ? AND recipient_id = ? AND status = 'pending' AND expires_at > ?"
  )
    .bind(target.id, me.id, now)
    .first();
  if (reverse) {
    const [low, high] = pair(me.id, target.id);
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE friend_requests SET status = 'accepted', updated_at = ? WHERE id = ? AND status = 'pending'"
      ).bind(now, reverse.id),
      env.DB.prepare(
        "INSERT OR IGNORE INTO friendships (account_low, account_high, created_at) VALUES (?, ?, ?)"
      ).bind(low, high, now),
    ]);
    return reply({ status: "accepted", message: "对方已向你发送过请求，已自动互加为好友。" });
  }
  await env.DB.prepare(
    "UPDATE friend_requests SET status = 'expired', updated_at = ? WHERE sender_id = ? AND recipient_id = ? AND status = 'pending' AND expires_at <= ?"
  )
    .bind(now, me.id, target.id, now)
    .run();
  const existing = await env.DB.prepare(
    "SELECT id FROM friend_requests WHERE sender_id = ? AND recipient_id = ? AND status = 'pending' AND expires_at > ?"
  )
    .bind(me.id, target.id, now)
    .first();
  if (existing) {
    return reply({ error: "REQUEST_ALREADY_PENDING", message: "已发送过好友请求，请等待对方处理。" }, 409);
  }
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO friend_requests (id, sender_id, recipient_id, status, created_at, updated_at, expires_at) VALUES (?, ?, ?, 'pending', ?, ?, ?)"
  )
    .bind(id, me.id, target.id, now, now, now + 30 * DAY)
    .run();
  return reply(
    { request: { id, recipient: profileShape(target), createdAt: now, expiresAt: now + 30 * DAY } },
    201
  );
}

async function mutateFriendRequest(env, me, id, action) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_REQUEST_ID", message: "请求 ID 无效。" }, 400);
  const row = await env.DB.prepare("SELECT * FROM friend_requests WHERE id = ?").bind(id).first();
  if (!row) return reply({ error: "REQUEST_NOT_FOUND", message: "好友请求不存在。" }, 404);
  const now = Date.now();
  if (action === "accept" || action === "decline") {
    if (row.recipient_id !== me.id) return reply({ error: "FORBIDDEN", message: "无权操作此请求。" }, 403);
    if (row.status !== "pending" || row.expires_at <= now) {
      return reply({ error: "REQUEST_NOT_PENDING", message: "该请求已失效或已处理。" }, 409);
    }
    if (await isBlocked(env, me.id, row.sender_id)) {
      return reply({ error: "INTERACTION_BLOCKED", message: "存在拉黑关系，无法处理。" }, 403);
    }
    if (action === "accept") {
      const [low, high] = pair(row.sender_id, row.recipient_id);
      await env.DB.batch([
        env.DB.prepare(
          "UPDATE friend_requests SET status = 'accepted', updated_at = ? WHERE id = ? AND status = 'pending' AND expires_at > ?"
        ).bind(now, id, now),
        env.DB.prepare(
          "INSERT OR IGNORE INTO friendships (account_low, account_high, created_at) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM friend_requests WHERE id = ? AND status = 'accepted')"
        ).bind(low, high, now, id),
      ]);
      return reply({ status: "accepted" });
    }
    await env.DB.prepare(
      "UPDATE friend_requests SET status = 'declined', updated_at = ? WHERE id = ? AND recipient_id = ? AND status = 'pending'"
    )
      .bind(now, id, me.id)
      .run();
    return reply({ status: "declined" });
  }
  if (action === "cancel") {
    if (row.sender_id !== me.id) return reply({ error: "FORBIDDEN", message: "无权取消此请求。" }, 403);
    const r = await env.DB.prepare(
      "UPDATE friend_requests SET status = 'cancelled', updated_at = ? WHERE id = ? AND sender_id = ? AND status = 'pending'"
    )
      .bind(now, id, me.id)
      .run();
    return r.meta?.changes
      ? reply({ status: "cancelled" })
      : reply({ error: "REQUEST_NOT_PENDING", message: "该请求已失效或已处理。" }, 409);
  }
  return reply({ error: "NOT_FOUND" }, 404);
}

async function blockAccount(request, env, me) {
  if (await throttle(request, env, "block", 30, DAY)) return limited();
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const target = await targetAccount(env, p.value.accountId ?? p.value.username);
  if (!target || target.id === me.id) {
    return reply({ error: "ACCOUNT_NOT_FOUND", message: "未找到要拉黑的玩家。" }, 404);
  }
  const now = Date.now();
  const [low, high] = pair(me.id, target.id);
  await env.DB.batch([
    env.DB.prepare(
      "INSERT OR IGNORE INTO account_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)"
    ).bind(me.id, target.id, now),
    env.DB.prepare("DELETE FROM friendships WHERE account_low = ? AND account_high = ?").bind(
      low,
      high
    ),
    env.DB.prepare(
      "UPDATE friend_requests SET status = 'cancelled', updated_at = ? WHERE status = 'pending' AND ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))"
    ).bind(now, me.id, target.id, target.id, me.id),
  ]);
  return reply({ blocked: profileShape(target) });
}

async function getBlocks(env, me) {
  const rows = await env.DB.prepare(
    "SELECT a.id, a.username, a.display_name, b.created_at FROM account_blocks b JOIN accounts a ON a.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at DESC LIMIT 200"
  )
    .bind(me.id)
    .all();
  return reply({ blocks: rows.results ?? [] });
}

async function unblock(env, me, id) {
  const r = await env.DB.prepare(
    "DELETE FROM account_blocks WHERE blocker_id = ? AND blocked_id = ?"
  )
    .bind(me.id, id)
    .run();
  return r.meta?.changes
    ? reply({ unblocked: true })
    : reply({ error: "BLOCK_NOT_FOUND", message: "该玩家不在黑名单中。" }, 404);
}

async function directConversation(request, env, me) {
  if (await throttle(request, env, "direct-conversation", 30, 60000)) return limited();
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const target = await targetAccount(env, p.value.accountId ?? p.value.username);
  if (!target) return reply({ error: "ACCOUNT_NOT_FOUND", message: "未找到该玩家。" }, 404);
  if (target.id === me.id) return reply({ error: "CANNOT_CHAT_SELF", message: "不能和自己发起私聊。" }, 400);
  if (await isBlocked(env, me.id, target.id)) {
    return reply({ error: "INTERACTION_BLOCKED", message: "存在拉黑关系，无法发起私聊。" }, 403);
  }
  const pref = await getPrivacy(env, target.id);
  const friend = await isFriend(env, me.id, target.id);
  if (pref.message_policy === "nobody" || (pref.message_policy === "friends" && !friend)) {
    return reply({ error: "MESSAGES_NOT_ALLOWED", message: "对方仅允许好友私聊或已关闭私聊。" }, 403);
  }
  const [low, high] = pair(me.id, target.id);
  const now = Date.now();
  const newId = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO direct_conversations (id, account_low, account_high, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(newId, low, high, now, now)
    .run();
  const conv = await env.DB.prepare(
    "SELECT id FROM direct_conversations WHERE account_low = ? AND account_high = ?"
  )
    .bind(low, high)
    .first();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT OR IGNORE INTO conversation_members (conversation_id, account_id, joined_at) VALUES (?, ?, ?)"
    ).bind(conv.id, me.id, now),
    env.DB.prepare(
      "INSERT OR IGNORE INTO conversation_members (conversation_id, account_id, joined_at) VALUES (?, ?, ?)"
    ).bind(conv.id, target.id, now),
  ]);
  return reply({ conversationId: conv.id, other: profileShape(target), createdAt: now }, 201);
}

async function listConversations(env, me) {
  const rows = await env.DB.prepare(
    "SELECT c.id, c.updated_at, other.id AS other_id, other.username AS other_username, other.display_name AS other_display_name, " +
      "(SELECT CASE WHEN m.deleted_at IS NULL THEN m.body ELSE '[已删除]' END FROM direct_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message, " +
      "(SELECT m.created_at FROM direct_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message_at, " +
      "(SELECT COUNT(*) FROM direct_messages m WHERE m.conversation_id = c.id AND m.sender_id <> ? AND m.deleted_at IS NULL AND m.created_at > COALESCE(cm.last_read_at, 0)) AS unread_count " +
      "FROM conversation_members cm " +
      "JOIN direct_conversations c ON c.id = cm.conversation_id " +
      "JOIN accounts other ON other.id = CASE WHEN c.account_low = ? THEN c.account_high ELSE c.account_low END " +
      "WHERE cm.account_id = ? " +
      "AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = other.id) OR (b.blocker_id = other.id AND b.blocked_id = ?)) " +
      "ORDER BY COALESCE(last_message_at, c.updated_at) DESC LIMIT 100"
  )
    .bind(me.id, me.id, me.id, me.id, me.id)
    .all();
  return reply({ conversations: rows.results ?? [] });
}

async function conversationAccess(env, id, accountId) {
  return env.DB.prepare(
    "SELECT c.id, c.account_low, c.account_high, cm.last_read_at FROM direct_conversations c JOIN conversation_members cm ON cm.conversation_id = c.id WHERE c.id = ? AND cm.account_id = ?"
  )
    .bind(id, accountId)
    .first();
}

async function handleMessages(request, env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_CONVERSATION_ID" }, 400);
  const conv = await conversationAccess(env, id, me.id);
  if (!conv) return reply({ error: "CONVERSATION_NOT_FOUND", message: "会话不存在。" }, 404);
  const other = conv.account_low === me.id ? conv.account_high : conv.account_low;
  if (await isBlocked(env, me.id, other)) {
    return reply({ error: "INTERACTION_BLOCKED", message: "存在拉黑关系。" }, 403);
  }
  if (request.method === "GET") {
    const u = new URL(request.url);
    const limit = Math.min(50, Math.max(1, Number.parseInt(u.searchParams.get("limit") ?? "40", 10) || 40));
    const before = Number.parseInt(u.searchParams.get("before") ?? "", 10);
    const rows =
      Number.isFinite(before) && before > 0
        ? await env.DB.prepare(
            "SELECT id, sender_id, body, created_at, edited_at, deleted_at FROM direct_messages WHERE conversation_id = ? AND created_at < ? ORDER BY created_at DESC, id DESC LIMIT ?"
          )
            .bind(id, before, limit)
            .all()
        : await env.DB.prepare(
            "SELECT id, sender_id, body, created_at, edited_at, deleted_at FROM direct_messages WHERE conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT ?"
          )
            .bind(id, limit)
            .all();
    return reply({
      messages: (rows.results ?? [])
        .reverse()
        .map((m) => ({ ...m, body: m.deleted_at ? null : m.body })),
    });
  }
  if (request.method === "POST") {
    if (await throttle(request, env, "direct-message", 60, 60000)) return limited();
    const p = await readBody(request);
    if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
    const text = typeof p.value.body === "string" ? p.value.body.trim() : "";
    if (!text || text.length > 2000) {
      return reply({ error: "INVALID_MESSAGE_BODY", message: "消息需为 1–2000 个字符。" }, 400);
    }
    const pref = await getPrivacy(env, other);
    const friend = await isFriend(env, me.id, other);
    if (pref.message_policy === "nobody" || (pref.message_policy === "friends" && !friend)) {
      return reply({ error: "MESSAGES_NOT_ALLOWED", message: "对方当前不接收你的私聊。" }, 403);
    }
    const nonce = p.value.clientNonce == null ? null : String(p.value.clientNonce);
    if (nonce !== null && !/^[A-Za-z0-9_-]{8,64}$/.test(nonce)) {
      return reply({ error: "INVALID_CLIENT_NONCE" }, 400);
    }
    const now = Date.now();
    const mid = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO direct_messages (id, conversation_id, sender_id, body, created_at, client_nonce) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(mid, id, me.id, text, now, nonce)
      .run();
    const saved = nonce
      ? await env.DB.prepare(
          "SELECT id, conversation_id, sender_id, body, created_at, edited_at, deleted_at FROM direct_messages WHERE conversation_id = ? AND sender_id = ? AND client_nonce = ?"
        )
          .bind(id, me.id, nonce)
          .first()
      : await env.DB.prepare(
          "SELECT id, conversation_id, sender_id, body, created_at, edited_at, deleted_at FROM direct_messages WHERE id = ?"
        )
          .bind(mid)
          .first();
    await env.DB.prepare("UPDATE direct_conversations SET updated_at = ? WHERE id = ?")
      .bind(now, id)
      .run();
    return reply({ message: saved }, saved?.id === mid ? 201 : 200);
  }
  return reply({ error: "METHOD_NOT_ALLOWED" }, 405);
}

async function markRead(env, me, id) {
  const conv = await conversationAccess(env, id, me.id);
  if (!conv) return reply({ error: "CONVERSATION_NOT_FOUND" }, 404);
  await env.DB.prepare(
    "UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND account_id = ?"
  )
    .bind(Date.now(), id, me.id)
    .run();
  return reply({ read: true });
}

async function deleteMessage(env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_MESSAGE_ID" }, 400);
  const now = Date.now();
  const r = await env.DB.prepare(
    "UPDATE direct_messages SET body = '[deleted]', deleted_at = ?, edited_at = ? WHERE id = ? AND sender_id = ? AND deleted_at IS NULL"
  )
    .bind(now, now, id, me.id)
    .run();
  return r.meta?.changes
    ? reply({ deleted: true })
    : reply({ error: "MESSAGE_NOT_FOUND", message: "消息不存在或无权删除。" }, 404);
}

async function reportMessage(request, env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_MESSAGE_ID" }, 400);
  if (await throttle(request, env, "message-report", 10, DAY)) return limited();
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const reason = typeof p.value.reason === "string" ? p.value.reason.trim() : "";
  if (reason.length < 3 || reason.length > 500) {
    return reply({ error: "INVALID_REPORT_REASON", message: "举报原因需为 3–500 个字符。" }, 400);
  }
  const msg = await env.DB.prepare(
    "SELECT m.id, m.sender_id FROM direct_messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id WHERE m.id = ? AND cm.account_id = ?"
  )
    .bind(id, me.id)
    .first();
  if (!msg || msg.sender_id === me.id) {
    return reply({ error: "MESSAGE_NOT_REPORTABLE", message: "无法举报该消息。" }, 404);
  }
  try {
    await env.DB.prepare(
      "INSERT INTO message_reports (id, message_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(crypto.randomUUID(), id, me.id, reason, Date.now())
      .run();
  } catch {
    return reply({ error: "MESSAGE_ALREADY_REPORTED", message: "你已举报过该消息。" }, 409);
  }
  return reply({ reported: true }, 201);
}

async function presenceHeartbeat(request, env, me) {
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const status = ["online", "away", "busy", "offline"].includes(p.value.status)
    ? p.value.status
    : "online";
  const now = Date.now();
  const expires = status === "offline" ? now : now + 90000;
  await env.DB.prepare(
    "INSERT INTO account_presence (account_id, status, last_seen_at, expires_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(account_id) DO UPDATE SET status = excluded.status, last_seen_at = excluded.last_seen_at, expires_at = excluded.expires_at"
  )
    .bind(me.id, status, now, expires)
    .run();
  return reply({ status, expiresAt: expires });
}

async function presenceFor(env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_ACCOUNT_ID" }, 400);
  const target = await env.DB.prepare("SELECT id FROM accounts WHERE id = ?").bind(id).first();
  if (!target) return reply({ error: "ACCOUNT_NOT_FOUND" }, 404);
  if (me.id !== id && (await isBlocked(env, me.id, id))) {
    return reply({ error: "INTERACTION_BLOCKED" }, 403);
  }
  const pref = await getPrivacy(env, id);
  const friend = await isFriend(env, me.id, id);
  const canOnline =
    me.id === id ||
    pref.online_visibility === "everyone" ||
    (pref.online_visibility === "friends" && friend);
  const canLast =
    me.id === id ||
    pref.last_seen_visibility === "everyone" ||
    (pref.last_seen_visibility === "friends" && friend);
  const row = await env.DB.prepare(
    "SELECT status, last_seen_at, expires_at FROM account_presence WHERE account_id = ?"
  )
    .bind(id)
    .first();
  const online = !!(row && row.expires_at > Date.now() && row.status !== "offline");
  return reply({
    status: canOnline && online ? row.status : "offline",
    online: canOnline ? online : false,
    lastSeenAt: canLast ? (row?.last_seen_at ?? null) : null,
  });
}

async function publicProfile(env, me, id) {
  const target = await targetAccount(env, id);
  if (!target) return reply({ error: "ACCOUNT_NOT_FOUND", message: "玩家不存在。" }, 404);
  const pref = await getPrivacy(env, target.id);
  const friend = me ? await isFriend(env, me.id, target.id) : false;
  if (pref.profile_visibility === "private" && (!me || me.id !== target.id)) {
    return reply({ error: "PROFILE_PRIVATE", message: "该玩家资料已设为私密。" }, 404);
  }
  if (pref.profile_visibility === "friends" && (!me || (!friend && me.id !== target.id))) {
    return reply({ error: "PROFILE_PRIVATE", message: "该玩家资料仅好友可见。" }, 404);
  }
  return reply({ profile: profileShape(target) });
}

async function listServers(request, env) {
  const u = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number.parseInt(u.searchParams.get("limit") ?? "20", 10) || 20));
  const offset = Math.max(0, Number.parseInt(u.searchParams.get("offset") ?? "0", 10) || 0);
  const q = (u.searchParams.get("q") ?? "").trim().slice(0, 80);
  const version = (u.searchParams.get("version") ?? "").trim().slice(0, 40);
  const loader = (u.searchParams.get("loader") ?? "").trim().toLowerCase().slice(0, 20);
  const region = (u.searchParams.get("region") ?? "").trim().slice(0, 40);
  const tag = (u.searchParams.get("tag") ?? "").trim().toLowerCase().slice(0, 24);
  const rows = await env.DB.prepare(
    "SELECT id, name, directory_description, server_address, game_version, loader, tags_json, region, cover_url, website_url, qq_group, resources_enabled " +
      "FROM servers WHERE status = 'active' AND directory_enabled = 1 AND listing_state = 'published' " +
      "AND (? = '' OR name LIKE '%' || ? || '%' OR directory_description LIKE '%' || ? || '%') " +
      "AND (? = '' OR game_version = ?) " +
      "AND (? = '' OR loader = ?) " +
      "AND (? = '' OR region = ?) " +
      "AND (? = '' OR instr(tags_json, '\"' || ? || '\"') > 0) " +
      "ORDER BY name COLLATE NOCASE LIMIT ? OFFSET ?"
  )
    .bind(q, q, q, version, version, loader, loader, region, region, tag, tag, limit, offset)
    .all();
  return reply({ servers: rows.results ?? [], limit, offset, filters: { q, version, loader, region, tag } });
}

async function serverDetail(env, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_SERVER_ID" }, 400);
  const s = await env.DB.prepare(
    "SELECT id, name, directory_description, server_address, game_version, loader, tags_json, region, cover_url, website_url, qq_group, resources_enabled " +
      "FROM servers WHERE id = ? AND status = 'active' AND directory_enabled = 1 AND listing_state = 'published'"
  )
    .bind(id)
    .first();
  if (!s) return reply({ error: "SERVER_NOT_FOUND", message: "服务器不存在或未公开。" }, 404);
  const resources = s.resources_enabled
    ? await env.DB.prepare(
        "SELECT id, kind, title, version, description, resource_url, pack_url, contact_qq FROM server_resource_links WHERE server_id = ? ORDER BY created_at DESC LIMIT 100"
      )
        .bind(id)
        .all()
    : { results: [] };
  return reply({ server: s, resources: resources.results ?? [] });
}

async function updateServerSettings(request, env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_SERVER_ID" }, 400);
  const server = await env.DB.prepare(
    "SELECT id, directory_enabled, server_address FROM servers WHERE id = ? AND owner_id = ? AND status = 'active'"
  )
    .bind(id, me.id)
    .first();
  if (!server) return reply({ error: "SERVER_NOT_FOUND", message: "未找到你拥有的该服务器。" }, 404);

  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const v = p.value;

  for (const key of [
    "directoryEnabled",
    "resourcesEnabled",
    "rewardsEnabled",
    "joinBroadcastEnabled",
  ]) {
    if (v[key] !== undefined && typeof v[key] !== "boolean") {
      return reply({ error: "INVALID_SETTING", field: key, message: "开关字段必须为布尔值。" }, 400);
    }
  }

  const cover = v.coverUrl === undefined ? null : validHttps(v.coverUrl);
  const website = v.websiteUrl === undefined ? null : validHttps(v.websiteUrl);
  const qq =
    v.qqGroup === undefined ? null : v.qqGroup === null || v.qqGroup === "" ? null : String(v.qqGroup).trim();
  const desc = v.description === undefined ? null : String(v.description ?? "").trim();
  const address = v.serverAddress === undefined ? null : String(v.serverAddress ?? "").trim();
  const version = v.gameVersion === undefined ? null : String(v.gameVersion ?? "").trim();
  const loader = v.loader === undefined ? null : String(v.loader ?? "").trim().toLowerCase();
  const region = v.region === undefined ? null : String(v.region ?? "").trim();
  const tags = v.tags === undefined ? null : v.tags;

  if (
    cover === undefined ||
    website === undefined ||
    (qq !== null && (qq.length > 100 || /[\u0000-\u001f]/.test(qq))) ||
    (desc !== null && desc.length > 500) ||
    (address !== null && (address.length > 253 || /[\u0000-\u0020]/.test(address))) ||
    (version !== null && version.length > 40) ||
    (region !== null && region.length > 40) ||
    (loader !== null && !["fabric", "forge", "neoforge", "vanilla", "other"].includes(loader)) ||
    (tags !== null &&
      (!Array.isArray(tags) ||
        tags.length > 12 ||
        tags.some((t) => typeof t !== "string" || !t.trim() || t.length > 24)))
  ) {
    return reply({ error: "INVALID_SERVER_DIRECTORY_FIELDS", message: "服务器资料字段格式无效。" }, 400);
  }

  const listing = v.listingState === undefined ? null : String(v.listingState);
  if (listing !== null && !["draft", "published"].includes(listing)) {
    return reply({ error: "INVALID_LISTING_STATE", message: "目录状态仅支持 draft 或 published。" }, 400);
  }

  const effectiveDirectory = v.directoryEnabled ?? !!server.directory_enabled;
  const effectiveAddress = (address === null ? (server.server_address ?? "") : address).trim();

  if (listing === "published" && !effectiveDirectory) {
    return reply({ error: "DIRECTORY_DISABLED", message: "公开发布前请先开启「公开目录」。" }, 400);
  }
  if (listing === "published" && !effectiveAddress) {
    return reply({ error: "SERVER_ADDRESS_REQUIRED", message: "公开发布前请填写服务器地址。" }, 400);
  }

  const now = Date.now();
  await env.DB.prepare(
    "UPDATE servers SET " +
      "directory_enabled = COALESCE(?, directory_enabled), " +
      "resources_enabled = COALESCE(?, resources_enabled), " +
      "rewards_enabled = COALESCE(?, rewards_enabled), " +
      "join_broadcast_enabled = COALESCE(?, join_broadcast_enabled), " +
      "cover_url = CASE WHEN ? = 1 THEN ? ELSE cover_url END, " +
      "website_url = CASE WHEN ? = 1 THEN ? ELSE website_url END, " +
      "qq_group = CASE WHEN ? = 1 THEN ? ELSE qq_group END, " +
      "directory_description = COALESCE(?, directory_description), " +
      "server_address = COALESCE(?, server_address), " +
      "game_version = COALESCE(?, game_version), " +
      "loader = COALESCE(?, loader), " +
      "region = COALESCE(?, region), " +
      "tags_json = COALESCE(?, tags_json), " +
      "listing_state = COALESCE(?, listing_state), " +
      "updated_at = ? " +
      "WHERE id = ?"
  )
    .bind(
      v.directoryEnabled === undefined ? null : v.directoryEnabled ? 1 : 0,
      v.resourcesEnabled === undefined ? null : v.resourcesEnabled ? 1 : 0,
      v.rewardsEnabled === undefined ? null : v.rewardsEnabled ? 1 : 0,
      v.joinBroadcastEnabled === undefined ? null : v.joinBroadcastEnabled ? 1 : 0,
      v.coverUrl === undefined ? 0 : 1,
      cover,
      v.websiteUrl === undefined ? 0 : 1,
      website,
      v.qqGroup === undefined ? 0 : 1,
      qq,
      desc,
      address,
      version,
      loader,
      region,
      tags === null ? null : JSON.stringify(tags.map((t) => t.trim().toLowerCase())),
      listing,
      now,
      id
    )
    .run();

  const updated = await env.DB.prepare(
    "SELECT id, name, directory_enabled, resources_enabled, rewards_enabled, join_broadcast_enabled, cover_url, website_url, qq_group, directory_description, server_address, game_version, loader, tags_json, region, listing_state FROM servers WHERE id = ?"
  )
    .bind(id)
    .first();
  return reply({ settings: updated });
}

async function manageFavorites(env, me, id = null, remove = false) {
  if (id) {
    if (!UUID_RE.test(id)) return reply({ error: "INVALID_SERVER_ID" }, 400);
    if (remove) {
      const r = await env.DB.prepare(
        "DELETE FROM server_favorites WHERE account_id = ? AND server_id = ?"
      )
        .bind(me.id, id)
        .run();
      return reply({ removed: (r.meta?.changes ?? 0) > 0 });
    }
    const server = await env.DB.prepare(
      "SELECT id FROM servers WHERE id = ? AND listing_state = 'published' AND directory_enabled = 1 AND status = 'active'"
    )
      .bind(id)
      .first();
    if (!server) return reply({ error: "SERVER_NOT_FOUND", message: "服务器不存在或未公开。" }, 404);
    await env.DB.prepare(
      "INSERT OR IGNORE INTO server_favorites (account_id, server_id, created_at) VALUES (?, ?, ?)"
    )
      .bind(me.id, id, Date.now())
      .run();
  }
  const rows = await env.DB.prepare(
    "SELECT s.id, s.name, s.cover_url, s.server_address, s.game_version, s.loader, s.region, f.created_at FROM server_favorites f JOIN servers s ON s.id = f.server_id WHERE f.account_id = ? ORDER BY f.created_at DESC LIMIT 100"
  )
    .bind(me.id)
    .all();
  return reply({ favorites: rows.results ?? [] });
}

async function recordRecent(env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_SERVER_ID" }, 400);
  const server = await env.DB.prepare(
    "SELECT id FROM servers WHERE id = ? AND status = 'active' AND listing_state = 'published' AND directory_enabled = 1"
  )
    .bind(id)
    .first();
  if (!server) return reply({ error: "SERVER_NOT_FOUND" }, 404);
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO server_recent_plays (account_id, server_id, last_played_at, play_count) VALUES (?, ?, ?, 1) " +
      "ON CONFLICT(account_id, server_id) DO UPDATE SET last_played_at = excluded.last_played_at, play_count = server_recent_plays.play_count + 1"
  )
    .bind(me.id, id, now)
    .run();
  return reply({ recorded: true });
}

async function recentList(env, me) {
  const rows = await env.DB.prepare(
    "SELECT s.id, s.name, s.cover_url, s.server_address, s.game_version, s.loader, s.region, r.last_played_at, r.play_count FROM server_recent_plays r JOIN servers s ON s.id = r.server_id WHERE r.account_id = ? ORDER BY r.last_played_at DESC LIMIT 100"
  )
    .bind(me.id)
    .all();
  return reply({ recent: rows.results ?? [] });
}

async function reportServer(request, env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_SERVER_ID" }, 400);
  if (await throttle(request, env, "server-report", 5, DAY)) return limited();
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const reason = typeof p.value.reason === "string" ? p.value.reason.trim() : "";
  if (reason.length < 3 || reason.length > 500) {
    return reply({ error: "INVALID_REPORT_REASON", message: "举报原因需为 3–500 个字符。" }, 400);
  }
  const exists = await env.DB.prepare(
    "SELECT id FROM servers WHERE id = ? AND listing_state = 'published' AND directory_enabled = 1"
  )
    .bind(id)
    .first();
  if (!exists) return reply({ error: "SERVER_NOT_FOUND" }, 404);
  try {
    await env.DB.prepare(
      "INSERT INTO server_reports (id, server_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(crypto.randomUUID(), id, me.id, reason, Date.now())
      .run();
  } catch {
    return reply({ error: "SERVER_ALREADY_REPORTED", message: "你已举报过该服务器。" }, 409);
  }
  const count = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM server_reports WHERE server_id = ? AND status IN ('open', 'reviewing')"
  )
    .bind(id)
    .first();
  if ((count?.n ?? 0) >= 3) {
    await env.DB.prepare(
      "UPDATE servers SET listing_state = 'under_review', updated_at = ? WHERE id = ? AND listing_state = 'published'"
    )
      .bind(Date.now(), id)
      .run();
  }
  return reply({ reported: true, listingUnderReview: (count?.n ?? 0) >= 3 }, 201);
}

async function listFeed(request, env, me) {
  const u = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number.parseInt(u.searchParams.get("limit") ?? "30", 10) || 30));
  const before = Number.parseInt(u.searchParams.get("before") ?? "", 10);
  const hasBefore = Number.isFinite(before) && before > 0;
  const sql =
    "SELECT p.id, p.author_id, a.username, a.display_name, p.body, p.visibility, p.created_at, p.edited_at " +
    "FROM social_posts p JOIN accounts a ON a.id = p.author_id " +
    "WHERE p.deleted_at IS NULL " +
    (hasBefore ? "AND p.created_at < ? " : "") +
    "AND (p.author_id = ? OR p.visibility = 'public' OR (p.visibility = 'friends' AND EXISTS (" +
    "SELECT 1 FROM friendships f WHERE (f.account_low = ? AND f.account_high = p.author_id) OR (f.account_high = ? AND f.account_low = p.author_id)" +
    "))) " +
    "AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.author_id) OR (b.blocker_id = p.author_id AND b.blocked_id = ?)) " +
    "ORDER BY p.created_at DESC, p.id DESC LIMIT ?";
  const params = hasBefore
    ? [before, me.id, me.id, me.id, me.id, me.id, limit]
    : [me.id, me.id, me.id, me.id, me.id, limit];
  const rows = await env.DB.prepare(sql).bind(...params).all();
  return reply({ posts: rows.results ?? [] });
}

async function createPost(request, env, me) {
  if (await throttle(request, env, "social-post", 15, 5 * 60000)) return limited();
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const text = typeof p.value.body === "string" ? p.value.body.trim() : "";
  const visibility = p.value.visibility ?? "friends";
  if (!text || text.length > 1000) {
    return reply({ error: "INVALID_POST_BODY", message: "动态内容需为 1–1000 个字符。" }, 400);
  }
  if (!["public", "friends", "private"].includes(visibility)) {
    return reply({ error: "INVALID_POST_VISIBILITY" }, 400);
  }
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO social_posts (id, author_id, body, visibility, created_at) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(id, me.id, text, visibility, now)
    .run();
  return reply({ post: { id, body: text, visibility, createdAt: now } }, 201);
}

async function deletePost(env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_POST_ID" }, 400);
  const now = Date.now();
  const r = await env.DB.prepare(
    "UPDATE social_posts SET body = '[deleted]', deleted_at = ?, edited_at = ? WHERE id = ? AND author_id = ? AND deleted_at IS NULL"
  )
    .bind(now, now, id, me.id)
    .run();
  return r.meta?.changes
    ? reply({ deleted: true })
    : reply({ error: "POST_NOT_FOUND", message: "动态不存在或无权删除。" }, 404);
}

async function reportPost(request, env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_POST_ID" }, 400);
  if (await throttle(request, env, "post-report", 10, DAY)) return limited();
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const reason = typeof p.value.reason === "string" ? p.value.reason.trim() : "";
  if (reason.length < 3 || reason.length > 500) {
    return reply({ error: "INVALID_REPORT_REASON", message: "举报原因需为 3–500 个字符。" }, 400);
  }
  const post = await env.DB.prepare(
    "SELECT id, author_id FROM social_posts WHERE id = ? AND deleted_at IS NULL"
  )
    .bind(id)
    .first();
  if (!post || post.author_id === me.id) {
    return reply({ error: "POST_NOT_REPORTABLE", message: "无法举报该动态。" }, 404);
  }
  if (await isBlocked(env, me.id, post.author_id)) {
    return reply({ error: "INTERACTION_BLOCKED" }, 403);
  }
  try {
    await env.DB.prepare(
      "INSERT INTO post_reports (id, post_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(crypto.randomUUID(), id, me.id, reason, Date.now())
      .run();
  } catch {
    return reply({ error: "POST_ALREADY_REPORTED", message: "你已举报过该动态。" }, 409);
  }
  return reply({ reported: true }, 201);
}

async function createAppeal(request, env, me) {
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const actionId = String(p.value.actionId ?? "");
  const reason = typeof p.value.reason === "string" ? p.value.reason.trim() : "";
  if (!UUID_RE.test(actionId) || reason.length < 3 || reason.length > 1000) {
    return reply({ error: "INVALID_APPEAL", message: "请填写有效的申诉信息。" }, 400);
  }
  const action = await env.DB.prepare("SELECT * FROM moderation_actions WHERE id = ?")
    .bind(actionId)
    .first();
  if (!action) return reply({ error: "ACTION_NOT_FOUND" }, 404);
  let owner = null;
  if (action.subject_type === "server") {
    owner = await env.DB.prepare("SELECT owner_id AS id FROM servers WHERE id = ?")
      .bind(action.subject_id)
      .first();
  } else if (action.subject_type === "post") {
    owner = await env.DB.prepare("SELECT author_id AS id FROM social_posts WHERE id = ?")
      .bind(action.subject_id)
      .first();
  } else if (action.subject_type === "message") {
    owner = await env.DB.prepare("SELECT sender_id AS id FROM direct_messages WHERE id = ?")
      .bind(action.subject_id)
      .first();
  } else if (action.subject_type === "account" && action.subject_id === me.id) {
    owner = { id: me.id };
  }
  if (!owner || owner.id !== me.id) return reply({ error: "APPEAL_NOT_ALLOWED" }, 403);
  try {
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO moderation_appeals (id, action_id, account_id, reason, created_at) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(id, actionId, me.id, reason, Date.now())
      .run();
    return reply({ appealId: id, status: "open" }, 201);
  } catch {
    return reply({ error: "APPEAL_ALREADY_EXISTS" }, 409);
  }
}

async function appealsQueue(env) {
  const rows = await env.DB.prepare(
    "SELECT a.id, a.action_id, a.account_id, a.reason, a.status, a.created_at, m.subject_type, m.subject_id, m.action, m.reason AS moderation_reason FROM moderation_appeals a JOIN moderation_actions m ON m.id = a.action_id WHERE a.status IN ('open', 'reviewing') ORDER BY a.created_at ASC LIMIT 100"
  ).all();
  return reply({ appeals: rows.results ?? [] });
}

async function resolveAppeal(request, env, me, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_APPEAL_ID" }, 400);
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const action = String(p.value.action ?? "");
  const note = typeof p.value.note === "string" ? p.value.note.trim() : "";
  if (!["review", "accept", "reject"].includes(action) || note.length > 500) {
    return reply({ error: "INVALID_APPEAL_RESOLUTION" }, 400);
  }
  const appeal = await env.DB.prepare("SELECT * FROM moderation_appeals WHERE id = ?")
    .bind(id)
    .first();
  if (!appeal) return reply({ error: "APPEAL_NOT_FOUND" }, 404);
  const now = Date.now();
  const status = action === "review" ? "reviewing" : action === "accept" ? "accepted" : "rejected";
  await env.DB.prepare(
    "UPDATE moderation_appeals SET status = ?, resolved_at = ?, resolved_by = ?, resolution_note = ? WHERE id = ?"
  )
    .bind(status, action === "review" ? null : now, action === "review" ? null : me.id, note, id)
    .run();
  if (action !== "review") {
    await env.DB.prepare(
      "INSERT INTO moderation_actions (id, moderator_id, subject_type, subject_id, action, reason, created_at) SELECT ?, ?, subject_type, subject_id, ?, ?, ? FROM moderation_actions WHERE id = ?"
    )
      .bind(crypto.randomUUID(), me.id, "appeal_" + action, note || "Appeal " + action, now, appeal.action_id)
      .run();
  }
  if (action === "accept") {
    const original = await env.DB.prepare(
      "SELECT subject_type, subject_id, action FROM moderation_actions WHERE id = ?"
    )
      .bind(appeal.action_id)
      .first();
    if (original?.subject_type === "server" && original.action === "suspend") {
      await env.DB.prepare(
        "UPDATE servers SET listing_state = 'published', updated_at = ? WHERE id = ? AND directory_enabled = 1"
      )
        .bind(now, original.subject_id)
        .run();
    }
  }
  return reply({ status });
}

async function moderationQueue(env, type) {
  if (type === "servers") {
    const rows = await env.DB.prepare(
      "SELECT r.id, r.server_id, r.reporter_id, r.reason, r.status, r.created_at, s.name, s.listing_state FROM server_reports r JOIN servers s ON s.id = r.server_id WHERE r.status IN ('open', 'reviewing') ORDER BY r.created_at ASC LIMIT 100"
    ).all();
    return reply({ reports: rows.results ?? [] });
  }
  if (type === "posts") {
    const rows = await env.DB.prepare(
      "SELECT r.id, r.post_id, r.reporter_id, r.reason, r.status, r.created_at, p.author_id, p.body, p.visibility FROM post_reports r JOIN social_posts p ON p.id = r.post_id WHERE r.status IN ('open', 'reviewing') ORDER BY r.created_at ASC LIMIT 100"
    ).all();
    return reply({ reports: rows.results ?? [] });
  }
  const rows = await env.DB.prepare(
    "SELECT r.id, r.message_id, r.reporter_id, r.reason, r.status, r.created_at, m.conversation_id, m.sender_id, m.body FROM message_reports r JOIN direct_messages m ON m.id = r.message_id WHERE r.status IN ('open', 'reviewing') ORDER BY r.created_at ASC LIMIT 100"
  ).all();
  return reply({ reports: rows.results ?? [] });
}

async function moderate(request, env, me, type, id) {
  if (!UUID_RE.test(id)) return reply({ error: "INVALID_REPORT_ID" }, 400);
  const p = await readBody(request);
  if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
  const action = String(p.value.action ?? "");
  const reason = typeof p.value.reason === "string" ? p.value.reason.trim() : "";
  if (reason.length < 3 || reason.length > 500) {
    return reply({ error: "INVALID_MODERATION_REASON" }, 400);
  }
  const now = Date.now();
  if (type === "post") {
    const report = await env.DB.prepare("SELECT id, post_id FROM post_reports WHERE id = ?")
      .bind(id)
      .first();
    if (!report) return reply({ error: "REPORT_NOT_FOUND" }, 404);
    if (!["review", "delete", "dismiss"].includes(action)) return reply({ error: "INVALID_ACTION" }, 400);
    const statements = [
      env.DB.prepare("UPDATE post_reports SET status = ?, resolved_at = ? WHERE id = ?").bind(
        action === "dismiss" ? "dismissed" : action === "review" ? "reviewing" : "actioned",
        action === "review" ? null : now,
        id
      ),
      env.DB.prepare(
        "INSERT INTO moderation_actions (id, moderator_id, subject_type, subject_id, action, reason, created_at) VALUES (?, ?, 'post', ?, ?, ?, ?)"
      ).bind(crypto.randomUUID(), me.id, report.post_id, action, reason, now),
    ];
    if (action === "delete") {
      statements.push(
        env.DB.prepare(
          "UPDATE social_posts SET body = '[deleted]', deleted_at = ?, edited_at = ? WHERE id = ? AND deleted_at IS NULL"
        ).bind(now, now, report.post_id)
      );
    }
    await env.DB.batch(statements);
    return reply({ moderated: true });
  }
  if (type === "server") {
    const report = await env.DB.prepare("SELECT id, server_id FROM server_reports WHERE id = ?")
      .bind(id)
      .first();
    if (!report) return reply({ error: "REPORT_NOT_FOUND" }, 404);
    if (!["review", "suspend", "restore", "dismiss"].includes(action)) {
      return reply({ error: "INVALID_ACTION" }, 400);
    }
    const state = action === "suspend" ? "suspended" : action === "restore" ? "published" : null;
    const statements = [
      env.DB.prepare("UPDATE server_reports SET status = ?, resolved_at = ? WHERE id = ?").bind(
        action === "dismiss" ? "dismissed" : action === "review" ? "reviewing" : "actioned",
        action === "review" ? null : now,
        id
      ),
      env.DB.prepare(
        "INSERT INTO moderation_actions (id, moderator_id, subject_type, subject_id, action, reason, created_at) VALUES (?, ?, 'server', ?, ?, ?, ?)"
      ).bind(crypto.randomUUID(), me.id, report.server_id, action, reason, now),
    ];
    if (state) {
      statements.push(
        env.DB.prepare(
          "UPDATE servers SET listing_state = ?, updated_at = ? WHERE id = ? AND directory_enabled = 1"
        ).bind(state, now, report.server_id)
      );
    }
    await env.DB.batch(statements);
    return reply({ moderated: true });
  }
  const report = await env.DB.prepare("SELECT id, message_id FROM message_reports WHERE id = ?")
    .bind(id)
    .first();
  if (!report) return reply({ error: "REPORT_NOT_FOUND" }, 404);
  if (!["review", "delete", "dismiss"].includes(action)) return reply({ error: "INVALID_ACTION" }, 400);
  const statements = [
    env.DB.prepare("UPDATE message_reports SET status = ?, resolved_at = ? WHERE id = ?").bind(
      action === "dismiss" ? "dismissed" : action === "review" ? "reviewing" : "actioned",
      action === "review" ? null : now,
      id
    ),
    env.DB.prepare(
      "INSERT INTO moderation_actions (id, moderator_id, subject_type, subject_id, action, reason, created_at) VALUES (?, ?, 'message', ?, ?, ?, ?)"
    ).bind(crypto.randomUUID(), me.id, report.message_id, action, reason, now),
  ];
  if (action === "delete") {
    statements.push(
      env.DB.prepare(
        "UPDATE direct_messages SET body = '[deleted]', deleted_at = ?, edited_at = ? WHERE id = ? AND deleted_at IS NULL"
      ).bind(now, now, report.message_id)
    );
  }
  await env.DB.batch(statements);
  return reply({ moderated: true });
}

export async function handleCommunity(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (method === "GET" && (path === "/" || path === "/portal")) return null;
  if (method === "GET" && path === "/v1/servers") return listServers(request, env);

  const detail = /^\/v1\/servers\/([0-9a-f-]{36})$/i.exec(path);
  if (method === "GET" && detail) return serverDetail(env, detail[1]);

  const isAuthRoute =
    path === "/v1/players" ||
    path === "/v1/me/privacy" ||
    path.startsWith("/v1/me/server-favorites") ||
    path.startsWith("/v1/me/recent-servers") ||
    path.startsWith("/v1/friends") ||
    path.startsWith("/v1/blocks") ||
    path.startsWith("/v1/conversations") ||
    path.startsWith("/v1/messages") ||
    path.startsWith("/v1/feed") ||
    path.startsWith("/v1/posts") ||
    path.startsWith("/v1/presence") ||
    path.startsWith("/v1/moderation") ||
    path.startsWith("/v1/moderation-appeals") ||
    (path.startsWith("/v1/servers/") &&
      ((path.endsWith("/settings") && (method === "GET" || method === "PATCH")) ||
        (path.endsWith("/report") && method === "POST")));

  const me = bearer(request) ? await getAccount(request, env) : null;
  if (isAuthRoute && !me) {
    return reply({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
  }

  if (method === "GET" && path === "/v1/players") return searchPlayers(request, env, me);

  if (method === "GET" && path === "/v1/me/privacy") {
    return reply({ privacy: await getPrivacy(env, me.id) });
  }
  if (method === "PATCH" && path === "/v1/me/privacy") {
    const p = await readBody(request);
    if (p.error) return reply({ error: "INVALID_REQUEST", message: p.error }, 400);
    const allowed = {
      profile_visibility: ["public", "friends", "private"],
      online_visibility: ["everyone", "friends", "nobody"],
      last_seen_visibility: ["everyone", "friends", "nobody"],
      friend_request_policy: ["everyone", "nobody"],
      message_policy: ["everyone", "friends", "nobody"],
    };
    const fields = [];
    for (const [key, values] of Object.entries(allowed)) {
      if (p.value[key] !== undefined) {
        if (!values.includes(p.value[key])) {
          return reply({ error: "INVALID_PRIVACY_VALUE", field: key }, 400);
        }
        fields.push(key);
      }
    }
    if (!fields.length) return reply({ error: "NO_PRIVACY_FIELDS" }, 400);
    await getPrivacy(env, me.id);
    const sets = fields.map((k) => k + " = ?").join(", ");
    await env.DB.prepare(
      "UPDATE account_privacy SET " + sets + ", updated_at = ? WHERE account_id = ?"
    )
      .bind(...fields.map((k) => p.value[k]), Date.now(), me.id)
      .run();
    return reply({ privacy: await getPrivacy(env, me.id) });
  }

  if (method === "GET" && path === "/v1/feed") return listFeed(request, env, me);
  if (method === "POST" && path === "/v1/posts") return createPost(request, env, me);
  const postReport = /^\/v1\/posts\/([0-9a-f-]{36})\/reports$/i.exec(path);
  if (method === "POST" && postReport) return reportPost(request, env, me, postReport[1]);
  const postDelete = /^\/v1\/posts\/([0-9a-f-]{36})$/i.exec(path);
  if (method === "DELETE" && postDelete) return deletePost(env, me, postDelete[1]);

  if (method === "GET" && path === "/v1/friends") return listFriends(env, me);
  if (method === "POST" && path === "/v1/friends/requests") {
    return createFriendRequest(request, env, me);
  }
  const reqMatch = /^\/v1\/friends\/requests\/([0-9a-f-]{36})\/(accept|decline|cancel)$/i.exec(path);
  if (method === "POST" && reqMatch) return mutateFriendRequest(env, me, reqMatch[1], reqMatch[2]);
  const friendMatch = /^\/v1\/friends\/([0-9a-f-]{36})$/i.exec(path);
  if (method === "DELETE" && friendMatch) {
    const [low, high] = pair(me.id, friendMatch[1]);
    await env.DB.prepare("DELETE FROM friendships WHERE account_low = ? AND account_high = ?")
      .bind(low, high)
      .run();
    return reply({ removed: true });
  }

  if (method === "GET" && path === "/v1/blocks") return getBlocks(env, me);
  if (method === "POST" && path === "/v1/blocks") return blockAccount(request, env, me);
  const blockMatch = /^\/v1\/blocks\/([0-9a-f-]{36})$/i.exec(path);
  if (method === "DELETE" && blockMatch) return unblock(env, me, blockMatch[1]);

  if (method === "POST" && path === "/v1/conversations/direct") {
    return directConversation(request, env, me);
  }
  if (method === "GET" && path === "/v1/conversations") return listConversations(env, me);
  const convoMatch = /^\/v1\/conversations\/([0-9a-f-]{36})\/(messages|read)$/i.exec(path);
  if (convoMatch && convoMatch[2] === "messages" && ["GET", "POST"].includes(method)) {
    return handleMessages(request, env, me, convoMatch[1]);
  }
  if (convoMatch && convoMatch[2] === "read" && method === "POST") {
    return markRead(env, me, convoMatch[1]);
  }
  const msgReport = /^\/v1\/messages\/([0-9a-f-]{36})\/reports$/i.exec(path);
  if (method === "POST" && msgReport) return reportMessage(request, env, me, msgReport[1]);
  const msgDelete = /^\/v1\/messages\/([0-9a-f-]{36})$/i.exec(path);
  if (method === "DELETE" && msgDelete) return deleteMessage(env, me, msgDelete[1]);

  if (method === "POST" && path === "/v1/presence/heartbeat") {
    return presenceHeartbeat(request, env, me);
  }
  const presenceMatch = /^\/v1\/presence\/([0-9a-f-]{36})$/i.exec(path);
  if (method === "GET" && presenceMatch) return presenceFor(env, me, presenceMatch[1]);

  const profileMatch = /^\/v1\/profiles\/([0-9a-f-]{36}|[A-Za-z0-9_]{3,16})$/i.exec(path);
  if (method === "GET" && profileMatch) return publicProfile(env, me, profileMatch[1]);

  const settingsMatch = /^\/v1\/servers\/([0-9a-f-]{36})\/settings$/i.exec(path);
  if (method === "GET" && settingsMatch) {
    const row = await env.DB.prepare(
      "SELECT id, name, directory_enabled, resources_enabled, rewards_enabled, join_broadcast_enabled, cover_url, website_url, qq_group, directory_description, server_address, game_version, loader, tags_json, region, listing_state FROM servers WHERE id = ? AND owner_id = ?"
    )
      .bind(settingsMatch[1], me.id)
      .first();
    return row
      ? reply({ settings: row })
      : reply({ error: "SERVER_NOT_FOUND", message: "未找到你拥有的该服务器。" }, 404);
  }
  if (method === "PATCH" && settingsMatch) {
    return updateServerSettings(request, env, me, settingsMatch[1]);
  }

  if (method === "GET" && path === "/v1/me/server-favorites") return manageFavorites(env, me);
  if (method === "GET" && path === "/v1/me/recent-servers") return recentList(env, me);
  const favMatch = /^\/v1\/me\/server-favorites\/([0-9a-f-]{36})$/i.exec(path);
  if (favMatch && method === "POST") return manageFavorites(env, me, favMatch[1]);
  if (favMatch && method === "DELETE") return manageFavorites(env, me, favMatch[1], true);
  const recentMatch = /^\/v1\/me\/recent-servers\/([0-9a-f-]{36})$/i.exec(path);
  if (method === "POST" && recentMatch) return recordRecent(env, me, recentMatch[1]);
  const serverReport = /^\/v1\/servers\/([0-9a-f-]{36})\/report$/i.exec(path);
  if (method === "POST" && serverReport) return reportServer(request, env, me, serverReport[1]);

  if (method === "POST" && path === "/v1/moderation-appeals") return createAppeal(request, env, me);
  if (path === "/v1/moderation/appeals" && method === "GET") {
    return (await isModerator(env, me.id)) ? appealsQueue(env) : reply({ error: "FORBIDDEN" }, 403);
  }
  const appealRoute = /^\/v1\/moderation\/appeals\/([0-9a-f-]{36})$/i.exec(path);
  if (method === "PATCH" && appealRoute) {
    return (await isModerator(env, me.id))
      ? resolveAppeal(request, env, me, appealRoute[1])
      : reply({ error: "FORBIDDEN" }, 403);
  }
  if (path === "/v1/moderation/server-reports" && method === "GET") {
    return (await isModerator(env, me.id))
      ? moderationQueue(env, "servers")
      : reply({ error: "FORBIDDEN" }, 403);
  }
  if (path === "/v1/moderation/message-reports" && method === "GET") {
    return (await isModerator(env, me.id))
      ? moderationQueue(env, "messages")
      : reply({ error: "FORBIDDEN" }, 403);
  }
  const serverModeration = /^\/v1\/moderation\/server-reports\/([0-9a-f-]{36})$/i.exec(path);
  if (serverModeration && method === "PATCH") {
    return (await isModerator(env, me.id))
      ? moderate(request, env, me, "server", serverModeration[1])
      : reply({ error: "FORBIDDEN" }, 403);
  }
  const messageModeration = /^\/v1\/moderation\/message-reports\/([0-9a-f-]{36})$/i.exec(path);
  if (messageModeration && method === "PATCH") {
    return (await isModerator(env, me.id))
      ? moderate(request, env, me, "message", messageModeration[1])
      : reply({ error: "FORBIDDEN" }, 403);
  }
  if (path === "/v1/moderation/post-reports" && method === "GET") {
    return (await isModerator(env, me.id))
      ? moderationQueue(env, "posts")
      : reply({ error: "FORBIDDEN" }, 403);
  }
  const postModeration = /^\/v1\/moderation\/post-reports\/([0-9a-f-]{36})$/i.exec(path);
  if (postModeration && method === "PATCH") {
    return (await isModerator(env, me.id))
      ? moderate(request, env, me, "post", postModeration[1])
      : reply({ error: "FORBIDDEN" }, 403);
  }

  return null;
}
