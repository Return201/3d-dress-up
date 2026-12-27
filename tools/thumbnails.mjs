// Render actual fitted shapes from the built viewer. Run build again after capturing.
import {looks,names,slots} from '../src/wardrobe.js';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
await mkdir('work',{recursive:true});
const exe=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=await chromium.launch({executablePath:exe,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
try{
const p=await browser.newPage({viewport:{width:880,height:930},offline:true});
p.on('pageerror',console.log);p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
await p.goto(pathToFileURL(resolve('outputs/index.html')).href+'#qa');
await p.waitForFunction(()=>!!window.qa,null,{timeout:25000});

await p.addStyleTag({content:'#controls,#panelToggle,#stage>*:not(#scene){display:none!important} #stage{background:radial-gradient(ellipse at 50% 25%,#faf9f6,#efefec)}'});
const footwearOnly=process.argv.includes('--footwear');
const previews=footwearOnly?JSON.parse(await readFile('assets/closet-previews.json','utf8')):{};
for(const key of footwearOnly?['shoes']:['outfit',...slots,'dress']){
 const [z,h,a,tilt]={
  outfit:[.913,1.046,.135,.028],
  top:[1.15,1.174,.16,.03],
  bottom:[1.352,.84,.19,.06],
  shoes:[1.94,.102,-.59,.29],
  dress:[.98,.956,.125,.035]
 }[key];
 for(const index of (key==='outfit'?looks:names[key]).keys()){
   if(footwearOnly&&index<2)continue;
   const look=key==='outfit'?looks[index]:{...looks[0],[key]:[index,0,0]};
   await p.evaluate(({key,z,h,a,tilt,look})=>{
      const {asset}=qa;
      asset.closet.wear(look);
      const cut=key==='shoes'?look.shoes[0]:-1;
      if(cut===2)qa.frame(.78,1.82,.084,.23);
      else if(cut>=3)qa.frame(-.45,1.83,.091,.34);
      else qa.frame(a,z,h,tilt);
      for(const leg of asset.legs){
        leg.body.visible=leg.fabric.visible=key==='outfit'||cut>=3;
        leg.layer.visible=key==='outfit'||cut===4;
      }
      for(const ob of asset.figure.children){
        const name=ob.name.slice(3);
        const slot=/^Dress_(?!08|11|13)/.test(name)?'dress':/^(Belt|Skirt|Pleat_|Detail_20|Sash)/.test(name)?'bottom':
         /^(Shoe_|Loafer_|BareFoot_|RedHeel_)/.test(name)?'shoes':/^(Face|Hair|Detail_17|Hand_|Sweater_20)/.test(name)?'body':'top';
        ob.visible=key==='outfit'||slot===key;
      }
   },{key,look,z,h,a,tilt});
   await p.waitForTimeout(260);
   const width=key==='outfit'?360:384,height=key==='dress'?470:key==='outfit'?392:360;
   const jpg=await p.screenshot({type:'jpeg',quality:91,clip:{x:(880-width)/2,y:(930-height)/2,width,height}});
   previews[key+index]='data:image/jpeg;base64,'+jpg.toString('base64');
 }
}
await writeFile('assets/closet-previews.json',JSON.stringify(previews));
console.log('Previews',Object.keys(previews));
}finally{await browser.close()}
