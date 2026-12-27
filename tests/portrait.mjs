// Offline visual and geometry check of the shared head. Optional baseline page
// produces a side-by-side comparison at identical poses, lighting and scale.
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
const views=[
  [0,13,1.566,0,245,245,656,236],
  [-1.57,7.85,1.530,0,276,235,656,352],
  [1.57,7.85,1.530,0,207,248,656,352],
  [.064,7.6,1.549,.46,204,182,656,416]
];
// Match the same head centre in pitched and level views.
const hairViews=[
  [.96,8.38,1.589,.464,93,27,970,666],
  [1.52,6.93,1.580,.08,146,18,882,701],
  [3.08,6.9,1.578,.155,51,16,927,723]
].map(([a,z,y,b,...crop])=>[a,z,.855+(y-.855)*Math.cos(b),b,...crop]);

async function pageFor(path,phone=false){
  const p=await browser.newPage({
    viewport:phone?{width:390,height:844}:{width:1080,height:840},
    deviceScaleFactor:phone?2:1,offline:true,hasTouch:phone,isMobile:phone
  });
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  p.on('pageerror',e=>errors.push(e.message.slice(0,240)));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))});
  await p.goto(pathToFileURL(resolve(path)).href+'#qa');
  await p.waitForFunction(()=>!!window.qa,null,{timeout:40000});
  await p.locator('#panelToggle').click();
  await p.addStyleTag({content:'main>*:not(#stage),#stage>*:not(#scene){display:none!important}'});
  return p;
}
async function frame(p,pose){
  await p.evaluate(([yaw,zoom,height,tilt])=>{
    qa.frame(yaw,zoom,height,tilt);
    return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  },pose);
}
async function photos(p,poses=views){
  const images=[];
  for(const pose of poses){
    await frame(p,pose);
    const [x,y,width,height]=pose.slice(4);
    const data=await p.screenshot({clip:{x,y,width,height}});
    images.push('data:image/png;base64,'+data.toString('base64'));
  }
  return images;
}
async function check(p,phone=false){
  const result=await p.evaluate(()=>{
    const {figure,closet}=qa.asset;
    const head=figure.getObjectByName('SM_Face');
    const hair=figure.getObjectByName('SM_Hair');
    const ornament=figure.getObjectByName('SM_Detail_17');
    const {index,attributes:{position:v}}=head.geometry;
    const count=[0,0],folds=[0,0];
    let lipFaces=0,minFacing=1;
    // Winding on the camera-facing patch should not flip on either lid.
    for(let k=0;k<index.count;k+=3){
      const i=index.getX(k),j=index.getX(k+1),l=index.getX(k+2);
      const x=v.getX(i),y=v.getY(i),t=(x+v.getX(j)+v.getX(l))/3;
      const z=(y+v.getY(j)+v.getY(l))/3;
      // A folded triangle in the lip contact used to catch a sharp second highlight.
      if(z>1.511&&z<1.516&&Math.abs(t-.002)<.018&&v.getZ(i)>.074){
        const ax=v.getX(j)-x,ay=v.getY(j)-y,az=v.getZ(j)-v.getZ(i);
        const bx=v.getX(l)-x,by=v.getY(l)-y,bz=v.getZ(l)-v.getZ(i);
        const nz=ax*by-ay*bx;
        minFacing=Math.min(minFacing,nz/Math.hypot(ay*bz-az*by,az*bx-ax*bz,nz));
        lipFaces++;
      }
      if(z<1.562||z>1.582||v.getZ(i)<.053)continue;
      const side=+(t>0);
      if(Math.abs(t-(side ? .033 : -.030))>.01755)continue;
      const area=(v.getX(j)-x)*(v.getY(l)-y)-(v.getX(l)-x)*(v.getY(j)-y);
      count[side]++;
      if(area<0)folds[side]++;
    }
    const stone=[],metal=[];
    ornament.traverse(o=>{
      if(o.material?.name==='MAT_Jade')stone.push(o);
      if(o.material?.name==='MAT_Filigree')metal.push(o);
    });
    const jade=stone[0],clip=metal[0];
    jade.geometry.computeBoundingBox();
    const box=jade.geometry.boundingBox;
    const old=closet.state;
    closet.wear({top:[1,0,0],bottom:[1,0,0],shoes:[1,0,0]});
    const stable=[head,hair,ornament].every(o=>o.parent===figure&&o.visible);
    closet.wear(old);
    const tex=head.material.map.image;
    const fine=hair.getObjectByName('Fine strands');
    const {fibre,strand}=fine.geometry.attributes;
    let width=0,valid=true;
    for(const k of fine.geometry.index.array){
      const r=Math.abs(fibre.getX(k));
      const t=Math.hypot(strand.getX(k),strand.getY(k),strand.getZ(k));
      valid &&= r>0&&r<.14&&t>.95&&t<1.05;
      width=Math.max(width,r);
    }
    const separate=hair.geometry.index.array.every(k=>fibre.getX(k)===0);
    const groom={valid,separate,width,triangles:fine.geometry.index.count/3};

    return {count,folds,lipFaces,minFacing,stable,groom,face:[tex.width,tex.height],comb:hair.material.map.image.width,
      stones:stone.length,links:metal.length,gold:clip.material.metalness,
      jade:jade.material.color.toArray(),bounds:[box.min.x,box.max.x,box.min.y,box.max.y]};
  });
  console.log('Eyes and accessories',JSON.stringify(result));
  assert(result.lipFaces>200&&result.minFacing>.34,'Fold or steep edge at lip contact');
  assert.deepEqual(result.folds,[0,0]);
  assert(result.count.every(n=>n>500)&&result.stable);
  assert.deepEqual(result.face,phone?[1536,945]:[1664,1024]);
  assert.equal(result.comb,1024);
  assert(result.groom.valid&&result.groom.separate&&result.groom.width>.05&&result.groom.triangles>1000);
  assert.equal(result.links,1);
  assert.equal(result.stones,1);
  assert(result.gold>.6&&result.jade[1]>result.jade[2]&&result.jade[2]>result.jade[0]);
  const [l,r,b,t]=result.bounds;
  assert(l<-.06&&r>.07&&b>1.495&&b<1.51&&t>1.53&&t<1.539);
}
async function compare(before,after,kind='Portrait-repair'){
  const width=kind==='Hair'?808:656;
  const page=await browser.newPage({viewport:{width:2*width+64,height:1},offline:true});
  const col=(label,images)=>'<section><h2>'+label+'</h2>'+
    images.map(i=>'<img src="'+i+'">').join('')+'</section>';
  await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
    body{margin:0;background:#f7f7f5;padding:24px;display:flex;gap:16px}
    h2{font:600 19px "Microsoft YaHei UI",sans-serif;margin:0 0 16px;color:#635f5a}
    section:last-of-type h2{color:#185549}
    img{display:block;width:${width}px;border-radius:10px}
    img+img{margin-top:12px}
    </style><body>${col('修复前',before)}${col('修复后',after)}</body></html>`);
  await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  await page.screenshot({path:'outputs/'+kind+'.png',fullPage:true});
  await page.close();
}
try{
  const path=process.env.WEAVE_HTML||'outputs/index.html';
  const p=await pageFor(path);
  await check(p);
  if(process.env.LIP_BASELINE){
    await frame(p,[0,6.25,1.563,0]);
    await p.screenshot({path:'outputs/Portrait-detail.png'});
    const lips=[[.076,25,1.515,.005,222,194,646,398],[0,7.15,1.551,0,199,60,682,716]];
    const after=await photos(p,lips);
    const old=await pageFor(process.env.LIP_BASELINE);
    const before=await photos(old,lips);
    await old.close();
    await compare(before,after,'Lips');
  }
  if(process.env.HAIR_BASELINE){
    await frame(p,[0,6.25,1.563,0]);
    await p.screenshot({path:'outputs/Portrait-detail.png'});
    const after=await photos(p,hairViews);
    const old=await pageFor(process.env.HAIR_BASELINE);
    const before=await photos(old,hairViews);
    await old.close();
    await compare(before,after,'Hair');
  }
  if(process.env.HEAD_BASELINE){
    await frame(p,[0,6.25,1.563,0]);
    await p.screenshot({path:'outputs/Portrait-detail.png'});
    const after=await photos(p);
    await p.close();
    const prev=await pageFor(process.env.HEAD_BASELINE);
    const before=await photos(prev);
    await prev.close();
    await compare(before,after);
  }else await p.close();
  const mobile=await pageFor(path,true);
  await check(mobile,true);
  await frame(mobile,[.02,5,1.564,.02]);
  await mobile.screenshot({path:'work/head-mobile.png'});
  await mobile.close();
  assert.deepEqual(errors,[]);
  console.log('PASS smooth lip contact, front-facing eyelids, isolated tapered strands, black hair map, jade and gold geometry, shared head and mobile aspect ratio');
}finally{await browser.close()}
