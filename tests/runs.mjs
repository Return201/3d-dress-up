import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
const {WEAVE_HTML='outputs/index.html',RUN_BASELINE}=process.env;
const frames=[];
async function open(file,old=false){
  const p=await b.newPage({viewport:{width:1060,height:1080},offline:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message.slice(0,300)));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
  await p.goto(pathToFileURL(resolve(file)).href+'#qa');
  await p.waitForFunction(()=>window.qa);
  await p.locator('[data-page="hosiery"]').click();
  await p.locator('#auto').setChecked(false);
  await p.locator('#panelToggle').click();
  await p.addStyleTag({content:'#controls,#panelToggle,#stage>*:not(#scene):not(#room){display:none!important}'});
  const wait=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  async function seed(d=20,scale=1.25){
    await p.evaluate(({d,scale})=>{
      document.getElementById('reset').click();
      document.querySelector('[data-denier="'+d+'"]').click();
      const c=qa.asset.newCut(.5,34,1,1);
      Object.assign(c,{scale,shear:-.21,strain:.88,order:1,yaw:0,pitch:.025});
      qa.asset.refresh();document.getElementById('detail').click();qa.view();
    },{d,scale});
    await wait();
  }
  async function capture(label,x=348){
    const data=await p.screenshot({clip:{x,y:116,width:364,height:840}});
    const src='data:image/png;base64,'+data.toString('base64');
    frames.push({label,src});
    return src;
  }
  await seed();
  const photo=await capture(old?'20D · 调整前':'20D · 调整后');
  if(!old){
    // Inspect the rendered stitches. Geometry alone cannot catch a shader
    // that renders a solid strip, or a chord passing through the form.
    const wales=await p.evaluate(async src=>{
      const img=new Image();img.src=src;await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      return [158,207,642,682].map(y=>{
        const pixels=ctx.getImageData(111,y,142,10).data;
        const lum=Array.from({length:142},(_,i)=>{
          let total=0;
          for(let k=i;k<1420;k+=142)total+=pixels[4*k];
          return total/10;
        });
        let count=0;
        for(let i=5;i<137;i++){
          if(lum[i]<lum[i-1]&&lum[i]<=lum[i+1]&&
             Math.min(lum[i-5],lum[i+5])-lum[i]>9){count++;i+=4}
        }
        return count;
      });
    },photo);
    console.log('Stitches across four slices',wales);
    assert.ok(wales.every(n=>n>=5));
    console.log('PASS multiple visible wales at both ends');

    await seed(10,1.55);
    await capture('10D · 薄透款');
    await seed();
    await p.evaluate(()=>{
      const leg=qa.asset.legs[1];
      const {runs}=leg.trim;
      window.getRun=()=>{
        const g=runs.geometry,attrs=g.attributes;
        const indices=g.index.array.subarray(0,g.drawRange.count);
        const data=attrs.position.data;
        let n=0;
        for(const i of indices)n=Math.max(n,i+1);
        return {...attrs,indices,values:data.array.subarray(0,data.stride*n)};
      };
      // Both edge columns must coincide with the actual split vertices at
      // rest, under load and after release. Do not count pooled vertices.
      window.checkEdges=()=>{
        const c=qa.asset.cuts[0],pos=leg.fabric.geometry.attributes.position;
        const {position,detail,runInfo,indices,values}=getRun();
        if(!values.every(Number.isFinite))throw Error('non-finite run vertex');
        const v=leg.fabric.position.clone(),w=v.clone();
        let maxGap=0,top=0,bottom=0;
        const step=leg.mat.uniforms.lengthCm.value/(pos.count/160-1);
        for(const i of new Set(indices)){
          const x=detail.getX(i),j=Math.round(detail.getY(i)/step);
          if(x!==0&&x!==1)continue;
          const id=j*160+(c.i*2+(x===0?159:0))%160;
          maxGap=Math.max(maxGap,v.fromBufferAttribute(pos,id).distanceTo(w.fromBufferAttribute(position,i)));
          if(runInfo.getX(i)<.48||j===c.j)throw Error('mesh closes aperture');
          if(j<c.j)top++;else bottom++;
        }
        if(top<2||bottom<2||maxGap>1e-6)throw Error('unattached lip '+[top,bottom,maxGap]);
      };
      window.grab=(side,x,dist)=>{
        const {position,detail,runInfo,indices,values}=getRun();
        let vertex=-1,best=Infinity;
        for(const i of indices){
          if(side*(detail.getY(i)-34)<0)continue;
          const d=Math.abs(detail.getX(i)-x)+Math.abs(runInfo.getY(i)-dist);
          if(d<best){vertex=i;best=d}
        }
        const point=qa.project(leg.fabric.position.clone().fromBufferAttribute(position,vertex));
        const hit=qa.rayTest(point.x,point.y);
        window.before=values.slice();window.picked=vertex;
        return {...point,run:hit?.run,range:qa.read().range};
      };
      checkEdges();
      const c=qa.asset.cuts[0],id=160*c.j+2*c.i;
      const pos=leg.fabric.geometry.attributes.position;
      const centre=qa.project(leg.fabric.position.clone().fromBufferAttribute(pos,id)
        .lerp(leg.fabric.position.clone().fromBufferAttribute(pos,id-1),.5));
      if(qa.rayTest(centre.x,centre.y))throw Error('hole centre acts like intact cloth');
    });
    for(const [side,x,dx,dy] of [[-1,.5,.49,.11],[1,.45,-.66,.18],[-1,.25,.77,-.14]]){
      const point=await p.evaluate(([side,x])=>grab(side,x,.32),[side,x]);
      assert.equal(point.run?.i,40);
      await p.mouse.move(point.x,point.y);await p.mouse.down();
      await p.mouse.move(point.x+dx*point.range,point.y+dy*point.range,{steps:4});
      await wait();
      const move=await p.evaluate(()=>{
        checkEdges();
        const {position}=getRun(),a=qa.asset.legs[1].fabric.position.clone(),b=a.clone();
        a.fromBufferAttribute(position,picked);b.fromArray(before,position.data.stride*picked);
        return a.distanceTo(b);
      });
      assert.ok(move>.01);
      if(x===.5&&RUN_BASELINE)await capture('20D · 拖动上端',381);
      await p.mouse.up();await p.waitForFunction(()=>!qa.read().reb);
      assert.ok(await p.evaluate(()=>{
        checkEdges();const {values}=getRun();
        return values.length===before.length&&values.every((v,i)=>v===before[i]);
      }));
    }
    console.log('PASS picking, both lips, diagonal pulls, exact release and empty centre');
    await p.evaluate(()=>document.getElementById('auto').click());
    const grab=await p.evaluate(()=>window.grab(-1,.5,.38));
    await p.mouse.move(grab.x,grab.y);await p.mouse.down();
    await p.mouse.move(grab.x+1.18*grab.range,grab.y,{steps:4});
    await p.mouse.up();await p.waitForFunction(()=>!qa.read().reb);
    assert.ok(await p.evaluate(()=>qa.asset.cuts.length===1&&qa.asset.cuts[0].scale>1.25));
    await p.keyboard.press('Control+z');
    assert.ok(await p.evaluate(()=>qa.asset.cuts[0].scale===1.25&&getRun().values.every((x,i)=>x===before[i])));
    const combos=await p.evaluate(()=>{
      const a=qa.asset;
      let checked=0;
      for(const d of [5,10,15,20,40,60,80,100])for(const kind of [0,1,2]){
        document.querySelector('[data-denier="'+d+'"]').click();
        a.clear();
        for(const side of [0,1]){
          // One profile wraps the seam. Two more overlap on the same wale.
          for(const [u,y] of [[0,34],[.5,23],[.5,39]]){
            const c=a.newCut(u,y,kind,side);
            if(!c)throw Error('cut missing');
            Object.assign(c,{strain:.8,scale:1.08});
          }
        }
        a.refresh();
        for(const l of a.legs){
          const mesh=l.trim.runs,g=mesh.geometry;
          if(mesh.visible!==(d<=40)||mesh.visible!==(g.drawRange.count>0))throw Error('wrong denier '+d);
          if(!mesh.visible)continue;
          const {detail,runInfo}=g.attributes;
          const ids=g.index.array;
          for(let i=0;i<g.drawRange.count;i+=3){
            const a=ids[i],b=ids[i+1],c=ids[i+2];
            if(!Number.isFinite(runInfo.getW(a))||Math.max(Math.abs(detail.getY(a)-detail.getY(b)),
                Math.abs(detail.getY(a)-detail.getY(c)))>.17)throw Error('run spans a missing course');
          }
        }
        checked++;
      }
      a.clear();
      if(a.legs.some(l=>l.trim.runs.visible||l.trim.runs.geometry.drawRange.count))throw Error('stale run');
      return checked;
    });
    assert.equal(combos,24);
    console.log('PASS enlarge, undo, 24 denier and tear combinations, seam and reset');
  }
  assert.deepEqual(errors,[]);await p.close();
}
async function touchCheck(){
  const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,offline:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message.slice(0,240)));
  await p.goto(pathToFileURL(resolve(WEAVE_HTML)).href+'#qa');
  await p.waitForFunction(()=>window.qa);
  await p.locator('[data-page="hosiery"]').tap();
  await p.locator('#panelToggle').tap();
  const pt=await p.evaluate(()=>{
    const a=qa.asset,c=a.newCut(.5,34,1,1);
    Object.assign(c,{scale:1.25,shear:-.21,strain:.88,order:1,yaw:0,pitch:.025});
    a.refresh();document.getElementById('detail').click();qa.view();
    const l=a.legs[1],g=l.trim.runs.geometry;
    const {position,detail,runInfo}=g.attributes;
    for(const i of g.index.array.subarray(0,g.drawRange.count)){
      if(detail.getX(i)!==.5||runInfo.getY(i)<.27||runInfo.getY(i)>.34)continue;
      const v=l.fabric.position.clone().fromBufferAttribute(position,i);
      const point=qa.project(v);
      if(!qa.rayTest(point.x,point.y)?.run)continue;
      window.displacement=()=>v.distanceTo(v.clone().fromBufferAttribute(position,i));
      return {x:point.x,y:point.y,range:qa.read().range};
    }
    throw Error('No pickable run on mobile');
  });
  const session=await p.context().newCDPSession(p);
  const send=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  await send('touchStart',[{x:pt.x,y:pt.y,id:1}]);
  await send('touchMove',[{x:pt.x+.62*pt.range,y:pt.y+.11*pt.range,id:1}]);
  assert.ok(await p.evaluate(()=>qa.read().state==='pull'&&displacement()>.01));
  await send('touchEnd',[]);
  await p.waitForFunction(()=>!qa.read().reb);
  assert.ok(await p.evaluate(()=>qa.asset.cuts.length===1&&displacement()===0));
  assert.deepEqual(errors,[]);
  console.log('PASS touch drag on mobile run and exact release');
  await p.close();
}
async function plate(){
  const p=await b.newPage({viewport:{width:1584,height:880},offline:true});
  const cells=frames.map(({label,src})=>`<figure><figcaption>${label}</figcaption><img src="${src}"></figure>`).join('');
  await p.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:36px 40px 40px;background:#fcfaf6;color:#253d37;font:21px "Microsoft YaHei",sans-serif}
    header,main{display:flex;justify-content:space-between;align-items:center}
    h1{font-size:32px;letter-spacing:.04em;margin:0}small{color:#81654a;font-size:18px}
    figure{margin:0}
    figcaption{font-size:21px;font-weight:500;line-height:54px;color:#176255;border-bottom:2px solid #287969;margin:16px 0 14px}
    figure:first-child figcaption{color:#776d62;border-color:#d9cec3}
    img{display:block;border-radius:9px}
  </style>
  <header><h1>裂口两端的纵向抽丝</h1><small>玉兰试衣间　/　曜石黑 · 破洞　/　网页实机截图</small></header>
  <main>${cells}</main></html>`);
  await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  await p.screenshot({path:'outputs/Runs.png',fullPage:true});
  await p.close();
}
try{
  if(RUN_BASELINE)await open(RUN_BASELINE,true);
  await open(WEAVE_HTML);
  await touchCheck();
  if(RUN_BASELINE)await plate();
}finally{await b.close()}
