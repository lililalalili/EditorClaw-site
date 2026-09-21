import {authenticate,AccessError} from './auth.mjs';

const CSP="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export function secure(response){
  const headers=new Headers(response.headers);
  for(const [key,value] of Object.entries({
    'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store',
    'Vary':'Cookie, Cf-Access-Jwt-Assertion','Content-Security-Policy':CSP,'Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin',
    'Permissions-Policy':'microphone=(self), camera=(), geolocation=()'
  }))headers.set(key,value);
  headers.delete('Access-Control-Allow-Origin');
  return new Response(response.body,{status:response.status,headers});
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8'}});
export function parseRange(header,size){
  if(!header)return null;
  const match=/^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if(!match||(!match[1]&&!match[2])||size<1)throw new AccessError(416,'无效的音频范围。');
  let start,end;
  if(!match[1]){const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)throw new AccessError(416,'无效的音频范围。');start=Math.max(0,size-suffix);end=size-1;}
  else{start=Number(match[1]);end=match[2]?Number(match[2]):size-1;if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start)throw new AccessError(416,'无效的音频范围。');end=Math.min(end,size-1);}
  return {offset:start,length:end-start+1};
}
async function audioResponse(request,bucket,key){
  const head=await bucket.head(key);
  if(!head)return json({error:'未找到这篇音频。'},404);
  const headers=new Headers({'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Content-Length':String(head.size),'ETag':head.httpEtag});
  if(request.method==='HEAD')return new Response(null,{headers});
  let range;
  try{range=parseRange(request.headers.get('Range'),head.size);}
  catch(error){headers.set('Content-Range',`bytes */${head.size}`);headers.delete('Content-Length');return new Response(null,{status:416,headers});}
  // If-Range mismatches require the full object, not a partial stale response.
  if(request.headers.has('If-Range')&&request.headers.get('If-Range')!==head.httpEtag)range=null;
  const object=await bucket.get(key,{...(range?{range}:{}),onlyIf:{etagMatches:head.etag}});
  if(!object||!object.body)return json({error:'音频正在更新，请重新选择。'},409);
  if(range){headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${head.size}`);headers.set('Content-Length',String(range.length));}
  return new Response(object.body,{status:range?206:200,headers});
}
// Test injection replaces ONLY the JWKS resolver; production always verifies signatures.
export function createApp(keys){
  return {async fetch(request,env){
    try{
      const user=await authenticate(request,env,keys);
      if(!['GET','HEAD'].includes(request.method))return secure(new Response(null,{status:405,headers:{Allow:'GET, HEAD'}}));
      const path=new URL(request.url).pathname;
      // Access login redirects are cross-site navigations; allow the authenticated page.
      if(path.startsWith('/api/')&&request.headers.get('Sec-Fetch-Site')==='cross-site')throw new AccessError(403,'请从播放器页面访问音频。');
      if(path==='/api/session')return secure(json(user));
      if(path==='/api/catalog'){
        const object=await env.AUDIO.get('catalog.json');
        if(!object)return secure(json({error:'音频库尚未上传，请联系管理员。'},503));
        return secure(new Response(request.method==='HEAD'?null:object.body,{headers:{'Content-Type':'application/json; charset=utf-8'}}));
      }
      const match=/^\/api\/audio\/([a-f0-9]{64})\.mp3$/.exec(path);
      if(match)return secure(await audioResponse(request,env.AUDIO,`audio/${match[1]}.mp3`));
      if(path.startsWith('/api/'))return secure(json({error:'接口不存在。'},404));
      return secure(await env.ASSETS.fetch(request));
    }catch(error){return secure(json({error:error instanceof AccessError?error.message:'服务暂时不可用，请稍后重试。'},error instanceof AccessError?error.status:503));}
  }};
}
export default createApp();
