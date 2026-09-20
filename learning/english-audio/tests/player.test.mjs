import test from 'node:test';
import assert from 'node:assert/strict';
import {LocalPlayer} from '../player.mjs';

class AudioStub extends EventTarget {
  paused=true;currentTime=0;duration=100;playbackRate=1;src='';
  pause(){this.paused=true;this.dispatchEvent(new Event('pause'));}
  load(){this.currentTime=0;}
  removeAttribute(){this.src='';}
  async play(){if(this.failure)throw this.failure;this.paused=false;this.dispatchEvent(new Event('playing'));}
}
const track=id=>({id,title:id,book:'test'});
const blob=()=>new Blob(['test'],{type:'audio/mpeg'});
test('player controls and restoring a paused bookmark',async()=>{
  const audio=new AudioStub(),p=new LocalPlayer(audio,{getBlob:async()=>blob()});
  await p.select(track('one'),{autoplay:false,position:30});assert.equal(p.state,'paused');
  audio.dispatchEvent(new Event('loadedmetadata'));assert.equal(audio.currentTime,30);
  await p.resume();assert.equal(p.state,'playing');p.pause();assert.equal(p.state,'paused');
  p.replay();assert.equal(audio.currentTime,0);assert.equal(p.state,'playing');
  p.stop();assert.equal(p.state,'stopped');p.reset();assert.equal(p.state,'empty');assert.equal(p.url,null);
});
test('slow old selection cannot replace the current audio',async()=>{
  let resolveOld;const audio=new AudioStub(),p=new LocalPlayer(audio,{getBlob:t=>t.id==='old'?new Promise(r=>resolveOld=r):Promise.resolve(blob())});
  const old=p.select(track('old'));await p.select(track('new'));const currentURL=p.url;
  resolveOld(blob());await old;assert.equal(p.track.id,'new');assert.equal(p.url,currentURL);p.reset();
});
test('pause while loading suppresses autoplay without losing the audio',async()=>{
  let resolve;const p=new LocalPlayer(new AudioStub(),{getBlob:()=>new Promise(r=>resolve=r)});
  const loading=p.select(track('one'));p.pause();resolve(blob());await loading;
  assert.equal(p.state,'paused');assert.ok(p.url);await p.resume();assert.equal(p.state,'playing');p.reset();
});
test('reset invalidates unfinished reads and blocked autoplay is actionable',async()=>{
  let resolve;const p=new LocalPlayer(new AudioStub(),{getBlob:()=>new Promise(r=>resolve=r)});
  const loading=p.select(track('one'));p.reset();resolve(blob());await loading;assert.equal(p.url,null);assert.equal(p.state,'empty');
  const audio=new AudioStub(),errors=[];audio.failure=new DOMException('blocked','NotAllowedError');
  const blocked=new LocalPlayer(audio,{getBlob:async()=>blob(),onError:e=>errors.push(e)});
  await blocked.select(track('one'));assert.equal(blocked.state,'paused');assert.match(errors[0],/手动操作/);blocked.reset();
});
