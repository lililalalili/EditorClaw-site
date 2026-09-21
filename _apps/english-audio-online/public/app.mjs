import {bookLabel,compareTracks,normalize} from './catalog.mjs';
import {parseIntent,resolveIntent} from './intent.mjs';
import {StreamPlayer} from './stream-player.mjs';
const $=id=>document.getElementById(id),SpeechAPI=window.SpeechRecognition||window.webkitSpeechRecognition;
let tracks=[],user=null,prefix='',filter='all',favorites=new Set(),recent=[],recognition=null,voiceConsent=false,voiceToken=0,seekActive=false,bookmarkAt=0,sessionTimer;
function read(key,fallback){try{return JSON.parse(localStorage.getItem(prefix+key))??fallback;}catch{return fallback;}}
function write(key,value){if(!prefix)return;try{localStorage.setItem(prefix+key,JSON.stringify(value));}catch{}}
function message(text,error=false){$('feedback').textContent=text;$('feedback').classList.toggle('error',error);}
function element(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
function stopVoice(){++voiceToken;recognition?.abort();recognition=null;$('voice').textContent='语音输入';}
function lock(text){clearTimeout(sessionTimer);stopVoice();user=null;player.reset();tracks=[];favorites.clear();recent=[];$('library').replaceChildren();$('candidates').replaceChildren();$('candidates').hidden=true;$('track-count').textContent='需登录';$('account').textContent='未登录';$('execute').disabled=true;$('voice').disabled=true;document.querySelectorAll('[data-example]').forEach(b=>b.disabled=true);$('login-again').hidden=false;message(text,true);}
async function api(path){
  const r=await fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'manual'});
  if(r.type==='opaqueredirect'||r.status===401||r.status===403){lock('登录已过期或账号无权访问，请重新登录。');throw Error('需要重新登录。');}
  if(!r.ok){let text='服务暂时不可用。';try{text=(await r.json()).error||text;}catch{}throw Error(text);}
  return r.json();
}
async function checkSession(){
  if(!user)return;
  try{const current=await api('/api/session');if(current.email!==user.email){lock('登录账号已改变，请重新打开播放器。');return;}user=current;armSession();}
  catch(error){if(user)lock('暂时无法验证登录，请联网后重新打开播放器。');}
}
function armSession(){clearTimeout(sessionTimer);sessionTimer=setTimeout(checkSession,Math.max(1000,Math.min(60000,user.expiresAt*1000-Date.now())));}
const format=seconds=>{const t=Number.isFinite(seconds)?Math.max(0,Math.floor(seconds)):0;return `${Math.floor(t/60)}:${String(t%60).padStart(2,'0')}`;};
const player=new StreamPlayer($('audio'),{onChange:renderPlayer,onError:text=>{message(text,true);checkSession();},onPlayed:track=>{recent=[track.id,...recent.filter(x=>x!==track.id)].slice(0,30);write('recent',recent);renderLibrary();}});
function renderPlayer(p){
  $('player-title').textContent=p.track?.title||'一段音频，一点进步';$('player-source').textContent=p.track?bookLabel(p.track.book)+' · '+p.track.section:'选一篇，开始今天的练习。';
  $('player-state').textContent=({empty:'准备聆听',playing:'正在播放',loading:'正在加载',paused:'已暂停',stopped:'已停止',error:'播放失败'})[p.state];
  $('toggle').textContent=p.state==='playing'?'暂停':'播放';for(const id of ['toggle','replay','stop','favorite-current'])$(id).disabled=!p.track||!user;
  const duration=p.audio.duration,position=p.audio.currentTime;$('seek').disabled=!p.track||!Number.isFinite(duration)||duration<=0;
  if(!seekActive)$('seek').value=duration>0?String(position/duration*1000):'0';$('elapsed').textContent=format(position);$('duration').textContent=format(duration);
  $('favorite-current').textContent=p.track&&favorites.has(p.track.id)?'★ 已收藏':'☆ 收藏';
  if(p.track&&Date.now()-bookmarkAt>3000){write('bookmark',{id:p.track.id,position});bookmarkAt=Date.now();}
}
function choose(track){if(!user)return;stopVoice();$('candidates').hidden=true;message('已选择：'+track.title);player.select(track);}
function favorite(track){favorites.has(track.id)?favorites.delete(track.id):favorites.add(track.id);write('favorites',[...favorites]);renderPlayer(player);renderLibrary();}
function trackRow(track,source=false){const row=element('div',null,'track-row'),play=element('button',track.title,'track-play'),star=element('button',favorites.has(track.id)?'★':'☆','track-star');play.title=track.path;if(source)play.append(element('small',bookLabel(track.book)));play.addEventListener('click',()=>choose(track));star.setAttribute('aria-label','收藏 '+track.title);star.setAttribute('aria-pressed',String(favorites.has(track.id)));star.addEventListener('click',()=>favorite(track));row.append(play,star);return row;}
function renderLibrary(){
  const root=$('library'),q=normalize($('search').value),book=$('book-filter').value,open=new Set([...root.querySelectorAll('details[open]')].map(x=>x.dataset.book));
  const list=tracks.filter(t=>(!book||t.book===book)&&(filter!=='favorites'||favorites.has(t.id))&&(filter!=='recent'||recent.includes(t.id))&&(!q||[t.title,t.section,t.book,...t.aliases].some(s=>normalize(s).includes(q))));root.replaceChildren();
  if(!list.length){root.append(element('p','暂无匹配音频。','empty-state'));return;}
  if(filter==='recent'){list.sort((a,b)=>recent.indexOf(a.id)-recent.indexOf(b.id)).forEach(t=>root.append(trackRow(t,true)));return;}
  for(const b of [...new Set(list.map(t=>t.book))]){const group=element('details',null,'book-group'),subset=list.filter(t=>t.book===b),summary=element('summary',bookLabel(b));group.dataset.book=b;group.open=Boolean(q||book||filter==='favorites'||open.has(b));summary.title=b;summary.append(element('span',subset.length+' 篇'));group.append(summary);const sections=[...new Set(subset.map(t=>t.section))].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));sections.sort((a,b)=>a==='Starter'?-1:b==='Starter'?1:0);for(const section of sections){group.append(element('h3',section,'section-name'));subset.filter(t=>t.section===section).sort(compareTracks).forEach(t=>group.append(trackRow(t)));}root.append(group);}
}
function execute(raw=$('command').value){
  if(!user)return;stopVoice();$('candidates').hidden=true;const intent=parseIntent(raw);
  if(intent.action==='unknown')return message(intent.message,true);
  if(intent.action!=='play'){if(!player.track)return message('请先选择一篇音频。',true);player[intent.action]();return message(({pause:'已暂停。',resume:'继续播放。',replay:'从头重播。',stop:'已停止。'})[intent.action]);}
  const result=resolveIntent(intent,tracks);
  if(result.exact&&result.tracks.length===1)return choose(result.tracks[0]);
  if(!result.tracks.length)return message('没有找到对应音频，请检查单元、栏目或来源。',true);
  player.pause();message(result.exact?'找到多个结果，请选择。':'找到相近标题，请确认。');const root=$('candidates');root.replaceChildren();root.hidden=false;
  for(const t of result.tracks){const b=element('button',t.title);b.append(element('small',bookLabel(t.book)+' · '+t.path));b.addEventListener('click',()=>choose(t));root.append(b);}
}
$('execute').addEventListener('click',()=>execute());$('command').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();execute();}});
document.querySelectorAll('[data-example]').forEach(b=>b.addEventListener('click',()=>{$('command').value=b.dataset.example;execute();}));
$('search').addEventListener('input',renderLibrary);$('book-filter').addEventListener('change',renderLibrary);
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderLibrary();}));
for(const action of ['stop','replay'])$(action).addEventListener('click',()=>{stopVoice();player[action]();});$('toggle').addEventListener('click',()=>{stopVoice();player.audio.paused?player.resume():player.pause();});
$('seek').addEventListener('input',()=>{seekActive=true;$('elapsed').textContent=format(Number($('seek').value)/1000*player.audio.duration);});$('seek').addEventListener('change',()=>{player.audio.currentTime=Number($('seek').value)/1000*player.audio.duration;seekActive=false;});
$('speed').addEventListener('change',()=>{player.audio.defaultPlaybackRate=player.audio.playbackRate=Number($('speed').value);});$('loop').addEventListener('change',()=>player.audio.loop=$('loop').checked);$('favorite-current').addEventListener('click',()=>{if(player.track)favorite(player.track);});
$('logout').addEventListener('click',()=>{lock('已停止播放，正在退出登录…');location.assign('/cdn-cgi/access/logout');});
function startVoice(){
  if(!SpeechAPI||!user)return;stopVoice();player.pause();const token=voiceToken,r=new SpeechAPI();recognition=r;r.lang=$('speech-language').value;r.interimResults=true;r.continuous=false;let submitted=false,failed=false;
  $('voice').textContent='结束语音';message('正在聆听，说完后自动执行…');
  r.onresult=e=>{if(token!==voiceToken)return;let transcript='',final=false;for(const result of e.results){transcript+=result[0].transcript;final ||=result.isFinal;}$('command').value=transcript;if(final&&!submitted){submitted=true;execute(transcript);}};
  r.onerror=()=>{failed=true;if(token===voiceToken)message('语音识别暂不可用，请用文字输入或键盘听写。',true);};
  r.onend=()=>{if(token!==voiceToken)return;recognition=null;$('voice').textContent='语音输入';if(!submitted&&!failed)message('可以编辑识别文字后点“开始点播”。');};
  try{r.start();}catch{recognition=null;$('voice').textContent='语音输入';message('无法开始语音识别，请用文字输入。',true);}
}
$('voice').addEventListener('click',()=>{if(recognition)return recognition.stop();voiceConsent?startVoice():$('voice-dialog').showModal();});$('voice-no').addEventListener('click',()=>$('voice-dialog').close());$('voice-yes').addEventListener('click',()=>{$('voice-dialog').close();voiceConsent=true;startVoice();});
if(!SpeechAPI)$('voice-hint').textContent='此浏览器不支持网页语音识别，请使用键盘听写或文字输入。';
window.addEventListener('offline',()=>{$('connection').textContent='网络已断开';player.pause();message('网络已断开，请联网后继续。',true);});window.addEventListener('online',()=>{$('connection').textContent='网络已连接';checkSession();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSession();});
window.addEventListener('pagehide',()=>{stopVoice();if(player.track)write('bookmark',{id:player.track.id,position:player.audio.currentTime});player.reset();});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
try{
  user=await api('/api/session');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user.email));prefix='editorclaw-online-'+[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')+'-';
  favorites=new Set(read('favorites',[]));recent=read('recent',[]);
  const catalog=await api('/api/catalog');
  if(catalog.version!==1||!Array.isArray(catalog.tracks)||catalog.tracks.length>2000||catalog.tracks.some(t=>!t.id||!t.path||!t.title||!t.book||!Array.isArray(t.aliases)||!/^[a-f0-9]{64}$/.test(t.mediaId)))throw Error('曲库格式不正确，请联系管理员。');
  tracks=catalog.tracks.sort(compareTracks);$('account').textContent=user.email;$('track-count').textContent=tracks.length+' 篇';
  for(const b of [...new Set(tracks.map(t=>t.book))])$('book-filter').append(new Option(bookLabel(b),b));renderLibrary();$('execute').disabled=false;$('voice').disabled=!SpeechAPI;document.querySelectorAll('[data-example]').forEach(b=>b.disabled=false);
  const bookmark=read('bookmark',null),last=tracks.find(t=>t.id===bookmark?.id);if(last)player.select(last,{autoplay:false,position:bookmark.position||0});
  message(`已登录，${tracks.length} 篇音频可以点播。`);armSession();
}catch(error){lock(error.message||'无法加载音频库，请重新登录。');}
