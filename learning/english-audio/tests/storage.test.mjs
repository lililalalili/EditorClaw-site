// Install fake-indexeddb as a test-only dependency outside the published site.
import {createRequire} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const idb=await import(process.env.FAKE_IDB_MODULE||'fake-indexeddb');
globalThis.indexedDB=idb.indexedDB;globalThis.IDBKeyRange=idb.IDBKeyRange;
const {openDB,saveTrack,activateLibrary,activeLibrary,loadTracks,loadAudio,importArchive,clearLibrary}=await import('../storage.mjs');
const {buildTrack}=await import('../catalog.mjs');
test('staging preserves old library on failure; successful commit replaces it',async()=>{
  const db=await openDB(),oldTrack=buildTrack('Original/Reading 1.mp3');
  await clearLibrary(db);await saveTrack(db,'old',oldTrack,new Blob(['old']));
  await activateLibrary(db,{generation:'old',count:1},null);
  await assert.rejects(()=>importArchive({db,generation:'broken',entries:[{path:'New/Reading 1.mp3'},{path:'New/Reading 2.mp3'}],makeTrack:buildTrack,extract:async(_,e)=>{if(e.path.includes('2'))throw new Error('corrupt');return new Blob(['new']);}}),/corrupt/);
  assert.equal((await activeLibrary(db)).generation,'old');assert.equal(await (await loadAudio(db,'old',oldTrack.id)).text(),'old');assert.equal((await loadTracks(db,'broken')).length,0);
  await importArchive({db,generation:'new',entries:[{path:'New/Reading 1.mp3'}],makeTrack:buildTrack,extract:async()=>new Blob(['new'])});
  assert.equal((await activeLibrary(db)).generation,'new');assert.equal((await loadTracks(db,'old')).length,0);assert.equal(await (await loadAudio(db,'new','New/Reading 1.mp3')).text(),'new');
  await assert.rejects(()=>activateLibrary(db,{generation:'stale'},'old'),/另一个标签页/);
  assert.equal((await activeLibrary(db)).generation,'new');db.close();
});
