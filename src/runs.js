import * as T from 'three';

// A remnant of knit bridges the two live edges at each end of a run. The
// material coordinates follow the same course throughout a drag or recoil.
export const segments=12;
const up=new T.Vector3(),surface=new T.Vector3(),chord=new T.Vector3();

// Cache the sagitta along the fitted stocking, even across the UV seam.
// A circular approximation can cut through a flatter or more convex row.
export function fitRun(row,from,to,sample){
  if(row.t<.38||row.hideA||row.hideB)return;
  const {a,b}=row;
  row.rest=a.seat.distanceTo(b.seat);
  row.arc=new Float32Array(segments+1);
  row.peak=new T.Vector3();
  for(let i=1;i<segments;i++){
    const x=i/segments;
    up.lerpVectors(a.up,b.up,x).normalize();
    chord.lerpVectors(a.seat,b.seat,x);
    sample(from+(to-from)*x,row.j,surface);
    const rise=surface.sub(chord).dot(up);
    row.arc[i]=Math.max(0,rise)+Math.min(.00018,.03*row.rest)*Math.sin(Math.PI*x);
  }
}

export function between(row,i,out){
  const {a,b}=row,x=i/segments;
  up.lerpVectors(a.up,b.up,x).normalize();
  out.lerpVectors(a.p,b.p,x).addScaledVector(up,row.arc[i]*row.relax);
  return out.addScaledVector(row.peak,4*x*(1-x));
}

export function addRuns(batch,rows,seed,step){
  const p=new T.Vector3(),n=new T.Vector3();
  let prev=-1;
  for(const row of rows){
    const {a,b}=row;
    if(!row.arc){prev=-1;continue}
    row.tension=Math.max(1,a.p.distanceTo(b.p)/Math.max(.0001,row.rest));
    // Only a lifted row is free to flatten. Endpoints remain on both lips.
    row.relax=1/(1+Math.min(1,60*(a.travel+b.travel))*(row.tension-.68));
    // Both rims now share the load. Let the intervening loops rise a
    // little farther than their anchors, proportional to the shorter pull.
    const rise=Math.min(row.rest*.23,Math.min(a.travel,b.travel)*.24)*(1-row.dist**2);
    row.peak.subVectors(a.p,a.seat).add(b.p).sub(b.seat).normalize().multiplyScalar(rise);
    if(row.t<.48){prev=-1;continue}
    const start=batch.size;
    for(let i=0;i<=segments;i++){
      const x=i/segments;
      between(row,i,p);
      n.lerpVectors(a.n,b.n,x).normalize();
      const idx=batch.vertex(p,n,x,row.j*step);
      const k=idx*batch.stride+8;
      batch.data[k]=row.t;
      batch.data[k+1]=row.dist;
      batch.data[k+2]=seed;
      batch.data[k+3]=row.tension;
      if(i&&prev>=0)batch.quad(prev+i-1,prev+i,idx-1,idx);
    }
    prev=start;
  }
}

export const runVertex=`
  attribute vec2 detail;
  attribute vec4 runInfo;
  varying vec2 st;
  varying vec3 vN;
  varying vec4 vRun;
  void main(){
    st=detail;
    vRun=runInfo;
    vN=normalMatrix*normal;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

// Keep the nearest surface of a folded run where loops survive.
// The open centre must leave the cloth behind it visible.
export const runDepth=`
  uniform float mouthDepth;
  varying vec2 st;
  varying vec4 vRun;
  void main(){
    if(vRun.x<1.028-mouthDepth*pow(abs(2.*st.x-1.),1.30))discard;
    gl_FragColor=vec4(0.);
  }`;

export const runFragment=`
  uniform vec3 tint;
  uniform float density,limb,lighten,gloss,skin,pale,denier,mouthDepth;
  varying vec2 st;
  varying vec3 vN;
  varying vec4 vRun;
  float rand(float a){
    vec3 p=fract(vec3(a)*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  // Integrate a soft thread over the pixel footprint. Preserve its average
  // coverage when individual threads are too small to resolve.
  float yarn(float x,float radius,float px){
    float w=sqrt(radius*radius+.26*px*px);
    float line=exp(-x*x/(w*w))*radius/w;
    return mix(line,1.77245*radius,smoothstep(.39,.97,px));
  }
  void main(){
    float t=vRun.x,endDist=vRun.y,seed=vRun.z,strain=vRun.w;
    float u=st.x,y=st.y,edge=abs(2.*u-1.);
    float thick=smoothstep(4.,40.,denier);
    float count=denier<1.?4.:(denier<8.?7.:(denier>30.?8.:11.));
    float x=u*count;
    // Small, continuous lateral wandering keeps each wale unbroken.
    x+=.027*sin(y*3.54+seed+x*.9)+.012*sin(y*12.7+x*2.7);
    float px=fwidth(x),py=fwidth(y);
    float column=floor(x+.5),id=column+seed*13.;
    float drift=.13*(rand(id)-.5);
    float dx=x-column-drift;
    float ripple=.5+.5*sin(y*21.+id*.46);
    float coreWidth=(.086+.032*thick+.021*ripple)*(.88+.24*rand(id+21.));
    float wall=yarn(dx,coreWidth,px);
    float halo=yarn(dx,.24,px);
    float companion=yarn(dx-.124,.035,px);

    // Each course only spans the gap between two adjacent wales. Change
    // the interval and phase independently per column, leaving missed loops.
    float cell=floor(x),key=cell+seed*17.;
    float pitch=(1.28+1.03*rand(key+8.))*(1.+.52*thick);
    float row=y*pitch+rand(key)*3.;
    float slot=floor(row+.5);
    float r=rand(slot+key*11.);
    float dy=row-slot+.16*(r-.5)+.052*sin(3.14159*fract(x)+key);
    float bridge=yarn(dy,.049+.019*thick,py*pitch)*(.13+.87*smoothstep(.04,.48,r));
    float joint=bridge*halo;
    float micro=yarn(x*3.+.14*sin(y*18.),.095,px*3.);
    float fine=yarn(y*7.62+.05*sin(x*5.),.08,py*7.62);

    // Stagger the broken loops around a curved, recessed mouth. The middle
    // of the opening has no veil, so the underlying surface is unobscured.
    float mouth=1.028-mouthDepth*pow(edge,1.30)+.013*sin(x*4.8+seed);
    float across=abs(2.*column/count-1.);
    float limit=1.021-mouthDepth*pow(across,1.30)+.064*(rand(id+36.)-.5);
    float tip=.024+min(.06,fwidth(t));
    float loose=smoothstep(limit-2.1*tip,limit+.42*tip,t);
    float cluster=exp(-pow(abs(t-limit)*39.,2.));
    float catchLoop=exp(-pow(abs(t-mouth)/(.018+tip*.32),2.));
    float membrane=smoothstep(mouth-.038,mouth+.093,t);
    float weight=.1+.9*smoothstep(0.,10.,denier);
    float silk=(.036+.141*thick)*membrane;
    silk+=loose*(.143*wall+.068*halo+.047*companion+.154*bridge+.09*joint
          +.029*micro+.016*fine+.126*cluster*(.33+wall));
    silk+=catchLoop*(.14+.114*wall+.026*sin(x*14.));
    silk*=weight*(.82+.50*thick+.28*skin)/sqrt(strain);

    // Feather both sides and the far end back into the intact stocking.
    vec3 n=normalize(vN);
    float facing=abs(n.z);
    float zone=max(exp(-pow(abs(y-22.)/4.9,2.)),.93*exp(-pow(abs(y-10.)/7.6,2.)));
    float cover=density*(1.-lighten*zone*facing*facing)+limb*pow(1.-min(1.,facing),1.14)*1.62;
    float opacity=1.-exp(-cover/sqrt(strain));
    opacity+=skin*(1.-opacity)*(.14+.19*min(1.,denier/20.));
    opacity+=pale*(1.-opacity)*.046;
    if(denier<1.)opacity=.079*pow(1.-min(1.,facing),4.);
    float sides=smoothstep(.70,.999,edge)*smoothstep(.56,.87,t);
    float arrest=.083*sin(x*2.+seed)+.047*sin(x*3.1);
    float closing=smoothstep(.47+.65*arrest,.93+.21*arrest,endDist);
    float join=1.-(1.-sides)*(1.-closing);
    float alpha=mix(silk,opacity,join);
    float light=.64+.36*clamp(dot(n,normalize(vec3(-.66,.62,.68)))*.58+.49,0.,1.);
    vec3 H=normalize(vec3(-.41,.29,.91));
    vec3 tx=normalize(vec3(n.z,0.,-n.x));
    float sheen=exp(-31.*pow(abs(dot(H,tx)),2.)-3.3*pow(abs(dot(H,cross(n,tx))),2.))*max(0.,dot(n,H));
    float sideLight=pow(max(0.,dot(n,normalize(vec3(-.87,.12,1.53)))),20.);
    vec3 glint=gloss*vec3(.967,.991,1.04)*(.17*sheen+.062*sideLight)*(1.+.38*skin-.47*pale);
    vec3 nylon=tint*(light+.016*pale)+glint+vec3(.036,.033,.041)*skin;
    vec3 thread=tint*(light+.072*pale-.44*skin)+.42*glint;
    thread+=vec3(.98,.99,1.)*(.043*wall+.02*fine+.12*skin*companion);
    vec3 col=mix(thread,nylon,join);
    gl_FragColor=vec4(clamp(col,0.,1.),clamp(alpha,0.,1.));
  }`;
