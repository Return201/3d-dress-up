// Screenshot regression for the knit collar. NECK_BASELINE enables a comparison plate.
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']
});
const errors=[];
async function render(file){
  const p=await browser.newPage({viewport:{width:1120,height:1000},offline:true});
  p.on('pageerror',err=>errors.push(err.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
  await p.goto(pathToFileURL(resolve(file)).href+'#qa');
  await p.waitForFunction(()=>!!window.qa,null,{timeout:45000});
  await p.locator('#panelToggle').click();
  await p.addStyleTag({content:'#controls,#panelToggle,#stage>*:not(#scene){display:none!important} #stage{background:#dac7b4}'});
  const images=[];
  for(const yaw of [0,92,180]){
    await p.evaluate(angle=>{
      qa.asset.closet.wear({top:[1,0,0],bottom:[1,0,0],shoes:[1,0,0]});
      qa.frame(angle*Math.PI/180,3.27,1.438,.05);
      return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    },yaw);
    const png=await p.screenshot({clip:{x:168,y:218,width:784,height:564}});
    images.push('data:image/png;base64,'+png.toString('base64'));
  }
  await p.close();
  return images;
}
async function check(page,images){
  // Average small patches at the fixed camera poses. Compare local contrasts
  // so a slight exposure change does not invalidate the test.
  const [chin,jaw,neck,cheek,profile,nape,back]=await page.evaluate(async shots=>{
    const samples=[
      [[376,195,44,13],[374,212,48,10],[350,249,100,27]],
      [[264,127,64,29],[255,190,38,16]],
      [[340,245,90,24],[340,340,106,52]]
    ];
    const c=document.createElement('canvas');c.width=784;c.height=564;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    const values=[];
    for(const [i,src] of shots.entries()){
      const image=new Image();image.src=src;await image.decode();
      ctx.drawImage(image,0,0);
      for(const rect of samples[i]){
        const {data}=ctx.getImageData(...rect);
        const rgb=[0,0,0];
        for(let j=0;j<data.length;j+=4)for(let k=0;k<3;k++)rgb[k]+=data[j+k];
        values.push(rgb.map(v=>v*4/data.length));
      }
    }
    return values;
  },images);
  assert(chin[1]-jaw[1]>10 && chin[1]-jaw[1]<42,'lost jaw shading');
  assert(chin.every((v,i)=>Math.abs(v-neck[i])<13),'chin and neck tones diverged');
  assert(cheek[1]-profile[1]>4 && cheek[1]-profile[1]<30,'neck colour leaked onto the chin');
  assert((back[0]-back[1])-(nape[0]-nape[1])>3,'back lost its colour gradient');
  console.log('PASS frontal jaw, profile, neck and shoulder tones');
}
async function plate(p,old,now){
  const rows=old.map((src,i)=>`<img src="${src}"><img src="${now[i]}">`).join('');
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{background:#fffdfa;color:#263f3b;padding:30px 38px 38px;margin:0;font:20px "Microsoft YaHei",sans-serif}
    header{display:flex;align-items:center;justify-content:space-between}
    h1{font-size:31px;margin:0}small{color:#967654;font-size:17px}
    nav,main{display:grid;grid-template-columns:1fr 1fr;gap:16px}
    nav span{font-size:22px;text-align:center;color:#8d8276;line-height:50px;border-bottom:3px solid #d9cec3;margin:12px 0 15px}
    nav span+span{color:#186459;border-color:#287969}
    img{display:block;width:100%;height:365px;object-fit:cover;object-position:50% 61%;border-radius:8px}
  </style><header><h1>一字领针织衫 · 肩颈肤色</h1><small>玉兰试衣间　/　网页实拍</small></header>
  <nav><span>调整前</span><span>调整后</span></nav><main>${rows}</main>`);
  await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  await p.screenshot({path:'outputs/Neck-tone.png',fullPage:true});
}
try{
  const now=await render(process.env.WEAVE_HTML||'outputs/index.html');
  const page=await browser.newPage({viewport:{width:1452,height:900},offline:true});
  await check(page,now);
  if(process.env.NECK_BASELINE)await plate(page,await render(process.env.NECK_BASELINE),now);
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
