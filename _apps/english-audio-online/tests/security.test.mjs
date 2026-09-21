import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {generateKeyPair,exportJWK,createLocalJWKSet,SignJWT} from 'jose';
import {createApp,parseRange} from '../src/worker.mjs';
import {assertPrivateBucket} from '../scripts/common.mjs';

const pair=await generateKeyPair('RS256'),publicJWK=await exportJWK(pair.publicKey);publicJWK.kid='test-key';
const keys=createLocalJWKSet({keys:[publicJWK]}),app=createApp(keys);
let emails=['first@example.com','second@example.com','third@example.com'];
try{emails=JSON.parse(await readFile(new URL('../deployment-settings.private.json',import.meta.url),'utf8')).allowedEmails;}catch{}
const env={ACCESS_TEAM_DOMAIN:'https://test-team.cloudflareaccess.com',ACCESS_AUD:'app-audience',CANONICAL_HOST:'audio.example.com',ALLOWED_EMAILS:emails.join(',')};
async function token(overrides={},key=pair.privateKey,alg='RS256'){
  return new SignJWT({email:emails[0],type:'app',iss:env.ACCESS_TEAM_DOMAIN,aud:env.ACCESS_AUD,sub:'user-id',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,...overrides}).setProtectedHeader({alg,kid:'test-key'}).sign(key);
}
const id='a'.repeat(64),bytes=new TextEncoder().encode('0123456789');
function fixture(){
  const counts={head:0,get:0,assets:0};
  const context={...env,AUDIO:{
    async head(key){counts.head++;return key===`audio/${id}.mp3`?{size:10,etag:'abc',httpEtag:'"abc"'}:null;},
    async get(key,options){counts.get++;if(key==='catalog.json')return {body:JSON.stringify({version:1,tracks:[]})};const range=options?.range;return {body:range?bytes.slice(range.offset,range.offset+range.length):bytes};}
  },ASSETS:{async fetch(){counts.assets++;return new Response('<h1>private app</h1>',{headers:{'Content-Type':'text/html'}});}}};
  return {context,counts};
}
const request=(path,jwt,options={})=>new Request('https://audio.example.com'+path,{...options,headers:{...(jwt?{'Cf-Access-Jwt-Assertion':jwt}:{}),...options.headers}});
test('anonymous clients cannot read HTML, catalog, audio, HEAD or alternate paths',async()=>{
  for(const path of ['/','/app.mjs','/api/catalog',`/api/audio/${id}.mp3`,'/catalog.json','/audio/private.mp3'])for(const method of ['GET','HEAD']){
    const f=fixture(),r=await app.fetch(request(path,null,{method}),f.context);assert.equal(r.status,401);assert.deepEqual(f.counts,{head:0,get:0,assets:0});assert.match(r.headers.get('Cache-Control'),/no-store/);
  }
});
test('all three configured email identities may access the app and session',async()=>{
  assert.equal(emails.length,3);
  for(const email of emails){const jwt=await token({email}),f=fixture();assert.equal((await app.fetch(request('/',jwt),f.context)).status,200);const r=await app.fetch(request('/api/session',jwt),f.context);assert.equal((await r.json()).email,email);}
});
test('valid signatures still require a white-listed human account',async()=>{
  for(const claims of [{email:'outsider@example.com'},{email:emails[0]+'.attacker.example'},{email:'',type:'service'},{email:emails[0],type:'service'}]){
    const f=fixture(),r=await app.fetch(request('/api/catalog',await token(claims)),f.context);assert.equal(r.status,403);assert.equal(f.counts.get,0);
  }
});
test('expired, future, wrong issuer, wrong audience, unsigned and forged tokens fail',async()=>{
  const wrongPair=await generateKeyPair('RS256');
  const tokens=[await token({exp:1}),await token({nbf:Math.floor(Date.now()/1000)+600}),await token({iss:'https://evil.example'}),await token({aud:'another-app'}),await token({},wrongPair.privateKey),await token({},new Uint8Array(32).fill(7),'HS256'),'eyJhbGciOiJub25lIn0.eyJlbWFpbCI6ImFkbWluIn0.'];
  for(const jwt of tokens){const f=fixture(),r=await app.fetch(request('/api/catalog',jwt),f.context);assert.equal(r.status,401);assert.equal(f.counts.get,0);}
});
test('trusted-looking email headers alone do not authenticate',async()=>{
  const f=fixture(),r=await app.fetch(request('/api/catalog',null,{headers:{'Cf-Access-Authenticated-User-Email':emails[0],Cookie:'CF_Authorization=forged'}}),f.context);assert.equal(r.status,401);assert.equal(f.counts.get,0);
});
test('missing deployment configuration and alternative hosts fail closed',async()=>{
  const jwt=await token();for(const name of ['ACCESS_AUD','ACCESS_TEAM_DOMAIN','ALLOWED_EMAILS','CANONICAL_HOST']){const f=fixture();f.context[name]='';assert.equal((await app.fetch(request('/',jwt),f.context)).status,503);assert.equal(f.counts.assets,0);}
  const f=fixture();assert.equal((await app.fetch(new Request('https://bypass.workers.dev/',{headers:{'Cf-Access-Jwt-Assertion':jwt}}),f.context)).status,403);
});
test('authenticated audio implements byte ranges, HEAD, suffixes and seek errors',async()=>{
  const jwt=await token();
  for(const [range,status,expected,contentRange] of [[null,200,'0123456789',null],['bytes=0-1',206,'01','bytes 0-1/10'],['bytes=3-',206,'3456789','bytes 3-9/10'],['bytes=-3',206,'789','bytes 7-9/10'],['bytes=8-99',206,'89','bytes 8-9/10']]){
    const f=fixture(),r=await app.fetch(request(`/api/audio/${id}.mp3`,jwt,{headers:range?{Range:range}:{}}),f.context);assert.equal(r.status,status);assert.equal(await r.text(),expected);assert.equal(r.headers.get('Content-Range'),contentRange);assert.equal(r.headers.get('Content-Length'),String(expected.length));assert.match(r.headers.get('Cache-Control'),/private, no-store/);assert.equal(r.headers.get('Access-Control-Allow-Origin'),null);
  }
  const f=fixture(),head=await app.fetch(request(`/api/audio/${id}.mp3`,jwt,{method:'HEAD',headers:{Range:'bytes=0-1'}}),f.context);assert.equal(head.status,200);assert.equal(head.headers.get('Content-Length'),'10');assert.equal(await head.text(),'');assert.equal(f.counts.get,0);
  for(const range of ['bytes=10-','bytes=4-2','bytes=0-1,3-4','bytes=-0','bytes=foo','bytes=9007199254740992-']){const f=fixture(),r=await app.fetch(request(`/api/audio/${id}.mp3`,jwt,{headers:{Range:range}}),f.context);assert.equal(r.status,416);assert.equal(r.headers.get('Content-Range'),'bytes */10');assert.equal(f.counts.get,0);}
});
test('If-Range mismatch sends complete audio; write methods and cross-site reads denied',async()=>{
  const jwt=await token(),f=fixture();const r=await app.fetch(request(`/api/audio/${id}.mp3`,jwt,{headers:{Range:'bytes=2-3','If-Range':'"stale"'}}),f.context);assert.equal(r.status,200);assert.equal(await r.text(),'0123456789');
  for(const method of ['POST','PUT','DELETE'])assert.equal((await app.fetch(request('/api/catalog',jwt,{method}),fixture().context)).status,405);
  const cross=fixture();assert.equal((await app.fetch(request(`/api/audio/${id}.mp3`,jwt,{headers:{'Sec-Fetch-Site':'cross-site'}}),cross.context)).status,403);assert.equal(cross.counts.get,0);
  assert.equal((await app.fetch(request('/',jwt,{headers:{'Sec-Fetch-Site':'cross-site'}}),fixture().context)).status,200);
});
test('uploader refuses public or unverified bucket states',()=>{
  const disabled='Public access via the r2.dev URL is disabled.',none='There are no custom domains connected to this bucket.';
  assert.doesNotThrow(()=>assertPrivateBucket(disabled,none));
  for(const pair of [['Public access is enabled.',none],[disabled,'audio.example.com'],['',none],[disabled,'']])assert.throws(()=>assertPrivateBucket(...pair));
});
test('deployment config requires auth before static assets and closes preview endpoints',async()=>{
  const config=JSON.parse(await readFile(new URL('../wrangler.jsonc',import.meta.url),'utf8'));assert.equal(config.assets.run_worker_first,true);assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);assert.equal(config.vars,undefined);
});
