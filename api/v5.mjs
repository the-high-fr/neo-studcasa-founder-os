import { createHmac, timingSafeEqual, createHash } from "node:crypto";

const COOKIE = "__Host-neo_demo";
const TTL = 60 * 60 * 8;
import HTML from "../lib/v5-app.mjs";

const HEADERS = {"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store, max-age=0","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY"};
function same(a,b){
  const digest = s => createHash("sha256").update(String(s)).digest();
  return timingSafeEqual(digest(a),digest(b));
}
function sign(value, key){return createHmac("sha256",key).update(value).digest("base64url")}
function validCookie(request,key){
  const token=(request.headers.get("cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
  if(!token) return false;
  const [exp,sig,extra]=token.split(".");
  if(extra!==undefined||!/^\d+$/.test(exp)||!sig||Number(exp)<Math.floor(Date.now()/1000)||Number(exp)>Math.floor(Date.now()/1000)+TTL+60) return false;
  return same(sig, sign(exp,key));
}
function form(error=false){
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>NEO — Accès à la démo</title><style>
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f4fa;color:#171729;font:16px system-ui,sans-serif;padding:24px}main{width:100%;max-width:440px;background:white;border:1px solid #e3e1ec;border-radius:22px;padding:36px;box-shadow:0 12px 45px #25204613}strong{font-size:38px;letter-spacing:-.08em}strong span{color:#6550d8}h1{font-size:26px;margin:22px 0 8px}p{color:#5d5e71;line-height:1.55}label{display:block;font-weight:600;margin:24px 0 8px}input,button{width:100%;font:inherit;border-radius:9px;padding:13px;border:1px solid #cac8d7}button{background:#5239d4;color:white;font-weight:650;border:0;margin-top:12px;cursor:pointer}input:focus{outline:2px solid #6650d8}.error{color:#b42318}</style></head><body><main><strong>neo<span>.</span></strong><h1>Student Founder OS</h1><p>Accès réservé à la démonstration NEO × StudCasa.</p><form method="post" action="/api/v5"><label for="password">Mot de passe</label><input id="password" name="password" type="password" autocomplete="current-password" maxlength="128" required autofocus>${error?'<p role="alert" class="error">Mot de passe incorrect.</p>':''}<button type="submit">Accéder à la démo</button></form></main></body></html>`;
}
function reply(body,status=200,extra={}){return new Response(body,{status,headers:{...HEADERS,...extra}})}
function config(){
  const password=process.env.NEO_DEMO_PASSWORD||"";
  const secret=process.env.NEO_SESSION_SECRET||"";
  return {isPublic:false,password,secret,ready:password.length>0&&secret.length>=32};
}
export function GET(request){
  const c=config();
  if(c.isPublic) return reply(HTML);
  if(!c.ready) return reply("Accès désactivé : configuration requise.",503);
  // Bind the signature to the password so rotating it invalidates existing sessions.
  const key=sign(c.password,c.secret);
  return validCookie(request,key)?reply(HTML):reply(form());
}
export async function POST(request){
  const c=config();
  if(c.isPublic) return new Response(null,{status:303,headers:{...HEADERS,Location:"/v5"}});
  if(!c.ready) return reply("Accès désactivé : configuration requise.",503);
  if(!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))return reply(form(true),400);
  const bytes=await request.text();
  if(bytes.length>1024)return reply(form(true),400);
  const supplied=new URLSearchParams(bytes).get("password")||"";
  if(!supplied||supplied.length>128||!same(supplied,c.password))return reply(form(true),401);
  const exp=String(Math.floor(Date.now()/1000)+TTL);
  const token=exp+"."+sign(exp,sign(c.password,c.secret));
  return new Response(null,{status:303,headers:{...HEADERS,Location:"/v5","Set-Cookie":COOKIE+"="+token+"; Path=/; Max-Age="+TTL+"; Secure; HttpOnly; SameSite=Lax"}});
}
export function HEAD(request){
  const r=GET(request);
  return new Response(null,{status:r.status,headers:r.headers});
}
