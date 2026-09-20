export class LocalPlayer {
  constructor(audio,{getBlob,onChange=()=>{},onError=()=>{},onPlayed=()=>{}}) {
    Object.assign(this,{audio,getBlob,onChange,onError,onPlayed,track:null,url:null,epoch:0,selection:0,afterLoad:'pause',state:'empty',restorePosition:0});
    for(const type of ['playing','pause','waiting','ended','error','loadedmetadata','timeupdate','ratechange'])audio.addEventListener(type,()=>this.event(type));
  }
  event(type) {
    if(type==='playing'){this.state='playing';if(this.track)this.onPlayed(this.track);}
    if(type==='pause'&&this.state!=='stopped'&&this.state!=='loading')this.state='paused';
    if(type==='waiting'&&!this.audio.paused)this.state='loading';
    if(type==='ended'){this.state='stopped';this.audio.currentTime=0;}
    if(type==='loadedmetadata'&&this.restorePosition>0){this.audio.currentTime=Math.min(this.restorePosition,Math.max(0,this.audio.duration-0.1));this.restorePosition=0;}
    if(type==='error'){this.state='error';this.onError('此音频无法解码或已丢失，请重新导入原始 ZIP。');}
    this.onChange(this);
    if(typeof navigator!=='undefined'&&'mediaSession' in navigator){
      navigator.mediaSession.playbackState=this.state==='playing'?'playing':this.track?'paused':'none';
      if(this.audio.duration>0&&Number.isFinite(this.audio.duration))try{navigator.mediaSession.setPositionState({duration:this.audio.duration,position:Math.min(this.audio.currentTime,this.audio.duration),playbackRate:this.audio.playbackRate});}catch{}
    }
  }
  async select(track,{autoplay=true,position=0}={}) {
    ++this.epoch;const selection=++this.selection;this.afterLoad=autoplay?'play':'pause';
    this.audio.pause();this.audio.removeAttribute('src');this.audio.load();
    if(this.url)URL.revokeObjectURL(this.url);
    this.url=null;this.track=track;this.state='loading';this.onChange(this);
    try{
      const blob=await this.getBlob(track);
      if(selection!==this.selection)return;
      if(!blob)throw new Error('本机没有此音频。曲库可能已在其他标签页更新，请刷新或重新导入。');
      this.url=URL.createObjectURL(blob);this.audio.src=this.url;this.restorePosition=position;
      this.state=this.afterLoad==='stop'?'stopped':'paused';this.onChange(this);this.setMetadata();
      if(this.afterLoad==='play')await this.resume();
    }catch(error){if(selection===this.selection){this.state='error';this.onChange(this);this.onError(error.message);}}
  }
  async resume() {
    if(!this.url){this.onError('请先选择一篇音频。');return;}
    const epoch=this.epoch;
    try{await this.audio.play();}catch(error){
      if(epoch!==this.epoch||error.name==='AbortError')return;
      this.state='paused';this.onChange(this);
      this.onError(error.name==='NotAllowedError'?'浏览器需要一次手动操作：请点播放器中央的“播放”。':'播放失败，请重新选择音频。');
    }
  }
  pause(){++this.epoch;this.afterLoad='pause';this.state=this.track?'paused':'empty';this.audio.pause();this.onChange(this);}
  stop(){++this.epoch;this.afterLoad='stop';this.restorePosition=0;this.state=this.track?'stopped':'empty';this.audio.pause();if(this.url)this.audio.currentTime=0;this.onChange(this);}
  replay(){if(!this.url)return this.onError('请先选择一篇音频。');++this.epoch;this.audio.currentTime=0;this.resume();}
  reset(){++this.selection;this.stop();this.track=null;this.audio.removeAttribute('src');this.audio.load();if(this.url)URL.revokeObjectURL(this.url);this.url=null;this.state='empty';this.onChange(this);if(typeof navigator!=='undefined'&&'mediaSession' in navigator)navigator.mediaSession.metadata=null;}
  setMetadata(){
    if(typeof navigator==='undefined'||!('mediaSession' in navigator)||typeof MediaMetadata==='undefined')return;
    navigator.mediaSession.metadata=new MediaMetadata({title:this.track.title,artist:'听一听 · EditorClaw',album:this.track.book});
    const actions={play:()=>this.resume(),pause:()=>this.pause(),stop:()=>this.stop(),seekto:d=>{if(Number.isFinite(d.seekTime))this.audio.currentTime=d.seekTime;},seekbackward:d=>{this.audio.currentTime=Math.max(0,this.audio.currentTime-(d.seekOffset||10));},seekforward:d=>{this.audio.currentTime=Math.min(this.audio.duration,this.audio.currentTime+(d.seekOffset||10));}};
    for(const [key,fn]of Object.entries(actions))try{navigator.mediaSession.setActionHandler(key,fn);}catch{}
  }
}
