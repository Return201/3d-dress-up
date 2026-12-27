import {clips} from './rig.js';
import previews from '../assets/pose-previews.json';

const $=selector=>document.querySelector(selector);
const standing={label:'自然站立',seconds:0,hold:0,loop:false};
const names=['stand','breath','turn','hip','glance','shift'];
const ramp=.16,brake=.12;
const releaseStart=.48,gestureStart=.58;
const ease=t=>t*t*t*(10+t*(6*t-15));

export function motionPlayer(rig,draw){
  const player=$('#motion'),scrub=$('#scrub'),play=$('#playClip'),hold=$('#holdClip');
  const repeat=$('#repeatClip'),jump=$('#motionJump'),rates=[...document.querySelectorAll('[data-rate]')];
  const label=()=>clips[key]||standing;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let key='stand',seconds=0,playing=false,rate=1,repeatOn=false;
  let last=0,fade=1,editing=false,holdOnArrival=false,fadeTime=.56,exit=null;

  // Advance the pose clock independently of the display's refresh rate.
  // Braking applies only to an automatic stop, never to a looping clip.
  let approach=0,resume=ramp,historyDt=0;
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
  function show(dt=0){
    if(!editing){
      let mix=fade;
      if(exit?.interval){
        // A blended pose has no single clip to play forward. Continue the
        // last measured motion briefly and damp it as the new gesture takes over.
        exit.coast=fade*fadeTime*(1-fade)**3/exit.interval;
      }else if(exit){
        // Let a raised arm follow its authored arc out of the waist before
        // blending it into the next gesture. Other clips carry their momentum.
        const outgoing=clips[exit.key],elapsed=fade*fadeTime;
        // Integrate a smooth speed change. When the user interrupts the
        // lift, the arm decelerates along its arc before it reverses.
        const u=Math.min(elapsed/exit.ramp,1);
        const carry=exit.ramp*u*(1-u*u*(1-.5*u));
        const t=exit.from+exit.speed*elapsed+(exit.initial-exit.speed)*carry;
        exit.time=outgoing.loop?t%outgoing.seconds:Math.min(outgoing.seconds,Math.max(0,t));
        exit.weight=exit.bridge?ease(Math.min(1,fade/.21)):1;
        if(exit.release)mix=Math.max(0,(fade-releaseStart)/(1-releaseStart));
      }
      rig.apply(key,seconds,ease(mix),exit,dt);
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
    historyDt=before<1?dt:0;
    if(historyDt)rig.remember();
    // Integrate a 160 ms ease-in when leaving a frozen frame. The integral
    // gives the same travel on 30, 60 and high refresh-rate screens.
    const prev=resume;
    resume=Math.min(ramp,resume+dt);
    const motionDt=dt-(resume-prev)*(1-(prev+resume)/(2*ramp));
    fade=Math.min(1,fade+motionDt/fadeTime);
    let advance=motionDt*rate;
    if(exit?.release)advance=Math.max(0,motionDt-Math.max(0,gestureStart-before)*fadeTime)*rate;
    if(fade===1)exit=null;
    if(playing){
      const clip=label();
      if(holdOnArrival){
        const start=clip.hold-brake;
        approach+=advance;
        if(approach>=clip.hold+brake){
          playing=holdOnArrival=false;seconds=clip.hold;update();
        }else{
          const travel=Math.max(0,approach-start);
          seconds=approach-travel*travel/(4*brake);
        }
      }else seconds+=advance;
      if(seconds>=clip.seconds){
        if(repeatOn)seconds%=clip.seconds;
        else{seconds=clip.seconds;playing=false;update()}
      }
    }
    show(dt);
  }
  function beginBlend(id){
    // A second selection while the hand is still returning changes the
    // destination only. All incoming clips are still at their common rest pose.
    if(exit?.release&&fade<=gestureStart&&!reduced.matches)return;
    rig.capture();
    const clip=label(),still=key==='stand'&&fade===1;
    const release=key==='hip'&&fade===1&&seconds>.32&&seconds<clip.seconds-.25;
    const from=release&&seconds>=1.65?Math.max(2.6,seconds):seconds;
    const span=from<1.65?-from:clip.seconds-from;
    const blendOut=playing&&fade===1;
    const braking=holdOnArrival?Math.max(0,approach-clip.hold+brake)/(2*brake):0;
    const initial=blendOut?rate*(resume/ramp)*(1-braking):0;
    fadeTime=key==='glance'?.82:.56;
    exit=fade<1&&active()&&historyDt?{interval:historyDt}:null;
    historyDt=0;
    if(release||blendOut){
      const reversing=release&&span<0;
      const duration=reversing ? .28 : .18;
      if(release)fadeTime=Math.max(.46,Math.abs(span)*.78+(reversing ? .22 : 0));
      const speed=release?(span-initial*duration*.5)/(fadeTime-duration*.5):rate;
      exit={key,release,from,initial,speed,ramp:duration,bridge:from!==seconds};
    }
    // Weight transfer crosses neutral at speed so its loop has no pause.
    // Ramp up that first pass when the user starts it from rest.
    fade=reduced.matches||(still&&id!=='shift')?1:0;
    if(fade===1)exit=null;
  }
  function choose(id){
    beginBlend(id);
    key=id;last=performance.now();approach=seconds=0;resume=ramp;
    repeatOn=label().loop;
    holdOnArrival=!repeatOn&&id!=='stand';
    playing=id!=='stand';
    // A selected still pose lands on its key frame. Play continues the
    // return to standing, and enabling loop plays the complete cycle.
    if(reduced.matches&&holdOnArrival){
      seconds=label().hold;
      playing=holdOnArrival=false;
    }
    update();show(reduced.matches?null:0);
  }
  function seek(value){
    seconds=Math.min(label().seconds,Math.max(0,value));
    exit=null;fade=1;playing=holdOnArrival=false;last=0;
    update();show(null);
  }
  play.onclick=()=>{
    if(key==='stand')return choose('breath');
    if(seconds>=label().seconds)seconds=0;
    playing=!playing;last=performance.now();
    historyDt=0;
    if(playing)resume=0;
    update();show();
  };
  scrub.oninput=()=>seek(scrub.valueAsNumber);
  hold.onclick=()=>seek(label().hold);
  repeat.onchange=()=>{
    repeatOn=repeat.checked;
    holdOnArrival=false;
    if(repeatOn&&!playing){playing=true;resume=0;last=performance.now()}
    update();draw();
  };
  for(const b of rates)b.onclick=()=>{
    rate=Number(b.dataset.rate);
    for(const other of rates)other.setAttribute('aria-pressed',String(b===other));
  };
  const fabric=$('#clothLive'),toggle=$('#fingerToggle'),editor=$('#fingerEditor');
  const side=$('#fingerSide'),digit=$('#fingerDigit'),clear=$('#clearFingers');
  const sliders=[...editor.querySelectorAll('input')];
  const edited=new Set();
  const channel=()=>side.value+'_'+digit.value;
  function syncJoints(){
    const values=rig.finger(channel());
    sliders.forEach((slider,i)=>{
      slider.value=values[i];
      slider.nextElementSibling.value=values[i]+'°';
    });
    clear.disabled=!edited.size;
  }
  side.onchange=digit.onchange=syncJoints;
  for(const slider of sliders)slider.oninput=()=>{
    const key=channel(),values=sliders.map(el=>el.valueAsNumber);
    if(values.some(Boolean))edited.add(key);
    else edited.delete(key);
    rig.setFinger(key,values);
    syncJoints();draw();
  };
  clear.onclick=()=>{
    edited.clear();rig.setFinger(null);syncJoints();draw();
  };
  toggle.onclick=()=>{
    editor.hidden=!editor.hidden;
    toggle.setAttribute('aria-expanded',String(!editor.hidden));
    if(!editor.hidden)editor.scrollIntoView({block:'nearest'});
  };
  fabric.onchange=()=>{rig.setPhysics(fabric.checked);draw()};
  $('#poseReset').onclick=()=>choose('stand');
  document.addEventListener('visibilitychange',()=>{last=0;if(active())draw()});
  update();
  return {
    update,step,
    // The hosiery editor works in the rest coordinate system. Preserve
    // every cut and the paused playback time through a round trip.
    setEditing(active){
      if(editing===active)return;
      editing=active;last=historyDt=0;
      if(editing){
        rig.apply('stand',0,1,null,null,true);
      }else show(null);
      update();
    },
    read:()=>({key,seconds,playing:playing&&!editing,rate,repeatOn,editing,fade})
  };
}
