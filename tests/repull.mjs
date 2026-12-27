import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
const file=process.env.WEAVE_HTML||'outputs/index.html',baseline=process.env.REPULL_BASELINE;
const frames={};

async function inspect(html,old=false){
  const p=await b.newPage({viewport:{width:1120,height:950},offline:true});
  const errors=[];
  p.on('pageerror',e=>{console.log(e.message.slice(0,220));errors.push(e.message.slice(0,220))});
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,240));console.log(errors.at(-1))}});
  await p.goto(pathToFileURL(resolve(html)).href+'#qa');
  await p.waitForFunction(()=>window.qa);
  await p.locator('[data-page="hosiery"]').click();
  await p.locator('#auto').setChecked(false);
  await p.locator('#panelToggle').click();
  await p.addStyleTag({content:'#controls,#panelToggle,#stage>*:not(#scene):not(#room){display:none!important}'});
  const wait=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const seed=async(s=34,u=.5,kind=0,d=20,side=1,angle=0,scale=1.46)=>{
   await p.evaluate(({s,u,kind,d,side,angle,scale})=>{
     document.getElementById('reset').click();
     document.querySelector('[data-denier="'+d+'"]').click();
     const c=qa.asset.newCut(u,s,kind,side);
     Object.assign(c,{scale,shear:-.21,strain:.88,order:1,yaw:angle,pitch:.025});
     qa.asset.refresh();document.getElementById('detail').click();qa.view();
   },{s,u,kind,d,side,angle,scale});
   await wait();
  };
  // Capture procedural edges as well as the surface. Data beyond the draw
  // range belongs to a pool and must never contribute to an image.
  await p.evaluate(()=>{
    window.snapshot=()=>{
      const c=qa.asset.cuts[0],l=qa.asset.legs[c.side],g=l.fabric.geometry;
      const {position,normal,weft,lift}=g.attributes;
      const buffers=[position.array,normal.array,weft.array,lift.array,
        qa.asset.legs[1-c.side].fabric.geometry.attributes.position.array];
      for(const mesh of [l.trim.rolls,l.trim.strings,l.trim.shadow]){
        const geo=mesh.geometry,idx=geo.index.array.subarray(0,geo.drawRange.count);
        let size=0;
        for(const id of idx)size=Math.max(size,id+1);
        buffers.push(geo.attributes.position.data.array.subarray(0,size*8));
      }
      return buffers.map(a=>a.slice());
    };
  });
  async function drag(offset,dx,dy,name){
    const r=await p.evaluate(({offset,old})=>{
      const c=qa.asset.cuts[0],l=qa.asset.legs[c.side],pos=l.fabric.geometry.attributes.position;
      const i=2*(c.j*80+(c.i+offset+80)%80)+(offset<0?1:0);
      const v=l.fabric.position.clone().fromBufferAttribute(pos,i);
      const pt=qa.project(v);
      pt.x+=Math.sign(offset||1)*1.5;
      const hit=qa.rayTest(pt.x,pt.y);
      if(!old)window.before=snapshot();
      return {...pt,range:qa.read().range,correct:hit?.side===c.side};
    },{offset,old});
    assert.ok(r.correct,name+' missed fabric');
    await p.mouse.move(r.x,r.y);await p.mouse.down();
    await p.mouse.move(r.x+dx*r.range,r.y+dy*r.range,{steps:3});
    assert.equal(await p.evaluate(()=>qa.read().state),'pull');
    await wait();
    if(baseline&&['right','up'].includes(name)){
      const shot=await p.screenshot({clip:{x:308,y:116,width:640,height:712}});
      frames[name+(old?'Before':'After')]=shot.toString('base64');
    }
    if(!old){
      const data=await p.evaluate(offset=>{
        const c=qa.asset.cuts[0],l=qa.asset.legs[c.side],g=l.fabric.geometry;
        const {position,lift}=g.attributes;
        const vec=()=>l.fabric.position.clone();
        const first=c.j*160,right=first+c.i*2,left=first+(c.i*2+159)%160;
        const [moved,fixed]=offset<0?[left,right]:[right,left];
        const target=vec().fromBufferAttribute(position,moved),origin=vec().fromArray(before[0],3*moved);
        const roll=l.trim.rolls.geometry,shadow=l.trim.shadow.geometry;
        const gap=(geom,point,filter=()=>true)=>{
          const pos=geom.attributes.position,ids=geom.index.array;
          let best=Infinity;
          for(let k=0;k<geom.drawRange.count;k++){
            const i=ids[k];
            if(filter(i))best=Math.min(best,vec().fromBufferAttribute(pos,i).distanceTo(point));
          }
          return best;
        };
        const ink=i=>shadow.attributes.detail.getY(i)>.01;
        const posOther=qa.asset.legs[1-c.side].fabric.geometry.attributes.position.array;
        return {moved:lift.getX(moved),fixed:lift.getX(fixed),roll:gap(roll,target),
          oldRoll:gap(roll,origin),oldShadow:gap(shadow,origin,ink),oldThread:gap(l.trim.strings.geometry,origin),
          seated:gap(shadow,vec().fromBufferAttribute(position,fixed),ink),
          stable:posOther.every((x,k)=>x===before[4][k])};
      },offset);
      const info=name+' '+JSON.stringify(data);
      assert.ok(data.moved>.013&&data.fixed<.001&&data.stable,info);
      assert.ok(data.roll<.002&&data.seated<.004,info);
      assert.ok(data.oldRoll>.004&&data.oldShadow>.004&&data.oldThread>.003,info);
    }
    await p.mouse.up();await p.waitForFunction(()=>!qa.read().reb);
    if(!old){
      const changed=await p.evaluate(()=>snapshot().findIndex((a,i)=>
        a.length!==before[i].length||a.some((x,k)=>x!==before[i][k])));
      assert.equal(changed,-1,name+' release left a modified buffer');
      console.log('PASS',name);
    }
  }
  await seed();
  await drag(2,.81,.14,'right');
  await drag(4,.1,-.78,'up');
  if(!old){
    await drag(0,.74,-.01,'lip');
    await drag(-3,-.88,.04,'left');
    await seed(36,.53,1,80);await drag(2,.9,.1,'thick');
    await seed(42,.50,2,10);await drag(1,.84,.12,'run');
    await seed(24,.45,0,20,0,-.58);await drag(3,.82,-.07,'knee');
    await seed(34,.985,0,20,0,2.95);await drag(2,.81,.1,'back');
    // Generate a tear with a normal pointer gesture, then switch tools.
    const pt=await p.evaluate(()=>{
      document.getElementById('reset').click();
      document.querySelector('[data-kind="0"]').click();
      if(qa.read().zoom<1.5)document.getElementById('legs').click();
      return qa.project(qa.asset.focus(.54,34,1).pos);
    });
    await p.mouse.move(pt.x,pt.y);await p.mouse.down();
    await p.mouse.move(pt.x+94,pt.y-4,{steps:3});await p.mouse.up();
    await p.waitForFunction(()=>!qa.read().reb);
    assert.equal(await p.evaluate(()=>qa.read().cuts.length),1);
    await p.evaluate(()=>{
      document.querySelector('[data-mode="pull"]').click();
      document.getElementById('detail').click();
    });
    await wait();await drag(2,.75,.06,'tear then pull');
    await p.keyboard.press('Control+z');
    assert.equal(await p.evaluate(()=>qa.read().cuts.length),0);
    await seed(34,0,0,20,1,Math.PI);
    const stats=await p.evaluate(()=>{
      const a=qa.asset,c=a.cuts[0],l=a.legs[c.side];
      for(const [u,s,side] of [[.2,34,1],[.7,34,1],[0,34,0],[.5,19,1]]){
        Object.assign(a.newCut(u,s,0,side),{scale:1.12,shear:.19,strain:.76});
      }
      let count=0;
      for(const d of [5,10,15,20,40,60,80,100]){
        document.querySelector('[data-denier="'+d+'"]').click();
        const {position,lift,normal}=l.fabric.geometry.attributes,rest=position.array.slice();
        const grip=a.focus(0,c.j*70/432,1),dir=grip.pos.clone().set(-.9,.05,.05);
        grip.panel=0;
        for(const x of [.12,.45,.8,1]){
          const f=16*(.5-Math.sin(Math.asin(1-2*x)/3));
          a.pose(grip,f,dir);
          const held=position.array.slice(),id=c.j*160;
          if(lift.getX(id)<.002||lift.getX(id+159)>.001)throw Error('incorrect grip at UV seam '+d);
          if(!normal.array.every(Number.isFinite))throw Error('invalid normal');
          for(let i=0;i<position.count;i+=2){
            const j=i%160===0?i+159:i-1;
            // The copies at an intact seam must be coincident at all times.
            const near=p=>Math.abs(p[3*i]-p[3*j])+Math.abs(p[3*i+1]-p[3*j+1])+Math.abs(p[3*i+2]-p[3*j+2])<1e-7;
            if(near(rest)&&!near(held))throw Error('opened a second seam at '+i);
          }
          a.pose(grip,17,dir,x);
          if(!position.array.every((v,i)=>v===held[i]))throw Error('snap on release '+d+'D '+x);
          a.pose(grip,19.4,dir,x);a.pose(null);
          if(!position.array.every((v,i)=>v===rest[i]))throw Error('residual stretching');
          count++;
        }
      }
      return {count,cuts:a.cuts.length};
    });
    assert.deepEqual(stats,{count:32,cuts:5});
    console.log('PASS 32 multi-tear pulls at UV seam, release continuity and restoration');
  }
  assert.deepEqual(errors,[]);
  await p.close();
}
async function comparison(){
  const p=await b.newPage({viewport:{width:1376,height:900},offline:true});
  const rows=['right','up'].map((name,i)=>
    ['Before','After'].map(phase=>`<figure><img src="data:image/png;base64,${frames[name+phase]}"><figcaption>${i?'向上斜拉':'向右拉伸'}</figcaption></figure>`).join('')
  ).join('');
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;padding:32px 38px 38px;background:#fffdfa;color:#263f3b;font:20px "Microsoft YaHei",sans-serif}
    header{display:flex;align-items:center;justify-content:space-between}
    h1{font-size:31px;margin:0}small{color:#896c50;font-size:18px}
    nav,main{display:grid;grid-template-columns:1fr 1fr;gap:20px}
    nav span{font-size:22px;line-height:50px;text-align:center;color:#786e63;border-bottom:3px solid #d9cec3;margin:14px 0 16px}
    nav span+span{color:#186459;border-color:#287969}
    figure{position:relative;margin:0}img{width:100%;display:block;border-radius:9px}
    figcaption{position:absolute;left:16px;top:16px;font-size:17px;background:#fffdf6eb;padding:6px 13px;border-radius:7px}
  </style>
  <header><h1>裂口再次拉伸</h1><small>玉兰试衣间　/　20D 曜石黑　/　同机位网页实拍</small></header>
  <nav><span>修复前</span><span>修复后</span></nav><main>${rows}</main>`);
  await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  await p.screenshot({path:'outputs/Re-pull.png',fullPage:true});
  await p.close();
}
try{
  if(baseline)await inspect(baseline,true);
  await inspect(file);
  if(baseline)await comparison();
  console.log('PASS offline re-pull tests');
}finally{await b.close()}
