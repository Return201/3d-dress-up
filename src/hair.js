import * as T from 'three';

// The cross-fibre coordinate is constant along each lock. Its isolines give
// a head-space tangent even on mirrored islands and at the knot of the bun.
function flowAttribute(geometry){
  const {position:p,uv}=geometry.attributes;
  const index=geometry.index.array;
  const data=new Float32Array(3*p.count);
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),t=a.clone();
  for(let i=0;i<index.length;i+=3){
    const x=index[i],y=index[i+1],z=index[i+2];
    a.fromBufferAttribute(p,x);
    b.fromBufferAttribute(p,y).sub(a);
    c.fromBufferAttribute(p,z).sub(a);
    const u=uv.getX(x);
    t.copy(c).multiplyScalar(uv.getX(y)-u).addScaledVector(b,u-uv.getX(z)).normalize();
    for(let k=i;k<i+3;k++){
      const v=3*index[k];
      data[v]+=t.x;data[v+1]+=t.y;data[v+2]+=t.z;
    }
  }
  for(let k=0;k<data.length;k+=3)t.fromArray(data,k).normalize().toArray(data,k);
  geometry.setAttribute('strand',new T.BufferAttribute(data,3));
}

// Thin hairs fall below one pixel in the portrait view. Give each strip
// screen-space coverage instead of letting individual samples blink on/off.
function fineHair(obj){
  const body=obj.geometry;
  const {uv1:width,position,normal,strand}=body.attributes;
  if(!width)return;
  const indices=body.index.array;
  const bulk=[],loose=[];
  for(let i=0;i<indices.length;i+=3){
    const group=width.getX(indices[i])===0?bulk:loose;
    group.push(indices[i],indices[i+1],indices[i+2]);
  }
  body.deleteAttribute('uv1');
  if(!loose.length)return;
  body.setIndex(bulk);
  const geometry=new T.BufferGeometry();
  geometry.setIndex(loose);
  for(const [key,attr] of Object.entries({position,normal,strand,fibre:width})){
    geometry.setAttribute(key,attr);
  }
  geometry.boundingSphere=body.boundingSphere;
  const viewport=new T.Vector4();
  const material=new T.ShaderMaterial({
    uniforms:{viewport:{value:viewport}},
    transparent:true,depthWrite:true,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec2 fibre;
      attribute vec3 strand;
      uniform vec4 viewport;
      varying vec3 edge;
      void main(){
        float halfWidth=fibre.x*.001;
        vec3 centre=position-cross(strand,normal)*halfWidth;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(centre,1.);
        vec3 tangent=normalize(normalMatrix*strand);
        vec2 across=vec2(tangent.y,-tangent.x);
        across*=inversesqrt(max(.0001,dot(across,across)));
        float r=abs(halfWidth)*projectionMatrix[1][1]*viewport.w*.5/clip.w;
        float extent=max(1.05,r+.72);
        float x=sign(halfWidth)*extent;
        clip.xy+=across*x*2.*clip.w/viewport.zw;
        gl_Position=clip;
        float dotLight=dot(tangent,normalize(vec3(-.62,.68,1.43)));
        edge=vec3(x,r,exp(-32.*dotLight*dotLight));
      }
    `,
    fragmentShader:`
      varying vec3 edge;
      void main(){
        float x=abs(edge.x), r=edge.y;
        float cover=clamp(min(2.*r,r+.58-x),0.,1.);
        vec3 colour=vec3(.010,.009,.009)+edge.z*vec3(.084,.081,.077);
        if(cover<.018)discard;
        gl_FragColor=vec4(colour,cover*.91);
        #include <colorspace_fragment>
      }
    `
  });
  const fine=new T.Mesh(geometry,material);
  fine.onBeforeRender=renderer=>renderer.getCurrentViewport(viewport);
  fine.name='Fine strands';
  obj.add(fine);
}

export function finishHair(obj){
  flowAttribute(obj.geometry);
  fineHair(obj);
  const hair=obj.material;
  hair.roughness=.46;
  hair.specularIntensity=.105;
  hair.map.anisotropy=12;
  hair.customProgramCacheKey=()=>'swept-hair';
  hair.onBeforeCompile=s=>{
    s.vertexShader='attribute vec3 strand; varying vec3 axis; varying vec3 scalp;\n'+
      s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        axis=normalMatrix*strand;
        scalp=position*1000.;
      `);
    s.fragmentShader=`
      varying vec3 axis;
      varying vec3 scalp;
      float streak(vec3 N,vec3 T,vec3 V,vec3 lamp,float bias,float power){
        vec3 H=normalize(V+normalize(lamp));
        float longitudinal=dot(T,H)+bias*dot(N,H);
        return exp(-power*longitudinal*longitudinal)*pow(max(dot(N,H),0.),4.);
      }
    `+s.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 N=normalize(normal);
      vec3 T=axis-N*dot(axis,N);
      T*=inversesqrt(max(dot(T,T),.00001));
      vec3 V=geometryViewDir;
      // Cross-lock variation and a less regular, finer veil of filaments.
      vec2 flow=vMapUv;
      float wind=sin(4.3*flow.x+6.1*flow.y)+.7*sin(12.*flow.y-2.3*flow.x);
      float silk=texture2D(map,vec2(flow.x*.64+.038*wind,flow.y*.9+.36)).g;
      float fibre=clamp(dot(diffuseColor.rgb,vec3(.23,.68,.09))*62.+37.*silk,.06,3.2);
      float jitter=.089*(fibre-1.)+.026*wind;
      float key=streak(N,T,V,vec3(-.88,.81,.49),.12+jitter,55.);
      float fill=streak(N,T,V,vec3(.92,.28,.57),.108+jitter,43.);
      float bounce=streak(N,T,V,vec3(-.85,.65,.59),-.20+jitter,24.);
      float rim=streak(N,T,V,vec3(.76,.45,-.66),.03+jitter,32.);
      float edge=pow(1.-clamp(dot(N,V),0.,1.),3.);
      float contour=edge*smoothstep(.11,.9,N.x+.35*N.y);
      vec3 reflected=vec3(.97,.986,1.02)*(.069*key+.030*fill);
      reflected+=vec3(1.,.87,.74)*(.081*rim+.015*bounce+.026*contour);
      float light=dot(outgoingLight,vec3(.213,.715,.072));
      vec3 base=outgoingLight/(1.+light*17.);
      vec3 tint=mix(base,vec3(dot(base,vec3(.21,.72,.07))),.32);
      vec3 black=tint*.88+vec3(1.,.92,.84)*(.0035*silk*97.);
      // Keep the shaded side and the roots dark while the highlights travel.
      float facing=smoothstep(0.,.7,N.x+.22*N.y);
      float root=smoothstep(38.,63.,scalp.z)*smoothstep(1632.,1644.,scalp.y);
      float part=abs(scalp.x-(5.36-.034*scalp.z)+.18*sin(scalp.z*1.32)+.29*sin(scalp.z*.31));
      float fleck=smoothstep(.77,2.35,fibre);
      float gleam=.49+.61*fleck+.053*wind;
      outgoingLight=black+reflected*(.08+.92*fibre)*gleam+vec3(.004,.004,.005)*facing*fibre;
      outgoingLight+=vec3(.007,.006,.0055)*fleck;
      outgoingLight*=1.-.55*root*(1.-smoothstep(.6,4.,part));
      outgoingLight+=vec3(.065,.038,.025)*root*(1.-smoothstep(.0,.91,part))*(1.-.51*fleck);
      // Contact shadow where the gathered hair slips underneath the knot.
      float tie=smoothstep(48.,80.,-scalp.z)*(1.-smoothstep(91.,115.,-scalp.z));
      float tucked=1.-smoothstep(1595.,1626.,scalp.y);
      outgoingLight*=1.-.54*tie*tucked;
      #include <opaque_fragment>
    `);
  };
}
