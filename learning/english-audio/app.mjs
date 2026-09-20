import {bookLabel,compareTracks,normalize} from './catalog.mjs';
import {parseIntent,resolveIntent} from './intent.mjs';
import {openDB,activeLibrary,loadTracks,loadAudio,deleteGeneration,clearLibrary} from './storage.mjs';
import {LocalPlayer} from './player.mjs';

const $=id=>document.getElementById(id);
const prefix='editorclaw-audio-';
function readLocal(key,fallback){try{return JSON.parse(localStorage.getItem(prefix+key))??fallback;}catch{return fallback;}}
function writeLocal(key,value){try{localStorage.setItem(prefix+key,JSON.stringify(value));}catch{}}
let db,meta=null,tracks=[],filter='all',favorites=new Set(readLocal('favorites',[])),recent=readLocal('recent',[]);
let worker=null,importGeneration=null,recognition=null,voiceConsent=false,voiceToken=0,isSeeking=false,lastBookmark=0;
function message(text,error=false){$('feedback').textContent=text;$('feedback').classList.toggle('error',error);}
function el(tag,text,className){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(className)n.className=className;return n;}
const format=seconds=>{const t=Number.isFinite(seconds)?Math.max(0,Math.floor(seconds)):0;return `${Math.floor(t/60)}:${String(t%60).padStart(2,'0')}`;};
const mb=bytes=>(bytes/1024/1024).toFixed(1)+' MB';
const player=new LocalPlayer($('audio'),{
  getBlob:track=>loadAudio(db,meta.generation,track.id),onError:text=>message(text,true),onChange:renderPlayer,
  onPlayed:track=>{recent=[track.id,...recent.filter(id=>id!==track.id)].slice(0,30);writeLocal('recent',recent);renderLibrary();}
});
function renderPlayer(p){
  $('player-title').textContent=p.track?.title||'一段音频，一点进步';
  $('player-source').textContent=p.track?`${bookLabel(p.track.book)} · ${p.track.section}`:'选择曲目后会显示在这里';
  $('player-state').textContent=({empty:'准备聆听',loading:'正在加载',playing:'正在播放',paused:'已暂停',stopped:'已停止',error:'播放失败'})[p.state];
  $('toggle').textContent=p.state==='playing'?'暂停':'播放';
  for(const id of ['toggle','replay','stop','favorite-current'])$(id).disabled=!p.url;
  const duration=p.audio.duration,position=p.audio.currentTime;
  $('seek').disabled=!p.url||!Number.isFinite(duration)||duration<=0;
  if(!isSeeking)$('seek').value=duration>0?String(position/duration*1000):'0';
  $('elapsed').textContent=format(position);$('duration').textContent=format(duration);
  $('favorite-current').textContent=p.track&&favorites.has(p.track.id)?'★ 已收藏':'☆ 收藏';
  if(p.track&&Date.now()-lastBookmark>3000){writeLocal('bookmark',{id:p.track.id,position});lastBookmark=Date.now();}
}
function stopVoice(){++voiceToken;if(recognition){recognition.abort();recognition=null;}$('voice').textContent='语音输入';}
function choose(track){stopVoice();$('candidates').hidden=true;message('已选择：'+track.title);player.select(track);}
function toggleFavorite(track){if(favorites.has(track.id))favorites.delete(track.id);else favorites.add(track.id);writeLocal('favorites',[...favorites]);renderLibrary();renderPlayer(player);}
function trackRow(track,showBook=false){
  const row=el('div',null,'track-row'+(player.track?.id===track.id?' active':''));
  const play=el('button',track.title,'track-play');play.type='button';play.title=track.path;
  if(showBook)play.append(el('small',bookLabel(track.book)+' · '+track.section));
  play.addEventListener('click',()=>choose(track));
  const star=el('button',favorites.has(track.id)?'★':'☆','track-star');star.type='button';star.setAttribute('aria-label',(favorites.has(track.id)?'取消收藏 ':'收藏 ')+track.title);star.setAttribute('aria-pressed',String(favorites.has(track.id)));star.addEventListener('click',()=>toggleFavorite(track));
  row.append(play,star);return row;
}
function renderLibrary(){
  const root=$('library'),query=normalize($('search').value),book=$('book-filter').value;
  if(!tracks.length)return;
  const openBooks=new Set([...root.querySelectorAll('details[open]')].map(d=>d.dataset.book));
  const list=tracks.filter(t=>(!book||t.book===book)&&(filter!=='favorites'||favorites.has(t.id))&&(filter!=='recent'||recent.includes(t.id))&&
    (!query||[t.title,t.section,t.book,...t.aliases].some(s=>normalize(s).includes(query))));
  root.replaceChildren();
  if(!list.length){root.append(el('p','暂无匹配音频。试试其他关键词或先收藏一篇。','empty-state'));return;}
  if(filter==='recent'){list.sort((a,b)=>recent.indexOf(a.id)-recent.indexOf(b.id)).forEach(t=>root.append(trackRow(t,true)));return;}
  const books=[...new Set(list.map(t=>t.book))];
  for(const b of books){
    const group=el('details',null,'book-group');group.dataset.book=b;group.open=Boolean(query||book||filter==='favorites'||openBooks.has(b));
    const summary=el('summary',bookLabel(b));const subset=list.filter(t=>t.book===b);summary.append(el('span',subset.length+' 篇'));summary.title=b;group.append(summary);
    // Group by the actual parent directory, with numeric folder ordering.
    const sections=[...new Set(subset.map(t=>t.section))].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
    sections.sort((a,b)=>a==='Starter'?-1:b==='Starter'?1:0);
    for(const section of sections){group.append(el('h3',section,'section-name'));for(const t of subset.filter(t=>t.section===section).sort(compareTracks))group.append(trackRow(t));}
    root.append(group);
  }
}
function showCandidates(matches,exact){
  const root=$('candidates');root.replaceChildren();root.hidden=false;
  root.append(el('p',exact?'请选择来源或具体音频：':'这些是相近结果，请确认后播放：','microcopy'));
  for(const t of matches){const b=el('button',t.title);b.append(el('small',bookLabel(t.book)+' · '+t.path));b.addEventListener('click',()=>choose(t));root.append(b);}
}
function execute(raw=$('command').value){
  if(worker)return message('正在导入，请稍候。');
  stopVoice();$('candidates').hidden=true;
  const intent=parseIntent(raw);
  if(intent.action==='unknown')return message(intent.message,true);
  if(intent.action!=='play'){
    if(!player.url)return message('请先选择一篇音频。',true);
    player[intent.action]();message(({pause:'已暂停。',resume:'继续播放。',replay:'从头重播一次。',stop:'已停止。'})[intent.action]);return;
  }
  if(!tracks.length)return message('请先导入自己的音频 ZIP，教材音频不会上传。',true);
  const result=resolveIntent(intent,tracks);
  if(result.tracks.length===1&&result.exact)choose(result.tracks[0]);
  else if(result.tracks.length){player.pause();message(result.exact?'找到多个结果，请选择。':'找到相近标题，请确认。');showCandidates(result.tracks,result.exact);}
  else message('没有找到对应音频。请检查来源、单元和栏目；不会跨目录替你选择。',true);
}
async function refreshLibrary(){
  meta=await activeLibrary(db);tracks=meta?(await loadTracks(db,meta.generation)).sort(compareTracks):[];
  $('track-count').textContent=tracks.length+' 篇';$('clear-library').disabled=!meta;
  $('storage-info').textContent=meta?`已保存在本机：${meta.count} 篇 · ${mb(meta.bytes)}`:'未导入音频';
  document.querySelector('.import-card').classList.toggle('loaded',Boolean(meta));
  $('import-button').textContent=meta?'重新导入音频 ZIP':'导入音频 ZIP';
  const selected=$('book-filter').value;$('book-filter').replaceChildren(new Option('全部来源',''));
  for(const book of [...new Set(tracks.map(t=>t.book))])$('book-filter').append(new Option(bookLabel(book),book));
  if([...$('book-filter').options].some(o=>o.value===selected))$('book-filter').value=selected;
  if(tracks.length)renderLibrary();else $('library').replaceChildren(el('p','尚未导入音频。请选择原始音频 ZIP。','empty-state'));
}
function setImportBusy(busy){
  $('import-progress').hidden=!busy;$('import-button').disabled=busy;$('clear-library').disabled=busy||!meta;$('execute').disabled=busy;$('voice').disabled=busy||!SpeechAPI;
}
async function beginImport(file){
  if(!db)return message('本机存储不可用，请使用 Safari 普通浏览模式。',true);
  if(worker)return;
  if(!/\.zip$/i.test(file.name))return message('请选择 .zip 音频附件。',true);
  stopVoice();player.reset();$('candidates').hidden=true;
  importGeneration=crypto.randomUUID();setImportBusy(true);$('progress').value=0;$('progress-text').textContent='正在读取 ZIP 目录…';message('正在本机导入，请保持此页面打开。音频不会上传。');
  let currentWorker;
  try{currentWorker=new Worker(new URL('./import-worker.mjs',import.meta.url),{type:'module'});worker=currentWorker;}catch(error){setImportBusy(false);return message('无法启动本机导入：'+error.message,true);}
  currentWorker.onmessage=async({data})=>{
    if(worker!==currentWorker)return;
    if(data.type==='directory'){$('progress').max=data.total;$('progress-text').textContent=`找到 ${data.total} 篇，${mb(data.bytes)}。正在逐个校验并保存…`;}
    if(data.type==='progress'){$('progress').value=data.current;$('progress-text').textContent=`${data.current} / ${data.total} · ${data.path}`;}
    if(data.type==='done'||data.type==='error'){
      worker=null;importGeneration=null;currentWorker.terminate();setImportBusy(false);
      try{await refreshLibrary();}catch(error){return message('导入状态读取失败：'+error.message,true);}
      if(data.type==='done')message(`导入成功：${meta.count} 篇。目录和音频保留在本机，现在可以点播了。`);else message(data.message,true);
    }
  };
  currentWorker.onerror=async()=>{
    if(worker!==currentWorker)return;const gen=importGeneration;worker=null;importGeneration=null;currentWorker.terminate();
    try{const active=await activeLibrary(db);if(active?.generation!==gen)await deleteGeneration(db,gen);await refreshLibrary();message(active?.generation===gen?'音频已完成保存。':'导入意外中断，原曲库保留。请保持页面打开并重试。',active?.generation!==gen);}
    catch{message('无法读取导入状态，请关闭页面后重新打开。',true);}finally{setImportBusy(false);}
  };
  currentWorker.postMessage({file,generation:importGeneration});
}
$('cancel-import').addEventListener('click',async()=>{
  if(!worker)return;const gen=importGeneration;worker.terminate();worker=null;importGeneration=null;
  // Avoid deleting a just-committed generation if cancellation races completion.
  const active=await activeLibrary(db);if(active?.generation!==gen)await deleteGeneration(db,gen);
  setImportBusy(false);await refreshLibrary();message(active?.generation===gen?'音频已完成保存。':'已取消导入，原曲库保留。');
});
$('import-button').addEventListener('click',()=>{if(meta)$('replace-dialog').showModal();else $('zip-input').click();});
$('replace-no').addEventListener('click',()=>$('replace-dialog').close());
$('replace-yes').addEventListener('click',()=>{$('replace-dialog').close();$('zip-input').click();});
$('zip-input').addEventListener('change',()=>{const file=$('zip-input').files[0];$('zip-input').value='';if(file)beginImport(file);});
$('clear-library').addEventListener('click',()=>$('clear-dialog').showModal());
$('clear-no').addEventListener('click',()=>$('clear-dialog').close());
$('clear-yes').addEventListener('click',async()=>{
  $('clear-dialog').close();if(worker)return;stopVoice();player.reset();
  try{await clearLibrary(db);favorites.clear();recent=[];for(const key of ['favorites','recent','bookmark'])writeLocal(key,null);await refreshLibrary();message('本机音频和记录已清除。原始 ZIP 不受影响。');}catch(error){message('清除失败：'+error.message,true);}
});
$('execute').addEventListener('click',()=>execute());
$('command').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();execute();}});
document.querySelectorAll('[data-example]').forEach(b=>b.addEventListener('click',()=>{$('command').value=b.dataset.example;execute();}));
$('search').addEventListener('input',renderLibrary);$('book-filter').addEventListener('change',renderLibrary);
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderLibrary();}));
$('toggle').addEventListener('click',()=>{stopVoice();player.state==='playing'?player.pause():player.resume();});
$('replay').addEventListener('click',()=>{stopVoice();player.replay();});$('stop').addEventListener('click',()=>{stopVoice();player.stop();});
$('seek').addEventListener('input',()=>{isSeeking=true;$('elapsed').textContent=format(Number($('seek').value)/1000*player.audio.duration);});
$('seek').addEventListener('change',()=>{player.audio.currentTime=Number($('seek').value)/1000*player.audio.duration;isSeeking=false;});
$('speed').addEventListener('change',()=>{player.audio.defaultPlaybackRate=player.audio.playbackRate=Number($('speed').value);});$('loop').addEventListener('change',()=>{player.audio.loop=$('loop').checked;});
$('favorite-current').addEventListener('click',()=>{if(player.track)toggleFavorite(player.track);});
$('persist').addEventListener('click',async()=>{
  try{const ok=await navigator.storage?.persist?.();message(ok?'浏览器已允许持久存储；仍请保留原始 ZIP 作为备份。':'浏览器未授予持久存储。可以继续使用，但请保留 ZIP，避免清理网站数据。');}catch{message('当前浏览器不支持此设置，请保留原 ZIP。');}
});

// Browser recognition is optional, not an app server. Explicit consent every session.
const SpeechAPI=window.SpeechRecognition||window.webkitSpeechRecognition;
if(!SpeechAPI){$('voice').disabled=true;$('voice-hint').textContent='此浏览器不支持网页语音识别。请用键盘听写或直接输入文字。';}
function startVoice(){
  if(!SpeechAPI||worker)return;stopVoice();player.pause();const token=voiceToken;
  const r=new SpeechAPI();recognition=r;r.lang=$('speech-language').value;r.continuous=false;r.interimResults=true;let submitted=false;
  $('voice').textContent='结束语音';message('正在聆听…说完后会自动执行，也可点“结束语音”。');
  r.onresult=event=>{
    if(token!==voiceToken)return;let transcript='',final=false;
    for(let i=0;i<event.results.length;i++){transcript+=event.results[i][0].transcript;final ||=event.results[i].isFinal;}
    $('command').value=transcript;
    if(final&&!submitted){submitted=true;execute(transcript);}
  };
  r.onend=()=>{if(token===voiceToken){recognition=null;$('voice').textContent='语音输入';if(!submitted)message('未收到最终识别结果。可以编辑文字后点“开始点播”。');}};
  r.onerror=event=>{if(token===voiceToken)message(event.error==='not-allowed'?'麦克风或语音识别未获允许，请改用文字输入。':'语音识别暂不可用，请用键盘听写或文字输入。',true);};
  try{r.start();}catch{recognition=null;$('voice').textContent='语音输入';message('无法开始语音识别，请使用文字输入。',true);}
}
$('voice').addEventListener('click',()=>{if(recognition){recognition.stop();return;}if(!voiceConsent)$('voice-dialog').showModal();else startVoice();});
$('voice-no').addEventListener('click',()=>$('voice-dialog').close());
$('voice-yes').addEventListener('click',()=>{voiceConsent=true;$('voice-dialog').close();startVoice();});
window.addEventListener('pagehide',()=>{stopVoice();if(player.track)writeLocal('bookmark',{id:player.track.id,position:player.audio.currentTime});});
window.addEventListener('beforeunload',event=>{if(worker){event.preventDefault();event.returnValue='';}});
try{
  db=await openDB();await refreshLibrary();
  if(meta)message(`本机曲库已就绪，共 ${meta.count} 篇。可以直接点播。`);
  const bookmark=readLocal('bookmark',null),last=tracks.find(t=>t.id===bookmark?.id);
  if(last)await player.select(last,{autoplay:false,position:bookmark.position||0});
}catch(error){message('无法打开本机存储。请退出无痕模式，或检查浏览器存储空间。'+error.message,true);$('import-button').disabled=true;}
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js',{scope:'./'}).then(async registration=>{
    await navigator.serviceWorker.ready;
    $('offline-status').textContent='离线页面已就绪 · 音频需在本机导入';
    if(registration.waiting)$('offline-status').textContent='新版已下载，请关闭此应用的所有页面后重新打开。';
  }).catch(()=>{$('offline-status').textContent='离线页面尚未准备好，请联网重新打开。';});
}else $('offline-status').textContent='此浏览器不支持离线页面，请保持联网。';
