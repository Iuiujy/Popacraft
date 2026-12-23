const page = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Popacraft · Sipa</title>
<style>
:root{
  --bg:#f4f6f9;--surface:#ffffff;--surface-2:#f8fafc;--text:#0f172a;--muted:#64748b;
  --border:#e2e8f0;--accent:#2563eb;--accent-hover:#1d4ed8;--accent-soft:#eff6ff;
  --danger:#dc2626;--danger-soft:#fef2f2;--ok:#16a34a;--ok-soft:#f0fdf4;
  --radius:14px;--shadow:0 1px 3px rgba(15,23,42,.06),0 8px 24px rgba(15,23,42,.04);
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;
}
@media(prefers-color-scheme:dark){
  :root{
    --bg:#0b0f19;--surface:#111827;--surface-2:#172033;--text:#f1f5f9;--muted:#94a3b8;
    --border:#263248;--accent:#3b82f6;--accent-hover:#2563eb;--accent-soft:#172554;
    --danger:#ef4444;--danger-soft:#450a0a;--ok:#22c55e;--ok-soft:#052e16;
    --shadow:0 2px 12px rgba(0,0,0,.35);
  }
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);line-height:1.5;min-height:100vh}
header{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--surface) 88%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--border);padding:12px max(16px,calc((100vw - 1100px)/2));display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{display:flex;align-items:center;gap:10px;font-weight:750;font-size:17px;letter-spacing:-.2px}
.brand-mark{width:28px;height:28px;border-radius:8px;background:linear-gradient(135deg,#2563eb,#06b6d4);display:grid;place-items:center;color:#fff;font-size:14px;font-weight:800}
.muted{color:var(--muted);font-size:13px}
.wrap{max-width:1100px;margin:20px auto;padding:0 16px 40px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.grid-2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media(max-width:760px){.grid-2{grid-template-columns:1fr}}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px;box-shadow:var(--shadow)}
.card h2{margin:0 0 14px;font-size:16px;font-weight:700;display:flex;align-items:center;justify-content:space-between;gap:8px}
.auth-box{max-width:440px;margin:10vh auto 0;padding:32px;text-align:center}
.auth-box h1{font-size:28px;margin:12px 0 6px;letter-spacing:-.4px}
.auth-icon{width:56px;height:56px;margin:0 auto;border-radius:16px;background:linear-gradient(135deg,#2563eb,#06b6d4);display:grid;place-items:center;color:#fff;font-size:26px;font-weight:800;box-shadow:0 8px 20px rgba(37,99,235,.28)}
.field{display:grid;gap:6px;margin:12px 0;text-align:left}
label{font-size:13px;font-weight:600;color:var(--text)}
input,textarea,select{width:100%;font:inherit;font-size:14px;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--surface-2);color:var(--text);outline:none;transition:border-color .15s,box-shadow .15s}
input:focus,textarea:focus,select:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
textarea{min-height:80px;resize:vertical}
button{font:inherit;font-size:14px;font-weight:600;padding:9px 15px;border-radius:10px;border:0;cursor:pointer;background:var(--accent);color:#fff;transition:background .15s,opacity .15s,transform .05s;display:inline-flex;align-items:center;justify-content:center;gap:6px}
button:hover:not(:disabled){background:var(--accent-hover)}
button:active:not(:disabled){transform:translateY(1px)}
button:disabled{opacity:.55;cursor:not-allowed}
button.secondary{background:transparent;color:var(--text);border:1px solid var(--border)}
button.secondary:hover:not(:disabled){background:var(--surface-2)}
button.danger{background:var(--danger);color:#fff}
button.danger-outline{background:transparent;color:var(--danger);border:1px solid color-mix(in srgb,var(--danger) 40%,transparent)}
button.danger-outline:hover:not(:disabled){background:var(--danger-soft)}
button.sm{padding:6px 10px;font-size:12px;border-radius:8px}
button.block{width:100%;padding:12px}
.actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.row-start{display:flex;align-items:center;gap:10px}
.avatar{width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#2563eb,#06b6d4);color:#fff;display:grid;place-items:center;font-weight:700;font-size:15px;flex-shrink:0}
.avatar.sm{width:32px;height:32px;border-radius:9px;font-size:13px}
.pill{font-size:12px;padding:3px 9px;border-radius:999px;background:var(--surface-2);border:1px solid var(--border);color:var(--muted);white-space:nowrap}
.pill.accent{background:var(--accent-soft);border-color:color-mix(in srgb,var(--accent) 30%,transparent);color:var(--accent)}
.pill.ok{background:var(--ok-soft);border-color:color-mix(in srgb,var(--ok) 30%,transparent);color:var(--ok)}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin:16px 0 18px;padding:4px;background:var(--surface);border:1px solid var(--border);border-radius:12px;width:fit-content;max-width:100%}
.tabs button{background:transparent;color:var(--muted);padding:7px 14px;border-radius:8px;font-size:13px}
.tabs button:hover{color:var(--text);background:var(--surface-2)}
.tabs button.active{background:var(--accent);color:#fff}
.item{padding:12px 0;border-bottom:1px solid var(--border)}
.item:last-child{border-bottom:0;padding-bottom:0}
.item:first-child{padding-top:0}
.empty{color:var(--muted);font-size:13px;padding:18px 0;text-align:center}
.hidden{display:none!important}
.cover{width:100%;aspect-ratio:16/7;object-fit:cover;border-radius:10px;background:var(--surface-2);margin-bottom:10px}
.msg-list{min-height:220px;max-height:380px;overflow-y:auto;padding:8px 2px;display:flex;flex-direction:column;gap:8px}
.msg{padding:9px 12px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);max-width:82%;align-self:flex-start;overflow-wrap:anywhere;font-size:14px}
.msg.mine{align-self:flex-end;background:var(--accent);color:#fff;border-color:transparent}
.msg-meta{font-size:11px;opacity:.7;margin-top:4px;display:flex;align-items:center;justify-content:space-between;gap:8px}
.check-row{display:flex;align-items:center;gap:8px;font-weight:500;font-size:14px;cursor:pointer}
.check-row input{width:auto;margin:0}
.toast{position:fixed;right:20px;bottom:20px;z-index:100;background:var(--text);color:var(--surface);padding:11px 16px;border-radius:12px;font-size:13px;font-weight:500;box-shadow:0 10px 30px rgba(0,0,0,.22);max-width:340px;opacity:0;transform:translateY(10px);transition:all .2s;pointer-events:none}
.toast.show{opacity:1;transform:translateY(0)}
.toast.error{background:var(--danger);color:#fff}
.toast.ok{background:var(--ok);color:#fff}
.modal-backdrop{position:fixed;inset:0;z-index:50;background:rgba(15,23,42,.45);display:grid;place-items:center;padding:16px}
.modal{background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:22px;width:100%;max-width:420px;box-shadow:0 20px 50px rgba(0,0,0,.25)}
.modal h3{margin:0 0 10px;font-size:17px}
a{color:var(--accent);text-decoration:none;overflow-wrap:anywhere}
a:hover{text-decoration:underline}
.code-box{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:10px 12px;word-break:break-all;margin:8px 0}
footer{text-align:center;padding:24px 0 8px;color:var(--muted);font-size:12px}
</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="brand-mark">P</div>
    <span>Popacraft <span class="muted" style="font-weight:500">/ Sipa</span></span>
  </div>
  <div class="row-start">
    <span id="headerBadge" class="pill accent">仅支持游客登录</span>
    <button id="logoutBtn" class="secondary sm hidden">退出</button>
  </div>
</header>

<main class="wrap">
  <section id="authView" class="card auth-box">
    <div class="auth-icon">P</div>
    <h1>欢迎来到 Popacraft</h1>
    <p class="muted" style="margin:0 0 20px">已关闭邮箱与 Microsoft Entra 登录，现在一键即可作为游客进入社区。</p>
    <div class="field">
      <label for="guestNickname">游客昵称（可选，留空自动生成）</label>
      <input id="guestNickname" maxlength="32" placeholder="例如：Steve、方块旅人" autocomplete="off">
    </div>
    <button id="guestEnterBtn" class="block" style="margin-top:12px">一键游客进入</button>
    <p class="muted" style="margin:14px 0 0;font-size:12px">会话会自动保存在当前浏览器中，刷新页面不会掉线。清除浏览器数据或点击退出会结束当前会话。</p>
  </section>

  <section id="appView" class="hidden">
    <div class="row" style="flex-wrap:wrap;margin-bottom:4px">
      <div class="row-start">
        <div id="heroAvatar" class="avatar">G</div>
        <div>
          <div style="font-size:20px;font-weight:750" id="welcomeText">你好</div>
          <div class="muted" id="subIdentity">游客模式</div>
        </div>
      </div>
      <div class="actions">
        <span class="pill ok" id="presencePill">在线</span>
        <button id="refreshAllBtn" class="secondary sm">刷新数据</button>
      </div>
    </div>

    <nav class="tabs" role="tablist">
      <button class="active" data-tab="home">概览</button>
      <button data-tab="feed">动态</button>
      <button data-tab="friends">好友</button>
      <button data-tab="chat">私聊</button>
      <button data-tab="servers">服务器</button>
      <button data-tab="privacy">隐私</button>
    </nav>

    <div id="tab-home" class="grid">
      <section class="card">
        <h2>玩家资料 <span class="pill accent">游客身份</span></h2>
        <div class="field">
          <label>账号 ID</label>
          <div class="row">
            <input id="accountIdReadonly" readonly style="font-family:ui-monospace,monospace;font-size:12px">
            <button id="copyIdBtn" class="secondary sm">复制</button>
          </div>
        </div>
        <div class="field">
          <label for="displayNameInput">显示名称（1–32 字符）</label>
          <input id="displayNameInput" maxlength="32">
        </div>
        <div class="field">
          <label for="bioInput">个人简介（最多 240 字）</label>
          <textarea id="bioInput" maxlength="240" placeholder="写点什么介绍自己…"></textarea>
        </div>
        <button id="saveProfileBtn">保存资料</button>
      </section>
      <section class="card">
        <h2>会话管理</h2>
        <p class="muted" style="margin-top:0">当前仅开启游客登录模式，邮箱与 Microsoft Entra 登录已彻底关闭。</p>
        <div id="sessionList"><div class="empty">载入中…</div></div>
        <div class="actions" style="margin-top:12px">
          <button id="revokeOthersBtn" class="secondary sm">撤销其他会话</button>
        </div>
      </section>
    </div>

    <div id="tab-feed" class="grid hidden">
      <section class="card">
        <h2>发布动态</h2>
        <div class="field">
          <label for="postBodyInput">内容（1–1000 字）</label>
          <textarea id="postBodyInput" maxlength="1000" placeholder="分享你的建筑、探险或服务器日常…"></textarea>
        </div>
        <div class="row">
          <select id="postVisibilitySelect" style="width:auto">
            <option value="public">公开</option>
            <option value="friends" selected>仅好友</option>
            <option value="private">仅自己</option>
          </select>
          <span class="muted" id="postCharCount">0 / 1000</span>
          <button id="publishPostBtn">发布动态</button>
        </div>
      </section>
      <section class="card">
        <h2>动态时间线 <button id="refreshFeedBtn" class="secondary sm">刷新</button></h2>
        <div id="feedList"><div class="empty">载入中…</div></div>
      </section>
    </div>

    <div id="tab-friends" class="grid hidden">
      <section class="card">
        <h2>搜索并添加好友</h2>
        <div class="row">
          <input id="playerSearchInput" placeholder="输入用户名、昵称或账号 ID">
          <button id="playerSearchBtn" class="secondary">搜索</button>
        </div>
        <div id="playerSearchResults" style="margin-top:10px"></div>
        <h2 style="margin-top:22px">好友列表</h2>
        <div id="friendList"><div class="empty">载入中…</div></div>
      </section>
      <section class="card">
        <h2>收到的请求</h2>
        <div id="incomingList"><div class="empty">暂无</div></div>
        <h2 style="margin-top:22px">已发送请求</h2>
        <div id="outgoingList"><div class="empty">暂无</div></div>
        <h2 style="margin-top:22px">黑名单</h2>
        <div id="blockList"><div class="empty">暂无</div></div>
      </section>
    </div>

    <div id="tab-chat" class="grid-2 hidden">
      <section class="card">
        <h2>私聊会话 <button id="refreshChatsBtn" class="secondary sm">刷新</button></h2>
        <div class="row" style="margin-bottom:12px">
          <input id="newChatTarget" placeholder="输入用户名或账号 ID 发起私聊">
          <button id="newChatBtn" class="secondary sm">发起</button>
        </div>
        <div id="conversationList"><div class="empty">暂无会话</div></div>
      </section>
      <section class="card">
        <h2><span id="chatTitle">选择一个会话</span><button id="refreshMsgsBtn" class="secondary sm hidden">刷新</button></h2>
        <div id="messagesBox" class="msg-list"><div class="empty">在左侧选择会话或发起新私聊</div></div>
        <div class="field" style="margin-bottom:8px">
          <textarea id="messageInput" maxlength="2000" placeholder="输入消息…（Enter 发送，Shift+Enter 换行）" style="min-height:64px"></textarea>
        </div>
        <div class="row">
          <span class="muted" id="chatHint">支持离线消息，保存在 D1</span>
          <button id="sendMessageBtn">发送</button>
        </div>
      </section>
    </div>

    <div id="tab-servers" class="hidden">
      <section class="card" style="margin-bottom:16px">
        <h2>服务器发现</h2>
        <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:12px">
          <input id="srvQuery" placeholder="搜索名称或简介">
          <input id="srvVersion" placeholder="版本，如 1.21.1">
          <select id="srvLoader">
            <option value="">全部加载器</option>
            <option value="fabric">Fabric</option>
            <option value="forge">Forge</option>
            <option value="neoforge">NeoForge</option>
            <option value="vanilla">Vanilla</option>
            <option value="other">Other</option>
          </select>
          <input id="srvTag" placeholder="标签">
          <button id="srvSearchBtn">搜索</button>
        </div>
        <div id="serverList" class="grid"><div class="empty">载入中…</div></div>
        <div class="grid-2" style="margin-top:20px">
          <div>
            <h2 style="font-size:15px">我的收藏</h2>
            <div id="favoriteList"><div class="empty">暂无收藏</div></div>
          </div>
          <div>
            <h2 style="font-size:15px">最近游玩</h2>
            <div id="recentList"><div class="empty">暂无记录</div></div>
          </div>
        </div>
      </section>

      <section class="card">
        <h2>服主控制台</h2>
        <div class="grid-2">
          <div>
            <div class="field">
              <label for="claimNameInput">1. 生成服务器认领码</label>
              <div class="row">
                <input id="claimNameInput" maxlength="64" placeholder="输入服务器名称（2–64 字符）">
                <button id="createClaimBtn" class="secondary">生成</button>
              </div>
              <div id="claimResult" class="hidden"></div>
            </div>
            <div class="field">
              <label for="ownerServerSelect">2. 选择我的服务器</label>
              <div class="row">
                <select id="ownerServerSelect"><option value="">暂无已认领服务器</option></select>
                <button id="loadOwnerBtn" class="secondary sm">载入</button>
              </div>
            </div>
          </div>
          <div>
            <div class="field">
              <label>凭据管理</label>
              <button id="rotateCredBtn" class="danger-outline sm">轮换服务器凭据</button>
              <div id="rotateResult" class="hidden"></div>
            </div>
          </div>
        </div>

        <div id="ownerEditor" class="hidden" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border)">
          <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px">
            <div class="field"><label for="ownerAddr">服务器地址</label><input id="ownerAddr" maxlength="253" placeholder="play.example.com"></div>
            <div class="field"><label for="ownerVer">游戏版本</label><input id="ownerVer" maxlength="40" placeholder="1.21.1"></div>
            <div class="field"><label for="ownerLoader">加载器</label><select id="ownerLoader"><option value="fabric">fabric</option><option value="forge">forge</option><option value="neoforge">neoforge</option><option value="vanilla">vanilla</option><option value="other">other</option></select></div>
            <div class="field"><label for="ownerRegion">地区</label><input id="ownerRegion" maxlength="40" placeholder="CN / JP / US"></div>
          </div>
          <div class="field"><label for="ownerDesc">简介</label><textarea id="ownerDesc" maxlength="500"></textarea></div>
          <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px">
            <div class="field"><label for="ownerTags">标签（逗号分隔）</label><input id="ownerTags" placeholder="生存, 养老, 公益"></div>
            <div class="field"><label for="ownerCover">封面 HTTPS 链接</label><input id="ownerCover" type="url" placeholder="https://..."></div>
            <div class="field"><label for="ownerWeb">官网 HTTPS 链接</label><input id="ownerWeb" type="url" placeholder="https://..."></div>
            <div class="field"><label for="ownerQQ">QQ 群</label><input id="ownerQQ" maxlength="100"></div>
          </div>
          <div class="actions" style="margin:10px 0">
            <label class="check-row"><input id="ownerDir" type="checkbox">公开目录</label>
            <label class="check-row"><input id="ownerRes" type="checkbox">资源展示</label>
            <label class="check-row"><input id="ownerRew" type="checkbox">奖励功能</label>
            <label class="check-row"><input id="ownerBc" type="checkbox">进服播报</label>
            <select id="ownerListing" style="width:auto">
              <option value="draft">草稿（不公开）</option>
              <option value="published">公开发布</option>
            </select>
          </div>
          <button id="saveOwnerBtn">保存服务器设置</button>

          <h2 style="margin-top:24px;font-size:15px">资源与资源包外链</h2>
          <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px">
            <select id="resKind"><option value="resource">资源</option><option value="resource_pack">资源包</option></select>
            <input id="resTitle" maxlength="80" placeholder="名称">
            <input id="resVer" maxlength="40" placeholder="适用版本">
            <input id="resUrl" type="url" placeholder="资源 HTTPS 链接">
            <input id="resPackUrl" type="url" placeholder="资源包 HTTPS 链接">
            <input id="resQQ" maxlength="100" placeholder="联系 QQ 群">
          </div>
          <div class="field"><textarea id="resDesc" maxlength="500" placeholder="说明（可选）" style="min-height:60px"></textarea></div>
          <button id="addResBtn" class="secondary sm">添加外链</button>
          <div id="ownerResList" style="margin-top:10px"></div>
        </div>
      </section>
    </div>

    <div id="tab-privacy" class="grid hidden">
      <section class="card">
        <h2>隐私设置</h2>
        <div id="privacyFields"><div class="empty">载入中…</div></div>
        <button id="savePrivacyBtn" style="margin-top:8px">保存隐私设置</button>
      </section>
      <section class="card">
        <h2>在线状态</h2>
        <p class="muted" style="margin-top:0">在线状态由心跳维护，90 秒无心跳自动离线。</p>
        <div class="field">
          <label for="presenceStatusSelect">设置当前状态</label>
          <select id="presenceStatusSelect">
            <option value="online">在线（Online）</option>
            <option value="away">离开（Away）</option>
            <option value="busy">忙碌（Busy）</option>
            <option value="offline">隐身/离线（Offline）</option>
          </select>
        </div>
        <button id="heartbeatBtn" class="secondary">更新状态</button>
      </section>
    </div>
  </section>

  <footer>Popacraft · 仅支持游客登录 · Powered by Cloudflare Workers &amp; D1</footer>
</main>

<div id="toast" class="toast" role="status" aria-live="polite"></div>
<div id="modalRoot" class="modal-backdrop hidden"></div>

<script>
(function(){
"use strict";
var STORAGE_KEY="popacraft_guest_token";
var authToken=null,myProfile=null,currentConvId=null,currentOtherId=null,currentConvName="",toastTimer=null;
var $=function(id){return document.getElementById(id)};
var esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
var safeUrl=function(v){try{var u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password?u.href:null}catch(e){return null}};
var fmtTime=function(ts){if(!ts)return "";return new Date(ts).toLocaleString("zh-CN",{hour12:false})};
var initial=function(s){return (String(s||"G").trim().charAt(0)||"G").toUpperCase()};

function toast(msg,kind){
  var el=$("toast");
  el.textContent=msg;
  el.className="toast show"+(kind?" "+kind:"");
  clearTimeout(toastTimer);
  toastTimer=setTimeout(function(){el.className="toast"},3200);
}

function showInputModal(title,label,placeholder,onSubmit){
  var root=$("modalRoot");
  root.innerHTML='<div class="modal"><h3>'+esc(title)+'</h3><div class="field"><label>'+esc(label)+'</label><textarea id="modalInput" placeholder="'+esc(placeholder||"")+'"></textarea></div><div class="actions" style="justify-content:flex-end"><button id="modalCancel" class="secondary sm">取消</button><button id="modalOk" class="sm">提交</button></div></div>';
  root.classList.remove("hidden");
  $("modalInput").focus();
  $("modalCancel").onclick=function(){root.classList.add("hidden")};
  $("modalOk").onclick=async function(){
    var v=$("modalInput").value.trim();
    if(!v)return toast("请填写内容","error");
    root.classList.add("hidden");
    await onSubmit(v);
  };
}

function showConfirmModal(title,text,onConfirm){
  var root=$("modalRoot");
  root.innerHTML='<div class="modal"><h3>'+esc(title)+'</h3><p class="muted" style="margin:0 0 16px">'+esc(text)+'</p><div class="actions" style="justify-content:flex-end"><button id="modalCancel" class="secondary sm">取消</button><button id="modalOk" class="danger sm">确认</button></div></div>';
  root.classList.remove("hidden");
  $("modalCancel").onclick=function(){root.classList.add("hidden")};
  $("modalOk").onclick=async function(){root.classList.add("hidden");await onConfirm()};
}

async function api(path,method,data){
  var headers={"accept":"application/json"};
  if(authToken)headers["authorization"]="Bearer "+authToken;
  if(data!==undefined)headers["content-type"]="application/json";
  var res=await fetch(path,{method:method||"GET",headers:headers,body:data!==undefined?JSON.stringify(data):undefined});
  var payload=null;
  if(res.status!==204){
    try{payload=await res.json()}catch(e){payload={error:"INVALID_RESPONSE",message:"响应格式异常"}}
  }
  if(!res.ok){
    var err=new Error((payload&&payload.message)||(payload&&payload.error)||("HTTP "+res.status));
    err.status=res.status;
    throw err;
  }
  return payload;
}

function setToken(t){
  authToken=t;
  try{if(t)localStorage.setItem(STORAGE_KEY,t);else localStorage.removeItem(STORAGE_KEY)}catch(e){}
}

function showAuth(){
  $("appView").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
  $("headerBadge").textContent="仅支持游客登录";
  $("authView").classList.remove("hidden");
}

function updateHero(p){
  myProfile=p;
  var name=p.displayName||p.username||"游客";
  $("welcomeText").textContent=name;
  $("subIdentity").textContent="@"+p.username+" · 游客账号";
  $("heroAvatar").textContent=initial(name);
  $("headerBadge").textContent="游客 · "+name;
  $("accountIdReadonly").value=p.id;
  $("displayNameInput").value=p.displayName||p.username;
  $("bioInput").value=p.bio||"";
}

function showApp(p){
  $("authView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
  if(p)updateHero(p);
  loadAll();
}

async function guestEnter(){
  var btn=$("guestEnterBtn");
  btn.disabled=true;
  try{
    var d=await api("/v1/auth/guest","POST",{nickname:$("guestNickname").value.trim()});
    setToken(d.token);
    toast("欢迎进入，"+d.profile.displayName,"ok");
    showApp(d.profile);
  }catch(e){
    toast(e.message,"error");
  }finally{
    btn.disabled=false;
  }
}

$("guestEnterBtn").onclick=guestEnter;
$("guestNickname").addEventListener("keydown",function(e){if(e.key==="Enter")guestEnter()});

$("logoutBtn").onclick=async function(){
  try{await api("/v1/auth/logout","POST")}catch(e){}
  setToken(null);myProfile=null;currentConvId=null;
  toast("已退出登录");
  showAuth();
};

document.querySelectorAll("[data-tab]").forEach(function(btn){
  btn.onclick=function(){
    var target=btn.dataset.tab;
    document.querySelectorAll("[data-tab]").forEach(function(b){b.classList.toggle("active",b===btn)});
    ["home","feed","friends","chat","servers","privacy"].forEach(function(id){
      $("tab-"+id).classList.toggle("hidden",id!==target);
    });
  };
});

async function loadAll(){
  await Promise.allSettled([loadProfile(),loadSessions(),loadFeed(),loadFriends(),loadBlocks(),loadConversations(),loadServers(),loadFavorites(),loadRecent(),loadMyServers(),loadPrivacy()]);
}
$("refreshAllBtn").onclick=function(){loadAll();toast("已刷新","ok")};

async function loadProfile(){
  try{var d=await api("/v1/me/profile");updateHero(d.profile)}
  catch(e){if(e.status===401){setToken(null);showAuth()}}
}
$("copyIdBtn").onclick=async function(){
  try{await navigator.clipboard.writeText($("accountIdReadonly").value);toast("已复制账号 ID","ok")}
  catch(e){$("accountIdReadonly").select();toast("请按 Ctrl+C 复制")}
};
$("saveProfileBtn").onclick=async function(){
  try{
    var d=await api("/v1/me/profile","PATCH",{displayName:$("displayNameInput").value,bio:$("bioInput").value});
    updateHero(d.profile);toast("资料已保存","ok");
  }catch(e){toast(e.message,"error")}
};

async function loadSessions(){
  try{
    var d=await api("/v1/me/sessions");
    $("sessionList").innerHTML=(d.sessions||[]).map(function(s){
      return '<div class="item"><div class="row"><div><div style="font-size:13px;font-weight:600">'+(s.current?'当前会话':'其他会话')+' '+(s.current?'<span class="pill ok">使用中</span>':'')+'</div><div class="muted">创建于 '+esc(fmtTime(s.createdAt))+'</div></div>'+(s.current?'':'<button class="secondary sm" data-rev-sess="'+esc(s.id)+'">撤销</button>')+'</div></div>';
    }).join("")||'<div class="empty">暂无会话</div>';
    $("sessionList").querySelectorAll("[data-rev-sess]").forEach(function(b){
      b.onclick=async function(){
        try{await api("/v1/me/sessions/"+b.dataset.revSess,"DELETE");toast("会话已撤销","ok");loadSessions()}
        catch(e){toast(e.message,"error")}
      };
    });
  }catch(e){$("sessionList").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
$("revokeOthersBtn").onclick=async function(){
  try{var d=await api("/v1/me/sessions/revoke-others","POST",{});toast("已撤销 "+d.revoked+" 个其他会话","ok");loadSessions()}
  catch(e){toast(e.message,"error")}
};

$("postBodyInput").addEventListener("input",function(){$("postCharCount").textContent=$("postBodyInput").value.length+" / 1000"});
$("publishPostBtn").onclick=async function(){
  var text=$("postBodyInput").value.trim();
  if(!text)return toast("请输入动态内容","error");
  try{
    await api("/v1/posts","POST",{body:text,visibility:$("postVisibilitySelect").value});
    $("postBodyInput").value="";$("postCharCount").textContent="0 / 1000";
    toast("动态已发布","ok");loadFeed();
  }catch(e){toast(e.message,"error")}
};
async function loadFeed(){
  try{
    var d=await api("/v1/feed?limit=30");
    var visLabel={public:"公开",friends:"好友",private:"私密"};
    $("feedList").innerHTML=(d.posts||[]).map(function(p){
      var isMine=myProfile&&p.author_id===myProfile.id;
      return '<div class="item"><div class="row"><div class="row-start"><div class="avatar sm">'+esc(initial(p.display_name||p.username))+'</div><div><b>'+esc(p.display_name||p.username)+'</b> <span class="muted">@'+esc(p.username)+'</span></div></div><span class="pill">'+esc(visLabel[p.visibility]||p.visibility)+'</span></div><p style="margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere">'+esc(p.body)+'</p><div class="row"><span class="muted">'+esc(fmtTime(p.created_at))+'</span><div class="actions">'+(isMine?'<button class="danger-outline sm" data-del-post="'+esc(p.id)+'">删除</button>':'<button class="secondary sm" data-rep-post="'+esc(p.id)+'">举报</button>')+'</div></div></div>';
    }).join("")||'<div class="empty">还没有动态，来发第一条吧！</div>';
    $("feedList").querySelectorAll("[data-del-post]").forEach(function(b){
      b.onclick=function(){showConfirmModal("删除动态","确认删除这条动态？",async function(){
        try{await api("/v1/posts/"+b.dataset.delPost,"DELETE");toast("已删除","ok");loadFeed()}
        catch(e){toast(e.message,"error")}
      })};
    });
    $("feedList").querySelectorAll("[data-rep-post]").forEach(function(b){
      b.onclick=function(){showInputModal("举报动态","举报原因（3–500 字）","请说明问题",async function(reason){
        try{await api("/v1/posts/"+b.dataset.repPost+"/reports","POST",{reason:reason});toast("已提交举报","ok")}
        catch(e){toast(e.message,"error")}
      })};
    });
  }catch(e){$("feedList").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
$("refreshFeedBtn").onclick=loadFeed;

async function searchPlayers(){
  var q=$("playerSearchInput").value.trim();
  if(!q)return $("playerSearchResults").innerHTML="";
  try{
    var d=await api("/v1/players?q="+encodeURIComponent(q));
    $("playerSearchResults").innerHTML=(d.players||[]).map(function(p){
      return '<div class="item"><div class="row"><div class="row-start"><div class="avatar sm">'+esc(initial(p.displayName))+'</div><div><b>'+esc(p.displayName)+'</b> <span class="muted">@'+esc(p.username)+'</span></div></div><div class="actions"><button class="sm" data-add-f="'+esc(p.id)+'">加好友</button><button class="secondary sm" data-dm-f="'+esc(p.id)+'">私聊</button></div></div></div>';
    }).join("")||'<div class="empty">没有找到匹配的玩家</div>';
    $("playerSearchResults").querySelectorAll("[data-add-f]").forEach(function(b){
      b.onclick=async function(){
        try{var r=await api("/v1/friends/requests","POST",{accountId:b.dataset.addF});toast(r.message||"好友请求已发送","ok");loadFriends()}
        catch(e){toast(e.message,"error")}
      };
    });
    $("playerSearchResults").querySelectorAll("[data-dm-f]").forEach(function(b){
      b.onclick=function(){startDirectChat(b.dataset.dmF)};
    });
  }catch(e){toast(e.message,"error")}
}
$("playerSearchBtn").onclick=searchPlayers;
$("playerSearchInput").addEventListener("keydown",function(e){if(e.key==="Enter")searchPlayers()});

async function loadFriends(){
  try{
    var d=await api("/v1/friends");
    $("friendList").innerHTML=(d.friends||[]).map(function(f){
      return '<div class="item"><div class="row"><div class="row-start"><div class="avatar sm">'+esc(initial(f.displayName))+'</div><div><b>'+esc(f.displayName)+'</b><div class="muted">@'+esc(f.username)+'</div></div></div><div class="actions"><button class="sm" data-chat-friend="'+esc(f.id)+'">私聊</button><button class="secondary sm" data-rm-friend="'+esc(f.id)+'">移除</button><button class="danger-outline sm" data-blk-friend="'+esc(f.id)+'">拉黑</button></div></div></div>';
    }).join("")||'<div class="empty">还没有好友</div>';
    $("incomingList").innerHTML=(d.incoming||[]).map(function(x){
      return '<div class="item"><div class="row"><div><b>'+esc(x.display_name||x.username)+'</b> <span class="muted">@'+esc(x.username)+'</span></div><div class="actions"><button class="sm" data-acc="'+esc(x.id)+'">接受</button><button class="secondary sm" data-dec="'+esc(x.id)+'">拒绝</button></div></div></div>';
    }).join("")||'<div class="empty">暂无待处理请求</div>';
    $("outgoingList").innerHTML=(d.outgoing||[]).map(function(x){
      return '<div class="item"><div class="row"><div><b>'+esc(x.display_name||x.username)+'</b> <span class="muted">@'+esc(x.username)+'</span></div><button class="secondary sm" data-can="'+esc(x.id)+'">取消</button></div></div>';
    }).join("")||'<div class="empty">暂无已发送请求</div>';
    $("friendList").querySelectorAll("[data-chat-friend]").forEach(function(b){b.onclick=function(){startDirectChat(b.dataset.chatFriend)}});
    $("friendList").querySelectorAll("[data-rm-friend]").forEach(function(b){
      b.onclick=function(){showConfirmModal("移除好友","确认移除该好友？",async function(){
        try{await api("/v1/friends/"+b.dataset.rmFriend,"DELETE");toast("已移除","ok");loadFriends()}
        catch(e){toast(e.message,"error")}
      })};
    });
    $("friendList").querySelectorAll("[data-blk-friend]").forEach(function(b){
      b.onclick=function(){showConfirmModal("拉黑玩家","拉黑后将解除好友关系并取消待处理请求。",async function(){
        try{await api("/v1/blocks","POST",{accountId:b.dataset.blkFriend});toast("已拉黑","ok");loadFriends();loadBlocks()}
        catch(e){toast(e.message,"error")}
      })};
    });
    $("incomingList").querySelectorAll("[data-acc]").forEach(function(b){b.onclick=async function(){try{await api("/v1/friends/requests/"+b.dataset.acc+"/accept","POST",{});toast("已添加为好友","ok");loadFriends()}catch(e){toast(e.message,"error")}}});
    $("incomingList").querySelectorAll("[data-dec]").forEach(function(b){b.onclick=async function(){try{await api("/v1/friends/requests/"+b.dataset.dec+"/decline","POST",{});toast("已拒绝");loadFriends()}catch(e){toast(e.message,"error")}}});
    $("outgoingList").querySelectorAll("[data-can]").forEach(function(b){b.onclick=async function(){try{await api("/v1/friends/requests/"+b.dataset.can+"/cancel","POST",{});toast("已取消");loadFriends()}catch(e){toast(e.message,"error")}}});
  }catch(e){$("friendList").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}

async function loadBlocks(){
  try{
    var d=await api("/v1/blocks");
    $("blockList").innerHTML=(d.blocks||[]).map(function(b){
      return '<div class="item"><div class="row"><span><b>'+esc(b.display_name||b.username)+'</b> <span class="muted">@'+esc(b.username)+'</span></span><button class="secondary sm" data-unblk="'+esc(b.id)+'">解除</button></div></div>';
    }).join("")||'<div class="empty">黑名单为空</div>';
    $("blockList").querySelectorAll("[data-unblk]").forEach(function(b){
      b.onclick=async function(){try{await api("/v1/blocks/"+b.dataset.unblk,"DELETE");toast("已解除拉黑","ok");loadBlocks()}catch(e){toast(e.message,"error")}};
    });
  }catch(e){}
}

async function startDirectChat(target){
  if(!target)return;
  try{
    var d=await api("/v1/conversations/direct","POST",{accountId:target});
    document.querySelector('[data-tab="chat"]').click();
    await loadConversations();
    openConversation(d.conversationId,d.other.id,d.other.displayName||d.other.username);
  }catch(e){toast(e.message,"error")}
}
$("newChatBtn").onclick=function(){startDirectChat($("newChatTarget").value.trim());$("newChatTarget").value=""};

async function loadConversations(){
  try{
    var d=await api("/v1/conversations");
    $("conversationList").innerHTML=(d.conversations||[]).map(function(c){
      var name=c.other_display_name||c.other_username;
      var active=c.id===currentConvId?" style=\"border-color:var(--accent);background:var(--accent-soft)\"":"";
      return '<div class="item"><button class="secondary block" style="justify-content:space-between;text-align:left" data-conv="'+esc(c.id)+'" data-other="'+esc(c.other_id)+'" data-name="'+esc(name)+'"'+active+'><div><div style="font-weight:600">'+esc(name)+'</div><div class="muted" style="font-size:12px">'+esc((c.last_message||"暂无消息").slice(0,28))+'</div></div>'+(c.unread_count?'<span class="pill accent">'+esc(c.unread_count)+'</span>':'')+'</button></div>';
    }).join("")||'<div class="empty">暂无会话</div>';
    $("conversationList").querySelectorAll("[data-conv]").forEach(function(b){
      b.onclick=function(){openConversation(b.dataset.conv,b.dataset.other,b.dataset.name)};
    });
  }catch(e){$("conversationList").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
$("refreshChatsBtn").onclick=loadConversations;

async function openConversation(id,otherId,name){
  currentConvId=id;currentOtherId=otherId;currentConvName=name;
  $("chatTitle").textContent=name;$("refreshMsgsBtn").classList.remove("hidden");
  try{
    var d=await api("/v1/conversations/"+id+"/messages?limit=50");
    $("messagesBox").innerHTML=(d.messages||[]).map(function(m){
      var isMine=m.sender_id!==otherId;
      return '<div class="msg'+(isMine?' mine':'')+'"><div>'+esc(m.body===null?'（已删除）':m.body)+'</div><div class="msg-meta"><span>'+esc(fmtTime(m.created_at))+'</span>'+(m.body!==null?(isMine?'<span style="cursor:pointer;text-decoration:underline" data-del-msg="'+esc(m.id)+'">删除</span>':'<span style="cursor:pointer;text-decoration:underline" data-rep-msg="'+esc(m.id)+'">举报</span>'):'')+'</div></div>';
    }).join("")||'<div class="empty">还没有消息，打个招呼吧！</div>';
    $("messagesBox").scrollTop=$("messagesBox").scrollHeight;
    $("messagesBox").querySelectorAll("[data-del-msg]").forEach(function(el){
      el.onclick=async function(){try{await api("/v1/messages/"+el.dataset.delMsg,"DELETE");openConversation(id,otherId,name)}catch(e){toast(e.message,"error")}};
    });
    $("messagesBox").querySelectorAll("[data-rep-msg]").forEach(function(el){
      el.onclick=function(){showInputModal("举报消息","举报原因（3–500 字）","请说明问题",async function(reason){
        try{await api("/v1/messages/"+el.dataset.repMsg+"/reports","POST",{reason:reason});toast("已提交举报","ok")}catch(e){toast(e.message,"error")}
      })};
    });
    await api("/v1/conversations/"+id+"/read","POST",{});
  }catch(e){toast(e.message,"error")}
}
$("refreshMsgsBtn").onclick=function(){if(currentConvId)openConversation(currentConvId,currentOtherId,currentConvName)};

async function sendMsg(){
  if(!currentConvId)return toast("请先选择会话","error");
  var text=$("messageInput").value.trim();
  if(!text)return;
  try{
    await api("/v1/conversations/"+currentConvId+"/messages","POST",{body:text,clientNonce:(crypto.randomUUID?crypto.randomUUID():Date.now()+"-nonce")});
    $("messageInput").value="";
    await openConversation(currentConvId,currentOtherId,currentConvName);
    loadConversations();
  }catch(e){toast(e.message,"error")}
}
$("sendMessageBtn").onclick=sendMsg;
$("messageInput").addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMsg()}});

async function loadServers(){
  try{
    var p=new URLSearchParams();
    if($("srvQuery").value.trim())p.set("q",$("srvQuery").value.trim());
    if($("srvVersion").value.trim())p.set("version",$("srvVersion").value.trim());
    if($("srvLoader").value)p.set("loader",$("srvLoader").value);
    if($("srvTag").value.trim())p.set("tag",$("srvTag").value.trim());
    var d=await api("/v1/servers?"+p.toString());
    $("serverList").innerHTML=(d.servers||[]).map(function(s){
      var img=s.cover_url?safeUrl(s.cover_url):null;
      var tags=[];try{tags=JSON.parse(s.tags_json||"[]")}catch(e){}
      return '<article class="card" style="padding:14px">'+(img?'<img class="cover" src="'+esc(img)+'" alt="'+esc(s.name)+'" referrerpolicy="no-referrer">':'')+'<h2 style="margin-bottom:6px">'+esc(s.name)+'</h2><p class="muted" style="margin:0 0 8px">'+esc(s.directory_description||"暂无简介")+'</p><div class="actions" style="margin-bottom:8px">'+(s.game_version?'<span class="pill">'+esc(s.game_version)+'</span>':'')+'<span class="pill accent">'+esc(s.loader)+'</span>'+(s.region?'<span class="pill">'+esc(s.region)+'</span>':'')+tags.map(function(t){return '<span class="pill">#'+esc(t)+'</span>'}).join("")+'</div><div class="code-box">'+esc(s.server_address||"未填写地址")+'</div><div class="actions"><button class="sm" data-fav="'+esc(s.id)+'">收藏</button><button class="secondary sm" data-res="'+esc(s.id)+'">资源</button><button class="secondary sm" data-rec="'+esc(s.id)+'">记游玩</button>'+(s.website_url&&safeUrl(s.website_url)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(safeUrl(s.website_url))+'">官网</a>':'')+'<button class="secondary sm" data-rep-s="'+esc(s.id)+'">举报</button></div><div id="srv-res-'+esc(s.id)+'" style="margin-top:8px"></div></article>';
    }).join("")||'<div class="empty">暂无已公开的服务器，可以在下方「服主控制台」认领并发布。</div>';
    $("serverList").querySelectorAll("[data-fav]").forEach(function(b){b.onclick=async function(){try{await api("/v1/me/server-favorites/"+b.dataset.fav,"POST",{});toast("已收藏","ok");loadFavorites()}catch(e){toast(e.message,"error")}}});
    $("serverList").querySelectorAll("[data-rec]").forEach(function(b){b.onclick=async function(){try{await api("/v1/me/recent-servers/"+b.dataset.rec,"POST",{});toast("已记录","ok");loadRecent()}catch(e){toast(e.message,"error")}}});
    $("serverList").querySelectorAll("[data-rep-s]").forEach(function(b){b.onclick=function(){showInputModal("举报服务器","举报原因（3–500 字）","请说明问题",async function(reason){try{await api("/v1/servers/"+b.dataset.repS+"/report","POST",{reason:reason});toast("已提交举报","ok")}catch(e){toast(e.message,"error")}})}});
    $("serverList").querySelectorAll("[data-res]").forEach(function(b){
      b.onclick=async function(){
        var box=$("srv-res-"+b.dataset.res);
        try{
          var r=await api("/v1/servers/"+b.dataset.res);
          box.innerHTML=(r.resources||[]).map(function(x){
            var ru=safeUrl(x.resource_url),pu=safeUrl(x.pack_url);
            return '<div class="item" style="font-size:13px"><b>'+esc(x.title)+'</b> '+esc(x.version||"")+'<div class="muted">'+esc(x.description||"")+'</div>'+(ru?'<a target="_blank" rel="noopener noreferrer" href="'+esc(ru)+'">资源下载</a> ':'')+(pu?'<a target="_blank" rel="noopener noreferrer" href="'+esc(pu)+'">资源包下载</a> ':'')+(x.contact_qq?'<span>QQ群: '+esc(x.contact_qq)+'</span>':'')+'</div>';
          }).join("")||'<div class="muted">暂无资源外链</div>';
        }catch(e){box.textContent=e.message}
      };
    });
  }catch(e){$("serverList").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
$("srvSearchBtn").onclick=loadServers;

async function loadFavorites(){
  try{
    var d=await api("/v1/me/server-favorites");
    $("favoriteList").innerHTML=(d.favorites||[]).map(function(f){
      return '<div class="item"><div class="row"><span><b>'+esc(f.name)+'</b> <span class="muted">'+esc(f.game_version||"")+'</span></span><button class="secondary sm" data-unfav="'+esc(f.id)+'">取消收藏</button></div></div>';
    }).join("")||'<div class="empty">暂无收藏</div>';
    $("favoriteList").querySelectorAll("[data-unfav]").forEach(function(b){
      b.onclick=async function(){try{await api("/v1/me/server-favorites/"+b.dataset.unfav,"DELETE");loadFavorites()}catch(e){toast(e.message,"error")}};
    });
  }catch(e){}
}
async function loadRecent(){
  try{
    var d=await api("/v1/me/recent-servers");
    $("recentList").innerHTML=(d.recent||[]).map(function(r){
      return '<div class="item"><div class="row"><span><b>'+esc(r.name)+'</b></span><span class="muted">'+esc(fmtTime(r.last_played_at))+'</span></div></div>';
    }).join("")||'<div class="empty">暂无记录</div>';
  }catch(e){}
}

async function loadMyServers(){
  try{
    var d=await api("/v1/me/servers");
    var sel=$("ownerServerSelect");
    var list=d.servers||[];
    sel.innerHTML=list.length?list.map(function(s){return '<option value="'+esc(s.id)+'">'+esc(s.name)+' ('+esc(s.listing_state)+')</option>'}).join(""):'<option value="">暂无已认领服务器</option>';
    if(list.length)await loadOwnerServer();
    else $("ownerEditor").classList.add("hidden");
  }catch(e){}
}

$("createClaimBtn").onclick=async function(){
  var name=$("claimNameInput").value.trim();
  if(!name)return toast("请先输入服务器名称","error");
  try{
    var d=await api("/v1/servers/claims","POST",{name:name});
    var el=$("claimResult");
    el.classList.remove("hidden");
    el.innerHTML='<div class="code-box">认领码：'+esc(d.claimCode)+'</div><button id="redeemNowBtn" class="sm">立即完成认领（用于网页管理）</button>';
    $("redeemNowBtn").onclick=async function(){
      try{
        var r=await api("/v1/servers/claims/complete","POST",{claimCode:d.claimCode});
        el.innerHTML='<div class="code-box">认领成功！服务器凭据（仅显示一次）：<br>'+esc(r.serverToken)+'</div>';
        toast("服务器认领成功","ok");
        await loadMyServers();
      }catch(e){toast(e.message,"error")}
    };
    toast("认领码已生成（10 分钟内有效）","ok");
  }catch(e){toast(e.message,"error")}
};

async function loadOwnerServer(){
  var id=$("ownerServerSelect").value;
  if(!id)return $("ownerEditor").classList.add("hidden");
  try{
    var d=await api("/v1/servers/"+id+"/settings");
    var s=d.settings;
    $("ownerAddr").value=s.server_address||"";
    $("ownerVer").value=s.game_version||"";
    $("ownerLoader").value=s.loader||"fabric";
    $("ownerRegion").value=s.region||"";
    $("ownerDesc").value=s.directory_description||"";
    var tags=[];try{tags=JSON.parse(s.tags_json||"[]")}catch(e){}
    $("ownerTags").value=tags.join(", ");
    $("ownerCover").value=s.cover_url||"";
    $("ownerWeb").value=s.website_url||"";
    $("ownerQQ").value=s.qq_group||"";
    $("ownerDir").checked=!!s.directory_enabled;
    $("ownerRes").checked=!!s.resources_enabled;
    $("ownerRew").checked=!!s.rewards_enabled;
    $("ownerBc").checked=!!s.join_broadcast_enabled;
    $("ownerListing").value=s.listing_state==="published"?"published":"draft";
    $("ownerEditor").classList.remove("hidden");
    loadOwnerResources();
  }catch(e){toast(e.message,"error")}
}
$("loadOwnerBtn").onclick=loadOwnerServer;
$("ownerServerSelect").onchange=loadOwnerServer;

$("saveOwnerBtn").onclick=async function(){
  var id=$("ownerServerSelect").value;
  if(!id)return;
  try{
    await api("/v1/servers/"+id+"/settings","PATCH",{
      serverAddress:$("ownerAddr").value,gameVersion:$("ownerVer").value,loader:$("ownerLoader").value,
      region:$("ownerRegion").value,description:$("ownerDesc").value,
      tags:$("ownerTags").value.split(/[,，]/).map(function(x){return x.trim()}).filter(Boolean),
      coverUrl:$("ownerCover").value,websiteUrl:$("ownerWeb").value,qqGroup:$("ownerQQ").value,
      directoryEnabled:$("ownerDir").checked,resourcesEnabled:$("ownerRes").checked,
      rewardsEnabled:$("ownerRew").checked,joinBroadcastEnabled:$("ownerBc").checked,
      listingState:$("ownerListing").value
    });
    toast("服务器设置已保存","ok");loadServers();loadMyServers();
  }catch(e){toast(e.message,"error")}
};

$("rotateCredBtn").onclick=function(){
  var id=$("ownerServerSelect").value;
  if(!id)return toast("请先选择服务器","error");
  showConfirmModal("轮换凭据","旧凭据将立即失效，确认轮换？",async function(){
    try{
      var d=await api("/v1/servers/credentials/rotate","POST",{serverId:id});
      var box=$("rotateResult");box.classList.remove("hidden");
      box.innerHTML='<div class="code-box">新凭据（仅显示一次）：<br>'+esc(d.serverToken)+'</div>';
      toast("凭据已轮换","ok");
    }catch(e){toast(e.message,"error")}
  });
};

async function loadOwnerResources(){
  var id=$("ownerServerSelect").value;if(!id)return;
  try{
    var d=await api("/v1/servers/"+id+"/resources");
    $("ownerResList").innerHTML=(d.resources||[]).map(function(r){
      return '<div class="item"><div class="row"><div><b>'+esc(r.title)+'</b> <span class="muted">'+esc(r.version||"")+'</span></div><button class="danger-outline sm" data-del-res="'+esc(r.id)+'">删除</button></div></div>';
    }).join("")||'<div class="empty">暂无资源外链</div>';
    $("ownerResList").querySelectorAll("[data-del-res]").forEach(function(b){
      b.onclick=async function(){try{await api("/v1/servers/"+id+"/resources/"+b.dataset.delRes,"DELETE");loadOwnerResources()}catch(e){toast(e.message,"error")}};
    });
  }catch(e){$("ownerResList").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
$("addResBtn").onclick=async function(){
  var id=$("ownerServerSelect").value;if(!id)return;
  try{
    await api("/v1/servers/"+id+"/resources","POST",{
      kind:$("resKind").value,title:$("resTitle").value,version:$("resVer").value,
      description:$("resDesc").value,resourceUrl:$("resUrl").value,packUrl:$("resPackUrl").value,contactQq:$("resQQ").value
    });
    $("resTitle").value="";$("resVer").value="";$("resDesc").value="";$("resUrl").value="";$("resPackUrl").value="";$("resQQ").value="";
    toast("已添加资源外链","ok");loadOwnerResources();
  }catch(e){toast(e.message,"error")}
};

async function loadPrivacy(){
  try{
    var d=await api("/v1/me/privacy"),p=d.privacy;
    var fields=[
      ["profile_visibility","资料可见性",[["public","公开"],["friends","仅好友"],["private","仅自己"]]],
      ["online_visibility","在线状态可见性",[["everyone","所有人"],["friends","仅好友"],["nobody","无人"]]],
      ["last_seen_visibility","最后上线可见性",[["everyone","所有人"],["friends","仅好友"],["nobody","无人"]]],
      ["friend_request_policy","谁可以发好友请求",[["everyone","所有人"],["nobody","关闭"]]],
      ["message_policy","谁可以发私聊",[["everyone","所有人"],["friends","仅好友"],["nobody","关闭"]]]
    ];
    $("privacyFields").innerHTML=fields.map(function(f){
      return '<div class="field"><label>'+f[1]+'</label><select data-priv="'+f[0]+'">'+f[2].map(function(opt){return '<option value="'+opt[0]+'"'+(p[f[0]]===opt[0]?' selected':'')+'>'+opt[1]+'</option>'}).join("")+'</select></div>';
    }).join("");
  }catch(e){$("privacyFields").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
$("savePrivacyBtn").onclick=async function(){
  var payload={};
  $("privacyFields").querySelectorAll("[data-priv]").forEach(function(s){payload[s.dataset.priv]=s.value});
  try{await api("/v1/me/privacy","PATCH",payload);toast("隐私设置已保存","ok")}catch(e){toast(e.message,"error")}
};
$("heartbeatBtn").onclick=async function(){
  var status=$("presenceStatusSelect").value;
  try{
    await api("/v1/presence/heartbeat","POST",{status:status});
    var map={online:"在线",away:"离开",busy:"忙碌",offline:"离线"};
    $("presencePill").textContent=map[status]||status;
    $("presencePill").className="pill"+(status==="online"?" ok":"");
    toast("状态已更新为："+(map[status]||status),"ok");
  }catch(e){toast(e.message,"error")}
};

(async function init(){
  var saved=null;
  try{saved=localStorage.getItem(STORAGE_KEY)}catch(e){}
  if(saved){
    authToken=saved;
    try{
      var d=await api("/v1/me/profile");
      showApp(d.profile);
      return;
    }catch(e){
      setToken(null);
    }
  }
  showAuth();
})();
})();
</script>
</body>
</html>`;

export function portalResponse(request) {
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    (url.pathname !== "/" && url.pathname !== "/portal" && url.pathname !== "/verify-email")
  ) {
    return null;
  }
  return new Response(page, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy":
        "default-src 'self'; img-src 'self' https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
}
