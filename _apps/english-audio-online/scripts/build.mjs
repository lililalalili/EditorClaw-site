import {mkdir,cp,readdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const root=fileURLToPath(new URL('../',import.meta.url));
const shared=new URL('../../../learning/english-audio/',import.meta.url);
const output=new URL('../dist/public/',import.meta.url);
await mkdir(output,{recursive:true});
for(const name of ['catalog.mjs','intent.mjs','styles.css','icon.svg','icon-192.png','icon-512.png'])await cp(new URL(name,shared),new URL(name,output));
for(const name of await readdir(new URL('../public/',import.meta.url)))await cp(new URL('../public/'+name,import.meta.url),new URL(name,output));
await build({entryPoints:[root+'src/worker.mjs'],outfile:root+'dist/worker.mjs',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:false});
const files=await readdir(output,{recursive:true});
if(files.some(x=>/\.mp3$|\.zip$|catalog\.json$|private|node_modules|\.env/i.test(x)))throw Error('Private files detected in static output');
// Use the same bilingual resolver in both apps. No published audio catalog.
await writeFile(new URL('../dist/build.json',import.meta.url),JSON.stringify({version:1,assets:files},null,2));
console.log(`Built ${files.length} static assets and the authenticated Worker.`);
