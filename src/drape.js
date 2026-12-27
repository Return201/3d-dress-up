// Live cloth patch in metres. The bake is sampled in material space, in cm.
// The released slit is the rest state for every new pull, never the previous frame.
import * as T from 'three';
import spec from '../assets/model.json';
import bake from '../assets/cloth.json';
import atlas from '../assets/cloth.rgba16f';

const {columns:U,rows,length,zones}=spec;
const {tile:N,span}=bake;
const mid=(N-1)/2, scale=(N-1)/(span*100);
const data=Float32Array.from(new Uint16Array(atlas.buffer,atlas.byteOffset,atlas.byteLength/2),T.DataUtils.fromHalfFloat);
const clamp=(x,hi=1)=>Math.min(hi,Math.max(0,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const mix=(a,b,k)=>a+(b-a)*k;
const arc=x=>x-U*Math.round(x/U);
const stride=2*U;
const before=a=>a%stride?a-1:a+stride-1;

// Inverse of the Blender handle's smoothstep, also used when the grip breaks.
export const liftFrame=force=>force<=0?0:bake.peak*(.5-Math.sin(Math.asin(1-2*clamp(force))/3));
export const releaseStart=bake.peak+1,releaseDuration=bake.frames-1-releaseStart;
export const fallFrames=5; // frames from the pin release to first contact

function motion(zone,f){
  const base=(zone*bake.frames+Math.floor(f))*N*N*4;
  const t=f-Math.floor(f),next=base+N*N*4;
  const weight=smooth(f/(bake.peak-1))*(1-smooth((f-releaseStart)/fallFrames));
  function read(i,x,y){
    const v=sample(data,base+i,x,y,4,N*4);
    return t?mix(v,sample(data,next+i,x,y,4,N*4),t):v;
  }
  return {read,weight};
}

function sample(a,i,dx,dy,step,line){
  return mix(mix(a[i],a[i+step],dx),mix(a[i+line],a[i+line+step],dx),dy);
}

// A pull can reach the other bank of a slit only via its tips. The exposed
// cross yarns in a run are treated separately as elastic links.
function barriers(profiles,grip,step){
  const col=grip.u*U;
  const out=[];
  for(const {c,rows:r} of profiles){
    if(r.length<3)continue;
    let x=arc(c.i-col);
    if(Math.abs(x)<1e-5)x=grip.panel===(c.i+U-1)%U?1e-5:-1e-5;
    const lo=r[0].j*step-grip.s,hi=r[r.length-1].j*step-grip.s;
    // Pulling on the surviving loops engages both banks near the grip.
    // Other openings remain barriers, even when the runs overlap.
    const tied=grip.run?.i===c.i&&lo<0&&hi>0 ? 1-Math.abs(2*grip.run.x-1) : 0;
    if(lo<100*span/2&&hi>-100*span/2)out.push({x,lo,hi,tied});
  }
  return out;
}
function transfer(slits,x,y,unit,bank){
  let weight=1;
  for(const s of slits){
    const across=x-s.x;
    if((s.x>0?1:-1)*(Math.abs(across)<.00002?bank:across)<=0)continue;
    const at=y*s.x/(Math.abs(x)<.00002?s.x:x);
    if(at<=s.lo||at>=s.hi)continue;
    const u=s.x*unit,v=across*unit;
    const path=Math.min(Math.hypot(u,s.lo)+Math.hypot(v,y-s.lo),
                        Math.hypot(u,s.hi)+Math.hypot(v,y-s.hi));
    const reach=s.tied*(1-smooth(Math.abs(y)/3.2));
    weight=Math.min(weight,Math.max(reach,1-smooth((path-Math.hypot(x*unit,y))/3.2)));
  }
  return weight;
}

export function makePatch(geo,flat,up,tangent,C,maps,peaks,split,courses){
  const {bands,gone,breaks}=courses;
  const {position,normal,weft,lift}=geo.attributes;
  const pos=position.array,norm=normal.array,grain=weft.array,z=lift.array;
  const H=pos.length/(3*stride)-1,step=length/H;
  const mobility=new Float32Array(z.length);
  let start=0,end=0;
  // Only changed rows need to be sent back to the GPU. Keep pending
  // updates until Three uploads them, even across two input events.
  function update(first,last){
    if(last<=first)return;
    for(const a of [position,normal,weft,lift]){
      const pending=a.updateRanges[0];
      let lo=first*a.itemSize,hi=last*a.itemSize;
      if(pending){
        lo=Math.min(lo,pending.start);hi=Math.max(hi,pending.start+pending.count);
        a.clearUpdateRanges();
      }
      a.addUpdateRange(lo,hi-lo);
      a.needsUpdate=true;
    }
  }
  function reset(first,last){
    pos.set(flat.subarray(first*3,last*3),first*3);
    norm.set(up.subarray(first*3,last*3),first*3);
    grain.set(tangent.subarray(first*4,last*4),first*4);
    z.fill(0,first,last);
    mobility.fill(0,first,last);
  }
  function clear(full=false){
    const a=full?0:start,b=full?z.length:end;
    start=end=0;
    if(b===a)return false;
    reset(a,b);update(a,b);
    return true;
  }
  // World-space distance limit on a surviving course or wale. Compressed
  // links are free to fold. Only a stretched link can exert tensile force.
  function constrain(a,b,limit,stiff){
    const wa=mobility[a],wb=mobility[b];
    if(wa+wb===0)return;
    a*=3;b*=3;
    const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2];
    const u=flat[b]-flat[a],v=flat[b+1]-flat[a+1],w=flat[b+2]-flat[a+2];
    const d=x*x+y*y+z*z,max=(u*u+v*v+w*w)*limit*limit;
    if(d<=max||d<1e-14)return;
    const k=stiff*(1-Math.sqrt(max/d))/(wa+wb);
    pos[a]+=x*k*wa;pos[a+1]+=y*k*wa;pos[a+2]+=z*k*wa;
    pos[b]-=x*k*wb;pos[b+1]-=y*k*wb;pos[b+2]-=z*k*wb;
  }
  const axis=new T.Vector3(),twist=new T.Vector3(),avg=new T.Vector3(),motionAt=new T.Vector3();
  // The surviving strip is continuous across its width. Let it bend along
  // the leg and twist under an off-centre grip, but keep a positive width.
  function ribbon({ids,width,n}){
    const a=ids[0],b=ids[n];
    if(a<start||a>=end||(!mobility[a]&&!mobility[b]&&!mobility[ids[n>>1]]))return;
    delta(axis,flat,a,b);
    const len=axis.length();
    if(len<1e-7)return;
    delta(twist,pos,a,b).sub(axis);
    axis.multiplyScalar(1/len);
    const stretch=twist.dot(axis);
    twist.addScaledVector(axis,-stretch).clampLength(0,.7*len)
         .addScaledVector(axis,Math.max(-.36*len,Math.min(.62*len,stretch)));
    const amount=1-smooth((width-.8)/.7);
    avg.set(0,0,0);
    let total=0;
    for(const id of ids){
      const i=id*3,w=1+4*(1-mobility[id]);
      motionAt.set(pos[i]-flat[i],pos[i+1]-flat[i+1],pos[i+2]-flat[i+2]);
      avg.addScaledVector(motionAt,w);total+=w;
    }
    avg.multiplyScalar(1/total);
    for(let k=0;k<=n;k++){
      const id=ids[k],i=id*3;if(!mobility[id])continue;
      // Distribute twist by the physical width of each course. A uniform
      // index step could reverse an already compressed cell near a lip.
      const fraction=delta(motionAt,flat,a,id).dot(axis)/len;
      motionAt.fromArray(flat,i).add(avg).addScaledVector(twist,fraction-.5);
      pos[i]=mix(pos[i],motionAt.x,amount);
      pos[i+1]=mix(pos[i+1],motionAt.y,amount);
      pos[i+2]=mix(pos[i+2],motionAt.z,amount);
    }
  }
  function separate(a,b,radius){
    const sum=mobility[a]+mobility[b];
    if(!sum)return;
    delta(axis,pos,a,b);
    const d=axis.lengthSq();
    if(d>=radius*radius||d<1e-14)return;
    const span=Math.min(radius,delta(twist,flat,a,b).length());
    if(d>=span*span)return;
    const change=(span/Math.sqrt(d)-1)/sum;
    for(let k=0;k<3;k++){
      const offset=axis.getComponent(k)*change;
      pos[a*3+k]-=offset*mobility[a];
      pos[b*3+k]+=offset*mobility[b];
    }
  }
  function solve(profiles,yarn){
    const stretch=1.33+1.32*yarn.compliance;
    // Alternating sweeps remove directional bias. A vertex duplicated for
    // a UV seam shares its constraints unless its yarn was actually cut.
    for(let pass=0;pass<5;pass++){
      for(const {c,rows} of profiles){
        for(const row of rows){
          const a=row.j*stride+c.i*2;
          if(a<start||a>=end||!split[a]||row.hideA||row.hideB)continue;
          if(row.ladder>0)constrain(before(a),a,1.35+.72*yarn.compliance,.72*row.ladder);
          if(bands.length)separate(before(a),a,.021*row.r);
        }
      }
      for(let k=start;k<end;k+=2){
        const a=pass%2?end-2-(k-start):k;
        const right=(a+2)%stride?a+2:a+2-stride;
        const cell=a>>1;
        if(!gone[cell]||!gone[cell-U])constrain(a,split[right]?a+1:right,stretch,.84);
        if(a+stride>=end)continue;
        if(!gone[cell])constrain(a,a+stride,stretch,.84);
        if((split[a]||split[a+stride])&&!gone[before(a)>>1]){
          constrain(split[a]?before(a):a,split[a+stride]?before(a)+stride:a+stride,stretch,.84);
        }
      }
      for(const band of bands)ribbon(band);
      // Project the patch outside the fitted leg's local tangent planes.
      for(let a=start;a<end;a++)if(mobility[a]){
        const i=a*3;
        const gap=(pos[i]-flat[i])*up[i]+(pos[i+1]-flat[i+1])*up[i+1]+(pos[i+2]-flat[i+2])*up[i+2];
        if(gap<0){
          pos[i]-=gap*up[i];pos[i+1]-=gap*up[i+1];pos[i+2]-=gap*up[i+2];
        }
      }
    }
    for(let a=start;a<end;a+=2)if(!split[a]){
      const i=3*a,j=3*before(a);
      pos[j]=pos[i];pos[j+1]=pos[i+1];pos[j+2]=pos[i+2];
    }
  }
  const tx=new T.Vector3(),ty=new T.Vector3(),n=new T.Vector3(),edge=new T.Vector3();
  const delta=(v,buf,a,b)=>v.set(buf[3*b]-buf[3*a],buf[3*b+1]-buf[3*a+1],buf[3*b+2]-buf[3*a+2]);
  // Use one-sided derivatives at each free rim. Differences must never
  // look through a hole to the opposite rim.
  function frameAt(a,l,r){
    const lo=gone[(a>>1)-U]?a:a-stride,hi=gone[a>>1]?a:a+stride;
    const area0=delta(ty,flat,lo,hi).cross(delta(tx,flat,l,r)).length();
    delta(ty,pos,lo,hi);delta(tx,pos,l,r);
    const area=n.crossVectors(ty,tx).length();
    if(area<1e-11||area0<1e-11)return;
    const w=smooth((z[a]+.25*(z[lo]+z[hi]+z[l]+z[r]))/.003);
    edge.fromArray(up,a*3).lerp(n.multiplyScalar(1/area),w).normalize().toArray(norm,3*a);
    edge.fromArray(tangent,4*a).lerp(tx.normalize(),w).normalize().toArray(grain,4*a);
    grain[4*a+3]=mix(1,Math.max(.72,Math.min(4.5,area/area0)),w);
  }
  function frames(){
    for(let a=start;a<end;a++){
      const i=3*a,x=pos[i]-flat[i],y=pos[i+1]-flat[i+1],d=pos[i+2]-flat[i+2];
      z[a]=Math.sqrt(x*x+y*y+d*d);
    }
    for(let a=start;a<end;a+=2){
      const l=before(a);
      if(!mobility[a]&&!mobility[l])continue;
      if(split[a]){
        frameAt(l,l-1,l);frameAt(a,a,a+1);
      }else{
        frameAt(a,l-1,a+1);
        for(let k=0;k<3;k++)norm[3*l+k]=norm[3*a+k];
        for(let k=0;k<4;k++)grain[4*l+k]=grain[4*a+k];
      }
    }
  }
  function pull(grip,f,dir,amp,yarn,profiles,range){
    const center=grip.u*U,zone=grip.zone,s=grip.s,axis=grip.normal;
    const first=stride*Math.max(1,Math.floor((s-span*50)/step)-2);
    const last=stride*Math.min(H,Math.ceil((s+span*50)/step)+3);
    const lo=end?Math.min(first,start):first,hi=Math.max(last,end);
    reset(lo,hi);start=first;end=last;
    const slits=barriers(profiles,grip,step);
    // Block direct influence across the transverse rupture as well as
    // across the two original slits.
    const acrossBreak=(x,j)=>{
      for(const r of breaks){
        const at=(r.lo+r.hi)*.5;
        if((j-at)*(s/step-at)>=0)continue;
        const col=center+x*(at-s/step)/(j-s/step);
        if((col-r.start+2*U)%U<=r.count)return true;
      }
      return false;
    };
    f=clamp(f,bake.frames-1);
    const frame=motion(zone,f);
    // The return cache starts at full extension. Blend out the actual held
    // footprint so a light tug cannot expand into a wider fold on release.
    const hold=f>=releaseStart?frame.weight:0;
    const partial=hold?motion(zone,liftFrame(amp*hold)):null;
    // A diagonal gesture should change direction without adding a second
    // full lift. Limit the resultant displacement in units of the baked lift.
    const reach=Math.max(1,edge.copy(axis).add(dir).length());
    const share=grip.run ? .70+.21*Math.abs(2*grip.run.x-1) : 1;
    const gain=share*yarn.compliance*Math.min(bake.lift/peaks[zone]*1.17,1.3/reach);
    const poseStep=U/C[Math.round(zones[zone]/step)];
    for(let j=first/stride;j<last/stride;j++){
      const y=j*step,dy=y-s,sy=dy*scale+mid;
      if(sy<=0||sy>=N-1)continue;
      const unit=C[j]/U;
      const fade=smooth((y-range.x+1)*.5)*smooth((range.y+1-y)*.5);
      if(fade===0)continue;
      const py=clamp((zones[zone]+dy)*rows/length,rows-.0001);
      for(let i=0;i<U;i++){
        const x=arc(i-center),dx=x*unit,sx=dx*scale+mid;
        if(sx<=0||sx>=N-1||(breaks.length&&acrossBreak(x,j)))continue;
        const u=Math.floor(sx),v=Math.floor(sy),fu=sx-u,fv=sy-v;
        const k=(v*N+u)*4;
        const px=clamp(spec.pullColumn+dx*poseStep,U-1.0001);
        const peak=sample(maps,(zone*(rows+1)+Math.floor(py))*U+Math.floor(px),px%1,py%1,1,U);
        let h=amp*mix(frame.read(k+2,fu,fv),peak*frame.weight,.27*frame.weight);
        let du=amp*frame.read(k,fu,fv),dv=amp*frame.read(k+1,fu,fv);
        if(partial){
          h=mix(h,mix(partial.read(k+2,fu,fv),peak*partial.weight,.27*partial.weight),hold);
          du=mix(du,partial.read(k,fu,fv),hold);
          dv=mix(dv,partial.read(k+1,fu,fv),hold);
        }
        const a=j*stride+2*i;
        for(let bank=1;bank>=(split[a]?-1:1);bank-=2){
          const id=bank===1?a:before(a),idx=id*3;
          if(gone[id>>1]&&gone[(id>>1)-U])continue;
          const load=fade*transfer(slits,x,dy,unit,bank);
          const d=h*load;
          mobility[id]=1-.96*smooth(1-Math.hypot(dx,dy)/1.35)*load;
          if(d<=1e-8)continue;
          n.fromArray(up,idx);tx.fromArray(tangent,4*id);
          ty.crossVectors(tx,n).normalize();
          const shear=.33*load*smooth(h/.006);
          edge.copy(axis).lerp(n,.16).add(dir).multiplyScalar(gain*d)
            .addScaledVector(tx,shear*du).addScaledVector(ty,shear*dv);
          edge.addScaledVector(n,Math.max(0,.16*d-edge.dot(n)));
          pos[idx]+=edge.x;pos[idx+1]+=edge.y;pos[idx+2]+=edge.z;
        }
      }
    }
    solve(profiles,yarn);frames();update(lo,hi);
  }
  return {clear,pull};
}
