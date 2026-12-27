// Contact sheet from the offline viewer's own captures; run after materials.mjs.
import {chromium} from 'playwright';
import {readFile,mkdir} from 'node:fs/promises';
import {yarns,dyes} from '../src/textiles.js';
await mkdir('outputs',{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking']});
try{
const p=await browser.newPage({viewport:{width:2000,height:1520},offline:true});
let grid='<div></div>';
for(const {d,label} of yarns)grid+='<div class="column"><strong>'+d+'D</strong><p>'+label+'</p></div>';
for(const [key,ix] of [['black',0],['ivory',4],['natural',3]]){
  grid+='<div class="label"><div style="background:'+dyes[ix].sample+'"></div>'+dyes[ix].name+'</div>';
  for(const {d} of yarns){
    const data=await readFile('work/'+key+d+'.png','base64');
    grid+='<img alt="'+dyes[ix].name+' '+d+'D" src="data:image/png;base64,'+data+'">';
  }
}
await p.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
*{box-sizing:border-box}body{background:#f9faf9;margin:0;padding:36px 42px 42px;color:#182f29;font:21px/1.5 "Segoe UI","Microsoft YaHei",sans-serif}
header{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #cdd8d4;margin-bottom:20px;padding:0 6px 24px}
h1{font-size:36px;margin:0;font-weight:600;letter-spacing:2px}p{margin:0;color:#5c6d67;font-size:18px}
.container{display:grid;grid-template-columns:115px repeat(8,minmax(0,1fr));gap:16px 13px;text-align:center;align-items:center}
img{width:100%;border-radius:9px;box-shadow:0 0 0 1px #2a373015;display:block}
strong{font:600 28px "Segoe UI",sans-serif} .column p{font-size:17px;color:#667973;margin-top:3px}
.label{font-size:20px;font-weight:550} .label div{border-radius:50%;width:32px;height:32px;border:1px solid #2121241c;margin:0 auto 14px;box-shadow:inset -4px -5px 10px #0f141512}
</style><header><h1>丹尼数与撕裂效果</h1><p>网页渲染 · 同一处破洞 · 固定视角与缩放比例</p></header><div class="container">${grid}</div></html>`);
await p.evaluate(()=>Promise.all(Array.from(document.images,img=>img.decode())));
await p.screenshot({path:'outputs/Materials.png',fullPage:true});
console.log('Captured the comparison with 24 samples.');
}finally{await browser.close()}
