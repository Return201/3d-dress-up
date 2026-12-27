import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
await mkdir('work',{recursive:true});
const exe=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=await chromium.launch({executablePath:exe,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--no-first-run','--disable-extensions','--disable-background-networking']});
try{
 const page=await browser.newPage({viewport:{width:1360,height:880},deviceScaleFactor:1,offline:true});
 page.on('console',msg=>console.log(msg.type(),msg.text().slice(0,2400)));
 page.on('pageerror',e=>console.log('ERROR',e));
 await page.goto(pathToFileURL(resolve('outputs/index.html')).href+'#qa');
 const pause=t=>page.waitForTimeout(t);
 const screenshot=async name=>{await pause(300);await page.screenshot({path:'work/'+name+'.png',timeout:10000})};
 await page.waitForFunction(()=>!!window.qa,null,{timeout:25000});
await page.locator('[data-page="hosiery"]').click();
 console.log('loaded',await page.evaluate(()=>window.qa?.read()));
 await screenshot('start');
 if(!await page.evaluate(()=>!!window.qa))process.exitCode=1;
 else{
 const double=async(x,y)=>{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+97,y-25,{steps:7})};
 const get=async(s,extra=.34)=>page.evaluate(([s,e])=>qa.displayPos(s,e),[s,extra]);
 await page.locator('#legs').click();
 const {x,y}=await get(34,.52);
 console.log('grip',x,y, await page.evaluate(p=>qa.rayTest(p.x,p.y),{x,y}));
 await double(x,y);
 console.log(await page.evaluate(()=>qa.read()));
 await screenshot('pull');
 await page.mouse.move(x+209,y-15,{steps:5});
 await pause(420);await page.mouse.up();await pause(270);
 console.log(await page.evaluate(()=>qa.read()));
 await screenshot('cut');
 await page.mouse.move(x,y);
 await page.mouse.wheel(0,-816);await pause(180);await screenshot('detail');
 await page.locator('#fit').click();
 await page.locator('#reset').click();
 await page.mouse.move(137,320);await page.mouse.down();
 await page.mouse.move(187,340,{steps:4});await page.mouse.up();await screenshot('profile');
 await page.locator('#fit').click();
 await page.setViewportSize({width:390,height:844});
 await pause(250);await screenshot('mobile');
 }
}finally{await browser.close()}

