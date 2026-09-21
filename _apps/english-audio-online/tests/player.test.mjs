import test from 'node:test';
import assert from 'node:assert/strict';
import {StreamPlayer} from '../public/stream-player.mjs';
class Audio extends EventTarget{
  currentTime=0;duration=80;paused=true;playbackRate=1;src='';
  pause(){this.paused=true;this.dispatchEvent(new Event('pause'));}
  removeAttribute(){this.src='';}load(){this.currentTime=0;}
  async play(){if(this.failure)throw this.failure;this.paused=false;this.dispatchEvent(new Event('playing'));}
}
const track={id:'reading5',title:'Reading 5',book:'test',mediaId:'a'.repeat(64)};
test('stream player uses same-origin authenticated URL and supports controls',async()=>{
  const audio=new Audio(),p=new StreamPlayer(audio);await p.select(track);assert.equal(audio.src,'/api/audio/'+track.mediaId+'.mp3');assert.equal(p.state,'playing');p.pause();assert.equal(audio.paused,true);await p.resume();assert.equal(audio.paused,false);audio.currentTime=10;await p.replay();assert.equal(audio.currentTime,0);p.stop();assert.equal(p.state,'stopped');assert.equal(audio.currentTime,0);p.reset();assert.equal(audio.src,'');assert.equal(p.track,null);assert.equal(p.state,'empty');
});
test('restores bookmark without autoplay and handles browser autoplay restrictions',async()=>{
  const audio=new Audio(),errors=[],p=new StreamPlayer(audio,{onError:x=>errors.push(x)});p.select(track,{autoplay:false,position:25});audio.dispatchEvent(new Event('loadedmetadata'));assert.equal(audio.currentTime,25);assert.equal(audio.paused,true);audio.failure=new DOMException('blocked','NotAllowedError');await p.resume();assert.match(errors[0],/手动/);assert.equal(p.state,'paused');p.reset();
});
test('late playback rejection after logout cannot restore the player',async()=>{
  const audio=new Audio(),errors=[];let reject;audio.play=()=>new Promise((_,r)=>reject=r);const p=new StreamPlayer(audio,{onError:e=>errors.push(e)}),pending=p.select(track);p.reset();reject(new Error('late'));await pending;assert.equal(p.track,null);assert.equal(p.state,'empty');assert.equal(errors.length,0);
});
