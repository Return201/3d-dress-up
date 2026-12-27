// Verify the actual GLB embedded in the standalone page. A sleeve cannot
// hide a failed repair because the geometric test uses the bodice alone.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
await mkdir('work',{recursive:true});
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']
});
const errors=[];
function coverage(){
  const {geometry:g}=qa.asset.figure.getObjectByName('SM_Sweater_01');
  const p=g.attributes.position, ids=g.index.array;
  const x=i=>p.getX(i),y=i=>p.getY(i),z=i=>p.getZ(i)-.022;
  const segment=(a,b,h)=>{
    const w=(h-y(a))/(y(b)-y(a));
    return Math.atan2(x(a)+(x(b)-x(a))*w,z(a)+(z(b)-z(a))*w)*180/Math.PI;
  };
  let missing=0;
  for(let layer=0;layer<40;layer++){
    const h=1.022+.005*layer;
    const covered=new Uint8Array(360);
    for(let k=0;k<ids.length;k+=3){
      const a=ids[k],b=ids[k+1],c=ids[k+2];
      const ab=y(a)<h,bb=y(b)<h,cb=y(c)<h;
      if(ab===bb&&bb===cb)continue;
      const t0=ab!==bb?segment(a,b,h):segment(b,c,h);
      const t1=cb!==ab?segment(c,a,h):segment(b,c,h);
      let lo=Math.min(t0,t1),hi=Math.max(t0,t1);
      if(hi-lo>180)[lo,hi]=[hi,lo+360];
      for(let j=Math.ceil(lo-1e-7);j<=hi+1e-7;j++)covered[(j+360)%360]=1;
    }
    missing+=covered.filter(n=>!n).length;
  }
  return {missing,count:40*360,hasYarnTint:!!g.attributes.color};
}
async function render(file,before){
  const p=await browser.newPage({viewport:{width:1000,height:800},deviceScaleFactor:1.5,offline:true});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,380))});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await p.goto(pathToFileURL(resolve(file)).href+'#qa');
  await p.waitForFunction(()=>!!window.qa,null,{timeout:32000});
  await p.locator('[data-item="1"]').click();
  await p.locator('#panelToggle').click();
  await p.addStyleTag({content:'#panelToggle,#stage>*:not(#scene):not(.contact){display:none!important}'});
  const stats=await p.evaluate(coverage);
  console.log(before?'Baseline':'Updated','open directions',stats.missing,'/',stats.count);
  if(!before){
    assert.equal(stats.missing,0,'Exposed side panel');
    assert(stats.hasYarnTint);
  }
  const shots=[];
  const snap=async(deg,name)=>{
    await p.evaluate(angle=>{
      qa.frame(angle*Math.PI/180,2.38,1.098,.027);
      return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    },deg);
    const png=await p.screenshot({path:'work/'+name+'.png',clip:{x:234,y:198,width:532,height:404}});
    return 'data:image/png;base64,'+png.toString('base64');
  };
  for(const angle of [148,212])shots.push(await snap(angle,(before?'before':'after')+angle));
  if(!before){
    for(const [key,bottom,tone,finish] of [['ivory',1,0,0],['blue',0,3,3]]){
      await p.evaluate(([bottom,tone,finish])=>{
        qa.asset.closet.wear({top:[1,tone,finish],bottom:[bottom,0,0],shoes:[1,0,0]});
      },[bottom,tone,finish]);
      for(const deg of [0,45,90,125,148,180,212,235,270,315])await snap(deg,key+'-side-'+deg);
    }
  }
  await p.close();
  return shots;
}
try{
  const after=await render(process.env.WEAVE_HTML||'outputs/index.html',false);
  if(process.env.KNIT_BASELINE){
    const before=await render(process.env.KNIT_BASELINE,true);
    const page=await browser.newPage({viewport:{width:1096,height:880},deviceScaleFactor:1.5,offline:true});
    await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
      *{box-sizing:border-box}body{margin:0;padding:0 12px;background:white;display:grid;grid-template-columns:1fr 1fr;text-align:center;font:500 19px "Microsoft YaHei UI",sans-serif}
      div{line-height:56px;margin:0 14px;border-bottom:2px solid #dfe4e1;color:#68746e;letter-spacing:.14em}
      div+div{color:#174e44;border-color:#417764}
      img{display:block;margin:0 auto;width:532px;height:404px}
      article{padding-top:5px}article:nth-of-type(3),article:nth-of-type(4){border-top:1px solid #e4ebe8}
    </style><body><div>修复前</div><div>修复后</div>
    ${[before[0],after[0],before[1],after[1]].map(img=>'<article><img src="'+img+'"></article>').join('')}</body></html>`);
    await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
    await page.screenshot({path:'outputs/Knit-repair.png',fullPage:true});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS embedded knit coverage and multi-angle checks');
}finally{await browser.close()}

