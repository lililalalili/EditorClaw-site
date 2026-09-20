import { inflateSync } from './vendor/fflate.mjs';

const MiB=1024*1024;
export const limits = { archive:512*MiB, total:512*MiB, file:32*MiB, count:2000 };
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes) { let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0; }
function decodeName(raw, flags, extra) {
  // Honor Info-ZIP Unicode path fields only when their filename CRC agrees.
  let offset=0;
  while(offset+4<=extra.length) {
    const v=new DataView(extra.buffer,extra.byteOffset+offset,extra.length-offset);
    const tag=v.getUint16(0,true),length=v.getUint16(2,true);
    if(offset+4+length>extra.length)break;
    if(tag===0x7075&&length>=5&&extra[offset+4]===1&&v.getUint32(5,true)===crc32(raw))
      return new TextDecoder('utf-8',{fatal:true}).decode(extra.subarray(offset+9,offset+4+length));
    offset+=4+length;
  }
  if(flags&0x800)return new TextDecoder('utf-8',{fatal:true}).decode(raw);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(raw);}catch{
    // The user's original Windows archive stores GBK names without the UTF-8 flag.
    return new TextDecoder('gb18030',{fatal:true}).decode(raw);
  }
}
export function safePath(name) {
  if(!name || name.includes('\0') || name.startsWith('/') || name.includes('\\') || /^[a-z]:/i.test(name))throw new Error('ZIP 含不安全路径。');
  const parts=name.split('/');
  if(parts.some(p=>p==='..'||p==='.'||p===''))throw new Error('ZIP 含不安全或空目录分量。');
  return name;
}
export function relativeEntries(entries) {
  let paths=entries.map(e=>e.path);
  // Only remove a common enclosing archive folder, never rename a book folder.
  const first=paths[0]?.split('/')[0];
  const rootIsBook=/efc|新音频|课本|教科书|练习部分|textbook|workbook/i.test(first||'');
  if(first && !rootIsBook && paths.every(p=>p.startsWith(first+'/') && p.split('/').length>=3)) paths=paths.map(p=>p.slice(first.length+1));
  const seen=new Set();
  return entries.map((entry,i)=>{
    const path=safePath(paths[i]), key=path.normalize('NFC').toLowerCase();
    if(seen.has(key))throw new Error('存在重复或仅大小写不同的音频路径，请先整理 ZIP。');
    seen.add(key);return {...entry,path};
  });
}
async function bytes(file,start,end) { return new Uint8Array(await file.slice(start,end).arrayBuffer()); }
export async function readZipDirectory(file) {
  if(file.size<22||file.size>limits.archive)throw new Error('请选择有效的 ZIP（不超过 512 MB）。');
  const tail=await bytes(file,Math.max(0,file.size-65557),file.size);
  const tv=new DataView(tail.buffer);let end=-1;
  for(let i=tail.length-22;i>=0;i--)if(tv.getUint32(i,true)===0x06054b50&&i+22+tv.getUint16(i+20,true)===tail.length){end=i;break;}
  if(end<0)throw new Error('ZIP 不完整，找不到目录。请重新选择原始附件。');
  const count=tv.getUint16(end+10,true),size=tv.getUint32(end+12,true),start=tv.getUint32(end+16,true);
  if(tv.getUint16(end+4,true)||tv.getUint16(end+6,true)||tv.getUint16(end+8,true)!==count)throw new Error('不支持分卷 ZIP。');
  if(count===65535||start===0xffffffff||size===0xffffffff)throw new Error('请使用普通 ZIP，暂不支持 ZIP64。');
  if(count>limits.count||start+size>file.size-22||size>16*MiB)throw new Error('ZIP 目录超过安全限制。');
  const directory=await bytes(file,start,start+size),view=new DataView(directory.buffer);
  const entries=[];let cursor=0,total=0;
  for(let i=0;i<count;i++) {
    if(cursor+46>size||view.getUint32(cursor,true)!==0x02014b50)throw new Error('ZIP 目录损坏。');
    const flags=view.getUint16(cursor+8,true),method=view.getUint16(cursor+10,true),crc=view.getUint32(cursor+16,true);
    const compressed=view.getUint32(cursor+20,true),uncompressed=view.getUint32(cursor+24,true);
    const nl=view.getUint16(cursor+28,true),el=view.getUint16(cursor+30,true),cl=view.getUint16(cursor+32,true);
    const offset=view.getUint32(cursor+42,true),mode=view.getUint32(cursor+38,true)>>>16;
    if(cursor+46+nl+el+cl>size)throw new Error('ZIP 路径记录损坏。');
    const name=decodeName(directory.subarray(cursor+46,cursor+46+nl),flags,directory.subarray(cursor+46+nl,cursor+46+nl+el));
    cursor+=46+nl+el+cl;
    if(name.endsWith('/')||name.split('/').some(p=>p==='__MACOSX'||p.startsWith('._'))||! /\.mp3$/i.test(name))continue;
    safePath(name);
    if((flags&1)||(flags&0x40))throw new Error('不支持加密 ZIP，请解密后重新压缩。');
    if((mode&0xf000)===0xa000)throw new Error('ZIP 不应包含符号链接。');
    if(![0,8].includes(method))throw new Error('压缩方法不支持，请使用 ZIP 标准压缩。');
    if(!uncompressed||uncompressed>limits.file||offset+30+compressed>start)throw new Error('音频大小或位置异常。');
    total+=uncompressed;
    if(total>limits.total)throw new Error('解压后音频超过 512 MB，已停止。');
    entries.push({path:name,flags,method,crc,compressed,size:uncompressed,offset,centralStart:start});
  }
  if(!entries.length)throw new Error('ZIP 中没有 MP3 音频。请选择音频附件，而不是 App 工程包。');
  return relativeEntries(entries);
}
export async function extractEntry(file,entry) {
  const header=await bytes(file,entry.offset,entry.offset+30),v=new DataView(header.buffer);
  if(header.length!==30||v.getUint32(0,true)!==0x04034b50||v.getUint16(8,true)!==entry.method)throw new Error('ZIP 文件头损坏。');
  if(v.getUint16(6,true)&1)throw new Error('ZIP 文件已加密。');
  const start=entry.offset+30+v.getUint16(26,true)+v.getUint16(28,true);
  if(start+entry.compressed>entry.centralStart)throw new Error('ZIP 音频数据越界。');
  const input=await bytes(file,start,start+entry.compressed);
  const output=entry.method===0?input:inflateSync(input,{out:new Uint8Array(entry.size)});
  if(output.length!==entry.size||crc32(output)!==entry.crc)throw new Error('音频完整性检查失败：'+entry.path);
  return new Blob([output],{type:'audio/mpeg'});
}
