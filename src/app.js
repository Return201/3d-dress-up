import * as T from 'three';
import {createAsset, zoneNames, sOf, playable, clamp} from './mesh.js';
import {materialUI} from './material-ui.js';
import {getYarn,dyes,recoil,bridgeLimit} from './textiles.js';
import {openingCount} from './bridges.js';
import {liftFrame,releaseStart,releaseDuration,fallFrames} from './drape.js';
import {closetUI} from './closet-ui.js';
import {buildStudio} from './room.js';
import {motionPlayer} from './motion.js';
import spec from '../assets/model.json';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const v=(...a)=>new T.Vector3(...a), ease=x=>x*x*(3-2*x);
const stage=$('#stage'),canvas=$('#scene'),hint=$('#callout'),cursor=$('#cursor');
const names=['纵裂','破洞','抽丝'];
function buttons(attr,active){
  for(const node of $$('[data-'+attr+']'))node.setAttribute('aria-pressed',node.dataset[attr]===String(active));
}
const loading=$('#loading'),page=$('main');
function fatal(error){
 console.error(error);
 page.inert=true;
 loading.className='failed';
 loading.hidden=false;
 $('#loading span').textContent='无法载入三维视图。请用开启硬件加速的新版 Chrome 或 Edge 打开。';
}
async function revealStudio(){
 // The first render is underneath the overlay. Keep the drawer out of the
 // focus order and block accidental taps until the overlay has gone.
 loading.classList.add('ready');
 if(!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&loading.animate){
   const fade=loading.animate([{opacity:1},{opacity:0}],{
     duration:380,easing:'cubic-bezier(.46,0,.24,1)',fill:'forwards'
   });
   await fade.finished.catch(()=>{});
   fade.cancel();
 }
 loading.hidden=true;
 page.inert=false;
}
async function main(){
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
 renderer.setClearColor(0,0);renderer.debug.checkShaderErrors=true;
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,9);
 const feet=[v(-.097,.002,.063),v(.097,.002,.063)];
 const [asset,studio]=await Promise.all([createAsset(scene),buildStudio(renderer,scene)]);
 // Mount the drawer only after the model loads, before measuring the stage.
 const panelTemplate=$('#panelTemplate');
 panelTemplate.replaceWith(panelTemplate.content);
 const auto=$('#auto');
 const {legs,figure,cuts}=asset;
 let material=getYarn(20),dyeIndex=0,comparing=false;
 const bodies=legs.map(l=>l.body),fabrics=legs.map(l=>l.fabric);
 const ray=new T.Raycaster(),ndc=new T.Vector2(),centre=v(0,spec.height*.5,0);
 const mobile=()=>window.matchMedia('(max-width:1180px) and (orientation:portrait), (max-width:830px), (orientation:landscape) and (max-height:520px)').matches;
 let framing='portrait',wideZoom=1,openWidth=0;
 let W,H,zoom=1,yaw=.065,pitch=.012,roll=0,panX=0,panY=0,unit=1,fitUnit=1;
 const R=v(),Up=v(),Eye=v();
 let dressing=true,section='outfit',spinId=0,inCloseup=false,fullFrame=0;
 let spinStart=0,spinAngle=0,handView=null;
 const handTarget=v();
 let mode='pull',kind=0,showPins=false,initial=true,timer,serial=0,detailView=null;
 let state=null,rebound=null,demo=null,anim=0,paint=false;
 const pointers=new Map(),undo=[];
 const pinLayer=$('#pins');
 const pins=spec.zones.map((s,i)=>{
   const el=document.createElement('div');el.className='spot';
   const tag=document.createElement('span');tag.textContent=zoneNames[i];
   el.append(tag);pinLayer.append(el);
   return el;
 });
 function notice(msg,delay=1700){
   clearTimeout(timer);$('#status').textContent=msg;
   $('#status').classList.toggle('show',!!msg);
   if(msg)timer=setTimeout(()=>$('#status').classList.remove('show'),delay);
 }
 function draw(){
    if(paint)return;
    paint=true;
    requestAnimationFrame(now=>{
      paint=false;
      motion.step(now);
      if(handView)view(false);
      studio.render(camera);
    });
 }
 function project(point){
   const a=point.clone().project(camera);
   return {x:(a.x+1)*W*.5,y:(1-a.y)*H*.5};
 }
 function displayPos(s,extra=0,side=1){
   const u=(yaw+extra)/(2*Math.PI)+.5;
   return project(asset.focus(u,s,side).pos);
 }
 function put(el,x,y){el.style.left=x+'px';el.style.top=y+'px'}
 function markers(){
   hint.hidden=dressing||comparing||!initial||showPins||mode==='orbit'||zoom>1.3||!!demo;
   stage.classList.toggle('closeup',zoom>1.1||Math.abs(panX)>.02||Math.abs(panY)>.02);
   pinLayer.hidden=dressing||comparing||!showPins||!!demo||state?.type==='pull';
   if(hint.hidden&&pinLayer.hidden)return;
   const side=Math.cos(yaw)>0?1:0;
   if(!hint.hidden){
     let a=displayPos(spec.zones[3],.42,side);
     const panel=$('#controls').getBoundingClientRect();
     const flip=a.x>W-(W<500?124:184)||(panel.top<H-2&&panel.width>0&&a.x+156>panel.left);
     if(flip)a=displayPos(spec.zones[3],-.42,1-side);
     if(a.x<20||a.x>W-20||a.y<55||a.y>H-57)hint.hidden=true;
     hint.classList.toggle('flip',flip);
     put(hint,a.x,a.y);
     $('#prompt').textContent=mode==='pull'?'按住向外拖动':'拖动撕开丝袜';
   }
   if(pinLayer.hidden)return;
   pins.forEach((el,i)=>{
     const p=displayPos(spec.zones[i],.26,side);
     el.hidden=spec.zones[i]<=asset.closet.hem||p.x<10||p.x>W-10||p.y<55||p.y>H-56;
     put(el,p.x,p.y);
     const label=el.firstChild;
     label.style.left=p.x>W-95?'auto':'calc(100% + 12px)';
     label.style.right=p.x>W-95?'calc(100% + 12px)':'auto';
   });

 }
 function view(schedule=true){
   Eye.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
   const side=v(Math.cos(yaw),0,-Math.sin(yaw));
   const upright=Eye.clone().cross(side);
   Up.copy(upright).multiplyScalar(Math.cos(roll)).addScaledVector(side,Math.sin(roll));
   R.crossVectors(Up,Eye);
   camera.up.copy(Up);
   if(handView){
     const joint=asset.rig.skeleton.getBoneByName(handView.side+'_middle');
     handTarget.setFromMatrixPosition(joint.matrixWorld).sub(centre);
     const scale=Math.min(9,(openWidth-28)/(.275*fitUnit),(H-86)/(.252*fitUnit));
     zoom=clamp(scale*handView.factor,1.65,13);
     panX=handTarget.dot(R)+(W-openWidth)*.5/(fitUnit*zoom);
     panY=handTarget.dot(Up)+.008;
   }
   unit=fitUnit*zoom;
   const fw=W/unit,fh=H/unit;
   Object.assign(camera,{left:-fw/2,right:fw/2,top:fh/2,bottom:-fh/2});
   // In phone landscape, centre full length inside the uncovered part
   // of the stage. Screen-space dragging remains relative to this origin.
   const room=openWidth-W*.5;
   const posing=!$('#motion').hidden||motion.read().key!=='stand';
   const shift=room<H*.13?(W-openWidth)*.5:posing?Math.max(0,.357*fitUnit+12-room):0;
   const offset=framing==='normal'&&openWidth<W
     ? shift/unit*clamp((1.55-zoom)/.55,0,1) : 0;
   const target=centre.clone().addScaledVector(R,panX+offset).addScaledVector(Up,panY-.008);
   camera.position.copy(target).addScaledVector(Eye,2.2);
   camera.lookAt(target);camera.updateProjectionMatrix();camera.updateMatrixWorld();
   const wide=framing==='studio',portrait=framing==='portrait';
   // Ease the lens in over several wheel steps instead of snapping at 155%.
   const aperture=portrait?1:T.MathUtils.smoothstep(zoom,1.55,1.87)*T.MathUtils.smoothstep(panY,.4,.46);
   studio.frame({W,H,unit,panX:panX+offset,level:centre.y+panY-.008,feet:feet.map(project),
      yaw,pitch,wide,wideZoom,openWidth,shoe:asset.closet.state.shoes[0],aperture:dressing?aperture:0});
   $('#zoom').textContent=Math.round((wide?wideZoom:zoom)*100)+'%';
   $('#portrait').setAttribute('aria-pressed',portrait);
   $('#studio').setAttribute('aria-pressed',wide);
   $('#fit').setAttribute('aria-pressed',!portrait&&!wide&&zoom===1&&panX===0&&panY===0);
   $('#legs').setAttribute('aria-pressed',inCloseup||!dressing&&zoom>1.55);
   $('#detail span').textContent=detailView?'返回原视角':'查看裂口';
   $('#legs span').textContent=dressing?'近景':zoom>1.55?'全身':'腿部近景';
   markers();
   if(schedule!==false)draw();
 }
 function resize(){
    const ratio=clamp(window.devicePixelRatio||1,1.28,2);
    const width=stage.clientWidth,height=stage.clientHeight;
    if(W!==width||H!==height||ratio!==renderer.getPixelRatio()){
      W=width;H=height;
      renderer.setDrawingBufferSize(W,H,ratio);
      studio.resize();
    }
    const margin=mobile()?Math.min(H*.145,54):Math.min(H*.071,66);
    fitUnit=Math.min((H-2*margin)/spec.height,(W-26)/.82);
    // Leave room for the outstretched hands in the centered, full-body
    // view on tall screens where the drawer still sits on the right.
    const panel=$('#controls').getBoundingClientRect();
    const sidePanel=panel.width>0&&panel.left>0&&panel.left<W&&panel.top<H-1;
    openWidth=sidePanel?panel.left:W;
    if(sidePanel&&openWidth-W/2>=H*.13){
      const room=openWidth-W/2;
      fitUnit=Math.min(fitUnit,(room-Math.min(14,room*.12))/.272);
    }else if(sidePanel){
      fitUnit=Math.min(fitUnit,(openWidth-20)/.55);
    }
    if(framing==='portrait')fitPortrait();
    view();
 }
 // Match the shift of the Blender portrait lens, leaving headroom for
 // the hairpin. Respect the drawer on small landscape and tablet screens.
 function fitPortrait(){
   const side=openWidth<W;
   const narrow=side&&openWidth-W/2<.26*H;
   const space=narrow?openWidth/2:openWidth-W/2;
   const headroom=Math.max(H*.078,openWidth<740?Math.min(66,H*.18):0);
   // In an elongated view the wrists can fall outside the portrait
   // crop. Keep space for the shoulders and the upper sleeves.
   const halfWidth=!side&&W/H<.61 ? .195 : narrow&&openWidth/H<.52 ? .211 : .242;
   const scale=Math.min((H-headroom)/.762,Math.max(1,space-(side?15:6))/halfWidth);
   zoom=scale/fitUnit;
   panX=narrow?(W-openWidth)*.5/scale:0;
   panY=spec.height-centre.y+.008-(H*.5-headroom)/scale;
 }
 function portraitView(){
   stopFraming();spin(false);inCloseup=false;detailView=null;
   framing='portrait';yaw=.065;pitch=.012;roll=0;fitPortrait();view();
 }
 function studioView(){
   stopFraming();spin(false);inCloseup=false;detailView=null;
   framing='studio';pitch=.045;panX=panY=roll=0;wideZoom=zoom=1;view();
 }
 function stopFraming(){
   cancelAnimationFrame(fullFrame);fullFrame=0;
   if(handView){
     handView=null;
     $('#handFocus').setAttribute('aria-pressed','false');
     $('#handFocus').textContent='手部特写';
   }
 }
 function restoreHandView(){
   if(!handView)return;
   spin(false);
   ({framing,yaw,pitch,roll,zoom,wideZoom,panX,panY,inCloseup}=handView);
   stopFraming();resize();
 }
 $('#handFocus').onclick=()=>{
   if(handView)return restoreHandView();
   stopFraming();spin(false);
   handView={framing,yaw,pitch,roll,zoom,wideZoom,panX,panY,inCloseup,factor:1,side:$('#fingerSide').value};
   yaw=handView.side==='L' ? 1.14 : -1.14;
   framing='normal';pitch=.09;roll=0;inCloseup=false;
   $('#handFocus').setAttribute('aria-pressed','true');
   $('#handFocus').textContent='返回视角';
   view();
 };
 $('#fingerToggle').addEventListener('click',restoreHandView);
 $('#fingerSide').addEventListener('change',e=>{
   if(!handView||handView.side===e.target.value)return;
   handView.side=e.target.value;
   spin(false);yaw=-yaw;view();
 });
 function frameDress(){
   framing='normal';
   stopFraming();inCloseup=false;detailView=null;
   if(zoom===1&&panX===0&&panY===0&&pitch===.045){view();return}
   const from={zoom,panX,panY,pitch},start=performance.now();
   const instant=matchMedia('(prefers-reduced-motion: reduce)').matches;
   function step(now){
     const t=instant?1:ease(clamp((now-start)/320,0,1));
     zoom=1+(from.zoom-1)*(1-t);
     pitch=.045+(from.pitch-.045)*(1-t);
     panX=from.panX*(1-t);panY=from.panY*(1-t);
     view();
     fullFrame=t<1?requestAnimationFrame(step):0;
   }
   step(start);
 }
 function resetView(){
   framing='normal';
   stopFraming();
   inCloseup=false;detailView=null;yaw=.125;pitch=.045;roll=0;zoom=1;panX=panY=0;view();
 }
 function inspectClothes(showSole=false){
   framing='normal';
   stopFraming();
   const slot=$('#motion').hidden?section:'outfit';
   const [level,scale]=({top:[1.184,2.36],bottom:[.864,2.53],dress:[.968,1.62],shoes:showSole?[.097,4.32]:[.108,4.37],outfit:[1.049,1.68]})[slot];
   detailView=null;inCloseup=true;panY=level-centre.y+.008;
   const footwear=slot==='shoes';
   if(footwear){yaw=showSole?2.35:-.58;pitch=showSole?.10:.27}
   else if(pitch>.2){pitch=.045}
   const panel=$('#controls').getBoundingClientRect();
   const occluded=panel.width>0&&panel.left>0&&panel.left<W&&panel.top<H-4;
   const base=unit/zoom;
   const halfWidth=footwear?.228:.288;
   const maxRight=occluded?panel.left-W*.5-45:W*.5-12;
   const shift=occluded?clamp(halfWidth*scale*base-maxRight,0,Math.min(W*.14,112)):0;
   zoom=Math.min(scale,(maxRight+shift)/(base*halfWidth),(W-30)/(base*halfWidth*2));
   panX=shift/(base*zoom)+(footwear?.019:0);
   view();
 }
 // Use elapsed time even if the portrait pass skips a frame.
 function spinFrame(now){
   yaw=spinAngle+Math.max(0,now-spinStart)*.00047;
   view();
 }
 function spin(active){
   if(spinId){
     cancelAnimationFrame(spinId);spinId=0;
     spinFrame(performance.now());
   }
   $('#spin').setAttribute('aria-pressed',active);
   $('#spin span').textContent=active?'暂停预览':'环绕预览';
   $('#spin use').setAttribute('href',active?'#i-pause':'#i-orbit');
   if(!active)return;
   spinAngle=yaw;spinStart=performance.now();
   function turn(now){
     spinFrame(now);
     spinId=requestAnimationFrame(turn);
   }
   spinId=requestAnimationFrame(turn);
 }
 function inspectLegs(){
   framing='normal';
   inCloseup=false;detailView=null;yaw=.22;pitch=.055;panX=0;panY=spec.focusHeight-centre.y;
   zoom=Math.min(3.25,spec.height/(spec.length*.01+.113));view();
 }
 function leaveDetail(){
   if(!detailView)return;
   ({yaw,pitch,panX,panY,zoom}=detailView);
   detailView=null;view();
 }
 function inspectCut(){
   stopDemo();finishMotion();notice('');
   if(detailView)return leaveDetail();
   if(!cuts.length)return;
   const cut=cuts.reduce((a,b)=>a.order>b.order?a:b);
   if(cut.j*spec.length/(spec.rows*3)<=asset.closet.hem){notice('这处裂口被裙摆遮住了，换回金边褶裙即可查看');return}
   const {pos,span}=legs[cut.side].locate(cut,material);
   detailView={yaw,pitch,panX,panY,zoom};
   showPins=false;$('#pin').setAttribute('aria-pressed','false');
   // Keep the angle the user tore from so a neighbouring leg cannot hide
   // the opening when inspecting the back and the inner faces.
   yaw=cut.yaw;pitch=cut.pitch;
   const displacement=pos.sub(centre);
   const horizontal=v(Math.cos(yaw),0,-Math.sin(yaw));
   const vertical=v(-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),-Math.cos(yaw)*Math.sin(pitch));
   panX=displacement.dot(horizontal);panY=displacement.dot(vertical)+.008;
   zoom=clamp(spec.height/(span+.046),3.6,11.2);view();
 }
 function zoomAt(next,x=W/2,y=H/2){
   if(handView){
     handView.factor*=clamp(next,1.65,13)/zoom;view();return;
   }
   stopFraming();
   inCloseup=false;
   if(framing==='studio'){
     wideZoom=clamp(wideZoom*next/zoom,.78,2.35);view();return;
   }
   framing='normal';
   const z=clamp(next,.76,13);
   panX=clamp(panX+(x-W/2)/unit*(1-zoom/z),-.32,.32);
   panY=clamp(panY+(H/2-y)/unit*(1-zoom/z),-.84,.84);
   zoom=z;
   if(zoom<1.05){panX=panY=0}
   view();
 }
 const rayTest=(x,y)=>{
   // Pin markers project exactly onto shared triangle vertices. Raycasting slightly
   // inside the pixel avoids losing all adjacent faces to floating point rounding.
   ndc.set((x+.031)/W*2-1,1-(y+.019)/H*2);ray.setFromCamera(ndc,camera);
   let hit=ray.intersectObjects(fabrics,false)[0],run=null;
   for(const {trim} of legs){
     if(!trim.runs.visible)continue;
     for(const candidate of ray.intersectObject(trim.runs,false)){
       if(hit&&candidate.distance>=hit.distance)break;
       const pick=trim.pickRun(candidate);
       if(pick){hit=candidate;run=pick;break}
     }
   }
   if(!hit)return null;
   const form=ray.intersectObjects(bodies,false)[0];
   if(form&&form.distance+.00003<hit.distance)return null;
   ray.far=hit.distance-.0002;
   const blocked=ray.intersectObject(figure,true).length>0;
   ray.far=Infinity;
   if(blocked)return {locked:true};
   const s=run?run.s:sOf(hit),u=run?run.i/spec.columns:hit.uv.x;
   if(!playable(s)||s<=asset.closet.hem)return {locked:true};
   const g=asset.focus(u,s,hit.object.userData.leg);g.pos=hit.point;
   if(hit.normal)g.normal.copy(hit.normal).normalize();
   // At a slit the two coincident UVs belong to different fabric panels.
   if(run){
     g.panel=(run.i+spec.columns-(run.x<.5?1:0))%spec.columns;
     g.run=run;
   }else g.panel=(hit.face.a>>1)%spec.columns;
   return g;
 };
 function gauge(progress=0,g){
   const f=Math.round(100*clamp(progress,0,1));
   const label=state?.join?'裂口连通':state?.cut?'裂口扩展':state?.band?'布条拉伸':'拉伸进度';
   $('#region').textContent=g?zoneNames[g.zone]+' · '+label:(cuts.length?'已撕裂 '+openingCount(cuts)+' 处':'拉伸进度');
   $('#fill').style.width=f+'%';
   $('#percent').textContent=f+'%';
   $('#detail').hidden=!!g||!cuts.length||!!demo;
   $('#percent').hidden=!$('#detail').hidden;
 }
 function pushUndo(){
   if(undo.length>=30)undo.shift();
   undo.push(structuredClone(cuts));$('#undo').disabled=false;
 }
 function settle(){
    rebound=null;asset.pose(null);
   gauge();draw();
 }
 function wake(){if(!anim)anim=requestAnimationFrame(tick)}
 function startPull(grip,x,y,tearMode){
   settle();initial=false;
   const band=grip.run?null:legs[grip.side].bridgeAt(grip);
   state={type:'pull',grip,x,y,tearMode,dist:0,dir:v(),cut:null,limited:false,auto:auto.checked,band};
   markers();canvas.style.cursor='grabbing';cursor.style.display='none';
 }
 function rip(state){
   if(state.limited)return;
   const {grip}=state;
   pushUndo();
   const c=asset.newCut(grip.u,grip.s,kind,grip.side);
   if(!c){
     undo.pop();state.limited=true;
     notice('裂口已满，可撤销或复原后继续');return;
   }
   if(!c.scale){
     c.shear=clamp(state.dir.dot(Up),-1,1);
     c.strain=clamp(.52+.32*state.strength+.13*Math.abs(state.dir.dot(R)),0,1);
   }
   c.order=++serial;c.yaw=yaw;c.pitch=pitch;
   state.cut=c;state.origin=c.scale;
   state.opened=performance.now();
   state.atBreak=state.dist;state.pullAtBreak=state.strength;
   state.goal=Math.min(1.72,Math.max(c.scale+.36,.93));
   if(!demo)notice(c.scale>0?'裂口已扩大':names[c.kind]+' · 松开后保留裂口',1150);
   wake();
 }
 function breakBand(a){
   pushUndo();
   a.join=legs[a.grip.side].join(a.band);
   Object.assign(a.band.a,{order:++serial,yaw,pitch});
   a.opened=performance.now();a.pullAtBreak=a.strength;
   gauge(1,a.grip);notice('布条断开，裂口已连通',1150);wake();
 }
 function changePull(dx,dy){
   const a=state;if(!a||a.type!=='pull'||a.join)return;
   const d=Math.hypot(dx,dy);
   a.dist=d;
   const range=dragRange();
   const ratio=clamp(d/range,0,1);
   a.strength=a.tearMode&&!a.band?Math.min(.4,ratio*.65):ratio;
   if(d>.2){
      a.dir.copy(R).multiplyScalar(dx/d).addScaledVector(Up,-dy/d);
      const dot=a.dir.dot(a.grip.normal);
      a.dir.addScaledVector(a.grip.normal,-dot).multiplyScalar(1.03);
      a.dir.addScaledVector(a.grip.normal,clamp(dot*.31,-.15,.31));
   }
   if(!a.cut){
     asset.pose(a.grip,liftFrame(a.strength),a.dir);
     const limit=a.band&&(a.tearMode||a.auto)?bridgeLimit(material,a.band.width,a.tearMode):1;
     gauge(a.strength/limit,a.grip);
     if(a.band){
       if((a.tearMode||a.auto)&&ratio>=limit)breakBand(a);
     }else if(a.tearMode?d>9*material.force:a.auto&&ratio>=.995)rip(a);
   }
   if(a.cut){
     a.goal=clamp(Math.max(a.goal,Math.max(.89,a.origin+.27)+Math.max(0,d-a.atBreak)/range*.83),.1,1.72);
     gauge(a.goal/1.72,a.grip);wake();
   }
   draw();
 }
 function release(immediate=false){
   const a=state;state=null;canvas.style.cursor='grab';cursor.style.display='none';markers();
   if(a?.type!=='pull')return;
   if(a.join){rebound=a;wake()}
   else if(a.cut){
     rebound={cut:a.cut,origin:a.cut.scale,goal:a.goal,start:performance.now(),grip:a.grip,dir:a.dir,strength:a.live??a.pullAtBreak};
     wake();
   }else if(a.strength>.002&&!immediate){
     rebound={grip:a.grip,dir:a.dir,strength:a.strength,start:performance.now()};wake();
   }else{settle()}
 }
 function finishMotion(){
   for(const a of [state,rebound]){
     if(a?.cut)a.cut.scale=a.goal;
     if(a?.join)a.join.progress=1;
   }
   state=null;rebound=null;asset.refresh();settle();markers();canvas.style.cursor='grab';cursor.style.display='none';
 }
 function demoButton(active){
   $('#demo span').textContent=active?'停止演示':'演示拉裂';
   $('#demo use').setAttribute('href',active?'#i-close':'#i-play');
   $('#demo').classList.toggle('active',active);
 }
 function stopDemo(){
   if(!demo)return;
   demo=null;demoButton(false);finishMotion();markers();notice('');
 }
 function dragRange(){return clamp(unit*.154,49,164)*material.force}
 function play(){
   if(demo){stopDemo();return}
   reveal();finishMotion();inspectLegs();initial=false;
   const grip=asset.focus(.597,spec.zones[3],1);
   const p=project(grip.pos);
   demo={start:performance.now(),grip,p,phase:0};demoButton(true);
   startPull(grip,p.x,p.y,false);state.auto=false;
   notice('轻拉后松开，观察回弹',1390);wake();
 }
 function tick(time){
   anim=0;
   if(demo){
     const t=(time-demo.start)*.001;
     const mag=dragRange();
     if(t<1.22){changePull(mag*.57*ease(clamp(t/.94,0,1)),0)}
     else if(demo.phase===0){release();demo.phase=1}
     else if(t>=1.91&&demo.phase===1){
       startPull(demo.grip,demo.p.x,demo.p.y,false);state.auto=true;
       demo.phase=2;notice('继续拉伸，直到裂口出现',1570);
     }else if(demo.phase===2){
       // Always sample the end of the drag, even when a slow frame passed
       // both the breaking point and the release time.
       changePull(mag*1.3*ease(clamp((t-1.91)/1.76,0,1)),-3);
       if(t>=3.92){release();demo.phase=3}
     }else if(t>4.42){
       stopDemo();notice('演示完成 · 可抓住裂口边缘继续撕开');
     }
   }
   const breaking=state?.join?state:rebound?.join?rebound:null;
   if(breaking){
      const a=breaking;
      const t=clamp((time-a.opened)/(210+95*material.velvet),0,1);
      a.join.progress=ease(1-(1-t)**2);
      const live=a.pullAtBreak*(1-ease(clamp(t*1.7,0,1)));
      asset.pose(a.grip,liftFrame(live),a.dir,1,true);draw();
      if(t>=1&&a===rebound)settle();
      if(t<1||demo)wake();
      return;
   }
   if(state?.cut){
      const elapsed=Math.max(0,time-state.opened);
      const done=elapsed>=410;
      const q=done?1:Math.max(0,recoil(material,elapsed*.001));
      state.cut.scale=state.origin+(state.goal-state.origin)*q;
      state.live=Math.max(0,1-q)*state.pullAtBreak;
      asset.pose(state.grip,liftFrame(state.live),state.dir,1,true);draw();
      if(!done)wake();
   }
   if(rebound){
      const a=rebound,t=clamp((time-a.start)/(a.cut?365:440/material.compliance),0,1);
      if(a.cut){
        a.cut.scale=a.origin+(a.goal-a.origin)*(t>=1?1:recoil(material,t*.365));
        asset.pose(a.grip,liftFrame(a.strength*(1-ease(t))),a.dir,1,true);
      }else{
        const f=releaseStart+releaseDuration*t;
        const strength=a.strength*(1-ease(clamp((f-releaseStart)/fallFrames,0,1)));
        asset.pose(a.grip,f,a.dir,a.strength);
        gauge(strength,a.grip);
      }
      draw();
      if(t>=1)settle();
   }
   if(demo||rebound)wake();
 }
 const coords=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
 const pinch=()=>{
    const [a,b]=[...pointers.values()];
    return {d:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)*.5,y:(a.y+b.y)*.5};
 };
 // A fast pull on the canvas must not initiate browser momentum scrolling,
 // which can consume the following tap on the controls in mobile Chromium.
 canvas.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
 canvas.addEventListener('pointerdown',e=>{
   if(e.button>2)return;
   if(!handView||e.shiftKey||e.button===1)stopFraming();
   if(spinId)spin(false);
   stopDemo();e.preventDefault();canvas.setPointerCapture(e.pointerId);
   const {x,y}=coords(e);pointers.set(e.pointerId,{x,y});
   if(pointers.size>=2){
     finishMotion();state={type:'pinch',...pinch()};return;
   }
   finishMotion();
   let pan=e.shiftKey||e.button===1;
   const hit=(!dressing&&!comparing&&!pan&&e.button===0&&mode!=='orbit')?rayTest(x,y):null;
   if(hit&&!hit.locked){startPull(hit,x,y,mode==='tear');return}
   if(hit?.locked)notice('请拖动裙摆和鞋口之间的连裤袜');
   state={type:pan?'pan':'rotate',x,y};canvas.style.cursor='grabbing';
 });
 canvas.addEventListener('pointermove',e=>{
   if(demo)return;
   const {x,y}=coords(e);
   if(!pointers.has(e.pointerId)){
     if(!dressing&&!comparing&&!state&&!rebound&&e.pointerType==='mouse'&&mode!=='orbit'){
       const h=rayTest(x,y);
       const valid=h&&!h.locked;
       cursor.style.display=valid?'grid':'none';
       canvas.style.cursor=valid?'none':'grab';
       if(valid)put(cursor,x,y);
     }
     return;
   }
   pointers.set(e.pointerId,{x,y});
   if(!state)return;
   const a=state;
   if(a.type==='pinch'){
     if(pointers.size<2)return;
     const now=pinch();
     panX-=(now.x-a.x)/unit;panY+=(now.y-a.y)/unit;
     zoomAt(zoom*now.d/Math.max(a.d,1),now.x,now.y);Object.assign(a,now);return;
   }
   const dx=x-a.x,dy=y-a.y;
   if(a.type==='pull'){changePull(dx,dy);return}
   if(a.type==='pan'&&framing!=='studio'){
     framing='normal';
     panX=clamp(panX-dx/unit,-.32,.32);panY=clamp(panY+dy/unit,-.84,.84);
   }else{
     yaw-=dx*.010;pitch=clamp(pitch+dy*.006,-.12,.48);
   }
   a.x=x;a.y=y;view();
 });
 function pointerEnd(e){
   if(!pointers.has(e.pointerId))return;
   pointers.delete(e.pointerId);
   if(state?.type==='pinch')state=null;
   if(!pointers.size)release();
 }
 for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,pointerEnd);
 canvas.onpointerleave=()=>{cursor.style.display='none'};
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.addEventListener('wheel',e=>{
   e.preventDefault();if(state||demo)return;
   const {x,y}=coords(e);zoomAt(zoom*Math.exp(-e.deltaY*.0013),x,y);
 },{passive:false});
 function changeMode(value){
   reveal();stopDemo();finishMotion();mode=value;initial=!cuts.length;buttons('mode',mode);markers();
   $('#helper').textContent=mode==='pull'?(auto.checked?'轻拉松手回弹，拉满后撕裂。':'向外拖动丝袜，松开后自然回弹。'):mode==='tear'?'在丝袜上拖动开裂，再拉边缘扩大裂口。拉断中间布条可连通裂口。':'拖动旋转，双指或滚轮缩放。';
 }
 for(const el of $$('[data-mode]'))el.onclick=()=>changeMode(el.dataset.mode);
 for(const el of $$('[data-kind]'))el.onclick=()=>{
   reveal();stopDemo();kind=Number(el.dataset.kind);buttons('kind',kind);
   if(mode!=='tear')changeMode('tear');
 };
 function applyMaterial(yarn,index){
   if(demo)stopDemo();
   if(state||rebound)finishMotion();
   material=yarn;dyeIndex=index;
   for(const leg of legs)leg.setStyle(material,dyes[index]);
   draw();
 }
 function compareSkin(active){
   stopDemo();finishMotion();
   comparing=active;
   if(!active&&!dressing&&asset.closet.state.shoes[0]===3){
     asset.closet.choose('shoes',0,4);
     updateCloset();
   }
   for(const leg of legs)leg.layer.visible=!active&&asset.closet.state.shoes[0]!==3;
   markers();draw();
 }
 $('#panelToggle').onclick=()=>{
   const panel=$('#controls'),toggle=$('#panelToggle');
   panel.hidden=!panel.hidden;
   (panel.hidden?$('main'):$('.workspace')).append(toggle);
   toggle.querySelector('use').setAttribute('href',panel.hidden?'#i-panel':'#i-close');
   toggle.focus({preventScroll:true});
   toggle.setAttribute('aria-expanded',String(!panel.hidden));
   toggle.title=panel.hidden?'展开面板':'收起面板';
   toggle.setAttribute('aria-label',toggle.title);
   resize();
 };
 auto.onchange=()=>{if(mode==='pull')changeMode(mode)};
 $('#undo').onclick=()=>{
    reveal();stopDemo();finishMotion();
    if(undo.length){asset.restore(undo.pop());leaveDetail();gauge();draw();notice('已撤销上一次撕裂')}
    $('#undo').disabled=undo.length===0;
 };
 $('#reset').onclick=()=>{
    reveal();stopDemo();finishMotion();asset.clear();undo.length=0;$('#undo').disabled=true;leaveDetail();
    initial=true;gauge();markers();draw();notice('丝袜已复原');
 };
 const motion=motionPlayer(asset.rig,draw);
 function setPage(page){
    restoreHandView();stopFraming();spin(false);stopDemo();finishMotion();notice('');
    inCloseup=false;
    const moving=page==='motion';
    dressing=page!=='hosiery';
    motion.setEditing(!dressing);
    $('#portrait').hidden=$('#studio').hidden=!dressing;
    $('#viewtools').classList.toggle('studioTools',dressing);
    $('#fit span').textContent=dressing?'全身':'重置视角';
    if(!dressing&&framing!=='normal')resetView();
    if(dressing)reveal();
    else if(asset.closet.state.shoes[0]===3){
      $('#skinOnly').checked=true;
      compareSkin(true);
    }
    buttons('slot',page==='wardrobe'?section:'');
    $('[data-page=hosiery]').setAttribute('aria-pressed',String(!dressing));
    $('#panelTitle').textContent=moving?'人物动作':dressing?'服装搭配':'材质搭配';
    $('#motion').hidden=!moving;
    $('#motionJump').hidden=!dressing;
    $('#motionJump').setAttribute('aria-pressed',String(moving));
    $('#motionJump span').textContent=moving?'返回换装':'人物动作';
    $('#motionJump use').setAttribute('href',moving?'#i-hanger':'#i-motion');
    if(moving)motion.update();
    $('#materialJump').hidden=dressing;
    $('#wardrobe').hidden=page!=='wardrobe';$('#hosiery').hidden=dressing;
    $('#pin').hidden=$('#demo').hidden=dressing;
    $('#spin').hidden=!dressing;
    $('#'+page).scrollTop=0;
    $('#legs').title=dressing?'切换服装近景与全身视角':'切换腿部与全身视角';
    $('#legs').setAttribute('aria-label',$('#legs').title);
    resize();
 }
 $('[data-page=hosiery]').onclick=()=>setPage('hosiery');
 $('#motionJump').onclick=()=>{
   if(!$('#motion').hidden)return setPage('wardrobe');
   setPage('motion');
   if(framing!=='studio'&&motion.read().key==='stand')frameDress();
 };
 $('#outfitFromMotion').onclick=()=>setPage('wardrobe');
 const updateCloset=closetUI(asset.closet,view,value=>{
   section=value;
   if(!dressing||!$('#motion').hidden)setPage('wardrobe');
   $('#wardrobe').scrollTop=0;
   if(section==='dress'||(framing==='portrait'&&['bottom','shoes'].includes(section)))frameDress();
   else if(inCloseup)inspectClothes();
 });
 $('#soleView').onclick=()=>{spin(false);inspectClothes(true)};
 $('#spin').onclick=()=>spin(!spinId);
 $('#fit').onclick=$('#zoom').onclick=()=>{spin(false);stopDemo();resetView()};
 $('#portrait').onclick=portraitView;
 $('#studio').onclick=studioView;
 $('#legs').onclick=()=>{stopDemo();if(inCloseup||!dressing&&zoom>1.55)resetView();else if(dressing)inspectClothes();else inspectLegs()};
 $('#in').onclick=()=>{stopDemo();zoomAt(zoom*1.25)};
 $('#out').onclick=()=>{stopDemo();zoomAt(zoom/1.25)};
 $('#pin').onclick=()=>{
    reveal();showPins=!showPins;if(showPins&&zoom<1.55)inspectLegs();$('#pin').setAttribute('aria-pressed',String(showPins));markers();
 };
 $('#demo').onclick=play;
 $('#detail').onclick=()=>{reveal();inspectCut()};
 window.addEventListener('keydown',e=>{
   if(e.key==='Escape'){spin(false);stopDemo();finishMotion();leaveDetail()}
   if(!dressing&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$('#undo').click()}
 });
 window.addEventListener('blur',()=>{pointers.clear();if(spinId)spin(false);if(!demo)finishMotion()});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();notice('等待图形设备恢复…',5000)});
 canvas.addEventListener('webglcontextrestored',()=>{notice('');draw()});
 resize();new ResizeObserver(resize).observe(stage);
 const reveal=materialUI(applyMaterial,compareSkin);
 changeMode('pull');setPage('wardrobe');
 studio.render(camera);
 await revealStudio();
 if(location.hash==='#qa'){
   window.qa={asset,studio,motion,project,displayPos,rayTest,view,
     frame:(angle=0,scale=1,height=.85,tilt=.035)=>{framing='normal';yaw=angle;zoom=scale;panY=height-centre.y+.008;panX=0;pitch=tilt;view()},
     read:()=>({motion:motion.read(),framing,wideZoom,openWidth,yaw,pitch,W,H,zoom,mode,kind,dressing,section,outfit:asset.closet.state,denier:material.d,dyeIndex,comparing,weave:material.weave,elasticity:material.elasticity,shine:material.shine,range:dragRange(),edges:legs.map(l=>({...l.trim.counters})),cuts:cuts.map(c=>({...c})),state:state?.type,grip:state?.grip?.s,reb:!!rebound,draws:renderer.info.render.calls,tri:renderer.info.render.triangles})};
 }
}
main().catch(fatal);
