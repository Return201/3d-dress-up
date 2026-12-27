// node tests/atelier.mjs  |  SAVE_ATELIER=1 writes the offline example views.
import {chromium} from 'playwright';
import {strict as assert} from 'node:assert';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeYarn,weaves,dyes,recoil,solveTear} from '../src/textiles.js';

for(let id=0;id<weaves.length;id++)for(let d=0;d<=120;d++){
  const m=makeYarn(d,id);
  assert.equal(m.d,d);
  assert(m.force>0&&m.loss>0&&m.loss<1&&Number.isFinite(recoil(m,.13)));
  assert(!m.run||m.pitch>.05);
  const rows=solveTear({seed:8,j:210,kind:id%3,scale:1},m,32,70/432,[3,68]);
  assert(rows.length>0&&rows.every(r=>Number.isFinite(r.w)&&r.w>=0&&r.r>=0));
}
console.log('PASS 9 weaves × 121 deniers, finite recoil and tear profiles');

const save=process.env.SAVE_ATELIER==='1';
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']
});
const errors=[];
async function open(file,viewport,phone=false){
  const p=await browser.newPage({viewport,offline:true,hasTouch:phone,isMobile:phone});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  p.on('pageerror',e=>errors.push(e.message.slice(0,250)));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,260))});
  await p.goto(pathToFileURL(resolve(file)).href+'#qa');
  await p.waitForFunction(()=>!!window.qa,null,{timeout:40000});
  p.setDefaultTimeout(8000);
  return p;
}
const frame=(p,pose)=>p.evaluate(args=>{
  if(args)qa.frame(...args);
  return new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
},pose);
async function pin(file){
  const p=await open(file,{width:2048,height:960});
  await p.locator('#panelToggle').click();
  await p.addStyleTag({content:'main>*:not(#stage),#stage>*:not(#scene){display:none!important}'});
  await frame(p,[0,11.7,1.604,0]);
  const png=await p.screenshot({clip:{x:1455,y:203,width:499,height:490}});
  await p.close();
  return 'data:image/png;base64,'+png.toString('base64');
}
async function sheet(file,images,columns,w,h){
  const p=await browser.newPage({viewport:{width:columns*(w+14)+26,height:Math.ceil(images.length/columns)*(h+48)+26},offline:true});
  await p.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
  body{background:#f8f5ef;margin:20px;display:grid;grid-template-columns:repeat(${columns},1fr);gap:14px}
  figure{margin:0}img{width:${w}px;height:${h}px;border-radius:12px;display:block}
  figcaption{font:600 16px/34px "Microsoft YaHei UI",sans-serif;color:#27493f;text-align:center}
  </style><body>${images.map(([name,img])=>'<figure><img src="'+img+'"><figcaption>'+name+'</figcaption></figure>').join('')}</body></html>`);
  await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  await p.screenshot({path:'outputs/'+file+'.png'});
  await p.close();
}
const html=process.env.WEAVE_HTML||'outputs/index.html';
try{
  const p=await open(html,{width:1520,height:900});
  const click=s=>p.locator(s).click();
  const read=()=>p.evaluate(()=>qa.read());
  const ornaments=await p.evaluate(()=>{
    const all={};
    qa.asset.figure.getObjectByName('SM_Detail_17').traverse(o=>{
      if(o.isMesh)all[o.material.name]=[o.geometry.index.count/3,o.material.metalness,o.material.map?.image.width];
    });
    return all;
  });
  assert(ornaments.MAT_PinGold[1]>.7&&ornaments.MAT_PinJade[2]===768);
  assert(ornaments.MAT_PinEnamel[0]>1000&&!ornaments.MAT_Detail_17);
  assert(ornaments.MAT_Jade&&ornaments.MAT_Filigree);
  console.log('PASS shared pin and original earring primitives',ornaments);
  await click('[data-page=hosiery]');
  assert.equal(await p.locator('[data-color]').count(),dyes.length);
  assert.equal(await p.locator('[data-weave]').count(),weaves.length);
  assert.equal((await read()).denier,20);
  const shortcuts=await p.locator('#density button').allTextContents();
  assert.deepEqual(shortcuts,['5D','10D','15D','20D','40D','60D','80D','100D']);
  await click('[data-denier="15"]');
  assert.equal((await read()).denier,15);
  assert.equal(await p.locator('#finenessValue').textContent(),'15 D');
  assert.equal(await p.locator('#density [aria-pressed=true]').innerText(),'15D');
  if(save){
    await p.mouse.move(20,417);
    await p.locator('.deniers').screenshot({path:'outputs/Denier.png',animations:'disabled'});
  }
  await p.locator('#fineness').press('Home');
  assert.equal((await read()).denier,0);
  assert.equal(await p.locator('#density [aria-pressed=true]').count(),0);
  await click('[data-color="8"]');
  await click('[data-weave="6"]');
  await p.locator('#fineness').press('End');
  const preset=await read();
  assert.deepEqual([preset.denier,preset.elasticity,preset.shine,preset.weave,preset.dyeIndex],[120,63,22,6,8]);
  assert.equal(await p.locator('#density [aria-pressed=true]').count(),0);
  assert.equal(await p.locator('#samples [aria-pressed=true]').innerText(),weaves[6].name);
  await p.locator('#fineness').blur();
  await p.mouse.move(20,417);
  if(save){
    await frame(p);
    await p.evaluate(()=>Promise.all(document.querySelector('#controls').getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
    await p.screenshot({path:'outputs/Atelier.png'});
  }
  await click('#restoreFiber');await click('[data-color="0"]');
  assert.equal((await read()).denier,20);
  await click('#legs');
  const photos=[];
  for(let i=0;i<weaves.length;i++){
    await click('[data-weave="'+i+'"]');
    const q=await read();
    assert.equal(q.weave,i);
    assert.equal(q.elasticity,weaves[i].elasticity);
    assert.equal(q.shine,weaves[i].shine);
    const [left,right]=await p.evaluate(()=>qa.asset.legs.map(leg=>{
      const u=leg.mat.uniforms;
      return [u.motif.value.uuid,u.weave.value,u.density.value,u.gloss.value];
    }));
    assert.deepEqual(left,right);assert.equal(left[1],i);
    await frame(p);
    const png=await p.screenshot({clip:{x:610,y:240,width:300,height:267}});
    photos.push([weaves[i].name,'data:image/png;base64,'+png.toString('base64')]);
  }
  assert.equal(new Set(photos.map(([,value])=>value)).size,weaves.length);
  if(save)await sheet('Weaves',photos,3,300,267);
  const prev=(await read()).range;
  await p.locator('#elasticity').press('End');
  await p.locator('#shine').press('Home');
  assert((await read()).range>prev);
  assert(await p.evaluate(()=>qa.asset.legs.every(leg=>leg.mat.uniforms.gloss.value===0)));
  await click('[data-weave="3"]');await click('[data-weave="8"]');
  assert.equal((await read()).elasticity,100);
  assert.equal((await read()).shine,0);
  await click('#restoreFiber');
  console.log('PASS 9 distinct WebGL results, linked uniforms, sliders, dye and per-weave settings');
  await click('#materialJump');
  await click('[data-kind="1"]');
  const pt=await p.evaluate(()=>qa.displayPos(34,.05,1));
  await p.mouse.move(pt.x,pt.y);await p.mouse.down();
  await p.mouse.move(pt.x+65,pt.y-15,{steps:4});await p.mouse.up();
  await p.waitForFunction(()=>qa.read().cuts.length===1&&!qa.read().reb);
  const cut=(await read()).cuts[0];
  await click('#skinOnly');
  assert(await p.evaluate(()=>qa.read().comparing&&qa.asset.legs.every(l=>!l.layer.visible&&l.body.visible)));
  await click('[data-color="5"]');
  assert(await p.evaluate(()=>!qa.read().comparing&&qa.asset.legs.every(l=>l.layer.visible)));
  await p.evaluate(()=>{
    const slider=document.querySelector('#fineness');
    for(const d of [0,1,5,11,30,41,54,59,60,74,85,106,120,20]){
      slider.value=d;
      slider.dispatchEvent(new Event('input'));
      if(qa.read().denier!==d)throw Error('Wrong thickness');
    }
    for(const b of document.querySelectorAll('[data-weave]'))b.click();
  });
  await click('[data-slot=dress]');await click('[data-item="0"]');
  assert((await read()).outfit.dress);
  await click('[data-page=hosiery]');
  assert.equal((await read()).weave,8);
  assert.deepEqual((await read()).cuts[0],cut);
  await click('#undo');assert.equal((await read()).cuts.length,0);
  console.log('PASS skin comparison, rapid changes, outfit switching and undo with a live cut');
  await p.close();
  const t=await open(html,{width:390,height:844},true);
  const tap=s=>t.locator(s).tap();
  await tap('[data-page=hosiery]');
  await tap('[data-denier="15"]');
  assert.equal(await t.evaluate(()=>qa.read().denier),15);
  await tap('[data-page=hosiery]');
  await tap('[data-color="8"]');await tap('[data-weave="6"]');
  if(save){
    await t.locator('#fineness').press('End');
    await t.locator('#fineness').blur();
    await t.locator('#hosiery').evaluate(el=>{el.scrollTop=0});
    await frame(t);
    await t.screenshot({path:'outputs/Atelier-mobile.png'});
  }
  await tap('#materialJump');await tap('[data-mode=orbit]');
  await tap('#materialJump');await tap('[data-weave="2"]');
  for(const [width,height] of [[320,640],[1024,1366],[844,390],[667,375],[480,320],[390,844]]){
    await t.setViewportSize({width,height});await frame(t);
    const clipped=await t.evaluate(()=>[...document.querySelectorAll('#controls,#hosiery,#controls button')]
      .filter(el=>el.offsetHeight&&el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.textContent));
    assert.deepEqual(clipped,[],width+'px '+JSON.stringify(clipped));
  }
  assert.equal(await t.evaluate(()=>qa.read().weave),2);
  await tap('#panelToggle');await tap('#panelToggle');await tap('[data-slot=top]');
  assert(await t.locator('#wardrobe').isVisible());
  await t.close();
  if(save){
    const current=await pin(html);
    if(process.env.PIN_BASELINE){
      await sheet('Hairpin',[['原发钗',await pin(process.env.PIN_BASELINE)],['金边玉兰发钗',current]],2,499,490);
    }else await sheet('Hairpin',[['金边玉兰发钗',current]],1,499,490);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS touch navigation, portrait and landscape layout, fully offline');
}finally{await browser.close()}
