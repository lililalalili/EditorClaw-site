import {openAsBlob} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readZipDirectory,extractEntry} from '../../../learning/english-audio/zip.mjs';
import {buildTrack} from '../../../learning/english-audio/catalog.mjs';
import {root} from './common.mjs';
export async function prepareArchive(source,output){
  const file=await openAsBlob(source),entries=await readZipDirectory(file),tracks=[];
  await mkdir(output+'/audio',{recursive:true,mode:0o700});
  for(const entry of entries){const blob=await extractEntry(file,entry),bytes=new Uint8Array(await blob.arrayBuffer()),mediaId=createHash('sha256').update(bytes).digest('hex');
    await writeFile(output+'/audio/'+mediaId+'.mp3',bytes,{mode:0o600});tracks.push({...buildTrack(entry.path,bytes.length),mediaId});}
  const catalog={version:1,tracks};
  await writeFile(output+'/catalog.json',JSON.stringify(catalog,null,2)+'\n',{mode:0o600});
  return {count:tracks.length,bytes:tracks.reduce((n,t)=>n+t.size,0),catalog};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(!process.argv[2])throw Error('用法：npm run prepare-audio -- /原始音频.zip');
  const result=await prepareArchive(resolve(process.argv[2]),root+'.private/media');
  console.log(`已在本机校验并准备 ${result.count} 篇音频，共 ${result.bytes} 字节。尚未上传。`);
}
