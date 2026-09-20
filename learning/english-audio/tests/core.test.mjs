import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildTrack, collection } from '../catalog.mjs';
import {parseIntent,resolveIntent} from '../intent.mjs';
import {readZipDirectory,extractEntry,crc32,safePath} from '../zip.mjs';
import {zipSync,strToU8} from '../vendor/fflate.mjs';

const EFC='4A EFC 新音频', PRACTICE='《义务教育教科书（五·四学制）英语练习部分（四年级上册）》配套音频', BOOK='《义务教育教科书（五·四学制）英语（四年级上册）》配套音频';
const fixtures=[...Array.from({length:10},(_,i)=>buildTrack(`${EFC}/Reading ${i+1}.mp3`)),
  buildTrack(`${PRACTICE}/01. Unit 1 Topic words 1.mp3`),buildTrack(`${PRACTICE}/02. Unit 1 Topic words 2.mp3`),
  buildTrack(`${BOOK}/02 Unit 1/06 Unit 1 Topic words.mp3`),buildTrack(`${BOOK}/02 Unit 1/10 Unit 1 Sound.mp3`),
  buildTrack(`${BOOK}/03 Unit 2/15 Unit 2 Story time.mp3`),buildTrack(`${BOOK}/01 Starter/03 Starter-Numbers.mp3`),
  buildTrack(`${BOOK}/02 Unit 1/Unit 1 完整版.mp3`),buildTrack(`${BOOK}/12 Words to use/66 Words to use-Unit 2.mp3`),
  buildTrack(`${BOOK}/12 Words to use/Words to use 完整版.mp3`)];
function resolves(input,n,title){const intent=parseIntent(input),result=resolveIntent(intent,fixtures);assert.equal(intent.action,'play',input+': '+JSON.stringify(intent));assert.equal(result.tracks.length,n,input);if(title){assert.equal(result.tracks[0].title,title);assert.equal(result.exact,true,input);}}
test('Reading / Practice / Exercise / 练习 1–10',()=>{
  const cn=['一','二','三','四','五','六','七','八','九','十'],en=['one','two','three','four','five','six','seven','eight','nine','ten'];
  for(let n=1;n<=10;n++)for(const input of [`Reading ${n}`,`Practice ${n}`,`Exercise ${n}`,`练习${n}`,`练习${cn[n-1]}`,`Play Reading ${en[n-1]}`])resolves(input,1,`Reading ${n}`);
});
test('Chinese/English titles and directory constraints',()=>{
  for(const [input,n,title]of [
    ['课本 Unit 1 Topic words',1,'Unit 1 Topic words'],['练习册 Unit 1 Topic words',2],
    ['Unit one Topic words one',1,'Unit 1 Topic words 1'],['第一单元主题词汇一',1,'Unit 1 Topic words 1'],
    ['课本第一单元发音',1,'Unit 1 Sound'],['Play Unit 2 Story time',1,'Unit 2 Story time'],['第二单元故事时间',1,'Unit 2 Story time'],
    ['EFC Reading five',1,'Reading 5'],['练习册 Reading 5',0],['EFC Unit 1 Topic words',0],
    ['Starter Numbers',1,'Starter-Numbers'],['Unit 1 完整版',1,'Unit 1 完整版'],['play Unit one full version',1,'Unit 1 完整版'],
    ['Words to use Unit 2',1,'Words to use-Unit 2'],['Words to use full version',1,'Words to use 完整版'],['词汇运用完整版',1,'Words to use 完整版'],
    ['第五篇练习',1,'Reading 5'],['Please play English Grade 4A textbook Unit 1 Sound',1,'Unit 1 Sound']
  ])resolves(input,n,title);
  assert.equal(collection(PRACTICE),'practice');assert.equal(collection(BOOK),'textbook');
});
test('control commands and no unsafe fallback',()=>{
  for(const [action,inputs]of Object.entries({pause:['暂停','pause','先别播'],resume:['继续播放','resume','continue'],replay:['重播','重复播放','repeat','play again'],stop:['停止','stop','别放了']}))for(const input of inputs)assert.equal(parseIntent(input).action,action,input);
  for(const input of ['不要播放练习五',"Don't play Reading 5",'Reading eleven','Unit 100 Stress','Unit twenty one Sound','Reading twenty one','暂停然后继续','播放 Unit 1 完整版然后暂停','EFC 课本 Unit 1 Sound','Unit 1 Unit 2 Sound','数学第一单元','人教版 Unit 1 Sound','Grade 5 Unit 1 Sound','四年级下册 Unit 1 Sound'])assert.equal(parseIntent(input).action,'unknown',input);
});
test('substring suggestions are not auto-play resolutions',()=>{const r=resolveIntent(parseIntent('Unit 2 Story'),fixtures);assert.equal(r.tracks.length,1);assert.equal(r.exact,false);});
test('ZIP UTF-8 names and CRC integrity',async()=>{
  const original=strToU8('test-audio-bytes');const path=`bundle/${EFC}/Reading 5.mp3`;
  const file=new Blob([zipSync({[path]:original})]);const [entry]=await readZipDirectory(file);
  assert.equal(entry.path,`${EFC}/Reading 5.mp3`);assert.deepEqual(new Uint8Array(await (await extractEntry(file,entry)).arrayBuffer()),original);
  assert.equal(crc32(strToU8('123456789')),0xcbf43926);
  await assert.rejects(()=>extractEntry(file,{...entry,crc:123}),/完整性/);
});
test('ZIP rejects traversal, duplicate names, empty and oversized metadata',async()=>{
  for(const p of ['../Reading.mp3','/etc/file.mp3','a/../b.mp3','a\\b.mp3','a//b.mp3','C:/a.mp3'])assert.throws(()=>safePath(p));
  await assert.rejects(()=>readZipDirectory(new Blob([zipSync({'../x.mp3':new Uint8Array([1])})])),/不安全/);
  await assert.rejects(()=>readZipDirectory(new Blob([zipSync({'A/reading.mp3':new Uint8Array([1]),'a/Reading.mp3':new Uint8Array([2])})])),/重复/);
  await assert.rejects(()=>readZipDirectory(new Blob(['bad'])),/有效/);
});
test('actual user ZIP: legacy Chinese decoding, 118 exact paths and bytes', {skip:!process.env.AUDIO_SOURCE_ZIP},async()=>{
  const zip=new Blob([await readFile(process.env.AUDIO_SOURCE_ZIP)]),entries=await readZipDirectory(zip);
  assert.equal(entries.length,118);const counts={};let bytes=0;
  const paths=new Set(entries.map(e=>e.path));
  for(const e of entries){counts[e.path.split('/')[0]]=(counts[e.path.split('/')[0]]||0)+1;const b=await extractEntry(zip,e);assert.equal(b.size,e.size);bytes+=b.size;}
  assert.deepEqual(counts,{[BOOK]:86,[EFC]:10,[PRACTICE]:22});assert.equal(bytes,165051436);
  if(process.env.NATIVE_CATALOG){
    const native=JSON.parse(await readFile(process.env.NATIVE_CATALOG,'utf8'));
    assert.deepEqual(paths,new Set(native.tracks.map(t=>t.bundledFile.replace(/^UserLibrary\//,''))));
    for(const t of native.tracks){const generated=buildTrack(t.bundledFile.replace(/^UserLibrary\//,''));assert.equal(generated.book,t.book);assert.equal(generated.unit,t.unit);assert.equal(generated.lesson,t.lesson);assert.equal(generated.title,t.title);}
  }
  console.log('Real ZIP: 118 paths, GBK names, CRCs, byte count and native catalog metadata verified.');
});
