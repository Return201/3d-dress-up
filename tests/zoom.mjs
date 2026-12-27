// Zoom on the actual offline page. Count WebGL work rather than enforcing
// machine-dependent frame times. Run with ZOOM_SOFTWARE=1 for SwiftShader.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--disable-background-networking','--enable-unsafe-swiftshader',
    ...(process.env.ZOOM_SOFTWARE?['--use-angle=swiftshader']:[])]
});
const errors=[];
const page=await browser.newPage({viewport:{width:1280,height:720},hasTouch:true,offline:true,reducedMotion:'reduce'});
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});

const settled=()=>page.evaluate(async()=>{
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  return {z:Math.round(qa.read().zoom*100),lens:qa.studio.portrait,
    text:document.querySelector('#zoom').textContent,events:[...window.gpuEvents]};
});
async function begin(){
  await settled();
  await page.evaluate(()=>{window.gpuEvents.length=0});
}
async function check(percent,lens){
  const result=await settled();
  assert.equal(result.z,percent);
  assert.equal(result.text,percent+'%');
  if(lens!==undefined)assert.equal(result.lens,lens);
  assert.deepEqual(result.events,[],`Unexpected WebGL setup at ${percent}%: ${result.events}`);
}
const click=id=>page.locator('#'+id).click();
async function wheel(delta,percent,lens){
  await page.mouse.wheel(0,delta);
  await page.waitForFunction(z=>Math.round(qa.read().zoom*100)===z,percent);
  await check(percent,lens);
}

try{
  await page.addInitScript(()=>{
    window.gpuEvents=[];
    const proto=WebGL2RenderingContext.prototype;
    for(const key of ['compileShader','linkProgram','createFramebuffer','deleteFramebuffer',
        'createRenderbuffer','deleteRenderbuffer','createTexture','deleteTexture','bufferData']){
      const original=proto[key];
      proto[key]=function(...args){
        window.gpuEvents.push(key);
        return original.apply(this,args);
      };
    }
  });
  await page.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
  await page.waitForFunction(()=>window.qa&&document.querySelector('#loading').hidden,null,{timeout:45000});
  assert((await settled()).events.includes('linkProgram'),'WebGL hooks must see the initial render');
  for(const outfit of [0,1]){
    if(outfit){
      await click('portrait');
      await page.locator('[data-item="1"]').click();
    }
    await page.mouse.move(640,360);
    await begin();
    await check(240,true);
    for(const z of [211,185,162])await wheel(100,z,true);
    for(let i=0;i<2;i++){
      await wheel(100,143,false);
      await wheel(-100,162,true);
      await wheel(-100,185,true);
      await wheel(100,162,true);
    }
    await click('out');await check(130,false);
    await click('in');await check(162,true);
    await click('in');await check(203,true);
    await click('out');await check(162,true);
    await click('fit');await check(100,false);
    console.log('PASS portrait, zoom both ways at 162%, buttons and full body, outfit',outfit);
  }

  // Resizing may allocate once. Re-entering the portrait after resizing
  // in full body view must only reuse the new buffers.
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>qa.read().W===390);
  await page.evaluate(()=>qa.frame(0,1.35,1.38,.01));
  await begin();
  const client=await page.context().newCDPSession(page);
  const pinch=(type,gap)=>client.send('Input.dispatchTouchEvent',{type,
    touchPoints:gap?[{x:195-gap/2,y:265,id:1},{x:195+gap/2,y:265,id:2}]:[]});
  await pinch('touchStart',150);
  for(const [gap,z] of [[180,162],[210,189],[180,162],[150,135],[180,162],[150,135]]){
    await pinch('touchMove',gap);
    await page.waitForFunction(value=>Math.round(qa.read().zoom*100)===value,z);
    await check(z,z>155);
  }
  await pinch('touchEnd');
  assert.deepEqual(errors,[]);
  console.log('PASS resize, mobile pinch in/out across the lens threshold, no new shaders or buffers');
}finally{
  await browser.close();
}
