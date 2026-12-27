import {clips} from './rig.js';
import previews from '../assets/pose-previews.json';

const $=selector=>document.querySelector(selector);
const standing={label:'自然站立',seconds:0,hold:0,loop:false};
const names=['stand','breath','turn','hip','glance','shift'];
const ease=t=>t*t*t*(10+t*(6*t-15));

export function motionPlayer(rig,draw){
  const player=$('#motion'),scrub=$('#scrub'),play=$('#playClip'),hold=$('#holdClip');
  const repeat=$('#repeatClip'),jump=$('#motionJump'),rates=[...document.querySelectorAll('[data-rate]')];
  const label=()=>clips[key]||standing;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let key='stand',seconds=0,playing=false,rate=1,repeatOn=false;
  let last=0,fade=1,editing=false,holdOnArrival=false,fadeTime=.56,exit=null;

  const items=names.map(id=>{
    const b=document.createElement('button');
    b.dataset.pose=id;
    const image=new Image();
    image.src=previews[id];image.alt='';image.draggable=false;
    const caption=document.createElement('span');
    caption.textContent=(clips[id]||standing).label;
    b.append(image,caption);
    b.insertAdjacentHTML('beforeend','<i><svg aria-hidden="true"><use href="#i-check"/></svg></i>');
    b.onclick=()=>choose(id);
    $('#gestures').append(b);
    return b;
  });
  function clock(){
    if(player.hidden)return;
    const duration=label().seconds;
    scrub.value=String(seconds);
    scrub.style.setProperty('--progress',(duration?seconds*100/duration:0)+'%');
    const text=duration?seconds.toFixed(1)+' / '+duration.toFixed(1)+' 秒':'';
    const out=$('#clipTime');
    if(out.value!==text)out.value=text;
  }
  function update(){
    const clip=label(),rest=key==='stand';
    for(const b of items)b.setAttribute('aria-pressed',String(b.dataset.pose===key));
    $('#clipName').textContent=clip.label;
    play.querySelector('use').setAttribute('href',playing?'#i-pause':'#i-play');
    play.title=playing?'暂停动作':rest?'播放自然呼吸':seconds>=clip.seconds?'重新播放':'播放动作';
    play.setAttribute('aria-label',play.title);
    scrub.max=String(clip.seconds||1);
    scrub.disabled=hold.disabled=repeat.disabled=rest;
    repeat.checked=repeatOn;
    $('#poseReset').disabled=rest;
    jump.classList.toggle('running',playing&&!editing);
    jump.title=editing?'进入人物动作':rest?'选择人物动作':clip.label+(playing?' · 播放中':' · 已暂停');
    clock();
  }
  function active(){
    return !document.hidden&&!editing&&(playing||(key==='stand'&&fade<1));
  }
  function show(){
    if(!editing){
      let mix=fade;
      if(exit){
        // Let a raised arm follow its authored arc out of the waist before
        // blending it into the next gesture. Other clips carry their momentum.
        const t=exit.from+exit.span*fade,duration=clips[exit.key].seconds;
        exit.time=clips[exit.key].loop?t%duration:Math.min(duration,Math.max(0,t));
        exit.weight=exit.release?ease(Math.min(1,fade/.21)):1;
        if(exit.release)mix=Math.max(0,(fade-.48)/.52);
      }
      rig.apply(key,seconds,ease(mix),exit);
      clock();
    }
    draw();
  }
  // Called by the same animation frame that renders the camera. A paused
  // pose, including a partially blended one, never advances in the background.
  function step(now){
    if(!active())return;
    const dt=last?Math.min(.1,Math.max(0,(now-last)/1000)):0;
    last=now;
    const before=fade;
    fade=Math.min(1,fade+dt/fadeTime);
    let advance=dt*rate;
    if(exit?.release)advance=Math.max(0,dt-Math.max(0,.58-before)*fadeTime)*rate;
    if(fade===1)exit=null;
    if(playing){
      const clip=label();
      seconds+=advance;
      if(holdOnArrival&&seconds>=clip.hold){
        playing=holdOnArrival=false;seconds=clip.hold;update();
      }else if(seconds>=clip.seconds){
        if(repeatOn)seconds%=clip.seconds;
        else{seconds=clip.seconds;playing=false;update()}
      }
    }
    show();
  }
  function choose(id){
    rig.capture();
    const clip=label();
    const release=key==='hip'&&fade===1&&seconds>.32&&seconds<clip.seconds-.25;
    const from=release&&seconds>=1.65?Math.max(2.6,seconds):seconds;
    const span=release?(from<1.65?-from:clip.seconds-from):0;
    fadeTime=release?Math.max(.44,Math.abs(span)*.72):key==='glance'?.82:.56;
    const still=key==='stand'&&fade===1;
    exit=release||(!still&&playing&&fade===1)?
      {key,release,from,span:release?span:fadeTime*rate,time:from,weight:0}:null;
    // Weight transfer crosses neutral at speed so its loop has no pause.
    // Ramp up that first pass when the user starts it from rest.
    fade=reduced.matches||(still&&id!=='shift')?1:0;
    if(fade===1)exit=null;
    key=id;last=seconds=0;
    repeatOn=label().loop;
    holdOnArrival=!repeatOn&&id!=='stand';
    playing=id!=='stand';
    // A selected still pose lands on its key frame. Play continues the
    // return to standing, and enabling loop plays the complete cycle.
    if(reduced.matches&&holdOnArrival){
      seconds=label().hold;
      playing=holdOnArrival=false;
    }
    update();show();
  }
  function seek(value){
    seconds=Math.min(label().seconds,Math.max(0,value));
    exit=null;fade=1;playing=holdOnArrival=false;last=0;
    update();show();
  }
  play.onclick=()=>{
    if(key==='stand')return choose('breath');
    if(seconds>=label().seconds)seconds=0;
    playing=!playing;last=0;
    update();show();
  };
  scrub.oninput=()=>seek(scrub.valueAsNumber);
  hold.onclick=()=>seek(label().hold);
  repeat.onchange=()=>{
    repeatOn=repeat.checked;
    holdOnArrival=false;
    if(repeatOn&&!playing){playing=true;last=0}
    update();draw();
  };
  for(const b of rates)b.onclick=()=>{
    rate=Number(b.dataset.rate);
    for(const other of rates)other.setAttribute('aria-pressed',String(b===other));
  };
  $('#poseReset').onclick=()=>choose('stand');
  document.addEventListener('visibilitychange',()=>{last=0;if(active())draw()});
  update();
  return {
    update,step,
    // The hosiery editor works in the rest coordinate system. Preserve
    // every cut and the paused playback time through a round trip.
    setEditing(active){
      if(editing===active)return;
      editing=active;last=0;
      if(editing){
        rig.apply('stand',0);
      }else show();
      update();
    },
    read:()=>({key,seconds,playing:playing&&!editing,rate,repeatOn,editing,fade})
  };
}
