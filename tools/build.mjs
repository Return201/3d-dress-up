import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const load=async f=>readFile(resolve(f),'utf8');
await mkdir('outputs',{recursive:true});
const app=await build({entryPoints:['src/app.js'],bundle:true,write:false,
  minify:true,platform:'browser',target:'es2020',format:'iife',
  loader:{'.glb':'binary','.rig':'binary','.rgba16f':'binary','.webp':'dataurl'},legalComments:'inline'});
const js=app.outputFiles[0].text.replaceAll('</script','<\\/script');
const css=(await Promise.all(['style','wardrobe','atelier','motion'].map(name=>load('src/'+name+'.css')))).join('\n');
const license=await load('node_modules/three/LICENSE');
const html=(await load('src/index.html')).replace('/*THEME*/',()=>css)
  .replace('/*APP*/',()=>js).replace('</body>',()=>'<!-- three.js\n'+license+'-->\n</body>');
await writeFile('outputs/index.html',html);
console.log('Standalone HTML:',Buffer.byteLength(html),'bytes');
