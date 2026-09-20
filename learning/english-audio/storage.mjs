const NAME='editorclaw-english-audio-v1';
export function openDB() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(NAME,1);
    request.onupgradeneeded=()=>{
      const db=request.result;
      for(const name of ['tracks','audio'])db.createObjectStore(name,{keyPath:['generation','id']}).createIndex('generation','generation');
      db.createObjectStore('meta');
    };
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('请关闭其他音频点播标签页后重试。'));
    request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};
  });
}
function complete(tx) {return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new Error('本地保存事务已取消。'));tx.onerror=()=>{};});}
function result(request) {return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
export async function activeLibrary(db) {return await result(db.transaction('meta').objectStore('meta').get('active'))||null;}
export async function loadTracks(db,generation) {return result(db.transaction('tracks').objectStore('tracks').index('generation').getAll(generation));}
export async function loadAudio(db,generation,id) {return (await result(db.transaction('audio').objectStore('audio').get([generation,id])))?.blob;}
export async function saveTrack(db,generation,track,blob) {
  const tx=db.transaction(['tracks','audio'],'readwrite'),done=complete(tx);
  tx.objectStore('tracks').put({...track,generation});
  tx.objectStore('audio').put({generation,id:track.id,blob});
  await done;
}
export async function activateLibrary(db,meta,expectedGeneration) {
  const tx=db.transaction('meta','readwrite'),done=complete(tx),store=tx.objectStore('meta');
  const request=store.get('active');let conflict=false;
  request.onsuccess=()=>{
    if((request.result?.generation||null)!==expectedGeneration){conflict=true;tx.abort();}
    else store.put(meta,'active');
  };
  try{await done;}catch(error){if(conflict)throw new Error('另一个标签页已更新曲库，请刷新后重试。');throw error;}
}
export async function deleteGeneration(db,generation) {
  if(!generation)return;
  const tx=db.transaction(['tracks','audio'],'readwrite'),done=complete(tx);
  for(const name of ['tracks','audio']) {
    const store=tx.objectStore(name),request=store.index('generation').openKeyCursor(IDBKeyRange.only(generation));
    request.onsuccess=()=>{const cursor=request.result;if(cursor){store.delete(cursor.primaryKey);cursor.continue();}};
  }
  await done;
}
export async function clearLibrary(db) {
  const tx=db.transaction(['tracks','audio','meta'],'readwrite'),done=complete(tx);
  for(const name of ['tracks','audio','meta'])tx.objectStore(name).clear();
  await done;
}
export async function importArchive({db,file,generation,entries,extract,makeTrack,onProgress=()=>{}}) {
  const previous=await activeLibrary(db);let total=0;
  try {
    for(let i=0;i<entries.length;i++) {
      const e=entries[i],blob=await extract(file,e),track=makeTrack(e.path,blob.size);
      await saveTrack(db,generation,track,blob);total+=blob.size;
      onProgress({current:i+1,total:entries.length,path:e.path});
    }
    const meta={generation,count:entries.length,bytes:total,importedAt:new Date().toISOString()};
    await activateLibrary(db,meta,previous?.generation||null);
    // The old library is removed only after the new one has fully committed.
    await deleteGeneration(db,previous?.generation).catch(()=>{});
    return meta;
  } catch(error) {
    await deleteGeneration(db,generation).catch(()=>{});
    throw error;
  }
}
