export class StreamPlayer{
  constructor(audio,{onChange=()=>{},onError=()=>{},onPlayed=()=>{}}={}){
    Object.assign(this,{audio,onChange,onError,onPlayed,track:null,state:'empty',epoch:0,restorePosition:0});
    for(const type of ['playing','pause','waiting','ended','error','loadedmetadata','timeupdate','ratechange'])audio.addEventListener(type,()=>this.event(type));
  }
  event(type){
    if(!this.track)return;
    if(type==='playing'){this.state='playing';this.onPlayed(this.track);}
    if(type==='pause'&&this.state!=='stopped')this.state='paused';
    if(type==='waiting'&&!this.audio.paused)this.state='loading';
    if(type==='ended'){this.state='stopped';this.audio.currentTime=0;}
    if(type==='loadedmetadata'&&this.restorePosition>0){this.audio.currentTime=Math.min(this.restorePosition,Math.max(0,this.audio.duration-.1));this.restorePosition=0;}
    if(type==='error'){this.state='error';this.onError('无法播放，请检查网络或重新登录。');}
    this.onChange(this);
    if(typeof navigator!=='undefined'&&navigator.mediaSession){
      navigator.mediaSession.playbackState=this.state==='playing'?'playing':'paused';
      if(this.audio.duration>0&&Number.isFinite(this.audio.duration))try{navigator.mediaSession.setPositionState({duration:this.audio.duration,position:Math.min(this.audio.currentTime,this.audio.duration),playbackRate:this.audio.playbackRate});}catch{}
    }
  }
  select(track,{autoplay=true,position=0}={}){
    this.reset();this.track=track;this.restorePosition=position;this.state='paused';
    // Native media requests include the same-origin Access session cookie and support Range.
    this.audio.src=`/api/audio/${track.mediaId}.mp3`;this.onChange(this);this.setMetadata();if(autoplay)return this.resume();
  }
  async resume(){
    if(!this.track)return;const epoch=this.epoch;
    try{await this.audio.play();}catch(error){if(epoch!==this.epoch||error.name==='AbortError')return;this.state='paused';this.onChange(this);this.onError(error.name==='NotAllowedError'?'请手动点“播放”以开始聆听。':'播放失败，请检查网络或重新登录。');}
  }
  pause(){++this.epoch;this.audio.pause();this.state=this.track?'paused':'empty';this.onChange(this);}
  stop(){this.pause();this.restorePosition=0;if(this.track)this.audio.currentTime=0;this.state=this.track?'stopped':'empty';this.onChange(this);}
  replay(){if(!this.track)return;this.restorePosition=0;this.audio.currentTime=0;return this.resume();}
  reset(){++this.epoch;this.track=null;this.audio.pause();this.audio.removeAttribute('src');this.audio.load();this.restorePosition=0;this.state='empty';this.onChange(this);if(typeof navigator!=='undefined'&&navigator.mediaSession){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';}}
  setMetadata(){
    if(typeof navigator==='undefined'||!navigator.mediaSession||typeof MediaMetadata==='undefined')return;
    navigator.mediaSession.metadata=new MediaMetadata({title:this.track.title,artist:'听一听 · EditorClaw',album:this.track.book});
    for(const [name,action] of Object.entries({play:()=>this.resume(),pause:()=>this.pause(),stop:()=>this.stop(),seekto:d=>{if(Number.isFinite(d.seekTime))this.audio.currentTime=d.seekTime;},seekbackward:d=>{this.audio.currentTime=Math.max(0,this.audio.currentTime-(d.seekOffset||10));},seekforward:d=>{if(Number.isFinite(this.audio.duration))this.audio.currentTime=Math.min(this.audio.duration,this.audio.currentTime+(d.seekOffset||10));}}))try{navigator.mediaSession.setActionHandler(name,action);}catch{}
  }
}
