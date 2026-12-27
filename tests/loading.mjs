import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';

await mkdir('work',{recursive:true});
const file=pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href;
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']
});
async function onlyStatus(page){
  assert(await page.locator('#loading').isVisible());
  assert.equal(await page.locator('#controls,#panelToggle').count(),0);
  assert.equal(await page.locator('button:visible,input:visible,canvas:visible').count(),0);
  assert(await page.locator('main').evaluate(el=>el.inert));
  await page.keyboard.press('Tab');
  assert(!await page.evaluate(()=>document.activeElement.closest('main')!==null));
  const {width,height}=page.viewportSize();
  assert.deepEqual(await page.locator('#loading').boundingBox(),{x:0,y:0,width,height});
}
try{
  for(const [width,height,reduced=false] of [[1360,880],[390,844],[390,844,true]]){
    const p=await browser.newPage({viewport:{width,height},offline:true,
      reducedMotion:reduced?'reduce':'no-preference',hasTouch:width<500,isMobile:width<500});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    // Pause real GLB texture decoding, regardless of local machine speed.
    await p.addInitScript(()=>{
      // Capture the actual exit timing without delaying or skipping the animation.
      const animate=Element.prototype.animate;
      window.fades=[];
      Element.prototype.animate=function(...args){
        const effect=animate.apply(this,args);
        if(this.id==='loading')window.fades.push({
          duration:effect.effect.getTiming().duration,
          ready:this.classList.contains('ready'),
          inert:document.querySelector('main').inert,
          opacity:effect.effect.getKeyframes().map(f=>Number(f.opacity))
        });
        return effect;
      };
      const decode=window.createImageBitmap.bind(window);
      const gate=new Promise(resolve=>{window.resumeTextures=resolve});
      window.createImageBitmap=async(...args)=>{
        window.waitingForTextures=true;
        await gate;
        return decode(...args);
      };
    });
    await p.goto(file+'#qa');
    await p.waitForFunction(()=>window.waitingForTextures);
    const path=process.env.SAVE_LOADING==='1'&&!reduced?
      (width<500?'outputs/Loading-mobile.png':'outputs/Loading.png'):
      'work/loading-'+width+(reduced?'-static':'')+'.png';
    await p.screenshot({path});
    const animations=await p.locator('#loading').evaluate(el=>
      el.getAnimations({subtree:true}).map(a=>a.animationName).sort());
    assert.deepEqual(animations,reduced?[]:['glint','hang','stitch']);
    await onlyStatus(p);
    assert.equal(await p.locator('#loading').innerText(),'载入三维模型…');
    await p.evaluate(()=>window.resumeTextures());
    await p.waitForFunction(()=>window.qa&&qa.read().draws>0&&document.querySelector('#loading').hidden);
    const fades=await p.evaluate(()=>window.fades);
    assert.equal(fades.length,reduced?0:1);
    if(!reduced){
      assert(fades[0].inert&&fades[0].ready&&fades[0].duration>0&&fades[0].duration<=500);
      assert.deepEqual(fades[0].opacity,[1,0]);
    }
    assert(!await p.locator('main').evaluate(el=>el.inert));
    assert.equal(await p.locator('#loading').evaluate(el=>el.getAnimations({subtree:true}).length),0);
    assert(await p.getByRole('complementary',{name:'试衣间'}).isVisible());
    assert.equal(await p.locator('#rack button:visible').count(),4);
    await p.locator('#panelToggle').click();
    assert(await p.locator('#controls').isHidden());
    await p.locator('#panelToggle').click();
    assert(await p.locator('#controls').isVisible());
    assert.deepEqual(errors,[]);
    await p.close();
    console.log('PASS delayed loading, first frame and panel toggle',width,height,reduced?'reduced motion':'animated');
  }
  const p=await browser.newPage({offline:true,viewport:{width:390,height:844}});
  await p.addInitScript(()=>{
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type.startsWith('webgl')?null:getContext.call(this,type,...args);
    };
  });
  await p.goto(file);
  await p.getByText('无法载入三维视图',{exact:false}).waitFor();
  await onlyStatus(p);
  assert.equal(await p.locator('#loading').evaluate(el=>el.getAnimations({subtree:true}).length),0);
  console.log('PASS no controls when WebGL is unavailable');
}finally{await browser.close()}
