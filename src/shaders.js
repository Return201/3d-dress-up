import * as T from 'three';
import {knitTile} from './weaves.js';
const helpers=`
float sat(float x){return clamp(x,0.,1.);}
float noise21(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float glaze(vec3 n,vec3 light,float expn){
 return pow(sat(dot(n,normalize(normalize(light)+vec3(0.,0.,1.)))),expn);
}
`;
// The scanned albedo remains visible through every real opening. The pore
// pattern is attached to the leg in object space, with mip-like attenuation.
export function finishSkin(material){
  material.roughness=.92;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 skinPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n skinPosition=position;');
    shader.fragmentShader=`
      varying vec3 skinPosition;
      vec3 poreHash(vec2 q){
        vec3 p=fract(q.xyx*vec3(.1031,.1030,.0973));
        p+=dot(p,p.yxz+33.33);
        return fract((p.xxy+p.yzz)*p.zyx);
      }
      float pores(vec2 uv){
        vec3 rnd=poreHash(floor(uv));
        vec2 rel=(fract(uv)-.5-(rnd.xy-.5)*.63);
        float d=length(rel*vec2(1.,.88));
        float dark=exp(-d*d*71.);
        float bright=exp(-dot(rel+vec2(.095,-.117),rel+vec2(.095,-.117))*57.);
        float fade=1.-smoothstep(.37,1.07,max(fwidth(uv).x,fwidth(uv).y));
        return (bright*.07-dark*.15+.004)*(.27+rnd.z)*fade;
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 pp=skinPosition;
      // Blend the scanned albedo into the matching vertex colour at the ankle.
      float ankleMix=1.-smoothstep(.012,.036,abs(pp.y-.207));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.674,.421,.295),ankleMix);
      float sideWeight=abs(normalize(cross(dFdx(pp),dFdy(pp))).x);
      float grain=mix(pores(pp.xy*1210.),pores(pp.zy*1210.),smoothstep(.42,.88,sideWeight));
      float mottling=pores(vec2(pp.x+.36*pp.z,pp.y)*756.+13.);
      float warmth=1.-smoothstep(.57,.71,pp.y);
      diffuseColor.rgb*=vec3(1.062,1.037,1.038)*(.85+.15*warmth);
      diffuseColor.rgb*=1.+grain*1.58+mottling*.88;
    `);
  };
}
export function stockingShader(len,range){
 return new T.ShaderMaterial({
   side:T.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:true,
   uniforms:{
     pick:{value:new T.Vector4(0,0,0,-1)},
     lengthCm:{value:len},range:{value:new T.Vector2(...range)},
     tint:{value:new T.Vector3(.082,.076,.09)},density:{value:1.14},gloss:{value:1},limb:{value:1},velvet:{value:0},lighten:{value:.35},
     motif:{value:knitTile(0)},weave:{value:0},knitPower:{value:1},skin:{value:0},pale:{value:0},denier:{value:20},elevated:{value:0}
   },
   vertexShader:`
     uniform float lengthCm;
     attribute vec4 weft;
     attribute float selvedge,lift;
     varying vec3 vN,vT,vSurface;
     varying vec2 st;
     varying float edge,area,vLift;
     void main(){
       st=vec2(uv.x,uv.y*lengthCm);
       edge=selvedge;area=weft.w;vLift=lift*10.;
       vN=normalMatrix*normal;
       vT=normalMatrix*weft.xyz;
       vSurface=(modelViewMatrix*vec4(position,1.)).xyz;
       gl_Position=projectionMatrix*vec4(vSurface,1.);
     }`,
   fragmentShader:helpers+`
    varying vec3 vN,vT,vSurface;
    varying vec2 st;
    varying float edge,area,vLift;
    uniform sampler2D motif;
    uniform float weave;
    uniform vec3 tint;
    uniform float density,gloss,limb,velvet,lighten,knitPower,skin,pale,denier,lengthCm,elevated;
    float yarn(float q){
      return (1.-smoothstep(.26,.69,fwidth(q)))*cos(6.2831853*q);
    }
    float band(float d,float w){return exp(-d*d/(w*w));}
    void main(){
      float u=st.x,y=st.y;
      // An integer number of repeats closes the back seam. The original UV
      // columns stay with the cloth through pulls and separated tear edges.
      vec4 textile=texture2D(motif,vec2(8.*u,y/4.4));
      // Filter raised ribs before subpixel stripes become moiré at full length.
      if(weave==6.){
        float distant=smoothstep(.29,.59,fwidth(u*128.));
        textile=mix(textile,vec4(.84,.185,.145,128./255.),distant);
      }
      float weight=smoothstep(0.,6.,denier);
      float pile=(textile.a*255.-128.)/127.*weight;
      float relief=textile.g*weight;
      vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.);
      vec3 weft=normalize(vT),warp=normalize(cross(n,weft));
      float nv=abs(n.z);
      float tension=sat(vLift*3.);
      // Longitudinal wales and interlocking loops. Fade individual loops when
      // they project to less than one pixel, retaining their optical density.
      float cols=mix(258.,152.,velvet);
      float pitch=mix(8.15,5.8,velvet);
      float wales=yarn(cols*u+.113*yarn(y*pitch));
      float loop=.52*wales+.24*yarn(y*pitch)+.17*yarn(cols*u+y*3.87)+.19*yarn(cols*u-y*3.87);
      float fibre=yarn(468.*u+.19*yarn(3.8*y));
      float fine=.6*loop+.19*fibre+.21*yarn(127.*u+.06*yarn(4.*y));
      float grain=(noise21(floor(vec2(1510.*u,46.*y)))-.5)*smoothstep(.18,.6,1.-fwidth(y)*8.);
      float ripples=.57*sin(y*9.4+158.*u+1.25*sin(3.9*y+85.*u))+.43*sin(y*16.-53.*u);
      float fold=edge*(.72+.49*velvet);
      vec3 geometric=normalize(cross(dFdx(vSurface),dFdy(vSurface)));
      n=normalize(mix(n,geometric,.56*smoothstep(.06,.9,fold)));
      n=normalize(n+weft*(pile*.225+fold*ripples*.37+tension*.07*sin(218.*u+3.*y))
                   +warp*(.20*fold*ripples+.019*knitPower*fine));
      float facing=sat(dot(n,normalize(vec3(-.66,.62,.68)))*.58+.49);
      vec3 H=normalize(vec3(-.41,.29,.91));
      float ribbon=exp(-31.*pow(abs(dot(H,weft)),2.)-3.3*pow(abs(dot(H,warp)),2.))*sat(dot(n,H));
      float strip=glaze(n,vec3(-.87,.12,.51),20.);
      float rim=glaze(n,vec3(1.,.16,-.41),17.);
      float cool=glaze(n,vec3(-1.,.08,-.52),16.);
      float shine=.17*ribbon+.062*strip+.133*rim+.102*cool+.095*glaze(n,vec3(.79,.12,.47),45.);
      if(weave==7.){
        float lineGlow=glaze(n,vec3(-.79,.12,.68),74.);
        shine=.61*shine+.23*lineGlow+.075*rim;
      }else if(weave==5.){
        float facet=glaze(n,vec3(.55,.65,.6),12.)+glaze(n,vec3(-.85,.1,.24),20.);
        shine+=textile.b*(.17+.92*facet);
      }else{
        shine*=1.+textile.b*.84;
      }
      shine*=gloss*(1.+.38*skin-.47*pale)*(1.-.53*edge);
      float contour=pow(1.-nv,1.25);
      float knee=band(y-22.,4.9),upper=band(y-10.,7.6);
      float zone=max(knee,upper*.93)*pow(nv,2.);
      float force=1.-lighten*zone;
      // Tension on a raised instep opens a fine knit. Keep the selected
      // dye and yarn, the untouched upper leg and the opaque presets.
      float stretch=elevated*smoothstep(28.,56.,y)*(1.-smoothstep(20.,39.,denier));
      shine*=1.-.44*stretch;
      float cover=density*force*(1.-.437*stretch)+limb*pow(1.-nv,1.14)*1.62;
      cover*=1.+.128*knitPower*fine+.037*grain+.028*ripples*tension;
      cover/=pow(clamp(area,.7,4.15),.79-.26*velvet);
      cover+=pow(max(0.,edge),1.48)*(.1+1.75*smoothstep(3.,21.,denier))+.055*knitPower*(1.-smoothstep(.0,2.,y));
      float alpha=1.-exp(-max(0.,cover));
      if(denier>=80.)alpha=1.;
      if(denier<1.)alpha=.079*pow(1.-nv,4.)+.042*edge+.084*tension;
      if(denier>0.){
        alpha+=skin*(1.-alpha)*(.14+.19*sat(denier/20.));
        alpha+=pale*(1.-alpha)*(.046+.21*contour);
      }
      // Openwork has true low-coverage cells even with a thick thread.
      // High-density tear selvedges retain their colour across a mesh hole.
      float stitch=1.-exp(-(weave==3.?2.2:3.28)*relief);
      alpha=mix(alpha*mix(textile.r,1.,sat(edge)),1.,stitch);
      float light=.64+.36*facing;
      light+=pale*(.052*contour-.018);
      vec3 col=tint*light;
      col+=vec3(.967,.991,1.04)*shine;
      col+=velvet*vec3(.046,.047,.053)*(.2+.6*facing+.27*contour)*(1.-pale);
      col+=skin*(1.-velvet)*vec3(.036,.033,.041)*(.29+.69*nv);
      col+=pale*vec3(.024,.014,.01)*(1.-velvet);
      col+=vec3(.02,.02,.023)*smoothstep(1.,2.2,area)*velvet;
      col+=knitPower*((.048+.018*velvet)*fine+.031*grain);
      col*=1.-.17*relief+.13*pile;
      col+=vec3(.047,.048,.049)*pile+.036*textile.b*weight;
      col*=1.-edge*(.235-.13*pale)+.105*fold*ripples;
      col+=.015*fold*grain+(.022+.049*velvet)*fold*ripples*(1.-pale*.74);
      col*=.84+.16*smoothstep(5.,13.,y);
      gl_FragColor=vec4(clamp(col,0.,1.),clamp(alpha,0.,1.));
    }`
 });
}
