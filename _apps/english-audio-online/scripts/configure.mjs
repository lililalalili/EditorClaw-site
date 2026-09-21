import {createInterface} from 'node:readline/promises';
import {readFile,writeFile} from 'node:fs/promises';
import {root,validateSettings} from './common.mjs';
let previous={};try{previous=JSON.parse(await readFile(root+'deployment-settings.private.json','utf8'));}catch{}
const rl=createInterface({input:process.stdin,output:process.stdout});
async function ask(label,old=''){const answer=(await rl.question(`${label}${old?' ['+old+']':''}: `)).trim();return answer||old;}
try{
  const s={
    accountId:await ask('Cloudflare Account ID',previous.accountId),
    host:await ask('播放器网址（只填域名）',previous.host||'audio.editorclaw.ai'),
    teamDomain:await ask('Access 团队域名（https://团队.cloudflareaccess.com）',previous.teamDomain),
    audience:await ask('Access 应用 AUD',previous.audience),
    bucket:await ask('私有 R2 bucket 名称',previous.bucket||'editorclaw-textbook-audio-private'),
    allowedEmails:(await ask('允许登录的邮箱（英文逗号分隔）',previous.allowedEmails?.join(','))).split(',').map(x=>x.trim().toLowerCase()).filter(Boolean)
  };
  validateSettings(s);await writeFile(root+'deployment-settings.private.json',JSON.stringify(s,null,2)+'\n',{mode:0o600});
  const config=JSON.parse(await readFile(root+'wrangler.jsonc','utf8'));
  config.account_id=s.accountId;config.routes=[{pattern:s.host,custom_domain:true}];config.r2_buckets[0].bucket_name=s.bucket;
  config.vars={ACCESS_TEAM_DOMAIN:s.teamDomain,ACCESS_AUD:s.audience,CANONICAL_HOST:s.host};
  await writeFile(root+'wrangler.private.json',JSON.stringify(config,null,2)+'\n',{mode:0o600});
  console.log(`配置已保存在本机；白名单共 ${s.allowedEmails.length} 个邮箱。没有向云端发送配置。`);
}finally{rl.close();}
