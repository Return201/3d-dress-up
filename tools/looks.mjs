// Compare the four presets as they appear in a normal offline browser.
import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {looks} from '../src/wardrobe.js';
import assert from 'node:assert/strict';

const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']
});
try{
  const page=await browser.newPage({viewport:{width:1280,height:868},deviceScaleFactor:1.5,offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href);
  await page.locator('#loading').waitFor({state:'hidden',timeout:30000});
  await page.locator('#fit').click();
  await page.addStyleTag({content:'.tips{display:none}'});
  const photos=[];
  for(const [i,look] of looks.entries()){
    const item=page.getByRole('button',{name:look.name,exact:true});
    await item.click();
    assert.equal(await item.getAttribute('aria-pressed'),'true');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const image=await page.screenshot({clip:{x:477,y:27,width:326,height:807}});
    photos.push('<figure><img src="data:image/png;base64,'+image.toString('base64')+'"><figcaption>'+look.name+'</figcaption></figure>');
  }
  assert.deepEqual(errors,[]);
  await page.close();
  const contact=await browser.newPage({viewport:{width:1304,height:877},deviceScaleFactor:1.5,offline:true});
  await contact.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
    html,body,figure{margin:0;background:white}
    body{display:flex;color:#234941;font:500 19px "Microsoft YaHei UI",sans-serif}
    figure{width:326px;text-align:center}
    img{width:326px;height:807px;display:block}
    figcaption{letter-spacing:.18em;line-height:41px}
    figcaption:before{margin:0 auto 4px;content:"";display:block;width:32px;height:1px;background:#95aba5}
  </style><body>${photos.join('')}</body></html>`);
  await contact.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
  await contact.screenshot({path:'outputs/Looks.png'});
  console.log('PASS normal offline page, four looks without QA hooks');
}finally{await browser.close()}
