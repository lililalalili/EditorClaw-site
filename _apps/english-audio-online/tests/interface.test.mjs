import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {buildTrack} from '../../../learning/english-audio/catalog.mjs';

test('interface wires bilingual playback, choices, favorites and session expiry',async()=>{
  const html=await readFile(new URL('../dist/public/index.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url:'https://audio.example.com/'}),w=dom.window;
  for(const [key,value] of Object.entries({window:w,document:w.document,localStorage:w.localStorage,Option:w.Option,navigator:w.navigator,location:w.location}))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  const audio=w.document.getElementById('audio');let paused=true;
  Object.defineProperty(audio,'paused',{get:()=>paused});Object.defineProperty(audio,'duration',{get:()=>80});
  audio.play=async()=>{paused=false;audio.dispatchEvent(new w.Event('playing'));};audio.pause=()=>{paused=true;audio.dispatchEvent(new w.Event('pause'));};audio.load=()=>{audio.currentTime=0;};
  const sourcePaths=['4A EFC 新音频/Reading 5.mp3','《义务教育教科书》配套音频/02 Unit 1/06 Unit 1 Topic words.mp3','英语练习部分/01. Unit 1 Topic words 1.mp3'];
  const catalog={version:1,tracks:sourcePaths.map((p,i)=>({...buildTrack(p),mediaId:String(i+1).repeat(64)}))};
  const calls=[];let expired=false;
  globalThis.fetch=async(path,options)=>{calls.push({path,options});return new Response(JSON.stringify(path==='/api/session'?{email:'first@example.com',expiresAt:Math.floor(Date.now()/1000)+300}:catalog),{status:expired?401:200,headers:{'Content-Type':'application/json'}});};
  await import('../dist/public/app.mjs');
  const $=id=>w.document.getElementById(id),run=text=>{$('command').value=text;$('execute').click();};
  try{
    assert.equal($('track-count').textContent,'3 篇');assert.equal($('execute').disabled,false);
    run('练习五');assert.equal($('player-title').textContent,'Reading 5');assert.equal(audio.getAttribute('src'),'/api/audio/'+catalog.tracks[0].mediaId+'.mp3');
    run('pause');assert.equal(paused,true);run('继续播放');assert.equal(paused,false);audio.currentTime=20;run('replay');assert.equal(audio.currentTime,0);run('stop');assert.equal(paused,true);
    run('Reading five');assert.equal($('player-title').textContent,'Reading 5');$('favorite-current').click();assert.equal($('favorite-current').textContent,'★ 已收藏');
    run('Unit 1 Topic words');assert.equal($('candidates').hidden,false);assert.equal($('candidates').querySelectorAll('button').length,2);assert.equal(paused,true);
    run('课本 Unit 1 Topic words');assert.equal($('player-title').textContent,'Unit 1 Topic words');
    assert.ok(calls.every(c=>['/api/session','/api/catalog'].includes(c.path)&&c.options.credentials==='same-origin'&&c.options.cache==='no-store'));
    assert.equal(html.includes('serviceWorker.register'),false);
    expired=true;w.dispatchEvent(new w.Event('online'));await new Promise(resolve=>setTimeout(resolve,20));
    assert.equal(audio.getAttribute('src'),null);assert.equal($('execute').disabled,true);assert.equal($('library').children.length,0);assert.equal($('login-again').hidden,false);
  }finally{w.close();}
});
