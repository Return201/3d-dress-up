import {Vector3,Matrix3} from 'three';

// The captured rest drape already balances gravity. Solve deviations from
// that equilibrium, in metres, at a fixed rate independent of the renderer.
const step=1/120;
const vector=()=>new Vector3();
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const up=new Vector3(0,1,0);

export function createDrape({columns,rows,nodes}){
  const shell=rows*columns;
  const particles=nodes.map(([key,parent,x,y,z],i)=>({
    key,parent,rest:new Vector3(x,y,z),sleeve:i>=shell,
    max:i<shell?[0,.006,.015,.024,.032][Math.floor(i/columns)]:.005,
    goal:vector(),last:vector(),target:vector(),position:vector(),old:vector(),
    inverse:new Matrix3(),gravity:vector(),delta:vector()
  }));
  const links=[];
  function link(i,j,stiffness){
    const a=particles[i],b=particles[j];
    const rest=a.rest.distanceTo(b.rest);
    links.push({a,b,rest,stiffness:stiffness/(b.key?2:1)});
  }
  for(let r=1;r<rows;r++){
    for(let j=0;j<columns;j++){
      const i=r*columns+j,adj=(j+1)%columns-j,prev=(j+columns-1)%columns-j;
      link(i,i-columns,.34);                       // warp
      link(i,i+adj,.29);                         // weft
      link(i,i-columns+adj,.028);                // shear
      link(i,i-columns+prev,.028);
      if(r>1)link(i,i-2*columns,.035);           // bending
      link(i,r*columns+(j+2)%columns,.042);
    }
  }
  // Body capsules follow the animated thigh and palm. Use the original
  // clearance when a wide pleat lies inside the proxy's safety margin.
  const colliders=[];
  for(const side of ['L_','R_']){
    for(const [a,b,r0,r1] of [['thigh','shin',.084,.049],['hand','middle_tip',.033,.027]]){
      colliders.push({from:side+a,to:side+b,r0,r1,start:vector(),axis:vector(),inv:0});
    }
  }
  const gap=vector(),origin=vector(),diff=vector(),velocity=vector(),next=vector();
  let ready=false,remainder=0;
  function collide(p,c){
    const t=clamp(diff.subVectors(p.position,c.start).dot(c.axis)*c.inv,0,1);
    const radius=c.r0+(c.r1-c.r0)*t;
    origin.copy(c.start).addScaledVector(c.axis,t);
    const d=gap.subVectors(p.position,origin).lengthSq();
    if(d>=radius*radius||d<1e-14)return;
    const clearance=Math.min(radius,p.target.distanceTo(origin));
    if(d<clearance*clearance)p.position.copy(origin).addScaledVector(gap,clearance/Math.sqrt(d));
  }
  function solve(t,softness){
    for(const p of particles){
      p.target.lerpVectors(p.last,p.goal,t);
      if(!p.key){p.position.copy(p.target);continue}
      const k=p.sleeve?246:68/softness;
      const drag=p.sleeve?14:6.8/softness;
      // Verlet integration, with air resistance in the stationary frame.
      velocity.subVectors(p.position,p.old).multiplyScalar(1-drag*step);
      p.old.copy(p.position);
      p.position.add(velocity).addScaledVector(diff.subVectors(p.target,p.old),k*step*step)
        .addScaledVector(p.gravity,step*step);
    }
    for(let pass=0;pass<2;pass++){
      for(const {a,b,rest,stiffness} of links){
        diff.subVectors(a.position,b.position);
        const length=diff.length();
        if(length<1e-8)continue;
        diff.multiplyScalar(stiffness*(rest/length-1));
        a.position.add(diff);
        if(b.key)b.position.sub(diff);
      }
      for(const p of particles){
        if(!p.key)continue;
        if(!p.sleeve)for(const c of colliders)collide(p,c);
        diff.subVectors(p.position,p.target).clampLength(0,p.max);
        p.position.addVectors(p.target,diff);
      }
    }
  }
  // Source matrices and output vectors are borrowed. Never allocate
  // attributes, replace geometry or compile a new shader while playing.
  function advance(bones,dt,softness=1){
    for(const p of particles){
      const matrix=bones[p.parent].matrixWorld;
      p.goal.copy(p.rest).applyMatrix4(matrix);
      p.inverse.setFromMatrix4(matrix).transpose();
      p.gravity.setFromMatrixColumn(matrix,1).sub(up).multiplyScalar(p.sleeve?1.25:9.81);
    }
    if(!ready||dt==null){
      remainder=0;ready=true;
      for(const p of particles){
        p.last.copy(p.goal);
        p.position.copy(p.goal);
        if(p.key&&dt==null){
          // Seek: restore the saved cloth sample without integrating a time jump.
          p.position.setFromMatrixPosition(bones[p.key].matrixWorld);
        }
        p.old.copy(p.position);
      }
      dt=0;
    }
    for(const c of colliders){
      c.start.setFromMatrixPosition(bones[c.from].matrixWorld);
      c.axis.setFromMatrixPosition(bones[c.to].matrixWorld).sub(c.start);
      c.inv=1/Math.max(1e-10,c.axis.lengthSq());
    }
    // Interpolate anchors at each substep, including across variable refresh.
    // Extrapolate only the fraction of a step left for presentation.
    if(dt>0){
      let elapsed=step-remainder;
      while(elapsed<=dt+1e-10){
        solve(Math.min(elapsed/dt,1),softness);
        elapsed+=step;
      }
      remainder=Math.max(0,dt+step-elapsed);
    }
    for(const p of particles){
      p.last.copy(p.goal);
      if(!p.key)continue;
      next.subVectors(p.position,p.old).multiplyScalar(remainder/step).add(p.position);
      p.delta.subVectors(next,p.goal).clampLength(0,p.max).applyMatrix3(p.inverse);
    }
    return particles;
  }
  function clear(){
    if(ready)for(const p of particles)p.delta.set(0,0,0);
    ready=false;remainder=0;
  }
  return {advance,clear,particles};
}
