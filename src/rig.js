import * as T from 'three';
import definition from '../assets/motion.json';
import skin from '../assets/yulan.rig';
import {createDrape} from './garment-physics.js';
import {createFingers} from './fingers.js';

export const clips=definition.clips;
const stride=definition.fps/definition.interval;
const vec=()=>new T.Vector3();
const quat=()=>new T.Quaternion();

// Blender writes consecutive unit quaternions on the same hemisphere.
// Hermite interpolation in that small neighbourhood preserves angular
// velocity through samples. Normalise on the sphere after interpolation.
function curve(values,width,loop){
  const end=values.length-width;
  const tangent=new Float32Array(values.length);
  for(let i=0;i<=end;i+=width){
    const a=i?i-width:loop?end-width:i;
    const b=i<end?i+width:loop?width:i;
    for(let j=0;j<width;j++)tangent[i+j]=(values[b+j]-values[a+j])*.5;
  }
  return {values,tangent,width,end};
}
function interpolate(out,data,frame){
  const {values:v,tangent:m,width:w,end}=data;
  const i=Math.floor(frame),a=Math.min(i*w,end),b=Math.min(a+w,end);
  const t=frame-i,s=t*t*(3-2*t),l=t*(1-t)*(1-t),r=t*t*(t-1);
  for(let j=0;j<w;j++)out[j]=v[a+j]+(v[b+j]-v[a+j])*s+m[a+j]*l+m[b+j]*r;
  return out;
}

// No material swaps on playback. These are the same bind axes and local
// rotation channels as the Blender actions, sampled at 30 fps.
export async function bindCharacter(scene,models){
  const packed=await new Response(new Blob([skin]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  const bones={},list=[],rest=[];
  let atRest=true;
  for(const [id,parent,pivot] of definition.bones){
    const bone=new T.Bone();
    bone.name=id;
    bone.position.fromArray(pivot);
    if(parent)bone.position.sub(rest[list.indexOf(bones[parent])]);
    rest.push(vec().fromArray(pivot));
    (parent?bones[parent]:scene).add(bone);
    list.push(bone);
    bones[id]=bone;
  }
  bones.root.updateMatrixWorld(true);
  const skeleton=new T.Skeleton(list);
  const rigid=['SM_Hair','SM_Detail_17'].map(key=>models[0].getObjectByName(key));
  const lace=models[2].getObjectByName('SM_Dress_00').material;
  for(const model of models){
    for(const part of [...model.children]){
      const record=definition.meshes[part.name];
      if(!record)continue;
      const [offset,n]=record;
      let geo=part.geometry;
      const surface=definition.surfaces[part.name];
      if(surface){
        // Use the matching atlas for the new arm and side-pleat surfaces.
        const [base,count,indices,color]=surface;
        if(part.name==='SM_Dress_08'||part.name==='SM_Dress_11'){
          const hand=part.name==='SM_Dress_08'?'SM_Hand_1':'SM_Hand_0';
          part.material=models[0].getObjectByName(hand).material.clone();
        }
        if(/^SM_Dress_(09|10|14|17)$/.test(part.name))part.material=lace.clone();
        if(/^SM_(Hand_[01]|Dress_(08|11))$/.test(part.name))part.material.vertexColors=!!color;
        geo=new T.BufferGeometry();
        let at=base;
        for(const [key,size] of [['position',3],['normal',3],['uv',2],['color',color?3:0]]){
          if(!size)continue;
          geo.setAttribute(key,new T.BufferAttribute(new Float32Array(packed,at,count*size),size));
          at+=count*size*4;
        }
        geo.setIndex(new T.BufferAttribute(new Uint32Array(packed,at,indices),1));
      }
      if(geo.attributes.position.count!==n)throw Error('请重新生成动作权重 '+part.name);
      geo.setAttribute('skinIndex',new T.BufferAttribute(new Uint8Array(packed,offset,4*n),4));
      geo.setAttribute('skinWeight',new T.BufferAttribute(new Uint8Array(packed,offset+4*n,4*n),4,true));
      const mesh=new T.SkinnedMesh(geo,part.material);
      // All fabric picking happens in the bind pose. Reuse the original
      // ray test then so a pointer move never skins the wardrobe on the CPU.
      const pick=part;
      pick.geometry=geo;
      mesh.raycast=function(ray,hits){
        if(!atRest)return T.SkinnedMesh.prototype.raycast.call(this,ray,hits);
        pick.matrixWorld.copy(this.matrixWorld);
        pick.material=this.material;
        const n=hits.length;
        pick.raycast(ray,hits);
        for(let i=n;i<hits.length;i++)hits[i].object=this;
      };
      mesh.name=part.name;
      mesh.userData=part.userData;
      mesh.bind(skeleton,new T.Matrix4());
      // Conservative bounds for the entire gesture, even when the dress is
      // mounted midway through a pose. Avoid per-frame CPU skinning for culling.
      geo.computeBoundingSphere();
      mesh.boundingSphere=geo.boundingSphere.clone();
      mesh.boundingSphere.radius+=.5;
      model.remove(part);model.add(mesh);
    }
  }

  const index=name=>list.indexOf(bones[name]);
  const skull=index('head'),hips=['R_thigh','L_thigh'].map(index);
  const legs=hips.map(()=>new T.Matrix4());
  const restLocal=list.map(b=>b.position.clone());
  const fingers=createFingers(bones),cloth=createDrape(definition.drape);
  const controls=cloth.particles.filter(p=>p.key).map(p=>({
    particle:p,bone:bones[p.key],bind:restLocal[index(p.key)]
  }));
  let dynamics=true,softness=1;
  const snapshot=()=>list.map(()=>({p:vec(),q:quat()}));
  const old=snapshot();
  let history=snapshot(),previousFrame=snapshot();
  const tracks={};
  for(const [key,clip] of Object.entries(clips)){
    const data={};
    for(const [id,values] of Object.entries(clip.tracks)){
      data[id]=curve(values,id.endsWith('.q')?4:3,clip.loop);
    }
    tracks[key]=['L','knit','dress'].map(fit=>list.map(({name})=>{
      const alt=/^L_(arm|forearm|hand|bend)$/.test(name)?fit+name.slice(1):name;
      return {p:data[name+'.p'],q:data[alt+'.q']};
    }));
  }
  let fit=0,current='stand',elapsed=0,blend=1,outgoing=null;
  function setOutfit(outfit){
    const next=outfit.dress?2:outfit.top[0];
    softness=outfit.dress?(outfit.dress[0]?1.36:1.21):(outfit.bottom[0]?1.11:1);
    if(next===fit)return;
    fit=next;
    if(!atRest){
      apply(current,elapsed,blend,outgoing,0);
      // A fit change is instantaneous and must never be extrapolated as motion.
      remember();
    }
  }
  const offsets=new Float64Array(4),delta=vec(),prior={position:vec(),quaternion:quat()};
  function sample(pose,track,k,frame){
    const {position,quaternion}=pose;
    const data=track?.[k];
    position.copy(restLocal[k]);
    if(data?.p)position.add(delta.fromArray(interpolate(offsets,data.p,frame)));
    if(data?.q)quaternion.fromArray(interpolate(offsets,data.q,frame)).normalize();
    else quaternion.identity();
  }
  function save(dest){
    list.forEach((bone,i)=>{
      dest[i].p.copy(bone.position);
      dest[i].q.copy(fingers.base(bone));
    });
  }
  // Keep two samples of an interrupted blend. Their difference gives its
  // local linear and angular velocities, including the moving elbow handles.
  function remember(){save(history)}
  function capture(){
    [history,previousFrame]=[previousFrame,history];
    save(old);
  }
  function apply(name,time,amount=1,exit=null,dt=null,editing=false){
    current=name;elapsed=time;blend=amount;outgoing=exit;
    const track=tracks[name]?.[fit],previous=exit&&tracks[exit.key]?.[fit];
    const neutral=!track&&amount===1;
    atRest=neutral&&(editing||!fingers.changed());
    const frame=Math.max(0,Math.min(time,clips[name]?.seconds||0))*stride;
    list.forEach((bone,k)=>{
      sample(bone,track,k,frame);
      if(amount<1){
        if(previous){
          sample(prior,previous,k,exit.time*stride);
          prior.position.lerp(old[k].p,1-exit.weight);
          prior.quaternion.slerp(old[k].q,1-exit.weight);
        }else if(exit?.coast){
          prior.position.lerpVectors(old[k].p,previousFrame[k].p,-exit.coast);
          prior.quaternion.slerpQuaternions(old[k].q,previousFrame[k].q,-exit.coast);
        }
        const moving=previous||exit?.coast;
        bone.position.lerp(moving?prior.position:old[k].p,1-amount);
        bone.quaternion.slerp(moving?prior.quaternion:old[k].q,1-amount);
      }
    });
    bones.root.updateMatrixWorld(true);
    fingers.apply(!editing);
    if(neutral||!dynamics)cloth.clear();
    else if(dt!==0)cloth.advance(bones,dt,softness);
    // These are leaf controls. The solver reads only animated anchors, so
    // the saved displacement and the live one are never applied together.
    if(!neutral&&(!dynamics||dt!==null)){
      const gain=!dynamics?0:track?1:1-amount;
      for(const {bone,bind,particle} of controls){
        bone.position.copy(bind).addScaledVector(particle.delta,gain);
        bone.updateMatrixWorld(true);
      }
    }
    for(const obj of rigid){
      obj.matrixAutoUpdate=false;
      obj.matrix.multiplyMatrices(bones.head.matrixWorld,skeleton.boneInverses[skull]);
      obj.matrixWorldNeedsUpdate=true;
    }
    hips.forEach((j,i)=>legs[i].multiplyMatrices(list[j].matrixWorld,skeleton.boneInverses[j]));
  }
  function setPhysics(value){
    dynamics=value;
    apply(current,elapsed,blend,outgoing);
    remember();
  }
  function setFinger(name,values){
    fingers.set(name,values);
    apply(current,elapsed,blend,outgoing,0);
  }
  return {apply,capture,remember,legs,skeleton,setOutfit,setPhysics,setFinger,finger:fingers.get};
}

// The interaction mesh has changing topology. Apply the same thigh binding
// to its knit, broken threads, shadows and stitches without rebuilding a VBO.
// When editing cuts the player returns to bind pose for exact ray picking.
export function bindFabric(layer,thigh){
  const materials=new Set();
  layer.traverse(({material:m})=>{
    if(!m?.isShaderMaterial||materials.has(m))return;
    materials.add(m);
    m.uniforms.thighMotion={value:thigh};
    m.vertexShader='uniform mat4 thighMotion;\n'+m.vertexShader
      .replace(/vec4\(position,1\.\)/g,'(deform*vec4(position,1.))')
      .replace(/vec4\(normal,0\.\)/g,'(deform*vec4(normal,0.))')
      .replace(/normalMatrix\*normal/g,'normalMatrix*(mat3(deform)*normal)')
      .replace(/normalMatrix\*weft.xyz/g,'normalMatrix*(mat3(deform)*weft.xyz)')
      .replace('void main(){',`void main(){
        float influence=smoothstep(.424,.566,position.y);
        mat4 deform=mat4(1.)*(1.-influence)+thighMotion*influence;`);
  });
}
