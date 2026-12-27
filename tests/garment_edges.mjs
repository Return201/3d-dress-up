// Matched offline WebGL close-ups. Supply GARMENT_BASELINE to save both plates.
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const views=[
  ['盘扣绣花衫','盘扣与梅花刺绣',0,0,4,0,4.08,1.191,.026,827,484],
  ['盘扣绣花衫','后摆与高腰裙腰头',0,1,0,180,3.56,.989,.02,1082,476],
  ['一字领针织衫','肩线与翻领',1,1,4,0,4.23,1.357,.025,1020,457],
  ['一字领针织衫','收腰与罗纹袖口',1,0,0,0,3.53,.995,.034,1084,477],
  ['金边褶裙','双道金边与手部交界',0,0,0,96,4.35,.767,-.056,845,404],
  ['高腰百褶裙','裙褶与内折边',1,1,0,8,3.95,.641,-.17,1040,364],
  ['方扣跟鞋','方扣与鞋口',0,0,1,0,5.08,.098,.30,947,539],
  ['马衔扣乐福鞋','鞋帮与金属扣',1,1,4,71,4.67,.109,.31,990,514],
];
const baseline=process.env.GARMENT_BASELINE;
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']
});
const errors=[];
const shots=[];
async function render(file,old){
  const p=await browser.newPage({viewport:{width:1120,height:1000},offline:true});
  p.on('pageerror',err=>errors.push(err.message));
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
  await p.goto(pathToFileURL(resolve(file)).href+'#qa');
  await p.waitForFunction(()=>!!window.qa,null,{timeout:45000});
  await p.locator('#panelToggle').click();
  await p.addStyleTag({content:'#controls,#panelToggle,#stage>*:not(#scene){display:none!important} #stage{background:#e7e1d9}'});
  for(const [i,v] of views.entries()){
    const [name,detail,top,bottom,tone,deg,scale,h,tilt,width,height]=v;
    await p.evaluate(({top,bottom,tone,deg,scale,h,tilt})=>{
      qa.asset.closet.wear({top:[top,tone,0],bottom:[bottom,tone,0],shoes:[top,tone,0]});
      qa.frame(deg*Math.PI/180,scale,h,tilt);
      return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    },{top,bottom,tone,deg,scale,h,tilt});
    const png=await p.screenshot({path:'work/garments/'+i+(old?'-old':'')+'.png',
      clip:{x:Math.floor((1120-width)/2),y:Math.floor((1000-height)/2),width,height}});
    const src='data:image/png;base64,'+png.toString('base64');
    if(!old){
      const {uniform,parts}=await p.evaluate(async ({src,width,height})=>{
        const img=new Image();
        img.src=src;await img.decode();
        const c=document.createElement('canvas');c.width=width;c.height=height;
        const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
        const pixels=ctx.getImageData(0,0,width,height).data;
        let plain=0;
        for(let j=0;j<pixels.length;j+=16){
          if(pixels[j]===231&&pixels[j+1]===225&&pixels[j+2]===217)plain++;
        }
        return {uniform:plain*4/(width*height),parts:qa.asset.figure.children.map(m=>m.name)};
      },{src,width,height});
      assert(uniform<.9,name+' '+detail);
      assert(parts.includes(top?'SM_Sweater_01':'SM_Jacket'));
      assert(parts.includes(bottom?'SM_Pleat_Panels':'SM_Skirt'));
      assert(parts.includes(top?'SM_Loafer_06':'SM_Shoe_0'));
      assert(!parts.some(n=>n.startsWith('SM_Dress_')));
      shots[i]=[name,detail,src];
    }else shots[i].push(src);
  }
  if(!old){
    const drift=await p.evaluate(()=>{
      const {figure,closet}=qa.asset;
      closet.wear({top:[0,0,0],bottom:[0,0,0],shoes:[0,0,0]});
      const neck=figure.getObjectByName('SM_Face').geometry.attributes.position.array;
      const copy=neck.slice();
      let changed=false;
      for(let i=0;i<20;i++){
        closet.choose('top',0,1);
        changed=neck.some((v,k)=>v!==copy[k]);
        closet.choose('dress',0,i%2);
        if(neck.some((v,k)=>v!==copy[k]))return 'dress';
        closet.choose('top',0,0);
        if(neck.some((v,k)=>v!==copy[k]))return 'jacket';
      }
      return changed?'none':'no knit fit';
    });
    assert.equal(drift,'none');
  }
  await p.close();
}
async function plate(first,title,output){
  const p=await browser.newPage({viewport:{width:1240,height:700},deviceScaleFactor:1.25,offline:true});
  const rows=shots.slice(first,first+4).map(([name,detail,after,before],n)=>
    '<section><div><b>0'+(n+1)+'</b>'+name+'<span>'+detail+'</span></div><img src="'+before+'"><img src="'+after+'"></section>').join('');
  await p.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:28px 32px 32px;background:#fffdfa;font:500 20px "Microsoft YaHei UI",sans-serif;color:#344540}
    header{display:flex;justify-content:space-between;align-items:center;margin:0 0 19px}
    h1{font:600 29px "Microsoft YaHei UI",sans-serif;margin:0}small{color:#8a7965;font-size:16px;letter-spacing:1px}
    nav,section{display:grid;grid-template-columns:1fr 1fr;column-gap:16px}
    nav{text-align:center;line-height:43px;font-weight:600;letter-spacing:2px}
    nav span{color:#91887c;border-bottom:2px solid #dad3c9}
    nav span+span{color:#176559;border-color:#267365}
    section div{grid-column:1/-1;line-height:55px;font-size:18px}
    b{font:600 16px Arial,sans-serif;color:#9b7850;margin-right:14px}
    div span{font-size:16px;color:#796f63;margin-left:17px;border-left:1px solid #d7cbbd;padding-left:17px}
    img{display:block;width:100%;border-radius:8px}
    </style><body><header><h1>${title}</h1><small>玉兰试衣间　/　网页实拍</small></header>
    <nav><span>精修前</span><span>精修后</span></nav>${rows}</body></html>`);
  await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  await p.screenshot({path:'outputs/'+output+'.png',fullPage:true});
  await p.close();
}
try{
  await mkdir('work/garments',{recursive:true});
  await render(process.env.WEAVE_HTML||'outputs/index.html',false);
  if(baseline){
    await render(baseline,true);
    await plate(0,'上装细节对比','Wardrobe-tops');
    await plate(4,'半裙与鞋履细节对比','Wardrobe-skirts-shoes');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS six fitted garments, eight close-ups and twenty collar resets');
}finally{await browser.close()}
