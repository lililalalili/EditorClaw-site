import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {root,settings,validateSettings,command} from './common.mjs';
const s=validateSettings(await settings()),config=JSON.parse(await readFile(root+'wrangler.private.json','utf8'));
if(config.account_id!==s.accountId||config.vars?.CANONICAL_HOST!==s.host||config.vars?.ACCESS_AUD!==s.audience||config.vars?.ACCESS_TEAM_DOMAIN!==s.teamDomain||config.r2_buckets?.[0]?.bucket_name!==s.bucket||config.assets?.run_worker_first!==true||config.workers_dev!==false||config.preview_urls!==false)
  throw Error('配置不一致或存在绕过风险。请重新运行 npm run configure。');
const build=spawnSync(process.execPath,[root+'scripts/build.mjs'],{cwd:root,stdio:'inherit'});if(build.status!==0)process.exit(build.status||1);
await command(['deploy','--config','wrangler.private.json']);
// The first deployment returns 503 until this required secret is present.
await command(['secret','put','ALLOWED_EMAILS','--config','wrangler.private.json'],{input:s.allowedEmails.join(',')+'\n'});
console.log(`代码与邮箱白名单已提交部署。请验收 https://${s.host}/ 的登录和音频访问。`);
