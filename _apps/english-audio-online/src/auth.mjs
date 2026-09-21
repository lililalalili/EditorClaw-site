import {createRemoteJWKSet,jwtVerify} from 'jose';

export class AccessError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
let cachedIssuer,cachedKeys;
export function accessConfig(env){
  const issuer=String(env.ACCESS_TEAM_DOMAIN||'').replace(/\/$/,'');
  const audience=String(env.ACCESS_AUD||'');
  const host=String(env.CANONICAL_HOST||'').toLowerCase();
  const emails=String(env.ALLOWED_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)||!audience||!host||host.includes('/')||!emails.length||emails.some(e=>!/^\S+@\S+\.\S+$/.test(e)))
    throw new AccessError(503,'此站点尚未完成访问权限配置。');
  return {issuer,audience,host,emails:new Set(emails)};
}
export async function authenticate(request,env,keys){
  const config=accessConfig(env);
  if(new URL(request.url).hostname!==config.host)throw new AccessError(403,'请使用配置的正式网址。');
  const token=request.headers.get('Cf-Access-Jwt-Assertion');
  if(!token||token.length>16384)throw new AccessError(401,'请先登录后再播放。');
  if(!keys){
    if(cachedIssuer!==config.issuer){cachedIssuer=config.issuer;cachedKeys=createRemoteJWKSet(new URL(config.issuer+'/cdn-cgi/access/certs'),{timeoutDuration:5000,cooldownDuration:30000,cacheMaxAge:600000});}
    keys=cachedKeys;
  }
  let payload;
  try{({payload}=await jwtVerify(token,keys,{issuer:config.issuer,audience:config.audience,algorithms:['RS256'],requiredClaims:['exp','iat','sub','email'],clockTolerance:5}));}
  catch{throw new AccessError(401,'登录已过期或无法验证，请重新登录。');}
  const email=typeof payload.email==='string'?payload.email.trim().toLowerCase():'';
  if(payload.type!=='app'||!config.emails.has(email))throw new AccessError(403,'此账号没有音频访问权限。');
  return {email,expiresAt:payload.exp};
}
