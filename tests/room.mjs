// Run Chrome offline, including the default portrait and the 3D overview.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
await mkdir('work',{recursive:true});
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']
});
const errors=[];
const frame=async p=>p.evaluate(async()=>{
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const {W,H,framing,openWidth}=qa.read();
  const {paper,rig,lamps,portrait,overview}=qa.studio;
  const panel=document.querySelector('#controls'),box=panel.getBoundingClientRect();
  const point=qa.asset.figure.position.clone();
  const wide=framing==='studio';
  const project=point=>{
    if(!wide)return qa.project(point);
    const vec=point.project(overview);
    return {x:(1+vec.x)*W*.5,y:(1-vec.y)*H*.5};
  };
  const eye=project(point.set(0,1.566,0));
  const waist=project(point.set(0,1.03,0));
  let left=W,right=0,head=H,sole=0,intersectsPanel=false;
  qa.asset.figure.traverseVisible(o=>{
    if(!o.isMesh)return;
    const a=o.geometry.attributes.position;
    for(let i=0;i<a.count;i++){
      const {x,y}=project(point.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld));
      if(y>=box.top&&y<=box.bottom&&x>=box.left&&x<=box.right)intersectsPanel=true;
      if(portrait&&(y<0||y>H))continue;
      left=Math.min(x,left);right=Math.max(x,right);head=Math.min(y,head);sole=Math.max(y,sole);
    }
  });
  return {W,H,framing,openWidth,eye,waist,portrait,left,right,head,sole,
    paper:paper.geometry.attributes.position.count>=98&&paper.visible&&paper.material.isShaderMaterial,
    rig:rig.parent===qa.asset.figure.parent&&paper.parent===rig,
    clearSet:!rig.parent&&paper.parent.isScene,
    equipment:['Key_Softbox','Rim_Softbox','Reflector','PaperRoll'].every(k=>rig.getObjectByName('SM_Studio_'+k)?.getObjectByProperty("isMesh",true)),
    lamps:lamps.children.filter(l=>l.isRectAreaLight&&l.intensity>0).map(l=>l.name).sort(),
    canDrag:document.elementFromPoint(eye.x,H*.48)?.id==='scene',
    panelClear:panel.hidden||box.top>=H-1||!intersectsPanel,
    overflow:panel.scrollWidth-panel.clientWidth};
});
try{
  const p=await browser.newPage({viewport:{width:1600,height:900},offline:true,reducedMotion:'no-preference'});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await p.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
  await p.waitForFunction(()=>!!window.qa,null,{timeout:35000});
  const click=s=>p.locator(s).click();
  const capture=async name=>{
    if(process.env.SAVE_STUDIO==='1')await p.screenshot({path:'outputs/'+name+'.png'});
  };
  const check=async (mode,width,height)=>{
    if(width) await p.setViewportSize({width,height});
    const a=await frame(p);
    const {W,H,eye,waist,openWidth}=a;
    const centered=Math.min(Math.abs(eye.x-W/2),Math.abs(eye.x-openWidth/2));
    console.log(mode,W,H,'centre',eye.x.toFixed(1),'bounds',...[a.left,a.right,a.head,a.sole].map(v=>v.toFixed(1)));
    if(width)assert.equal(W,width);
    assert.equal(a.framing,mode);
    assert.equal(a.portrait,mode==='portrait');
    assert.deepEqual(a.lamps,['Fill','Key','Rim']);
    assert(a.paper&&a.equipment&&a.canDrag&&a.overflow<=1,JSON.stringify(a));
    assert(mode==='studio'?a.rig:a.clearSet,JSON.stringify(a));
    assert(centered<=W*.01&&a.head>0&&a.panelClear);
    if(mode==='portrait'){
      assert(eye.y>H*.14&&eye.y<H*.38);
      assert(waist.y>H*.68&&waist.y<H);
      assert(a.sole>H*.97);
    }else{
      assert(a.sole<H-1&&a.left>0&&a.right<openWidth);
      if(mode==='normal')assert(a.sole-a.head>H*.54);
    }
  };
  await check('portrait',1360,880);
  await capture('Preview');
  await click('#panelToggle');
  await check('portrait',1600,960);
  await click('#studio');
  await check('studio');
  await capture('Room');
  await click('#panelToggle');
  await check('studio',1360,880);
  await click('#portrait');
  await p.mouse.move(330,345);await p.mouse.down();
  await p.mouse.move(527,365,{steps:4});await p.mouse.up();
  assert(Math.abs(await p.evaluate(()=>qa.read().yaw))>1);
  await click('#portrait');
  for(const [w,h] of [[1024,768],[960,1366],[1080,1920],[844,390],[667,375],[568,320],[480,320],[768,1024],[320,640],[390,844]]){
    await check('portrait',w,h);
    if(w===390)await capture('Mobile');
    await click('#fit');
    await check('normal');
    await click('#portrait');
  }
  await click('#panelToggle');
  await check('portrait',390,844);
  await click('#studio');
  await check('studio');
  await click('#panelToggle');
  await click('#portrait');
  await p.emulateMedia({reducedMotion:'reduce'});
  await click('[data-slot="shoes"]');
  await check('normal');
  await click('#legs');
  assert((await frame(p)).clearSet);
  await click('#portrait');
  await click('[data-slot="dress"]');
  await check('normal');
  assert.deepEqual(errors,[]);
  console.log('PASS embedded studio, framing, focus, lights, projected bounds, mobile UI and view switches');
}finally{await browser.close()}
