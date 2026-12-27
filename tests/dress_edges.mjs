// Render and sample the real exported wardrobe. Set DRESS_BASELINE to
// a previous standalone HTML file to generate a matched comparison.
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
const shots={};
const views={
  front:[0,6.05,1.324,.02],back:[Math.PI,5.5,1.312,.02],
  left:[-.84,5.9,1.315,.17],right:[.84,5.9,1.315,.17],
  shoulder:[1.54,5.2,1.315,.05],rear:[2.52,5.52,1.315,.11],
  top:[.41,5.7,1.309,.34],neckline:[0,8.8,1.29,.10]
};

async function checkStraps(page,png,back){
  // Independently measure the projected band in every scanline. Gaps,
  // bleed, torn outlines and sudden width jumps fail even on a solid mesh.
  const result=await page.evaluate(async([src,back])=>{
    const img=new Image();
    img.src=src;
    await img.decode();
    const c=document.createElement('canvas');
    c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d');
    ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    return (back?[[183,277],[650,746]]:[[177,286],[697,798]]).map(([x0,x1])=>{
      const widths=[];
      let last,breaks=0,jump=0;
      for(let y=185;y<(back?578:390);y++){
        const hits=[];
        for(let x=x0;x<x1;x++){
          const i=(y*c.width+x)*4;
          if(data[i]*.3+data[i+1]*.55+data[i+2]*.15<77)hits.push(x);
        }
        const lo=hits[0],hi=hits.at(-1);
        if(!hits.length||hi-lo+1!==hits.length)breaks++;
        if(last&&hits.length)jump=Math.max(jump,Math.abs(last[0]-lo),Math.abs(last[1]-hi));
        last=hits.length?[lo,hi]:null;
        widths.push(hits.length);
      }
      return {rows:widths.length,breaks,jump,min:Math.min(...widths),max:Math.max(...widths)};
    });
  },[png,back]);
  for(const half of result){
    assert.equal(half.breaks,0,JSON.stringify(half));
    assert(half.jump<=2&&half.min>=12&&half.max<=26,JSON.stringify(half));
  }
  return result.reduce((sum,r)=>sum+r.rows,0);
}

async function render(file,old){
  const page=await browser.newPage({viewport:{width:960,height:760},offline:true});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.goto(pathToFileURL(resolve(file)).href+'#qa');
  await page.waitForFunction(()=>!!window.qa,null,{timeout:45000});
  await page.addStyleTag({content:'#stage>*:not(#scene),aside,#panelToggle{display:none!important}#stage{background:#e2cdb6}'});
  for(const [key,dress] of (old?[['before',[0,0,0]]]:
       [['after',[0,0,0]],['blue',[1,0,0]],['ivory',[0,1,1]]])){
    await page.evaluate(dress=>qa.asset.closet.wear({dress}),dress);
    let rows=0;
    for(const [name,view] of Object.entries(views)){
      const straight=name==='front'||name==='back';
      if(!straight&&(old||key==='ivory'))continue;
      await page.evaluate(args=>{
        qa.frame(...args);
        return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      },view);
      const image=await page.screenshot({path:'work/seam-'+key+'-'+name+'.png'});
      if(!straight)continue;
      const src='data:image/png;base64,'+image.toString('base64');
      if(!old)rows+=await checkStraps(page,src,name==='back');
      if(old||key==='after')shots[key+name]=src;
    }
    if(!old)console.log('PASS',key,rows,'continuous projected strap rows');
  }
  await page.close();
}
try{
  await render(process.env.WEAVE_HTML||'outputs/index.html',false);
  if(process.env.DRESS_BASELINE){
    await render(process.env.DRESS_BASELINE,true);
    const sheet=await browser.newPage({viewport:{width:1392,height:1090},offline:true});
    await sheet.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
      *{box-sizing:border-box}body{margin:0;padding:0 20px 20px;background:#fff;display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
      header{font:600 21px/65px 'Microsoft YaHei UI',sans-serif;color:#69706d;border-bottom:2px solid #e1e5e2;text-align:center;letter-spacing:3px}
      header+header{color:#174e44;border-color:#337969}
      section{position:relative;overflow:hidden;height:455px;border-radius:10px}
      section:nth-last-child(-n+2){height:525px}
      img{position:absolute;left:-145px;top:-115px;width:960px;height:760px}
    </style><body><header>修复前</header><header>修复后</header>
      ${['beforefront','afterfront','beforeback','afterback'].map(key=>'<section><img src="'+shots[key]+'"></section>').join('')}
    </body></html>`);
    await sheet.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
    await sheet.screenshot({path:'outputs/Dress-repair.png',fullPage:true});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS offline dress details and multi-angle checks');
}finally{await browser.close()}
