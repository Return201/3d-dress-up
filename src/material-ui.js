import {yarns,dyes,weaves,makeYarn} from './textiles.js';
import {paintSample} from './weaves.js';

const $=s=>document.querySelector(s);
function option(box,attr,id,name,choose){
  const button=document.createElement('button');
  button.dataset[attr]=id;
  button.title=name;
  button.setAttribute('aria-label',name);
  button.onclick=()=>choose(id);
  $(box).append(button);
  return button;
}

export function materialUI(apply,compare){
  const sliders=['fineness','elasticity','shine'].map(id=>$('#'+id));
  const settings=weaves.map(({elasticity,shine})=>[elasticity,shine]);
  const preview=$('#skinOnly');
  const swatches=[],samples=[],quick=[];
  let dye=0,id=0,lastDye=-1;
  const mark=(b,active)=>b.setAttribute('aria-pressed',String(active));
  function reveal(){
    if(preview.checked){
      preview.checked=false;
      compare(false);
    }
  }
  preview.onchange=()=>compare(preview.checked);
  function commit(){
    reveal();
    const [d,elasticity,shine]=sliders.map(el=>el.valueAsNumber);
    settings[id]=[elasticity,shine];
    const yarn=makeYarn(d,id,elasticity,shine);
    if(lastDye!==dye){
      $('#colorName').textContent=dyes[dye].name;
      swatches.forEach((b,i)=>mark(b,i===dye));
      samples.forEach((b,i)=>paintSample(b.querySelector('canvas'),i,dyes[dye]));
      lastDye=dye;
    }
    const note=weaves[id].name+' · '+weaves[id].note;
    if($('#weaveNote').textContent!==note)$('#weaveNote').textContent=note;
    samples.forEach((b,i)=>mark(b,i===id));
    quick.forEach((b,i)=>mark(b,yarns[i].d===d));
    $('#denier').textContent=yarn.label;
    sliders.forEach((el,i)=>{
      const value=el.value+(i?'%':' D');
      $('#'+el.id+'Value').textContent=value;
      el.setAttribute('aria-valuetext',value);
      el.style.setProperty('--fill',el.valueAsNumber/Number(el.max)*100+'%');
    });
    apply(yarn,dye);
  }
  for(const i of [0,1,4,3,5,2,6,7,8,9]){
    const {name,sample}=dyes[i];
    const b=option('.swatches','color',i,name,value=>{dye=value;commit()});
    b.style.setProperty('--c',sample);
    b.append(document.createElement('i'),name);
    swatches[i]=b;
  }
  function choose(value){
    id=value;
    [sliders[1].value,sliders[2].value]=settings[id];
    commit();
  }
  weaves.forEach(({name},i)=>{
    const b=option('#samples','weave',i,name,choose);
    b.innerHTML='<span><canvas aria-hidden="true"></canvas><i><svg><use href="#i-check"/></svg></i></span>';
    b.append(name);
    samples.push(b);
  });
  for(const {d,label} of yarns){
    const b=option('#density','denier',d,d+'D · '+label,value=>{sliders[0].value=value;commit()});
    b.textContent=d+'D';
    quick.push(b);
  }
  $('#density').onkeydown=e=>{
    const at=quick.indexOf(e.target);
    const next={Home:0,End:quick.length-1,ArrowLeft:at-1,ArrowRight:at+1,ArrowUp:at-4,ArrowDown:at+4}[e.key];
    if(next==null)return;
    e.preventDefault();
    const b=quick[Math.min(quick.length-1,Math.max(0,next))];
    b.click();b.focus();
  };
  for(const el of sliders)el.oninput=commit;
  $('#restoreFiber').onclick=()=>{
    sliders[0].value=20;
    settings[id]=[weaves[id].elasticity,weaves[id].shine];
    choose(id);
  };
  const pane=$('#hosiery'),jump=$('#materialJump');
  function inModes(){
    return $('.interaction').getBoundingClientRect().top<pane.getBoundingClientRect().top+pane.clientHeight*.69||
      pane.scrollTop>0&&pane.scrollTop+pane.clientHeight>=pane.scrollHeight-1;
  }
  jump.onclick=()=>{
    const offset=$('.interaction').getBoundingClientRect().top-pane.getBoundingClientRect().top;
    pane.scrollTop=inModes()?0:pane.scrollTop+offset-3;
  };
  pane.onscroll=()=>{
    const back=inModes();
    jump.querySelector('span').textContent=back?'返回材质':'交互模式';
    jump.querySelector('use').setAttribute('href',back?'#i-silk':'#i-grab');
  };
  commit();
  return reveal;
}
