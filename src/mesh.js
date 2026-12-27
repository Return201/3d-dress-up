import * as T from 'three';
import {knitTile} from './weaves.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {fitRun} from './runs.js';
import {makeTrims} from './edges.js';
import {getYarn,cutSize} from './textiles.js';
import {finishSkin,stockingShader} from './shaders.js';
import spec from '../assets/model.json';
import {makeCourses} from './bridges.js';
import {makePatch} from './drape.js';
import glb from '../assets/form.glb';
import knit from '../assets/knit.glb';
import dress from '../assets/dress.glb';
import footwear from '../assets/footwear.glb';
import {wardrobe} from './wardrobe.js';
import {bindCharacter,bindFabric} from './rig.js';

const {columns:U,rows:H0,length:L,zones}=spec;
const sub=3,H=H0*sub;
const step=L/H;
const wrap=i=>(i%U+U)%U;
const roundDelta=i=>wrap(i+U/2)-U/2;
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const zoneAt=s=>zones.reduce((best,pos,i)=>Math.abs(pos-s)<Math.abs(zones[best]-s)?i:best,0);
export const zoneNames=spec.labels;
export const playable=s=>s>spec.play[0]&&s<spec.play[1];
export const sOf=hit=>hit.uv.y*L;
const rvec=()=>new T.Vector3();
const count=(H+1)*U*2;
const mix=(a,b,t)=>a+(b-a)*t;
const read3=(a,i)=>rvec().fromArray(a,3*i);
const centre=(i,j)=>(j*U+wrap(i))*2;
const lip=(i,j,side)=>side>0?centre(i,j):centre(i-1,j)+1;

// Keep high-resolution cloth and face maps on desktop. Limit the GPU cost of
// the remaining scan textures on touch screens before the first GPU upload.
async function prepareMaps(root){
  if(!window.createImageBitmap||!matchMedia('(pointer:coarse) and (max-width: 1024px)').matches)return;
  const maps=new Set();
  const face=root.getObjectByName('SM_Face')?.material.map;
  root.traverse(o=>{if(o.material?.map)maps.add(o.material.map)});
  for(const map of maps){
    const src=map.image;
    if(src.width<=1024)continue;
    // The two eyelid islands extend the face atlas horizontally. Preserve
    // the ratio and give this map the higher mobile limit.
    const size=Math.min(src.width,map===face||src.width>=4096?1536:1024);
    if(size===src.width)continue;
    const height=Math.max(1,Math.round(src.height*size/src.width));
    try{
      const smaller=await createImageBitmap(src,{resizeWidth:size,resizeHeight:height,
        resizeQuality:'high',colorSpaceConversion:'none',premultiplyAlpha:'none'});
      map.image=smaller;map.needsUpdate=true;
      src.close?.();
    }catch{
      // A browser without bitmap resizing can still use the original image.
    }
  }
}
export async function createAsset(scene){
  // Decode once before exposing any outfit buttons. A click never starts
  // an asynchronous model request that could finish out of order.
  const [file,second,third,shoes]=await Promise.all([glb,knit,dress,footwear].map(async data=>{
    const doc=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
    await prepareMaps(doc.scene);
    return doc;
  }));
  const rig=await bindCharacter(scene,[file.scene,second.scene,third.scene]);
  const legs=spec.legs.map((specimen,id)=>makeLeg(scene,file,specimen,id));
  scene.add(file.scene);
  const figure=file.scene;
  const closet=wardrobe(figure,second.scene,third.scene,legs,shoes.scene,rig);
  legs.forEach((leg,i)=>bindFabric(leg.layer,rig.legs[i]));
  const cuts=[];
  const active=side=>legs[side||0];
  function update(){cuts.splice(0,cuts.length,...legs.flatMap(l=>l.cuts))}
  function restore(snapshot){
    legs.forEach((l,i)=>l.restore(snapshot.filter(c=>c.side===i)));
    update();
  }
  return {
    figure,legs,cuts,closet,rig,
    focus:(u,s,side=1)=>active(side).focus(u,s),
    pose:(grip,frame,dir,amp,rebuild)=>legs.forEach((l,i)=>l.pose(grip?.side===i?grip:null,frame,dir,amp,rebuild)),
    refresh:()=>{for(const l of legs)l.refresh();update()},
    clear:()=>restore([]),restore,
    newCut:(u,s,kind,side)=>{
      const c=active(side).newCut(u,s,kind);
      update();return c;
    }
  };
}
function makeLeg(scene,file,specimen,side){
  const C=Array.from({length:H+1},(_,j)=>mix(specimen.circumference[Math.floor(j/sub)],specimen.circumference[Math.ceil(j/sub)],j%sub/sub));
  const body=file.scene.getObjectByName('SM_Leg_'+side),source=file.scene.getObjectByName('SM_Stocking_'+side);
  if(!body||!source)throw Error('未找到互动腿部网格 '+side);
  source.removeFromParent();
  finishSkin(body.material);
  scene.add(body);
  // GLTF may split UV seams and materials. Reindex using the non-overlapping
  // cylinder UV, then keep independent left/right columns for each possible cut.
  const base=new Float32Array(U*(H+1)*3);
  const filled=new Uint8Array(U*(H0+1));
  const peaks=new Float32Array(6);
  const liftMaps=new Float32Array(U*(H0+1)*6);
  source.traverse(o=>{
    if(!o.isMesh) return;
    const {attributes:{position,uv},morphAttributes}=o.geometry;
    for(let id=0;id<position.count;id++){
      const i=wrap(Math.round(uv.getX(id)*U)), j=Math.round(uv.getY(id)*H0);
      const idx=j*U+i;
      if(filled[idx])continue;
      rvec().fromBufferAttribute(position,id).toArray(base,(j*sub*U+i)*3);
      filled[idx]=1;
      for(let z=0;z<6;z++){
        const delta=rvec().fromBufferAttribute(morphAttributes.position[z],id);
        peaks[z]=Math.max(peaks[z],delta.length());
        liftMaps[z*U*(H0+1)+idx]=delta.length();
      }
    }
    o.geometry.dispose(); o.material.dispose();
  });
  if(filled.includes(0)||peaks.some(peak=>peak<.05))throw Error('模型的 UV 或形态键不完整');
  // Resolve the narrow roll and transitions to ladder runs at 1.62 mm
  // intervals. The six original Blender lift maps retain native resolution.
  for(let j=0;j<H;j++)if(j%sub){
    const b=j*U*3,a=b-j%sub*U*3;
    for(let n=0;n<U*3;n++)base[b+n]=mix(base[a+n],base[a+n+sub*U*3],j%sub/sub);
  }
  const geo=new T.BufferGeometry();
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3),
    tangent=new Float32Array(count*4),uv=new Float32Array(count*2),selvedge=new Float32Array(count);
  const get=(i,j)=>read3(base,clamp(j,0,H)*U+wrap(i));
  const indices=[];
  function fitRow(j,i,initial){
    const a=centre(i,j),c=a+U*2;
    if(initial&&j<H) indices.push(a,c,a+1,a+1,c,c+1);
    for(let b=0;b<2;b++){
      const id=a+b,col=i+b;
      get(col,j).toArray(positions,id*3);
      const x=get(col+1,j).sub(get(col-1,j)).normalize();
      const y=get(col,j+1).sub(get(col,j-1));
      const n=y.cross(x).normalize();
      n.toArray(normals,id*3);
      tangent.set([x.x,x.y,x.z,1],id*4);
      uv.set([col/U,j/H],id*2);
    }
  }
  for(let j=0;j<=H;j++)for(let i=0;i<U;i++)fitRow(j,i,true);
  const rest=positions.slice(),nrest=normals.slice();
  const attr=(key,ar,n)=>geo.setAttribute(key,new T.BufferAttribute(ar,n));
  attr('position',positions.slice(),3);attr('normal',normals.slice(),3);attr('uv',uv,2);
  attr('selvedge',selvedge,1);attr('weft',tangent.slice(),4);attr('lift',new Float32Array(count),1);geo.setIndex(indices);
  for(const a of ['position','normal','selvedge','weft','lift'])geo.attributes[a].setUsage(T.DynamicDrawUsage);
  geo.computeBoundingSphere();geo.boundingSphere.radius+=.2;
  const courses=makeCourses(U,H,step,C,spec.play);
  const original=geo.index.array.slice();
  geo.index.setUsage(T.DynamicDrawUsage);
  const ankle=115*sub,cuff=119*sub;
  const originalAnkle=base.slice(ankle*U*3,(cuff+2)*U*3);
  let trimmed=false,footInsert=false,resting=false;
  function rebuildIndex(){
    if(!trimmed&&!courses.breaks.length&&!footInsert)return;
    const idx=geo.index.array;
    // The fitted sock continues below course 119 on a different last.
    // Crop the existing index, including any live damage, for both passes.
    const stop=footInsert?cuff*U*6:original.length;
    let start=0,used=0;
    // Remove failed cells from both drawing and ray picking. The shadow
    // pre-pass uses this exact same index and draw range.
    for(let cell=0;cell<stop/6;cell++)if(courses.gone[cell]){
      const end=cell*6;
      if(end>start){idx.set(original.subarray(start,end),used);used+=end-start}
      start=end+6;
    }
    idx.set(original.subarray(start,stop),used);
    geo.setDrawRange(0,used+stop-start);
    geo.index.needsUpdate=true;
    trimmed=footInsert||courses.breaks.length>0;
  }
  function setFootInsert(enabled,cover){
    if(footInsert===enabled&&resting===!!cover)return;
    footInsert=enabled;
    if(resting===!!cover)return rebuildIndex();
    // Same four-course fit as the Blender ankle key. Update the actual
    // interactive grid, including ray picking, without discarding tears.
    resting=!!cover;
    base.set(originalAnkle,ankle*U*3);
    if(cover){
      const {position,uv}=cover.geometry.attributes;
      const target=rvec();
      for(let k=0;k<uv.count;k++){
        if(Math.abs(uv.getY(k)*H-cuff)>.001)continue;
        const i=wrap(Math.round(uv.getX(k)*U));
        const start=get(i,ankle);
        target.fromBufferAttribute(position,k);
        for(let j=ankle+1;j<=cuff+1;j++){
          tmp.lerpVectors(start,target,(j-ankle)/(cuff-ankle)).toArray(base,(j*U+i)*3);
        }
      }
    }
    for(let j=ankle;j<=cuff;j++)for(let i=0;i<U;i++)fitRow(j,i,false);
    const from=ankle*U*6,to=(cuff+1)*U*6;
    rest.set(positions.subarray(from,to),from);
    nrest.set(normals.subarray(from,to),from);
    refresh();
    patch.clear(true);
  }
  const split=new Uint8Array(count);
  const patch=makePatch(geo,positions,normals,tangent,C,liftMaps,peaks,split,courses);
  const mat=stockingShader(L,spec.play);
  // Hide the cloth, its depth pass and all attached threads atomically
  // during a skin comparison without disturbing the body or the outfit.
  const layer=new T.Group();
  layer.name='Hosiery_'+side;
  scene.add(layer);
  const fabric=new T.Mesh(geo,mat);
  fabric.name='Stocking_'+side;fabric.userData.leg=side;fabric.renderOrder=2;layer.add(fabric);
  // While a patch folds back, record only the nearest sheet in the depth
  // buffer before blending its colour. No colour pass for the hidden fold.
  const depth=new T.Mesh(geo,new T.MeshBasicMaterial({
    colorWrite:false,transparent:true,depthWrite:true,side:T.DoubleSide,forceSinglePass:true
  }));
  depth.name='Cloth depth '+side;depth.renderOrder=1.5;depth.visible=false;layer.add(depth);
  const trim=makeTrims(layer,side,mat.uniforms);
  let yarn=getYarn(20);
  const focus=(u,s)=>{
    const j=clamp(Math.round(s/step),0,H),i=wrap(Math.round(u*U)),id=centre(i,j);
    return {u,s,pos:read3(geo.attributes.position.array,id),normal:read3(geo.attributes.normal.array,id),zone:zoneAt(s),side};
  };
  function locate(c,style){
    const link=c.joins?.at(-1),j=link?.at??c.j;
    const pos=read3(positions,lip(c.i,j,-1)).lerp(read3(positions,lip(link?.to??c.i,j,1)),.5);
    const size=cutSize(c,style,C[c.j]);
    return {pos,span:(size.half+size.run)*.02};
  }
  const cuts=[];
  function newCut(u,s,kind){
    const i=wrap(Math.round(u*U)),j=clamp(Math.round(s/step),Math.ceil((spec.play[0]+1)/step),Math.floor((spec.play[1]-1)/step));
    // A grip on a lip grows that opening. A grip on intact neighbouring
    // material must remain available even if both profiles would overlap.
    const previous=cuts.filter(c=>{
      const size=cutSize(c,yarn,C[c.j]);
      const dy=Math.abs(c.j-j)*step,cols=Math.abs(roundDelta(c.i-i));
      return cols<=1&&dy<size.half+size.run+.31;
    }).sort((a,b)=>Math.abs(a.j-j)-Math.abs(b.j-j))[0];
    if(previous)return previous;
    if(cuts.length>=14) return null;
    const cut={i,j,kind,scale:0,side,seed:(i*131+j*47+side*37)%101};
    cuts.push(cut);
    return cut;
  }
  const sample=(i,j,out)=>{
    const ii=Math.floor(i),t=i-ii;
    const a=3*(j*U+wrap(ii)),b=3*(j*U+wrap(ii+1));
    return out.set(mix(base[a],base[b],t),mix(base[a+1],base[b+1],t),mix(base[a+2],base[b+2],t));
  };
  const {remap:shifted,curl}=courses;
  const height=new Float32Array(count),touched=new Uint8Array(count);
  const list=[];
  const tmp=rvec(),np=rvec(),bent=rvec();
  // A strictly increasing circumference can still form a reversed triangle
  // on a very steep, raised fold. Project its signed area onto the local
  // tangent plane, keeping the two copies of an intact seam coincident.
  function guardFolds(low,high){
    const grad=[rvec(),rvec(),rvec()],p=rvec(),q=rvec(),n=rvec();
    const twin=id=>{
      const offset=id%(2*U);
      if(id&1)return offset===2*U-1?id+1-2*U:id+1;
      return offset===0?id-1+2*U:id-1;
    };
    let minRow,maxRow;
    function guard(a,b,c){
      const i=a*3,j=b*3,k=c*3;
      const x=positions[j]-positions[i],y=positions[j+1]-positions[i+1],z=positions[j+2]-positions[i+2];
      const u=positions[k]-positions[i],v=positions[k+1]-positions[i+1],w=positions[k+2]-positions[i+2];
      const area=(y*w-z*v)*normals[i]+(z*u-x*w)*normals[i+1]+(x*v-y*u)*normals[i+2];
      if(area>1e-8)return;
      n.fromArray(normals,i);p.set(x,y,z);q.set(u,v,w);
      grad[0].subVectors(p,q).cross(n);grad[1].crossVectors(q,n);grad[2].crossVectors(n,p);
      const ids=[a,b,c],weights=ids.map(id=>split[id&1?twin(id):id] ? .36 : 1);
      const sum=grad.reduce((s,g,h)=>s+g.lengthSq()*weights[h],0);
      if(sum<1e-14)return;
      const scale=(5e-8-area)/sum;
      for(let h=0;h<3;h++){
        const id=ids[h],copy=twin(id);
        p.fromArray(positions,id*3).addScaledVector(grad[h],scale*weights[h]);
        p.toArray(positions,id*3);
        if(!touched[id]){list.push(id);touched[id]=1}
        if(!split[id&1?copy:id]){
          p.toArray(positions,copy*3);
          if(!touched[copy]){list.push(copy);touched[copy]=1}
        }
      }
      const row=Math.floor(a/(U*2));
      minRow=Math.min(minRow,row);maxRow=Math.max(maxRow,row);
    }
    for(let pass=0;pass<64;pass++){
      minRow=H;maxRow=0;
      for(let a=low*2*U;a<high*2*U;a+=2){
        if(courses.gone[a>>1])continue;
        const b=a+2*U;
        guard(a,b,a+1);guard(a+1,b,b+1);
      }
      if(minRow>maxRow)break;
      low=Math.max(0,minRow-1);high=Math.min(H,maxRow+2);
    }
  }
  let profiles=[];
  function refresh(defer=false){
    const previous=list.length;
    split.fill(0);
    for(const id of list){
      selvedge[id]=height[id]=touched[id]=0;
      for(let k=id*3;k<id*3+3;k++){positions[k]=rest[k];normals[k]=nrest[k]}
    }
    list.length=0;
    profiles=courses.layout(cuts,yarn);
    rebuildIndex();
    for(const {c,rows} of profiles){
      for(const r of rows){
        const {j,y,w,fold}=r;
        if(w<1e-6)continue;
        split[centre(c.i,j)]=1;
        const unit=C[j]/U;
        const n=Math.min(Math.ceil(8.2/unit),U/2-1);
        for(let off=-n;off<=n;off++){
          const distance=Math.abs(off)*unit;
          const crease=Math.exp(-distance/(.66+.69*yarn.velvet));
          const roll=Math.exp(-distance/(.17+.24*yarn.velvet))*Math.min(1,w*8)*(1-.985*r.ladder);
          const pattern=.5+.5*Math.cos(y*7.2+distance*3.6+1.24*Math.sin(y*3.3+distance*1.6)+c.seed);
          for(let side=-1;side<=1;side+=2){
            const a=lip(c.i+off,j,side);
            if(!touched[a]){list.push(a);touched[a]=1}
            selvedge[a]=Math.max(selvedge[a],roll+crease*.36*fold);
            height[a]=Math.max(height[a],.005*r.r*roll+.00146*fold*crease*pattern);
          }
        }
      }
    }
    // Creases meet on very narrow strips. Ease their heights together
    // before the two rolls would pinch a deep valley into a single cell.
    for(const {ids,width,n} of courses.bands){
      const weight=clamp((1.5-width)/.96,0,1);
      const a=height[ids[0]],b=height[ids[n]];
      for(let k=1;k<n;k++){
        const id=ids[k],t=k/n;
        height[id]=mix(height[id],mix(a,b,t),weight);
        const twin=id%(2*U)?id-1:id-1+2*U;
        height[twin]=height[id];
      }
    }
    // Normalising compressed intervals can move vertices beyond the
    // local roll, especially when a thick knit has reached its limit.
    if(profiles.length)for(let a=0;a<count;a++)if(!touched[a]&&(Math.abs(shifted[a])>1e-6||curl[a])){
      list.push(a);touched[a]=1;
    }
    for(const a of list){
      const j=Math.floor(a/(2*U)),i=(a>>1)%U+(a&1);
      const f=i+shifted[a],idx=Math.floor(f),k=f-idx;
      const na=centre(idx,j)*3,nb=centre(idx+1,j)*3;
      np.set(mix(nrest[na],nrest[nb],k),mix(nrest[na+1],nrest[nb+1],k),mix(nrest[na+2],nrest[nb+2],k)).normalize();
      np.toArray(normals,a*3);
      sample(f,j,tmp);
      if(curl[a]){
        const y=j+curl[a],k=Math.floor(y);
        const fk=i+shifted[a+(k-j)*2*U],fn=i+shifted[a+(k+1-j)*2*U];
        sample(fk,k,tmp).lerp(sample(fn,k+1,bent),y-k);
        height[a]+=.0008*Math.abs(curl[a]);selvedge[a]+=.37*Math.abs(curl[a]);
      }
      tmp.addScaledVector(np,height[a]).toArray(positions,a*3);
    }
    if(profiles.length>1){
      const low=Math.min(...profiles.map(p=>p.rows[0].j));
      const high=Math.max(...profiles.map(p=>p.rows.at(-1).j));
      guardFolds(low,high);
    }
    if(previous||list.length)geo.attributes.selvedge.needsUpdate=true;
    patch.clear(!!(previous||list.length));
    depth.visible=false;
    if(!defer)updateTrim();
  }
  let movingTrim=false;
  function updateTrim(force=true){
    const wasMoving=movingTrim;
    movingTrim=false;
    const {position,normal,lift}=geo.attributes;
    // The seated frame lives as long as this tear profile. Reuse the same
    // points while dragging, and leave distant geometry on the GPU.
    function readLip(id,rim){
      if(!rim)rim={p:rvec(),n:rvec(),seat:read3(positions,id),up:read3(normals,id),lift:height[id]};
      rim.p.fromBufferAttribute(position,id);
      rim.n.fromBufferAttribute(normal,id);
      rim.travel=lift.getX(id);
      if(rim.travel>0)movingTrim=true;
      return rim;
    }
    for(const {c,rows} of profiles)for(const r of rows){
      const a=lip(c.i,r.j,-1),b=lip(c.i,r.j,1);
      r.a=readLip(a,r.a);r.b=readLip(b,r.b);
      if(yarn.run&&!r.arc)fitRun(r,c.i+shifted[a],c.i+shifted[b],sample);
    }
    for(const cap of courses.caps){
      cap.points=cap.ids.map((id,k)=>readLip(id,cap.points?.[k]));
    }
    if(!force&&!movingTrim&&!wasMoving)return;
    trim.begin(yarn);
    for(const {c,rows} of profiles)trim.build(rows,c,yarn,step);
    for(const cap of courses.caps)trim.cap(cap,yarn);
    trim.finish(movingTrim);
    trim.runs.geometry.boundingSphere=geo.boundingSphere;
  }
  function setStyle(material,dye){
    const rebuild=yarn.d!==material.d||yarn.weave!==material.weave;
    yarn=material;
    const u=mat.uniforms;
    u.tint.value.set(...dye.rgb);
    u.motif.value=knitTile(yarn.weave??0);
    const params={weave:yarn.weave??0,density:yarn.depth,gloss:yarn.sheen,limb:yarn.limb,velvet:yarn.velvet,
      lighten:yarn.lighten,knitPower:yarn.knit,skin:+(dye.kind===1),pale:+(dye.kind===2),denier:yarn.d};
    for(const [key,value] of Object.entries(params))u[key].value=value;
    if(rebuild&&cuts.length)refresh();
  }
  function clear(){cuts.length=0;refresh()}
  function restore(snapshot){cuts.splice(0,cuts.length,...snapshot.map(c=>({...c})));refresh()}
  function pose(grip,frame,dir,amp=1,rebuild=false){
    const {pick,range}=mat.uniforms;
    if(grip&&rebuild)refresh(true);
    if(!grip||frame<=0||amp<=0){
      pick.value.w=-1;depth.visible=false;
      if(patch.clear()||(grip&&rebuild))updateTrim();
      return;
    }
    pick.value.set(grip.u,grip.s,grip.zone,frame);
    patch.pull(grip,frame,dir,amp,yarn,profiles,range.value);
    depth.visible=true;
    if(profiles.length||rebuild)updateTrim(rebuild);
  }
  return {layer,fabric,body,setFootInsert,bridges:courses.bands,bridgeAt:courses.at,join:b=>courses.join(b,yarn),strings:trim.strings,trim,setStyle,focus,locate,cuts,newCut,refresh,clear,restore,pose,mat,peaks};
}
