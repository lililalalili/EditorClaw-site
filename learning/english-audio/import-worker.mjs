import {readZipDirectory,extractEntry} from './zip.mjs';
import {buildTrack} from './catalog.mjs';
import {openDB,importArchive} from './storage.mjs';
self.onmessage=async({data})=>{
  let db;
  try {
    const entries=await readZipDirectory(data.file);
    self.postMessage({type:'directory',total:entries.length,bytes:entries.reduce((s,e)=>s+e.size,0)});
    db=await openDB();
    const meta=await importArchive({db,file:data.file,generation:data.generation,entries,extract:extractEntry,makeTrack:buildTrack,
      onProgress:value=>self.postMessage({type:'progress',...value})});
    self.postMessage({type:'done',meta});
  }catch(error){self.postMessage({type:'error',message:error.name==='QuotaExceededError'?'本机存储空间不足，旧曲库未被替换。请释放空间后重试。':error.message});}
  finally{db?.close();self.close();}
};
