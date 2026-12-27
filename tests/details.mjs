import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
await mkdir('work',{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
try{
const p=await browser.newPage({viewport:{width:1440,height:950},offline:true});
p.on('pageerror',console.log);p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
await p.goto(pathToFileURL(resolve('outputs/index.html')).href+'#qa');
await p.waitForFunction(()=>!!window.qa,null,{timeout:20000});
await p.locator('[data-page="hosiery"]').click();
const snap=async(name,clip)=>{await p.waitForTimeout(260);await p.screenshot({path:'work/'+name+'.png',clip})};
const {W,H}=await p.evaluate(()=>qa.read());
const row={x:Math.floor(W/2)-495,y:260,width:990,height:518};
console.log(await p.evaluate(()=>qa.asset.figure.children.map(o=>[o.name,o.material?.map?.image?.width]).filter(v=>v[1]>1024)));
await p.locator('#legs').click();
const pos=await p.evaluate(()=>qa.displayPos(63,0,1));
await p.mouse.move(W/2,pos.y+53);await p.mouse.wheel(0,-1050);
await snap('shoes',row);
await p.mouse.move(228,345);await p.mouse.down({button:'right'});await p.mouse.move(125,345,{steps:4});await p.mouse.up({button:'right'});
await snap('shoes2',row);
await p.locator('#fit').click();await p.locator('#legs').click();
const pt=await p.evaluate(()=>qa.displayPos(34,.65,1));
const to=await p.evaluate(()=>qa.rayTest(qa.displayPos(34,.65,1).x,qa.displayPos(34,.65,1).y)?.side);
console.log(pt,to);
await p.mouse.move(pt.x,pt.y);await p.mouse.down();await p.mouse.move(pt.x+120,pt.y-15,{steps:3});
await snap('draw',{x:415,y:110,width:590,height:650});
await p.mouse.move(pt.x+190,pt.y-10);await p.mouse.up();await p.waitForTimeout(400);
await snap('hole',{x:415,y:110,width:590,height:650});
}finally{await browser.close()}

