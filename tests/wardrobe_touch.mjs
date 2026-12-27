import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
await mkdir('work',{recursive:true});
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']
});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1.5,offline:true,hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
  await page.waitForFunction(()=>!!window.qa,null,{timeout:30000});
  const tap=s=>page.locator(s).tap({timeout:5000});
  const read=()=>page.evaluate(()=>qa.read());
  await tap('[data-item="1"]');
  await tap('[data-slot="top"]');
  await tap('[data-tone="3"]');
  await tap('[data-finish="3"]');
  await tap('[data-slot="bottom"]');
  await tap('[data-item="0"]');
  await tap('[data-tone="1"]');
  await tap('[data-slot="shoes"]');
  await tap('[data-item="0"]');
  assert.deepEqual((await read()).outfit,{top:[1,3,3],bottom:[0,1,0],shoes:[0,0,0]});
  await tap('#legs');
  assert((await read()).zoom>1.5);
  await tap('[data-slot="top"]');
  await tap('#fit');
  await tap('#resetLook');
  await tap('[data-slot="outfit"]');await tap('[data-item="1"]');
  await page.waitForTimeout(370);
  await page.screenshot({path:'work/ward-touch.png'});
  await tap('[data-page="hosiery"]');
  assert.equal((await read()).dressing,false);
  // Force one long frame that skips the entire interval between break and release.
  const result=await page.evaluate(()=>{
    const native=window.requestAnimationFrame;
    const queue=[];
    window.requestAnimationFrame=callback=>queue.push(callback);
    const t0=performance.now();
    try{
      document.querySelector('#demo').click();
      for(const dt of [250,1070,1320,2050,2390,4130,4800,5300]){
        const step=queue.splice(0);
        for(const f of step)f(t0+dt);
      }
      return {cuts:qa.read().cuts.length,active:document.querySelector('#demo').classList.contains('active')};
    }finally{window.requestAnimationFrame=native}
  });
  assert.deepEqual(result,{cuts:1,active:false});
  await tap('[data-page="wardrobe"]');await tap('#shuffle');
  assert.equal((await read()).cuts.length,1);
  await tap('[data-page="hosiery"]');await tap('#undo');
  assert.equal((await read()).cuts.length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS touch swaps, close-up, forced skipped frames, retained undo');
}finally{await browser.close()}

