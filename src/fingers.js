import {Vector3,Quaternion,MathUtils} from 'three';

export const digits=['thumb','index','middle','ring','little'];
const suffixes=['','_mid','_tip'];

// Additive relative to each animated joint. Untouched fingers get exactly
// the sampled pose. Save the underlying animation for cuts and cross-fades.
export function createFingers(bones){
  const joints=new Map(),channels=new Map();
  for(const side of ['L','R']){
    const sign=side==='L'?1:-1;
    for(const digit of digits){
      const name=side+'_'+digit;
      const axis=digit==='thumb'?new Vector3(.86,0,-.5*sign).normalize():new Vector3(0,0,-sign);
      const chain=suffixes.map(suffix=>{
        const bone=bones[name+suffix];
        const node={bone,axis,base:new Quaternion(),angle:0};
        channels.set(bone,node);
        return node;
      });
      joints.set(name,{chain,side});
    }
  }
  const q=new Quaternion(),pos=new Vector3(),hips=new Vector3();
  function apply(enabled){
    hips.setFromMatrixPosition(bones.pelvis.matrixWorld);
    for(const {chain,side} of joints.values()){
      for(const joint of chain)joint.base.copy(joint.bone.quaternion);
      if(!enabled||!chain.some(j=>j.angle))continue;
      // Reduce inward flexion as the wrist approaches the waist. An angular
      // budget shared along a finger limits cumulative fingertip travel.
      pos.setFromMatrixPosition(bones[side+'_hand'].matrixWorld).sub(hips);
      const room=MathUtils.smoothstep(Math.hypot(pos.x,pos.z),.176,.28);
      const reach=chain.reduce((sum,j,i)=>sum+Math.max(0,j.angle)*[.076,.045,.022][i],0);
      const gain=Math.min(1,(.00035+.031*room)/Math.max(.00001,reach));
      for(const j of chain){
        const a=j.angle>0?j.angle*gain:j.angle;
        j.bone.quaternion.multiply(q.setFromAxisAngle(j.axis,a));
      }
      chain[0].bone.updateMatrixWorld(true);
    }
  }
  function set(name,values){
    if(name==null){
      for(const joint of channels.values())joint.angle=0;
    }else{
      joints.get(name).chain.forEach((joint,i)=>{joint.angle=MathUtils.degToRad(values[i])});
    }
  }
  const get=name=>joints.get(name).chain.map(j=>Math.round(MathUtils.radToDeg(j.angle)));
  return {get,set,apply,base:bone=>channels.get(bone)?.base||bone.quaternion,
          changed:()=>Array.from(channels.values()).some(j=>j.angle)};
}
