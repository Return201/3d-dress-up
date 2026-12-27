import * as T from 'three';
import {addRuns,between,segments,runDepth,runVertex,runFragment} from './runs.js';
import {noise} from './textiles.js';

const vec=()=>new T.Vector3();
const mix=(a,b,t)=>a+(b-a)*t;
const pi=Math.PI;

// Dynamic, reusable batches per leg. The roll and its contact shadow lie
// on the reconstructed curved surface. Fine yarns use camera-facing ribbons
// with sub-pixel coverage instead of WebGL's fixed one-pixel line rasterizer.
class Batch {
  constructor(scene,name,material,order,run=false){
    this.stride=run?12:8;
    this.mesh=new T.Mesh(new T.BufferGeometry(),material);
    this.mesh.name=name;
    this.mesh.frustumCulled=false;
    this.mesh.renderOrder=order;
    scene.add(this.mesh);
    this.begin();
    this.allocate(4096);
  }
  allocate(capacity){
    const g=new T.BufferGeometry();
    const previous=this.mesh.geometry;
    const next=new Float32Array(capacity*this.stride);
    const indices=new Uint32Array(capacity*6);
    if(this.data){next.set(this.data);indices.set(this.triangles)}
    this.data=next;
    this.triangles=indices;
    this.buffer=new T.InterleavedBuffer(next,this.stride).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',new T.InterleavedBufferAttribute(this.buffer,3,0));
    g.setAttribute('normal',new T.InterleavedBufferAttribute(this.buffer,3,3));
    g.setAttribute('detail',new T.InterleavedBufferAttribute(this.buffer,2,6));
    if(this.stride===12){
      g.setAttribute('runInfo',new T.InterleavedBufferAttribute(this.buffer,4,8));
      g.setAttribute('uv',g.attributes.detail);
    }
    g.setIndex(new T.BufferAttribute(indices,1).setUsage(T.DynamicDrawUsage));
    this.mesh.geometry=g;previous.dispose();
    this.limit=capacity;
  }
  begin(){this.size=this.used=0}
  vertex(p,n,x,y){
    if(this.size===this.limit)this.allocate(2*this.limit);
    let k=this.size*this.stride;
    const a=this.data;
    a[k++]=p.x;a[k++]=p.y;a[k++]=p.z;
    a[k++]=n.x;a[k++]=n.y;a[k++]=n.z;
    a[k++]=x;a[k]=y;
    return this.size++;
  }
  quad(a,b,c,d){
    const t=this.triangles;
    t[this.used++]=a;t[this.used++]=b;t[this.used++]=c;
    t[this.used++]=c;t[this.used++]=b;t[this.used++]=d;
  }
  finish(){
    const g=this.mesh.geometry;
    g.setDrawRange(0,this.used);
    this.mesh.visible=this.used>0;
    if(!this.used)return;
    this.buffer.clearUpdateRanges();this.buffer.addUpdateRange(0,this.size*this.stride);this.buffer.needsUpdate=true;
    g.index.clearUpdateRanges();g.index.addUpdateRange(0,this.used);g.index.needsUpdate=true;
  }
}

const common=`
  varying vec2 info;
  varying vec3 shading;
  attribute vec2 detail;
`;
const regular=common+`
  void main(){
    shading=normalMatrix*normal;
    info=detail;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const strand=common+`
  uniform float frameHeight;
  void main(){
    vec2 dir=(modelViewMatrix*vec4(normal,0.)).xy;
    vec2 unit=vec2(-dir.y,dir.x)/max(.000001,length(dir));
    float pxPerMetre=projectionMatrix[1][1]*frameHeight*.5;
    float r=abs(detail.x)*pxPerMetre;
    float signSide=sign(detail.x);
    float hw=max(.68,r+.34);
    vec4 mv=modelViewMatrix*vec4(position,1.);
    mv.xy+=unit*(hw*signSide/pxPerMetre);
    info=vec2(signSide,detail.y*min(1.,pow(1.72*r,.63)));
    shading=vec3(mv.z,0.,1.);
    gl_Position=projectionMatrix*mv;
  }`;
const colors=`
  uniform vec3 tint;
  uniform float pale, skin, coverage, gloss;
  varying vec3 shading;
  varying vec2 info;
`;
const rolled=colors+`
  void main(){
    vec3 n=normalize(shading);
    float v=clamp(dot(n,normalize(vec3(-.64,.68,1.)))*.52+.5,0.,1.);
    float glint=pow(max(0.,dot(n,normalize(vec3(-.42,.29,1.)))),16.);
    float twist=.026*sin(info.x*55.+2.*sin(info.x*24.))+.018*cos(info.x*27.);
    float light=mix(.41+.47*v,.56+.43*v,pale);
    vec3 c=tint*(light+twist)+vec3(glint*(.105+.07*gloss)+.018*v);
    c*=1.-.08*skin;
    gl_FragColor=vec4(c,coverage*min(1.,info.y));
  }`;
const thread=colors+`
  void main(){
    float band=abs(info.x);
    float brightness=.77+.24*pale+.08*skin;
    vec3 c=tint*brightness+(.12+.065*gloss)*vec3(1.,.988,.96)*exp(-8.*pow(abs(info.x+.26),2.));
    // A bundle of neighbouring filaments has a soft, wider footprint.
    float alpha=info.y<0.?-info.y*exp(-3.8*band*band):info.y*(1.-smoothstep(.42,1.,band));
    gl_FragColor=vec4(c,alpha);
  }`;
const shadow=`
  varying vec2 info;
  void main(){
    gl_FragColor=vec4(.145,.075,.058,info.y*pow(max(0.,1.-info.x),1.6));
  }`;
const shader=(uniforms,vs,fs,depthWrite=false)=>new T.ShaderMaterial({
  uniforms,transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite,depthTest:true,
  vertexShader:vs,fragmentShader:fs
});

export function makeTrims(scene,side,uniforms){
  const u={...uniforms,mouthDepth:{value:0},coverage:{value:1},frameHeight:{value:1000}};
  const rolls=new Batch(scene,'Rolled edges '+side,shader(u,regular,rolled,true),3);
  const contact=new Batch(scene,'Hem shadows '+side,shader(u,regular,shadow),1);
  const runs=new Batch(scene,'Dropped stitches '+side,shader(u,runVertex,runFragment),2.5,true);
  const yarn=new Batch(scene,'Loose yarn '+side,shader(u,strand,thread),4);
  const mask=new T.Mesh(runs.mesh.geometry,shader(u,runVertex,runDepth,true));
  mask.name='Run depth '+side;
  mask.renderOrder=1.5;mask.frustumCulled=false;mask.visible=false;
  mask.material.colorWrite=false;
  scene.add(mask);
  const ranges=[];
  runs.mesh.userData.leg=side;
  // Map the visible run back to the original split column, keeping the
  // transparent opening and all missing rows out of pointer selection.
  function pickRun(hit){
    const {face,uv}=hit,attrib=runs.mesh.geometry.attributes.runInfo;
    const edge=Math.abs(uv.x*2-1);
    const limit=1.046-u.mouthDepth.value*Math.pow(edge,1.30);
    if(Math.min(attrib.getX(face.a),attrib.getX(face.b),attrib.getX(face.c))<limit)return null;
    const span=ranges.find(s=>face.a<s.end);
    return span?{i:span.i,x:uv.x,s:uv.y}:null;
  }
  const size=new T.Vector2();
  yarn.mesh.onBeforeRender=r=>{u.frameHeight.value=r.getDrawingBufferSize(size).y};
  const sections=10;
  const temp=vec(),normal=vec(),point=vec(),slide=vec();
  const vector=vec(),along=vec(),across=vec();
  const counters={};
  function begin(material){
    ranges.length=0;
    rolls.begin();contact.begin();runs.begin();yarn.begin();
    u.mouthDepth.value=.48-.22*T.MathUtils.smoothstep(material.d,4,40);
    const {d}=material;
    u.coverage.value=.22+.23*T.MathUtils.smoothstep(d,0,5)+.38*T.MathUtils.smoothstep(d,5,10)+.168*T.MathUtils.smoothstep(d,10,20);
    Object.assign(counters,{rungs:0,ends:0,rows:0});
  }
  function finish(moving){
    rolls.finish();contact.finish();runs.finish();yarn.finish();
    mask.geometry=runs.mesh.geometry;
    mask.visible=moving&&runs.mesh.visible;
  }
  function fibre(points,width,opacity,taper=false){
    for(let i=0;i<points.length;i++){
      const p=points[i],q=i/(points.length-1);
      vector.subVectors(points[Math.min(i+1,points.length-1)],points[Math.max(i-1,0)]).normalize();
      const w=.001*width*(taper?1-.79*q:1);
      const idx=yarn.vertex(p,vector,-w,opacity);
      yarn.vertex(p,vector,w,opacity);
      if(i)yarn.quad(idx-2,idx-1,idx,idx+1);
    }
  }
  function ring(p,n,rad,sign,phase,connect,opacity=1){
    // An elliptical cross-section rolls back onto the remaining cloth.
    for(let j=0;j<sections;j++){
      const angle=2*pi*j/sections,cs=Math.cos(angle),sn=Math.sin(angle);
      normal.copy(n).multiplyScalar(sn).addScaledVector(across,cs*.82).normalize();
      point.copy(p).addScaledVector(across,(cs+sign*.16)*rad).addScaledVector(n,(.74*sn+.15)*rad);
      const idx=rolls.vertex(point,normal,phase+.014*cs,opacity*Math.min(1,rad/.00012));
      if(connect){
        const l=j===sections-1?idx-j:idx+1;
        rolls.quad(idx-sections,l-sections,idx,l);
      }
    }
  }
  // The two free ends of a broken strip are real transverse boundaries.
  // Use the same live vertices, rolled tube and contact falloff as the lips.
  function cap({points,dir,seed},m){
    const end=points.length-1;
    for(let k=0;k<=end;k++){
      const {p,n,seat,up,lift,travel}=points[k];
      const next=points[Math.min(end,k+1)].p,prev=points[Math.max(0,k-1)].p;
      along.subVectors(next,prev).normalize();
      across.crossVectors(n,along).normalize();
      const rand=noise(k*47+seed),rad=m.radius*.001*(.74+.26*rand);
      ring(p,n,rad,-dir,seed/50+.12*k,k>0);
      const opacity=(.03+.23*T.MathUtils.smoothstep(m.d,0,5))*Math.exp(-Math.pow(travel/(.0014+rad),2));
      slide.subVectors(p,seat);slide.addScaledVector(up,-slide.dot(up)).clampLength(0,.003);
      for(let h=0;h<3;h++){
        temp.copy(seat).add(slide).addScaledVector(up,-lift-.00021)
          .addScaledVector(across,dir*h*.5*(.0013+rad*2));
        const idx=contact.vertex(temp,n,h*.5,opacity);
        if(k&&h)contact.quad(idx-4,idx-3,idx-1,idx);
      }
      if(!k||k===end||rand>.28+.67*m.fray)continue;
      const strand=[];
      for(let i=0;i<=5;i++){
        const q=i/5;
        strand.push(p.clone().addScaledVector(n,rad*.6+.00038*Math.sin(pi*q))
          .addScaledVector(across,dir*(rad+.0019*rand)*q)
          .addScaledVector(along,(rand-.5)*.0013*q*q));
      }
      fibre(strand,m.fibre,.72,true);counters.ends++;
    }
  }
  // Each row carries two actual open boundary vertices from the split mesh.
  function build(rows,c,m,step){
    if(rows.length<3)return;
    counters.rows+=rows.length;
    const seed=c.seed;
    // A dense knit turns back around the two ends of the opening. The
    // centreline has a horizontal tangent there, shared by both edge tubes.
    // Densely sample the curved cap, where adjacent courses are far apart.
    const paths=Object.create(null);
    for(const key of ['a','b']){
      const path=paths[key]=[];
      const last=rows.length-1;
      const dense=m.d>=60&&last>6;
      for(let i=0;i<=last;i++){
        const row=rows[i],current=row[key];
        const atTip=i===0||i===last;
        const startCap=dense&&i===0&&rows[1].w>.18;
        const endCap=dense&&i===last-1&&row.w>.18;
        const radius=atTip&&dense?rows[i===0?1:last-1].r*.89:row.r;
        path.push({...row,[key]:current,r:radius});
        if(!startCap&&!endCap)continue;
        const next=rows[i+1],to=next[key];
        const fromTip=startCap?current:to,fromEdge=startCap?to:current;
        const width=fromTip.p.distanceTo(fromEdge.p);
        const tangent=vec().subVectors(fromEdge.p,fromTip.p);
        tangent.addScaledVector(fromTip.n,-tangent.dot(fromTip.n));
        tangent.y=0;
        const curved=tangent.normalize().multiplyScalar(width*.50).add(fromTip.p);
        for(let n=1;n<=4;n++){
          const t=n/5;
          const p=current.p.clone().lerp(curved,t).lerp(curved.clone().lerp(to.p,t),t);
          const nn=current.n.clone().lerp(to.n,t).normalize();
          const rad=startCap?next.r:row.r;
          p.addScaledVector(nn,.002*rad*Math.sin(t*pi));
          path.push({...row,[key]:{p,n:nn,lift:mix(current.lift,to.lift,t)},r:rad*(.89+.11*(startCap?t:1-t)),y:mix(row.y,next.y,t),inset:true});
        }
      }
    }
    for(const key of ['a','b']){
      const sign=key==='a'?-1:1;
      const path=paths[key],hidden=key==='a'?'hideA':'hideB';
      for(let k=0;k<path.length;k++){
        const r=path[k],rim=r[key],p=rim.p,n=rim.n;
        if(r[hidden])continue;
        const connected=k>0&&!path[k-1][hidden];
        const prev=connected?path[k-1][key].p:p;
        const next=k+1<path.length&&!path[k+1][hidden]?path[k+1][key].p:p;
        along.subVectors(next,prev).normalize();
        if(m.d>=60&&(k===0||k===path.length-1)){
          along.subVectors(path[1].a.p,path[1].b.p);
          if(k!==0)along.subVectors(path[k-1].b.p,path[k-1].a.p);
          along.y=0;along.multiplyScalar(key==='a'?1:-1).normalize();
        }
        across.crossVectors(n,along).normalize();
        const rad=Math.max(.000004,r.r*.01);
        ring(p,n,rad,sign,r.y+seed/50,connected,1-.96*r.ladder);
        if(r.inset)continue;
        const other=r[key==='a'?'b':'a'];
        // Slide the contact point in the tangent plane while the fabric
        // is near the form. Bound the projection as the shadow fades so
        // a lifted section cannot draw a long triangle across the gap.
        const separation=rim.seat.distanceTo(other.seat);
        slide.subVectors(rim.p,rim.seat);
        slide.addScaledVector(rim.up,-slide.dot(rim.up)).clampLength(0,.003);
        const contactWeight=Math.exp(-Math.pow(rim.travel/(.0014+rad),2));
        const reach=Math.min(.499,(rad*2.75+.0013)/Math.max(.00001,separation));
        const strength=contactWeight*(.16+.32*Math.min(1,m.radius))*(1-r.ladder*.93)*(sign===-1?1:.77)*
          Math.min(1,r.w*9)*(.17+.83*T.MathUtils.smoothstep(m.d,0,5));
        for(let j=0;j<=2;j++){
          const q=j*.5;
          temp.copy(rim.seat).lerp(other.seat,reach*q).add(slide).addScaledVector(rim.up,-rim.lift-.00021);
          // Match the convex surface below each lip even on wide openings.
          temp.addScaledVector(rim.up,.5*reach*q*(1-reach*q)*separation*rim.up.distanceTo(other.up));
          const idx=contact.vertex(temp,n,q,strength);
          if(connected&&j)contact.quad(idx-4,idx-3,idx-1,idx);
        }
        // Short cut ends curl toward the gap. Thick knit leaves a denser fray.
        const rand=noise(r.j+seed*107+sign*29);
        if(r.w>.035 && r.ladder<.88 && rand<.11+.71*m.fray){
          const count=m.d>=80&&rand<.52?3:(m.d>=40&&rand<.4?2:1);
          for(let z=0;z<count;z++){
            const a=noise(r.j*7+z*4+sign*31+seed),b=noise(r.j*97+z+seed);
            const span=Math.min(r.w*.008,(.00053+.00228*a)*(.48+.47*m.velvet)+rad*.68);
            const curl=(b-.5)*(.00181+.0019*m.velvet),points=[];
            for(let i=0;i<6;i++){
              const q=i/5;
              const pt=p.clone().addScaledVector(across,-sign*(rad*.32+span*(q+.14*Math.sin(pi*q*1.4))));
              pt.addScaledVector(along,(z/count-.28)*step*.01+curl*(q*q+.37*Math.sin(q*4.2)));
              pt.addScaledVector(n,rad*.90+.00052*Math.sin(q*pi)-.00017*q);
              points.push(pt);
            }
            fibre(points,m.fibre*(.73+.74*a),.58+.32*b,true);
            counters.ends++;
          }
        }
      }
    }
    if(!m.run)return;
    addRuns(runs,rows,seed,step);
    ranges.push({i:c.i,end:runs.size});
    const opacity=.12+.10*T.MathUtils.smoothstep(m.d,0,5)+.09*T.MathUtils.smoothstep(m.d,5,10)
      +.11*T.MathUtils.smoothstep(m.d,10,20)+.17*T.MathUtils.smoothstep(m.d,20,40);
    // A few intact courses still span the full gap. Interpolate the same
    // curved rows as the dropped stitches, including while pulled off-axis.
    function cross(r,s,q,bundle){
      const rn=noise(r.j*11+seed);
      const strain=mix(r.tension,s.tension,q);
      const sag=(rn-.5)*.00076/strain,skew=(noise(r.j*71+seed)-.5)*.00056/strain;
      const points=[];
      for(let j=0;j<=segments;j++){
        const x=j/segments,pt=between(r,j,vec()).lerp(between(s,j,temp),q);
        pt.y+=Math.sin(pi*x)*(sag+(x-.5)*skew);
        points.push(pt);
      }
      const thickness=m.fibre*(1.05+.43*rn)/Math.sqrt(strain);
      if(bundle)fibre(points,thickness*7.3,-opacity*(.31+.14*rn));
      fibre(points,thickness,opacity*(bundle?.28:.083+.15*rn));
      counters.rungs++;
    }
    // The last two surviving bundles are attached at fixed fractions of
    // the aperture, so they travel continuously while the cut grows.
    for(let i=1;i<rows.length;i++){
      const a=rows[i-1],b=rows[i];
      if(!a.tension||!b.tension||Math.max(a.w,b.w)<.018)continue;
      const dir=a.y<0?-1:1;
      for(const t of [.5+.09*noise(seed+dir),.76+.068*noise(seed+dir*4)]){
        if((a.t<t)!==(b.t<t))cross(a,b,(t-a.t)/(b.t-a.t),true);
      }
    }
    const spacing=m.pitch*(c.kind===2?1.45:1.87)/step;
    for(let k=.32;k<rows.length-1;k+=spacing){
      const i=Math.floor(k),q=k-i;
      const r=rows[i],s=rows[i+1];
      if(!r.tension||!s.tension||r.w<.018||mix(r.t,s.t,q)<.98)continue;
      cross(r,s,q,false);
    }
  }
  return {begin,build,cap,finish,pickRun,counters,strings:yarn.mesh,runs:runs.mesh,rolls:rolls.mesh,shadow:contact.mesh};
}
