import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
export const root=fileURLToPath(new URL('../',import.meta.url));
export async function settings(){return JSON.parse(await readFile(root+'deployment-settings.private.json','utf8'));}
export function validateSettings(s){
  if(!/^[a-f0-9]{32}$/.test(s.accountId||''))throw Error('请填写 Cloudflare Account ID。');
  if(!/^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(s.host||''))throw Error('请填写正式域名。');
  if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(s.teamDomain||''))throw Error('请填写 Access 团队域名。');
  if(!/^[a-f0-9]{64}$/.test(s.audience||''))throw Error('请填写 Access 应用的 AUD。');
  if(!Array.isArray(s.allowedEmails)||!s.allowedEmails.length||s.allowedEmails.some(e=>!/^\S+@\S+\.\S+$/.test(e)))throw Error('请填写允许登录的邮箱。');
  if(!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(s.bucket||''))throw Error('请填写 R2 bucket 名称。');
  return s;
}
export function command(args,{input,capture=false}={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[root+'node_modules/wrangler/bin/wrangler.js',...args],{
      cwd:root,env:{...process.env,WRANGLER_SEND_METRICS:'false'},stdio:[input!==undefined?'pipe':'inherit',capture?'pipe':'inherit',capture?'pipe':'inherit']
    });let output='';
    if(capture){child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);}
    if(input!==undefined)child.stdin.end(input);
    child.on('error',reject);child.on('close',code=>code===0?resolve(output):reject(Error(`Wrangler 操作失败（退出码 ${code}）。请在自己的终端查看账户权限和配置。`)));
  });
}
export function assertPrivateBucket(devOutput,domainOutput){
  if(!devOutput.includes('Public access via the r2.dev URL is disabled.')||!domainOutput.includes('There are no custom domains connected to this bucket.'))
    throw Error('无法确认 R2 为完全私有存储，已停止上传。请关闭 r2.dev 并移除直接绑定到 R2 的域名。播放器域名应绑定 Worker。');
}
