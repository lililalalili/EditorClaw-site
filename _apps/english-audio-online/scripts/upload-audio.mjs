import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {root,settings,validateSettings,command,assertPrivateBucket} from './common.mjs';
const s=validateSettings(await settings()),config=['--config','wrangler.private.json'];
const wranglerConfig=JSON.parse(await readFile(root+'wrangler.private.json','utf8'));
if(wranglerConfig.account_id!==s.accountId||wranglerConfig.r2_buckets?.[0]?.bucket_name!==s.bucket)throw Error('目标账号或 bucket 不一致，请重新配置。');
const catalog=JSON.parse(await readFile(root+'.private/media/catalog.json','utf8'));
if(catalog.version!==1||!Array.isArray(catalog.tracks)||!catalog.tracks.length)throw Error('先准备有效的音频库。');
// Re-hash ALL local media before any upload. No path from the archive becomes a disk path.
const ids=new Map();for(const t of catalog.tracks){if(!/^[a-f0-9]{64}$/.test(t.mediaId))throw Error('音频标识异常。');ids.set(t.mediaId,t.size);}
for(const [id,size] of ids){const bytes=await readFile(root+'.private/media/audio/'+id+'.mp3');if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==id)throw Error('本机音频被修改，请重新准备。');}
async function confirmPrivate(){
  const dev=await command(['r2','bucket','dev-url','get',s.bucket,...config],{capture:true});
  const domains=await command(['r2','bucket','domain','list',s.bucket,...config],{capture:true});
  assertPrivateBucket(dev,domains);
}
await confirmPrivate();
let n=0;
for(const id of ids.keys()){
  await command(['r2','object','put',s.bucket+'/audio/'+id+'.mp3','--file',root+'.private/media/audio/'+id+'.mp3','--content-type','audio/mpeg','--cache-control','private, no-store','--remote',...config],{capture:true});
  console.log(`上传 ${++n}/${ids.size}`);
}
await confirmPrivate();
// Publish the catalog last: interrupted uploads do not replace the working catalog.
await command(['r2','object','put',s.bucket+'/catalog.json','--file',root+'.private/media/catalog.json','--content-type','application/json','--cache-control','private, no-store','--remote',...config],{capture:true});
console.log(`私有曲库已上传：${catalog.tracks.length} 篇。R2 公开入口保持关闭。`);
