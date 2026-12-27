import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
await mkdir('work',{recursive:true});
const exe=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=await chromium.launch({executablePath:exe,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
try{
const p=await browser.newPage({viewport:{width:1360,height:880},offline:true});
p.on('pageerror',console.log);p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
await p.goto(pathToFileURL(resolve('outputs/index.html')).href+'#qa');
await p.waitForFunction(()=>!!window.qa,null,{timeout:25000});
const snap=async(name,clip)=>{await p.waitForTimeout(410);await p.screenshot({path:'work/'+name+'.png',clip})};
console.log(await p.evaluate(()=>qa.read()));
await snap('start');
await p.mouse.move(680,110);await p.mouse.wheel(0,-1040);
await snap('face',{x:350,y:0,width:660,height:704});
await p.locator('#fit').click();await p.locator('#legs').click();await snap('close',{x:355,y:0,width:650,height:880});
await p.locator('#fit').click();
for(const [k,d] of [['side',-135],['back',-157]]){
 await p.mouse.move(257,331);await p.mouse.down();await p.mouse.move(257+d,331,{steps:4});await p.mouse.up();
 await snap(k,{x:436,y:0,width:488,height:880});
}
await p.locator('#fit').click();await p.setViewportSize({width:390,height:844});await snap('mobile');
}finally{await browser.close()}

