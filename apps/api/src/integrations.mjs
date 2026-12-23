// Disabled legacy integrations (email verification & Microsoft Entra / Minecraft OAuth).
// Popacraft now operates strictly in guest-only authentication mode.

const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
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

function disabledAuth(message) {
  return json(
    {
      error: "AUTH_METHOD_DISABLED",
      message: message ?? "已彻底关闭其他登录方式，当前仅支持游客登录。",
    },
    410
  );
}

function bearer(request) {
  const match = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(
    request.headers.get("authorization") ?? ""
  );
  return match?.[1] ?? null;
}

async function sha256Hex(value) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function handleIntegrations(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (
    path === "/v1/auth/minecraft/start" ||
    path === "/v1/auth/minecraft/complete" ||
    path === "/v1/auth/microsoft/start" ||
    path === "/v1/auth/microsoft/callback"
  ) {
    return disabledAuth("Microsoft Entra / Minecraft 正版登录已关闭，请使用游客登录。");
  }

  if (path === "/v1/auth/verify-email" || path === "/v1/auth/email/send") {
    return disabledAuth("邮箱登录与验证已关闭，请使用游客登录。");
  }

  if (path === "/v1/me/identities" && method === "GET") {
    const token = bearer(request);
    if (!token) return json({ error: "UNAUTHORIZED", message: "请先以游客身份登录。" }, 401);
    const session = await env.DB.prepare(
      "SELECT a.id FROM auth_sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ?"
    )
      .bind(await sha256Hex(token), Date.now())
      .first();
    if (!session) return json({ error: "UNAUTHORIZED", message: "登录状态已过期，请重新进入。" }, 401);
    return json({ identities: [], authMethod: "guest" });
  }

  return null;
}
