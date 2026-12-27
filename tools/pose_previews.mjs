// Regenerate only after building a page with the latest rig.
import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
const {clips}=JSON.parse(await readFile('assets/motion.json','utf8'));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--disable-background-networking','--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:{width:1000,height:680},offline:true,reducedMotion:'reduce'});
try{
  await p.goto(pathToFileURL(resolve('outputs/index.html')).href+'#qa');
  await p.waitForFunction(()=>window.qa,null,{timeout:60000});
  await p.locator('#panelToggle').click();
  await p.waitForTimeout(300);
  const previews={};
  // Scale the actual model to an above-waist crop, with extra width for phone cards.
  for(const [name,yaw,scale,h] of [['stand',.04,.65,1.19],['breath',.62,1.02,1.375],
      ['turn',0,1.24,1.437],['hip',-.12,.79,1.29],['glance',-.38,.86,1.33],['shift',.02,.57,1.13]]){
    await p.evaluate(async({name,time,yaw,scale,h})=>{
      qa.asset.rig.apply(name,time);
      qa.frame(yaw,scale,h,.025);
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    },{name,time:clips[name]?.hold||0,yaw,scale,h});
    const bytes=await p.screenshot({type:'jpeg',quality:87,clip:{x:232,y:220,width:536,height:240}});
    previews[name]='data:image/jpeg;base64,'+bytes.toString('base64');
  }
  await writeFile('assets/pose-previews.json',JSON.stringify(previews)+'\n');
}finally{
  await browser.close();
}
