import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
const {WEAVE_HTML='outputs/index.html',BRIDGE_BASELINE}=process.env;
const shots=[];
const specimens=[{},{at:[36,46],y:[35.8,32.6],size:1.55}];
async function check(file,old=false){
  const p=await b.newPage({viewport:{width:1120,height:950},offline:true});
  const errors=[];
  p.on('pageerror',e=>{console.log(e.message.slice(0,220));errors.push(e.message.slice(0,200))});
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,240));console.log(errors.at(-1))}});
  await p.goto(pathToFileURL(resolve(file)).href+'#qa');
  await p.waitForFunction(()=>window.qa);
  await p.locator('[data-page="hosiery"]').click();
  await p.locator('#auto').setChecked(false);
  await p.locator('#panelToggle').click();
  await p.addStyleTag({content:'#controls,#panelToggle,#stage>*:not(#scene):not(#room){display:none!important}'});
  const wait=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));

  async function seed({at=[36,45],y=[34,34],d=20,size=1.46,kind=0,side=1,yaw=.038}={}){
   await p.evaluate(({at,y,d,size,kind,side,yaw})=>{
    document.getElementById('reset').click();
    document.querySelector('[data-denier="'+d+'"]').click();
    const a=qa.asset;
    for(const [k,i] of at.entries()){
      const c=a.newCut((i+80)%80/80,y[k]??34,kind,side);
      Object.assign(c,{scale:size,shear:k?.15:-.21,strain:.88,order:k+1,yaw,pitch:.018});
    }
    if(a.cuts.length!==at.length)throw Error('different number of cuts '+a.cuts.length);
    a.refresh();document.getElementById('detail').click();qa.view();
   },{at,y,d,size,kind,side,yaw});await wait();
  }
  await p.evaluate(()=>{
   window.checkFaces=()=>{
   const side=qa.asset.cuts[0]?.side??1,l=qa.asset.legs[side],g=l.fabric.geometry,{position,normal}=g.attributes;
   const vec=()=>l.fabric.position.clone(),v=vec(),u=vec(),w=vec(),n=vec();
   const ids=g.index.array, count=Math.min(ids.length,g.drawRange.count);
   let min=1,inv=0,at=null;
   for(let i=0;i<count;i+=3){
    const a=ids[i],b=ids[i+1],d=ids[i+2];
    v.fromBufferAttribute(position,a);
    u.fromBufferAttribute(position,b).sub(v);
    w.fromBufferAttribute(position,d).sub(v);
    n.fromBufferAttribute(normal,a);
    const s=1e6*u.cross(w).dot(n);
    if(!Number.isFinite(s))throw Error('invalid area at '+i);
    if(s<min){min=s;at=[(a>>1)%80,Math.floor(a/160),a%2]}
    if(s<-.00001)inv++;
   }
   return [min.toFixed(4),inv,at,count];
   };
  });
  const faces=()=>p.evaluate(()=>checkFaces());
  async function getPoint(k=0,delta=0){
   return p.evaluate(({k,delta})=>{
    const a=qa.asset,c=a.cuts[k],b=a.cuts[k+1],l=a.legs[c.side],pos=l.fabric.geometry.attributes.position;
    const j=Math.round((c.j+b.j)/2)+delta;
    const i=(c.i+Math.floor(((b.i-c.i+80)%80)/2))%80;
    const v=l.fabric.position.clone().fromBufferAttribute(pos,2*(j*80+i));
    const xy=qa.project(v),h=qa.rayTest(xy.x,xy.y);
    return {...xy,s:h?.s,u:h?.u,range:qa.read().range};
   },{k,delta});
  }

  const tools=async (mode,auto=false)=>p.evaluate(({mode,auto})=>{
   document.getElementById('auto').checked=auto;
   document.querySelector('[data-mode="'+mode+'"]').click();
  },{mode,auto});
  const capture=async(index)=>{
   if(!BRIDGE_BASELINE)return;
   await wait();
   shots[index]=(await p.screenshot({clip:{x:294,y:134,width:432,height:684}})).toString('base64');
  };
  const count=()=>p.evaluate(()=>qa.asset.cuts.reduce((sum,c)=>sum+(c.joins?.length||0),0));
  async function drag(pt,amount){
   await p.mouse.move(pt.x,pt.y);await p.mouse.down();
   await p.mouse.move(pt.x+pt.range*amount,pt.y-.12*pt.range*amount,{steps:4});
   assert.equal(await p.evaluate(()=>qa.read().state),'pull');
  }
  const up=async()=>{await p.mouse.up();await p.waitForFunction(()=>!qa.read().reb);await wait()};
  const undo=async()=>{await p.keyboard.press('Control+z');await wait()};
  async function checkTopology(){
   const problem=await p.evaluate(()=>{
    for(const l of qa.asset.legs){
      const g=l.fabric.geometry,idx=g.index.array,used=Math.min(idx.length,g.drawRange.count);
      const holes=new Set();
      for(const c of l.cuts)for(const q of c.joins||[]){
        for(let j=q.at-q.top;j<q.at+q.bottom;j++){
          for(let i=c.i;i!==q.to;i=(i+1)%80)holes.add(j*80+i);
        }
      }
      if(used!==idx.length-holes.size*6)return 'wrong draw range';
      for(let i=0;i<used;i+=6)if(holes.has(idx[i]>>1))return 'stale cells';
      for(const key of ['normal','position','weft','lift']){
        if(!g.attributes[key].array.every(Number.isFinite))return 'invalid '+key;
      }
      for(const trim of [l.trim.shadow,l.trim.rolls,l.trim.strings]){
        const {index,drawRange,attributes}=trim.geometry,ids=index.array;
        for(let k=0;k<drawRange.count;k++){
          if(!Number.isFinite(attributes.position.getX(ids[k])))return 'invalid trim';
        }
      }
    }
    return '';
   });
   assert.equal(problem,'');
   const [min,flips,at]=await faces();
   assert.equal(flips,0,'backwards face '+min+' at '+at);
  }
  for(const [n,config] of specimens.entries()){
   await seed(config);
   const stats=await faces();
   console.log(old?'old':'current',n,stats);
   await capture(4*n+(old?0:1));
   if(old)continue;
   await checkTopology();
   await tools('pull');
   const point=await getPoint();
   assert.ok(point.u!==undefined);
   await p.evaluate(()=>{
     const l=qa.asset.legs[1],g=l.fabric.geometry;
     window.rest=g.attributes.position.array.slice();
     window.original=JSON.stringify(qa.asset.cuts);
   });
   await drag(point,.49);
   assert.ok(await p.evaluate(()=>{
     const l=qa.asset.legs[1];
     const band=l.bridges.find(b=>b.j===210)||l.bridges.find(b=>b.open);
     return band.ids.every(i=>l.fabric.geometry.attributes.lift.getX(i)>.002);
   }));
   await capture(4*n+2);await up();
   // Automatic rupture disabled: even a full drag must preserve the band.
   await drag(point,1.03);await up();
   assert.equal(await count(),0);
   assert.ok(await p.evaluate(()=>qa.asset.legs[1].fabric.geometry.attributes.position.array.every((v,i)=>v===rest[i])));
   await tools(n?'pull':'tear',n===1);
   await drag(point,.09);await up();
   assert.equal(await count(),0);
   await drag(point,1.05);await up();
   assert.equal(await count(),1);
   await checkTopology();await capture(4*n+3);
   assert.equal(await p.evaluate(({x,y})=>!!qa.rayTest(x,y),point),false,'removed strip still pickable');
   for(const d of [5,10,15,20,40,60,80,100,20]){
     await p.evaluate(d=>document.querySelector('[data-denier="'+d+'"]').click(),d);
     assert.equal(await count(),1);
     await checkTopology();
   }
   await undo();assert.equal(await count(),0);
   assert.ok(await p.evaluate(()=>JSON.stringify(qa.asset.cuts)===original&&
     qa.asset.legs[1].fabric.geometry.attributes.position.array.every((v,i)=>v===rest[i])));
   await checkTopology();
  }
  if(!old){
   console.log('PASS paired and staggered slits, elastic drag, failure, picking, 8 styles and undo');
   await seed({at:[34,42,50],y:[32.8,34,35],size:1.56});
   await tools('tear');
   for(const i of [0,1]){
    const pt=await getPoint(i);
    await drag(pt,1.04);await up();assert.equal(await count(),i+1);
    await checkTopology();
   }
   assert.ok((await p.locator('#region').textContent()).includes('1 处'));
   for(const d of [100,10,20]){
     await p.evaluate(d=>document.querySelector('[data-denier="'+d+'"]').click(),d);
     await checkTopology();
   }
   await undo();assert.equal(await count(),1);await checkTopology();
   await undo();assert.equal(await count(),0);await checkTopology();
   await seed({at:[76,5],side:0,yaw:Math.PI+.038});
   await drag(await getPoint(),1.02);await up();assert.equal(await count(),1);
   await checkTopology();
   assert.equal(await p.evaluate(()=>qa.asset.legs[1].cuts.length),0);
   console.log('PASS chain rupture, incremental undo and UV wrap on opposite leg');
   // Create both openings through the UI, without injecting tear records.
   await p.evaluate(()=>{
     document.getElementById('reset').click();
     if(qa.read().zoom<1.5)document.getElementById('legs').click();
   });
   for(const col of [37,44]){
     const pt=await p.evaluate(col=>({...qa.project(qa.asset.focus(col/80,34,1).pos),range:qa.read().range}),col);
     await drag(pt,.73);await up();
   }
   assert.equal(await p.evaluate(()=>qa.read().cuts.length),2);
   await p.evaluate(()=>document.getElementById('detail').click());await wait();
   const grab=await getPoint();
   await drag(grab,.95);await up();assert.equal(await count(),1);await checkTopology();
   await undo();assert.equal(await count(),0);
   assert.equal(await p.evaluate(()=>qa.read().cuts.length),2);
   await p.evaluate(()=>document.getElementById('reset').click());
   assert.equal(await p.evaluate(()=>qa.read().cuts.length),0);
   await checkTopology();console.log('PASS pointer-only creation, joining, undo and reset');

   // Stress the actual Three.js vertices after curvature, raised folds and
   // signed-area correction. Use the same seed for reproducible layouts.
   const tested=await p.evaluate(()=>{
     let seed=3171,checked=0;
     function random(n){seed=(seed*16807)%2147483647;return Math.floor(seed/2147483647*n)}
     for(const d of [5,10,15,20,40,60,80,100]){
       document.querySelector('[data-denier="'+d+'"]').click();
       for(let rep=0;rep<100;rep++){
         const cuts=[];let i=random(80),mid=140+random(160);
         for(let k=0;k<4;k++){
           const j=mid+random(45)-22;i=(i+2+random(9))%80;
           cuts.push({i,j,kind:random(3),scale:.72+random(100)/100,side:1,
             seed:(i*131+j*47+37)%101,strain:.88,shear:random(200)/100-1});
         }
         qa.asset.restore(cuts);
         const [min,inv,at]=checkFaces();
         if(inv||!Number.isFinite(+min))throw Error(d+'D layout '+rep+' flipped at '+at+' area '+min);
         checked++;
       }
     }
     qa.asset.clear();
     return checked;
   });
   assert.equal(tested,800);
   console.log('PASS 800 four-cut cases across all deniers');
  }
  assert.deepEqual(errors,[]);await p.close();
}
async function touchCheck(){
  const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,offline:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message.slice(0,250)));
  await p.goto(pathToFileURL(resolve(WEAVE_HTML)).href+'#qa');
  await p.waitForFunction(()=>window.qa);
  await p.locator('[data-page="hosiery"]').tap();
  await p.locator('[data-mode="tear"]').tap();
  await p.locator('#panelToggle').tap();
  const pt=await p.evaluate(()=>{
    const a=qa.asset;
    for(const i of [36,45]){
      const c=a.newCut(i/80,34,0,1);
      Object.assign(c,{scale:1.46,shear:.14,strain:.88,order:i,yaw:.038,pitch:.018});
    }
    a.refresh();document.getElementById('detail').click();qa.view();
    const l=a.legs[1],band=l.bridges.find(r=>r.j===a.cuts[0].j);
    return qa.project(l.fabric.position.clone().fromBufferAttribute(l.fabric.geometry.attributes.position,band.ids[4]));
  });
  const session=await p.context().newCDPSession(p);
  const send=(type,points)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await send('touchStart',[{...pt,id:1}]);
  await send('touchMove',[{x:pt.x+124,y:pt.y-28,id:1}]);
  await send('touchEnd',[]);
  await p.waitForFunction(()=>!qa.read().reb);
  assert.equal(await p.evaluate(()=>qa.asset.cuts[0].joins?.[0].progress),1);
  await p.locator('#panelToggle').tap();await p.locator('#undo').tap();
  assert.ok(await p.evaluate(()=>qa.asset.cuts.length===2&&!qa.asset.cuts[0].joins));
  assert.deepEqual(errors,[]);
  console.log('PASS mobile touch rupture and undo');
  await p.close();
}
async function plate(){
 const page=await b.newPage({viewport:{width:1664,height:900},offline:true});
 const cells=shots.map((src,i)=>`<figure><img src="data:image/png;base64,${src}">${i%4===0?'<span>'+(i===0?'同高':'错位')+'</span>':''}</figure>`).join('');
 await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
   *{box-sizing:border-box}body{margin:0;padding:34px 40px 40px;background:#fffdfa;color:#263f3b;font:21px "Microsoft YaHei",sans-serif}
   header{display:flex;align-items:center;justify-content:space-between}
   h1{font-size:32px;margin:0}small{color:#896c50;font-size:18px}
   nav,main{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
   nav b{font-size:22px;font-weight:500;line-height:50px;text-align:center;color:#186459;border-bottom:3px solid #287969;margin:16px 0}
   nav b:first-child{color:#786e63;border-color:#d9cec3}
   figure{position:relative;margin:0}img{width:100%;display:block;border-radius:9px}
   span{position:absolute;left:14px;top:14px;font-size:17px;background:#fffdf6eb;padding:6px 13px;border-radius:7px}
 </style>
 <header><h1>相邻裂口与布条受力</h1><small>玉兰试衣间　/　20D 曜石黑　/　同机位网页实拍</small></header>
 <nav><b>修复前</b><b>修复后</b><b>轻拉布条</b><b>拉断后连通</b></nav><main>${cells}</main></html>`);
 await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
 await page.screenshot({path:'outputs/Adjacent.png',fullPage:true});
 await page.close();
}
try{
 if(BRIDGE_BASELINE)await check(BRIDGE_BASELINE,true);
 await check(WEAVE_HTML);
 await touchCheck();
 if(BRIDGE_BASELINE)await plate();
}finally{await b.close()}
