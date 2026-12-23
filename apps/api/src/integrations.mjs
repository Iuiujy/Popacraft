const encoder=new TextEncoder();
function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});}
function b64(bytes){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s);}
function unb64(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
function b64url(bytes){return b64(bytes).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function randomToken(){return b64url(crypto.getRandomValues(new Uint8Array(32)));}
async function hash(value){const bytes=await crypto.subtle.digest("SHA-256",encoder.encode(value));return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");}
function bearer(request){const m=/^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get("authorization")??"");return m?.[1]??null;}
async function currentAccount(request,env){const t=bearer(request);if(!t)return null;return env.DB.prepare("SELECT a.id,a.username,a.email_verified FROM auth_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>?").bind(await hash(t),Date.now()).first();}
async function encryptionKey(env){
  if(!env.OUTBOX_ENCRYPTION_KEY)return null;
  try{const raw=unb64(env.OUTBOX_ENCRYPTION_KEY);if(raw.length!==32)return null;return await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);}catch{return null;}
}
export async function encryptOutboxToken(env,token){
  const key=await encryptionKey(env);if(!key)return null;
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode("popacraft-email-outbox-v1")},key,encoder.encode(token));
  return JSON.stringify({version:1,iv:b64(iv),ciphertext:b64(new Uint8Array(cipher))});
}
async function decryptOutboxToken(env,payload){
  const key=await encryptionKey(env);if(!key)return null;
  try{const p=JSON.parse(payload);if(p.version!==1)return null;const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(p.iv),additionalData:encoder.encode("popacraft-email-outbox-v1")},key,unb64(p.ciphertext));return new TextDecoder().decode(plain);}catch{return null;}
}
export async function deliverOutbox(env){
  if(!env.RESEND_API_KEY||!env.EMAIL_FROM||!env.PUBLIC_APP_URL||!env.OUTBOX_ENCRYPTION_KEY)return {sent:0,skipped:true};
  const rows=await env.DB.prepare("SELECT id,recipient,payload_json,attempts FROM email_outbox WHERE sent_at IS NULL AND expires_at>? AND attempts<5 ORDER BY created_at ASC LIMIT 20").bind(Date.now()).all();
  let sent=0;
  for(const row of rows.results??[]){
    const token=await decryptOutboxToken(env,row.payload_json);
    if(!token){await env.DB.prepare("UPDATE email_outbox SET attempts=attempts+1,last_error='decrypt_failed' WHERE id=?").bind(row.id).run();continue;}
    const link=new URL("/verify-email",env.PUBLIC_APP_URL);link.searchParams.set("token",token);
    try{
      const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"authorization":"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},body:JSON.stringify({
        from:env.EMAIL_FROM,to:[row.recipient],subject:"Verify your Popacraft account",
        html:'<p>Welcome to Popacraft.</p><p><a href="'+link.toString()+'">Verify your email address</a></p><p>This link expires in 15 minutes. If you did not create this account, ignore this message.</p>',
        text:"Verify your Popacraft account: "+link.toString()+"\nThis link expires in 15 minutes."
      })});
      if(response.ok){await env.DB.prepare("UPDATE email_outbox SET sent_at=?,attempts=attempts+1,last_error=NULL WHERE id=?").bind(Date.now(),row.id).run();sent++;}
      else{await env.DB.prepare("UPDATE email_outbox SET attempts=attempts+1,last_error='provider_error' WHERE id=?").bind(row.id).run();}
    }catch{await env.DB.prepare("UPDATE email_outbox SET attempts=attempts+1,last_error='network_error' WHERE id=?").bind(row.id).run();}
  }
  return {sent,skipped:false};
}
async function postJson(url,data){
  const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify(data)});
  const value=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error("provider_rejected");
  return value;
}
function redirect(request,code){const u=new URL("/",request.url);u.searchParams.set("minecraft",code);return Response.redirect(u.toString(),303);}
async function minecraftLoginStart(request,env){
  if(!env.MICROSOFT_CLIENT_ID||!env.MICROSOFT_REDIRECT_URI)return json({error:"MICROSOFT_OAUTH_NOT_CONFIGURED",message:"正版登录尚未配置 Microsoft 公共客户端。"},503);
  const state=randomToken(),verifier=randomToken(),challenge=b64url(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(verifier))));
  const now=Date.now();
  await env.DB.prepare("INSERT INTO minecraft_login_states (state_hash,code_verifier,created_at,expires_at) VALUES (?,?,?,?)").bind(await hash(state),verifier,now,now+600000).run();
  const url=new URL("https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize");
  url.search=new URLSearchParams({client_id:env.MICROSOFT_CLIENT_ID,response_type:"code",redirect_uri:env.MICROSOFT_REDIRECT_URI,response_mode:"query",scope:"XboxLive.signin offline_access",state,code_challenge:challenge,code_challenge_method:"S256"}).toString();
  return request.method==="POST"?json({authorizationUrl:url.toString()}):Response.redirect(url.toString(),302);
}
async function finishMinecraftLogin(request,env,state,code){
  const stateHash=await hash(state),record=await env.DB.prepare("SELECT code_verifier,expires_at FROM minecraft_login_states WHERE state_hash=?").bind(stateHash).first();
  await env.DB.prepare("DELETE FROM minecraft_login_states WHERE state_hash=?").bind(stateHash).run();
  if(!record||record.expires_at<=Date.now())return redirect(request,"login_expired");
  try{
    const form=new URLSearchParams({client_id:env.MICROSOFT_CLIENT_ID,grant_type:"authorization_code",code,redirect_uri:env.MICROSOFT_REDIRECT_URI,code_verifier:record.code_verifier,scope:"XboxLive.signin offline_access"});
    const tokenResponse=await fetch("https://login.microsoftonline.com/consumers/oauth2/v2.0/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:form});
    const ms=await tokenResponse.json();if(!tokenResponse.ok||!ms.access_token)return redirect(request,"oauth_failed");
    const xbl=await postJson("https://user.auth.xboxlive.com/user/authenticate",{Properties:{AuthMethod:"RPS",SiteName:"user.auth.xboxlive.com",RpsTicket:"d="+ms.access_token},RelyingParty:"http://auth.xboxlive.com",TokenType:"JWT"});
    const uhs=xbl.DisplayClaims?.xui?.[0]?.uhs;if(!xbl.Token||!uhs)return redirect(request,"xbox_failed");
    const xsts=await postJson("https://xsts.auth.xboxlive.com/xsts/authorize",{Properties:{SandboxId:"RETAIL",UserTokens:[xbl.Token]},RelyingParty:"rp://api.minecraftservices.com/",TokenType:"JWT"});
    if(!xsts.Token)return redirect(request,"xsts_failed");
    const mc=await postJson("https://api.minecraftservices.com/authentication/login_with_xbox",{identityToken:"XBL3.0 x="+uhs+";"+xsts.Token});
    if(!mc.access_token)return redirect(request,"minecraft_auth_failed");
    const pr=await fetch("https://api.minecraftservices.com/minecraft/profile",{headers:{authorization:"Bearer "+mc.access_token,accept:"application/json"}});
    const profile=await pr.json();if(!pr.ok||!/^[0-9a-f]{32}$/i.test(profile.id??"")||typeof profile.name!=="string")return redirect(request,"java_profile_missing");
    const subject=profile.id.toLowerCase();
    let identity=await env.DB.prepare("SELECT account_id FROM external_identities WHERE provider='minecraft_java' AND subject_id=?").bind(subject).first();
    let accountId=identity?.account_id;
    if(!accountId){
      const now=Date.now(),id=crypto.randomUUID(),base=profile.name.replace(/[^A-Za-z0-9_]/g,"_").slice(0,12)||"Player";
      let username="";
      for(let n=0;n<20;n++){
        const suffix=n===0?"":"_"+randomToken(3).slice(0,4);
        const candidate=base.slice(0,16-suffix.length)+suffix;
        const taken=await env.DB.prepare("SELECT id FROM accounts WHERE username=? COLLATE NOCASE").bind(candidate).first();
        if(!taken){username=candidate;break;}
      }
      if(!username)return redirect(request,"username_unavailable");
      try{
        await env.DB.batch([
          env.DB.prepare("INSERT INTO accounts (id,email,username,password_hash,email_verified,created_at,updated_at,auth_method) VALUES (?,?,?,?,1,?,?, 'minecraft')").bind(id,"minecraft+"+id+"@accounts.popacraft.invalid",username,"external-only$"+randomToken(),now,now),
          env.DB.prepare("INSERT INTO external_identities (id,account_id,provider,subject_id,display_name,linked_at) VALUES (?,?, 'minecraft_java',?,?,?)").bind(crypto.randomUUID(),id,subject,profile.name,now)
        ]);
        accountId=id;
      }catch{
        identity=await env.DB.prepare("SELECT account_id FROM external_identities WHERE provider='minecraft_java' AND subject_id=?").bind(subject).first();
        if(!identity)return redirect(request,"account_create_failed");
        accountId=identity.account_id;
      }
    }
    const ticket=randomToken(),now=Date.now();
    await env.DB.prepare("INSERT INTO auth_login_tickets (token_hash,account_id,created_at,expires_at) VALUES (?,?,?,?)").bind(await hash(ticket),accountId,now,now+120000).run();
    const target=new URL("/",request.url);target.hash="ticket="+encodeURIComponent(ticket);
    return Response.redirect(target.toString(),303);
  }catch{return redirect(request,"login_failed");}
}
async function completeMinecraftLogin(request,env){
  let body={};try{body=await request.json()}catch{return json({error:"INVALID_REQUEST"},400)}
  const ticket=String(body.ticket??"");
  if(!/^[A-Za-z0-9_-]{40,64}$/.test(ticket))return json({error:"INVALID_OR_EXPIRED_TICKET"},400);
  const row=await env.DB.prepare("DELETE FROM auth_login_tickets WHERE token_hash=? AND expires_at>? RETURNING account_id").bind(await hash(ticket),Date.now()).first();
  if(!row)return json({error:"INVALID_OR_EXPIRED_TICKET"},400);
  const token=randomToken(),sessionId=crypto.randomUUID(),now=Date.now(),expires=now+30*24*60*60*1000;
  await env.DB.prepare("INSERT INTO auth_sessions (session_id,token_hash,account_id,created_at,expires_at) VALUES (?,?,?,?,?)").bind(sessionId,await hash(token),row.account_id,now,expires).run();
  return json({token,tokenType:"Bearer",sessionId,expiresAt:expires,authMethod:"minecraft"});
}
async function microsoftStart(request,env){
  const account=await currentAccount(request,env);if(!account)return json({error:"UNAUTHORIZED"},401);
  if(!env.MICROSOFT_CLIENT_ID||!env.MICROSOFT_REDIRECT_URI)return json({error:"MICROSOFT_OAUTH_NOT_CONFIGURED",message:"Register a Microsoft public client application and configure its client ID and redirect URI first."},503);
  const state=randomToken(),verifier=randomToken(),challenge=b64url(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(verifier))));
  const now=Date.now();
  await env.DB.prepare("INSERT INTO oauth_states (state_hash,account_id,provider,code_verifier,created_at,expires_at) VALUES (?,?, 'microsoft_minecraft',?,?,?)")
    .bind(await hash(state),account.id,verifier,now,now+10*60*1000).run();
  const url=new URL("https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize");
  url.search=new URLSearchParams({client_id:env.MICROSOFT_CLIENT_ID,response_type:"code",redirect_uri:env.MICROSOFT_REDIRECT_URI,response_mode:"query",scope:"XboxLive.signin offline_access",state,code_challenge:challenge,code_challenge_method:"S256"}).toString();
  return request.method==="POST"?json({authorizationUrl:url.toString()}):Response.redirect(url.toString(),302);
}
async function microsoftCallback(request,env){
  const u=new URL(request.url),state=u.searchParams.get("state"),code=u.searchParams.get("code");
  if(!state||!code||!env.MICROSOFT_CLIENT_ID||!env.MICROSOFT_REDIRECT_URI)return redirect(request,"error");
  const loginState=await env.DB.prepare("SELECT code_verifier FROM minecraft_login_states WHERE state_hash=?").bind(await hash(state)).first();
  if(loginState)return finishMinecraftLogin(request,env,state,code);
  const stateHash=await hash(state),record=await env.DB.prepare("SELECT account_id,code_verifier,expires_at FROM oauth_states WHERE state_hash=? AND provider='microsoft_minecraft'").bind(stateHash).first();
  await env.DB.prepare("DELETE FROM oauth_states WHERE state_hash=?").bind(stateHash).run();
  if(!record||record.expires_at<=Date.now())return redirect(request,"expired");
  try{
    const form=new URLSearchParams({client_id:env.MICROSOFT_CLIENT_ID,grant_type:"authorization_code",code,redirect_uri:env.MICROSOFT_REDIRECT_URI,code_verifier:record.code_verifier,scope:"XboxLive.signin offline_access"});
    const tokenResponse=await fetch("https://login.microsoftonline.com/consumers/oauth2/v2.0/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:form});
    const ms=await tokenResponse.json();if(!tokenResponse.ok||!ms.access_token)return redirect(request,"oauth_failed");
    const xbl=await postJson("https://user.auth.xboxlive.com/user/authenticate",{Properties:{AuthMethod:"RPS",SiteName:"user.auth.xboxlive.com",RpsTicket:"d="+ms.access_token},RelyingParty:"http://auth.xboxlive.com",TokenType:"JWT"});
    const xui=xbl.DisplayClaims?.xui?.[0],uhs=xui?.uhs;if(!xbl.Token||!uhs)return redirect(request,"xbox_failed");
    const xsts=await postJson("https://xsts.auth.xboxlive.com/xsts/authorize",{Properties:{SandboxId:"RETAIL",UserTokens:[xbl.Token]},RelyingParty:"rp://api.minecraftservices.com/",TokenType:"JWT"});
    const xstsToken=xsts.Token;if(!xstsToken)return redirect(request,"xsts_failed");
    const mc=await postJson("https://api.minecraftservices.com/authentication/login_with_xbox",{identityToken:"XBL3.0 x="+uhs+";"+xstsToken});
    if(!mc.access_token)return redirect(request,"minecraft_auth_failed");
    const profileResponse=await fetch("https://api.minecraftservices.com/minecraft/profile",{headers:{authorization:"Bearer "+mc.access_token,accept:"application/json"}});
    const profile=await profileResponse.json();if(!profileResponse.ok||!/^[0-9a-f]{32}$/i.test(profile.id??"")||typeof profile.name!=="string")return redirect(request,"java_profile_missing");
    const subject=profile.id.toLowerCase(),existing=await env.DB.prepare("SELECT account_id FROM external_identities WHERE provider='minecraft_java' AND subject_id=?").bind(subject).first();
    if(existing&&existing.account_id!==record.account_id)return redirect(request,"identity_already_linked");
    const id=crypto.randomUUID();
    await env.DB.prepare("INSERT INTO external_identities (id,account_id,provider,subject_id,display_name,linked_at) VALUES (?,?, 'minecraft_java',?,?,?) ON CONFLICT(account_id,provider) DO UPDATE SET subject_id=excluded.subject_id,display_name=excluded.display_name,linked_at=excluded.linked_at")
      .bind(id,record.account_id,subject,profile.name,Date.now()).run();
    return redirect(request,"linked");
  }catch{return redirect(request,"link_failed");}
}
export async function handleIntegrations(request,env,url){
  const path=url.pathname,method=request.method;
  if((method==="GET"||method==="POST")&&path==="/v1/auth/minecraft/start")return minecraftLoginStart(request,env);
  if(method==="POST"&&path==="/v1/auth/minecraft/complete")return completeMinecraftLogin(request,env);
  if((method==="GET"||method==="POST")&&path==="/v1/auth/microsoft/start")return microsoftStart(request,env);
  if(method==="GET"&&path==="/v1/auth/microsoft/callback")return microsoftCallback(request,env);
  if(path==="/v1/me/identities"&&method==="GET"){
    const me=await currentAccount(request,env);if(!me)return json({error:"UNAUTHORIZED"},401);
    const rows=await env.DB.prepare("SELECT provider,subject_id,display_name,linked_at FROM external_identities WHERE account_id=?").bind(me.id).all();
    return json({identities:rows.results??[]});
  }
  if(path==="/v1/me/identities/minecraft"&&method==="DELETE"){
    const me=await currentAccount(request,env);if(!me)return json({error:"UNAUTHORIZED"},401);
    const r=await env.DB.prepare("DELETE FROM external_identities WHERE account_id=? AND provider='minecraft_java'").bind(me.id).run();
    return json({unlinked:(r.meta?.changes??0)>0});
  }
  return null;
}
