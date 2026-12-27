import {names,looks,signature,tones,finishes,options} from './wardrobe.js';
import previews from '../assets/closet-previews.json';

const $=selector=>document.querySelector(selector);
const all=selector=>document.querySelectorAll(selector);
const choice=values=>values[Math.floor(Math.random()*values.length)];
const make=(attr,i,title,action)=>{
  const b=document.createElement('button');
  b.dataset[attr]=i;
  b.title=title;b.setAttribute('aria-label',title);
  b.onclick=action;
  return b;
};
function mark(attr,selected){
  for(const b of all('[data-'+attr+']'))b.setAttribute('aria-pressed',b.dataset[attr]===String(selected));
}
export function closetUI(closet,onWear,onSection){
  let key='outfit';
  const rack=$('#rack');
  function update(){
    const state=closet.state;
    const at=looks.findIndex(x=>signature(x)===signature(state));
    const caption=Object.keys(state).map(k=>names[k][state[k][0]]).join('、');
    $('#wearStatus').textContent=(at<0?'自由搭配':looks[at].name)+'，'+caption;
    const outfit=key==='outfit',active=state[key];
    mark('item',outfit?at:active?.[0]);
    const shoe=key==='shoes'?active[0]:-1;
    $('#itemDetails').hidden=outfit||shoe>=2;
    $('#shoeInfo').hidden=shoe<2;
    $('#soleView').hidden=shoe!==2;
    $('#shoeNote').textContent=shoe===2?'黑色漆皮 · 铆钉 T 带\nCN 240 / IT 38 · 跟高 6 cm':
      shoe===3?'足长 24 cm。已脱下鞋袜，可选「只穿丝袜」。':
      shoe===4?'袜面包覆脚趾。可在「丝袜」中调整颜色和织法。':'';
    const hint=$('#dressHint');
    hint.hidden=key!=='dress';
    if(!hint.hidden)hint.textContent=active?'再点已选款式，穿回原来的上装和下装':'选一件连衣裙试穿，鞋履和配饰保持不变';
    $('#customize').classList.toggle('inactive',!active);
    $('#pairInfo').hidden=outfit||!!active;
    mark('tone',active?.[1]);mark('finish',active?.[2]);
    if(active){
      $('#toneName').textContent=tones[active[1]][0];
      $('#finishName').textContent=finishes[active[2]];
    }else if(!outfit){
      const pair=closet.pair;
      const top=names.top[pair.top[0]],bottom=names.bottom[pair.bottom[0]];
      $('#currentPieces').textContent=state.dress?names.dress[state.dress[0]]:top+' ＋ '+bottom;
      $('#switchNote').textContent=key==='dress'?'换上连衣裙后，会保留这套搭配。':
        key==='top'?'选上装时，自动穿回「'+bottom+'」。':'选下装时，自动穿回「'+top+'」。';
    }
  }
  function apply(outfit){closet.wear(outfit);update();onWear()}
  function choose(field,value){
    closet.choose(key,field,value);
    update();onWear();
  }
  function section(group){
    key=group;
    const set=key==='outfit';
    mark('slot',key);
    rack.replaceChildren();
    rack.classList.toggle('outfits',set);
    rack.classList.toggle('dresses',key==='dress');
    rack.classList.toggle('footwear',key==='shoes');
    const labels=set?looks.map(x=>x.name):names[key];
    labels.forEach((name,i)=>{
      const button=make('item',i,name,()=>set?apply(looks[i]):choose(0,i));
      const image=new Image();
      image.alt='';image.draggable=false;image.src=previews[key+i];
      const label=document.createElement('span');
      label.textContent=name;
      button.append(image,label);
      button.insertAdjacentHTML('beforeend','<i><svg><use href="#i-check"/></svg></i>');
      rack.append(button);
    });
    const finishesBox=$('#finishes');
    finishesBox.replaceChildren();
    if(!set)for(const id of options[key]){
      const b=make('finish',id,finishes[id],()=>choose(2,id));
      b.textContent=finishes[id];
      finishesBox.append(b);
    }
    update();
    onSection(group);
  }
  for(const b of all('[data-slot]'))b.onclick=()=>section(b.dataset.slot);
  tones.forEach(([name,hex],i)=>{
    const b=make('tone',i,name,()=>choose(1,i));
    if(hex)b.style.setProperty('--tone',hex);
    $('#palette').append(b);
  });
  $('#shuffle').onclick=()=>{
    // Use a coordinated palette, and change at least one pattern on every draw.
    const prior=closet.state;
    const pair=choice([[1,2],[3,7],[5,6],[4,1],[7,4],[2,1],[5,7],[1,3],[6,7],[7,5],[3,1],[0,6]]);
    const cut=choice(Array.from({length:12},(_,i)=>i).filter(n=>prior.dress||
      (n&1)!==prior.top[0]||((n>>1)&1)!==prior.bottom[0]||(n>>2)!==prior.shoes[0]));
    apply({top:[cut&1,pair[0],choice(options.top)],
      bottom:[(cut>>1)&1,pair[1],choice(options.bottom)],
      shoes:[cut>>2,choice([0,6,7,pair[1]]),choice(options.shoes)]});
  };
  $('#resetLook').onclick=()=>apply(looks[0]);
  section(key);
  return update;
}
