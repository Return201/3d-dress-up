// Exercise the shipped offline page, with actual frame timing and real controls.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--disable-background-networking','--enable-unsafe-swiftshader']
});
const p=await browser.newPage({viewport:{width:1120,height:728},offline:true,hasTouch:true,reducedMotion:'no-preference'});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,360))});
p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
const click=s=>p.locator(s).click();
const act=id=>click('[data-pose="'+id+'"]');
const motion=()=>p.evaluate(()=>qa.motion.read());
const slot=id=>click('[data-slot="'+id+'"]');
const item=i=>click('[data-item="'+i+'"]');
const wait=fn=>p.waitForFunction(fn,null,{timeout:45000});
const frame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const pose=()=>p.evaluate(()=>{
  const {rig,figure,legs}=qa.asset;
  const bone=id=>rig.skeleton.getBoneByName(id);
  const world=id=>bone(id).matrixWorld.toArray();
  const local=id=>bone(id).quaternion.toArray();
  const hand=figure.getObjectByName('SM_Hand_0')||figure.getObjectByName('SM_Dress_11');
  const pos=hand.getVertexPosition(0,hand.position.clone()).toArray();
  return {
    hand:world('L_hand'),head:world('head'),hips:world('pelvis'),chest:world('chest'),
    shoulder:world('L_arm'),fingers:pos,neck:local('neck'),
    left:world('L_foot'),right:world('R_foot'),hair:figure.getObjectByName('SM_Hair').matrix.toArray(),
    leg:rig.legs[0].toArray(),
    bindings:figure.children.filter(o=>o.isSkinnedMesh).every(o=>o.skeleton===rig.skeleton)
      &&hand.isSkinnedMesh&&legs.every((l,i)=>l.mat.uniforms.thighMotion.value===rig.legs[i])
  };
});
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
try{
  await p.addInitScript(()=>{
    window.jobs=[];
    for(const key of ['compileShader','linkProgram','createTexture','createFramebuffer','bufferData']){
      const gl=WebGL2RenderingContext.prototype,run=gl[key];
      gl[key]=function(...args){window.jobs.push(key);return run.apply(this,args)};
    }
  });
  await p.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
  await wait(()=>window.qa&&document.querySelector('#loading').hidden);
  const rest=await pose();
  assert(rest.bindings);
  // Probe four subframes per authored frame, including the loop join.
  // This checks the interpolation itself, independently of display refresh.
  const continuity=await p.evaluate(()=>{
    const {rig}=qa.asset;
    const watched=['L_hand','L_forearm','L_thumb','L_index','L_arc_5','knit_arc_5',
      'dress_arc_5','L_turnover','head','pelvis'].map(id=>rig.skeleton.getBoneByName(id));
    let jump=0,kink=0,drift=0;
    for(const [clip,n] of [['breath',144],['turn',192],['hip',132],['glance',156],['shift',180]]){
      let start,prev,velocity;
      for(let i=0;i<=4*n+1;i++){
        rig.apply(clip,(i>4*n?1:i)/120);
        const points=watched.flatMap(b=>b.matrixWorld.elements.slice());
        if(!i)start=points;
        if(i===4*n)drift=Math.max(drift,...points.map((x,j)=>Math.abs(x-start[j])));
        if(prev){
          const v=points.map((x,j)=>x-prev[j]);
          jump=Math.max(jump,...v.map(Math.abs));
          if(velocity)kink=Math.max(kink,...v.map((x,j)=>Math.abs(x-velocity[j])));
          velocity=v;
        }
        prev=points;
      }
    }
    rig.apply('stand',0);
    return {jump,kink,drift};
  });
  assert(continuity.jump<.04&&continuity.kink<.003&&continuity.drift<1e-6,JSON.stringify(continuity));
  console.log('PASS five continuous gestures, subframe interpolation and closed loops',continuity);
  const drape=await p.evaluate(()=>{
    const {rig}=qa.asset;
    const nodes=rig.skeleton.bones.filter(b=>/^(drape|sleeve)_/.test(b.name));
    const rest=nodes.map(b=>b.position.clone());
    const displacement=()=>nodes.map((b,i)=>b.position.distanceTo(rest[i]));
    const peak=rate=>{
      rig.apply('stand',0);
      rig.apply('hip',0);
      let hem=0,sleeve=0;
      for(let i=1;i<=264;i++){
        rig.apply('hip',i/60,1,null,1/(60*rate));
        const values=displacement();
        hem=Math.max(hem,...values.slice(0,64));
        sleeve=Math.max(sleeve,...values.slice(64));
      }
      return {hem,sleeve};
    };
    const slow=peak(1),fast=peak(1.5);
    rig.apply('shift',1.3);
    const cached=displacement();
    rig.apply('shift',1.3,1,null,0);
    const paused=displacement();
    document.querySelector('#clothLive').click();
    const off=peak(1);
    document.querySelector('#clothLive').click();
    rig.apply('shift',1.3);
    const seek=displacement();
    rig.apply('stand',0);
    return {count:nodes.length,slow,fast,cached,paused,off,seek};
  });
  assert.equal(drape.count,68);
  assert(drape.slow.hem>.001&&drape.fast.hem>drape.slow.hem*1.08&&drape.fast.hem<.03201);
  assert(drape.slow.sleeve>.0001&&drape.fast.sleeve<.00501);
  assert.deepEqual(drape.off,{hem:0,sleeve:0});
  assert(Math.max(...drape.cached)>.0001&&distance(drape.cached,drape.paused)<1e-7);
  assert.deepEqual(drape.cached,drape.seek);
  console.log('PASS live skirt and sleeve response, speed, disable, pause and seek',drape.slow,drape.fast);
  // Drive the public action buttons on a fixed clock. Interrupt the lift,
  // interrupt the return twice and change gestures during a looping release.
  const acceleration=await p.evaluate(()=>{
    const {motion,asset}=qa;
    const hand=asset.rig.skeleton.getBoneByName('L_hand');
    let now=performance.now(),peak=0;
    const choose=id=>document.querySelector('[data-pose="'+id+'"]').click();
    const tick=()=>motion.step(now+=1000/120);
    performance.now=()=>now;
    try{
      for(const [at,again] of [[82,0],[254,40],[254,109],[410,0]]){
        choose('hip');
        if(at>300)document.querySelector('#repeatClip').click();
        let last,velocity;
        for(let i=0;i<at+210;i++){
          if(i===at)choose('turn');
          if(again&&i===at+again)choose('glance');
          tick();
          const point=hand.matrixWorld.elements.slice(12,15);
          if(last){
            const next=point.map((v,j)=>v-last[j]);
            if(velocity)peak=Math.max(peak,Math.hypot(...next.map((v,j)=>v-velocity[j])));
            velocity=next;
          }
          last=point;
        }
        choose('stand');
        for(let i=0;i<120;i++)tick();
      }
    }finally{delete performance.now}
    return peak;
  });
  assert(acceleration<.00085,`wrist displacement change per 120 Hz step: ${acceleration}`);
  console.log('PASS interrupted lifts, repeated switches and release',acceleration);
  assert.equal((await motion()).key,'stand');
  await click('#motionJump');
  await wait(()=>qa.read().zoom===1);
  await click('#fingerToggle');
  await click('#handFocus');
  await wait(()=>qa.read().zoom>2);
  const hands=await p.evaluate(()=>{
    const {rig}=qa.asset;
    const side=document.querySelector('#fingerSide'),digit=document.querySelector('#fingerDigit');
    const joints=rig.skeleton.bones.filter(b=>/^[LR]_(thumb|index|middle|ring|little)(_|$)/.test(b.name));
    const base=joints.map(b=>b.quaternion.clone());
    const delta=()=>joints.map((b,i)=>base[i].angleTo(b.quaternion));
    for(const hand of ['L','R']){
      side.value=hand;
      side.dispatchEvent(new Event('change'));
      for(const option of digit.options){
        digit.value=option.value;
        digit.dispatchEvent(new Event('change'));
        for(const [id,deg] of [['Base',-7],['Mid',-8],['Tip',-6]]){
          const slider=document.querySelector('#joint'+id);
          slider.value=String(deg);
          slider.dispatchEvent(new Event('input'));
        }
      }
    }
    const offsets=delta(),left=rig.finger('L_index'),yaw=qa.read().yaw;
    document.querySelector('#clearFingers').click();
    return {offsets,left,yaw,reset:delta()};
  });
  assert.equal(hands.offsets.length,30);
  assert(Math.min(...hands.offsets)>.1&&Math.max(...hands.reset)<1e-6);
  assert.deepEqual(hands.left,[-7,-8,-6]);
  assert(hands.yaw<0);
  await click('#handFocus');
  await click('#fingerToggle');
  await wait(()=>qa.read().zoom===1);
  console.log('PASS ten independent fingers, 30 joint offsets, reset and close-up camera');
  assert.equal(await p.locator('#gestures img').count(),6);
  await wait(()=>[...document.querySelectorAll('#gestures img')].every(i=>i.naturalWidth>0));
  await frame();
  await p.evaluate(()=>window.jobs.length=0);
  await act('breath');
  await wait(()=>qa.motion.read().seconds>.45&&qa.motion.read().fade===1);
  await click('#playClip');
  const stopped=await motion();
  await frame();
  assert.deepEqual(await motion(),stopped);
  assert(!stopped.playing&&stopped.repeatOn);
  for(const [name,hold] of [['breath',1.8],['turn',1.6],['glance',2],['shift',1.5],['hip',1.8]]){
    if(name!=='breath')await act(name);
    if(name==='hip'||name==='glance')await wait(()=>!qa.motion.read().playing);
    else await click('#holdClip');
    await frame();
    const m=await motion(),s=await pose();
    assert(m.key===name&&!m.playing&&m.seconds===hold);
    assert.deepEqual(s.left,rest.left);
    assert.deepEqual(s.right,rest.right);
    assert(s.bindings&&distance(s.hair,rest.hair)>.003);
    if(name==='hip')assert(s.hand[13]>1.06&&distance(s.fingers,rest.fingers)>.15);
    if(name==='glance')assert(distance(s.chest,rest.chest)>.7);
    if(name==='turn')assert(distance(s.head,rest.head)>.6);
    if(name==='breath')assert(s.chest[13]>rest.chest[13]+.003);
    if(name==='shift')assert(s.hips[12]>.04&&distance(s.leg,rest.leg)>.07);
  }
  assert.deepEqual(await p.evaluate(()=>window.jobs),[],'Playback must reuse the loaded WebGL resources');
  console.log('PASS offline previews, 5 deformed poses, auto-hold, fixed feet and no WebGL rebuild on playback');

  const jacket=await pose();
  await click('#outfitFromMotion');
  await slot('top');await item(1);
  const knit=await pose();
  assert(distance(jacket.hand.slice(12,15),knit.hand.slice(12,15))>.02);
  assert.deepEqual(knit.head,jacket.head);
  assert.deepEqual(knit.shoulder.slice(12),jacket.shoulder.slice(12));
  await slot('bottom');await item(1);
  assert.deepEqual((await pose()).hand,knit.hand);
  await slot('dress');await item(0);
  const fixed=await pose();
  assert(distance(fixed.hand.slice(12,15),knit.hand.slice(12,15))>.02);
  assert.deepEqual(fixed.head,jacket.head);
  await item(1);
  assert.deepEqual((await pose()).hand,fixed.hand);
  await slot('shoes');
  for(const shoe of [0,1,3,4,2]){
    await item(shoe);
    const s=await pose();
    assert(s.bindings);
    assert.deepEqual(s.hand,fixed.hand);
    assert.equal((await motion()).seconds,1.8);
    assert.equal(await p.evaluate(()=>qa.read().outfit.shoes[0]),shoe);
  }
  await click('[data-page="hosiery"]');
  assert((await motion()).editing);
  assert.deepEqual((await pose()).hand,rest.hand);
  await click('[data-denier="40"]');
  await slot('top');
  assert.deepEqual((await pose()).hand,fixed.hand);
  assert.equal(await p.evaluate(()=>qa.read().denier),40);
  console.log('PASS posed wardrobe, both dresses, five footwear choices and hosiery round trip');

  await click('#motionJump');
  await click('[data-rate="1.5"]');
  assert.equal((await motion()).rate,1.5);
  await click('#scrub');
  await p.locator('#scrub').press('End');
  assert.equal((await motion()).seconds,4.4);
  await p.locator('#scrub').press('ArrowLeft');
  assert.equal((await motion()).seconds,4.39);
  await click('#repeatClip');
  await wait(()=>qa.motion.read().seconds<2.5);
  assert((await motion()).playing);
  await slot('outfit');await item(0);
  assert((await motion()).playing);
  await click('#portrait');await click('#out');await click('#in');
  await click('#studio');await click('#fit');
  await click('[data-page="hosiery"]');
  const saved=await motion();
  assert(saved.editing&&!saved.playing);
  assert.deepEqual((await pose()).hand,rest.hand);
  await frame();
  assert.equal((await motion()).seconds,saved.seconds);
  await slot('outfit');
  assert((await motion()).playing);
  await click('#motionJump');
  await click('#holdClip');
  await act('turn');
  await wait(()=>qa.motion.read().fade>.12);
  await click('#playClip');
  const transition=await pose(),atPause=await motion();
  assert(!atPause.playing&&atPause.fade>0&&atPause.fade<1);
  await frame();
  assert.deepEqual(await pose(),transition);
  await click('#playClip');
  await wait(()=>qa.motion.read().fade===1);
  await click('#poseReset');
  await wait(()=>qa.motion.read().fade===1);
  assert.equal((await motion()).key,'stand');
  assert.deepEqual((await pose()).hand,rest.hand);
  console.log('PASS seek, speed, loop wrap, live wardrobe, zoom, change camera, automatic resume and reset');

  await p.emulateMedia({reducedMotion:'reduce'});
  for(const [width,height] of [[390,844],[320,650],[844,390],[768,1024],[1024,768]]){
    await p.setViewportSize({width,height});
    await p.waitForFunction(w=>qa.read().W===w,width);
    await frame();
    const layout=await p.evaluate(()=>{
      const panel=document.querySelector('#controls'),motion=document.querySelector('#motion');
      const first=document.querySelector('[data-pose=stand]').getBoundingClientRect();
      const last=document.querySelector('[data-pose=shift]').getBoundingClientRect();
      const bounds=panel.getBoundingClientRect();
      return panel.scrollWidth<=panel.clientWidth+1&&motion.scrollWidth<=motion.clientWidth+1
        &&first.left>=bounds.left&&last.right<=bounds.right&&last.bottom<bounds.bottom;
    });
    assert(layout,'gesture layout at '+width);
    await p.locator('[data-pose="glance"]').tap();
    assert.equal((await motion()).seconds,2);
    assert(!(await motion()).playing);
    await p.locator('[data-pose="stand"]').tap();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS touch layouts, reduced motion and offline loading');
}finally{
  await browser.close();
}
