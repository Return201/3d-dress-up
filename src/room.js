import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
import studioBytes from '../assets/studio.glb';

// The Blender sweep is a single strip of paper with a tangent bend. Light
// falloff and contact shadows live in metres on this surface. The sweep
// extends beyond the frame for portrait/inspection, even on ultrawide screens.
function seamless(){
  return new T.ShaderMaterial({
    uniforms:{
      feet:{value:[new T.Vector2(),new T.Vector2()]},turn:{value:0},
      shoe:{value:0},depthScale:{value:1},
      wash:{value:new T.Vector3()},wide:{value:0}
    },
    vertexShader:`
      varying vec3 p;
      void main(){
        p=position*vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 p;
      uniform vec2 feet[2];
      uniform vec2 stands[5];
      uniform float turn,wide,shoe,depthScale;
      uniform vec3 wash;
      float spot(vec2 v){return exp(-dot(v,v));}
      void main(){
        float floorMix=1.-smoothstep(.02,.71,p.y);
        vec2 uv=vec2(p.x,p.y+max(0.,p.z+1.27)*.19);
        vec2 r=uv-wash.xy;
        float glow=spot((r+vec2(.17,.06))/vec2(.705,.83));
        float spill=spot((r+vec2(.62,.49))/vec2(1.19,1.72));
        float sweep=spot((p.xz-vec2(-.07,.11))/vec2(1.82,1.76));
        vec3 ink=vec3(.196,.195,.195)+vec3(.366,.353,.333)*glow+vec3(.273,.252,.23)*spill;
        ink=mix(ink,vec3(.302,.289,.277)+vec3(.378,.357,.335)*sweep,floorMix);
        ink*=1.-.115*wide*smoothstep(2.3,2.84,p.y);
        // Contact stays registered against both actual shoe positions as
        // the turntable, pan and camera framing change.
        vec2 mid=.5*(feet[0]+feet[1]);
        float shadow=.204*spot((p.xz-mid-vec2(.085,-.055))/vec2(.38,.236));
        for(int i=0;i<2;i++){
          vec2 d=p.xz-feet[i];
          if(shoe<1.5){
            vec2 local=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*d;
            shadow+=.458*spot(local/vec2(.057,.118));
          }else{
            // Project the actual heel and forefoot contact patches into
            // the sweep, including its shallower camera at grazing angles.
            vec2 q=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*vec2(d.x,d.y/depthScale);
            float side=i==0?-1.:1.;
            if(shoe>2.5){
              q.x-=side*(.002+.13*q.y);
              shadow+=.68*spot((q-vec2(0.,-.077))/vec2(.032,.042))
                     +.65*spot((q-vec2(-.002*side,.073))/vec2(.055,.053))+.22*spot(q/vec2(.032,.085))
                     +.37*spot((q-vec2(-.009*side,.120))/vec2(.039,.02));
            }else{
              shadow+=.73*spot((q-vec2(-.0094*side,-.1021))/vec2(.009,.012))
                     +.52*spot((q-vec2(.0064*side,.045))/vec2(.044,.051));
            }
          }
          shadow+=.21*spot((d+vec2(-.024,.015))/vec2(.098,.16));
          shadow+=.094*spot((d-vec2(.19,-.12))/vec2(.31,.17));
        }
        if(wide>.5){
          for(int i=0;i<5;i++){
            vec2 d=p.xz-stands[i];
            shadow+=.29*spot(d/vec2(.55,.32))+.12*spot(d/.22);
          }
          ink*=1.-.19*smoothstep(1.4,1.78,abs(p.x))-.47*smoothstep(1.43,3.85,p.z);
        }
        ink*=1.-floorMix*min(.82,shadow);
        // Subtle paper grain in material coordinates, with no moving noise.
        vec3 q=fract(floor(uv.xyx*1320.)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        ink+=.004*(fract((q.x+q.y)*q.z)-.5);
        gl_FragColor=vec4(ink,1.);
        #include <colorspace_fragment>
      }`
  });
}

// The floor and wall receive the same broad pools as in the Cycles
// overview. The tripod positions come from the five Blender stand pivots.
function finishRig(rig,settings){
  const stands=['Key','Rim','Bounce','LeftRoll','RightRoll'].map(name=>{
    const p=rig.getObjectByName('SM_Studio_'+name+'_Tripod').position;
    return new T.Vector2(p.x,p.z);
  });
  settings.stands={value:stands};
  const loft=rig.getObjectByName('SM_Studio_Loft');
  loft.scale.set(2,3,1);
  const material=new T.ShaderMaterial({
    uniforms:{stands:settings.stands},side:T.DoubleSide,
    vertexShader:`
      varying vec3 p;
      void main(){p=position*vec3(2.,3.,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec3 p;
      uniform vec2 stands[5];
      void main(){
        float floorMix=1.-smoothstep(.0,.05,p.y);
        vec2 d=p.xz/vec2(2.48,2.71);
        float pool=exp(-dot(d,d));
        vec3 wall=vec3(.014,.013,.012)+vec3(.128,.111,.092)*exp(-.24*p.x*p.x-.27*pow(abs(p.y-2.9),2.));
        vec3 floorCol=vec3(.033,.032,.030)+vec3(.41,.385,.36)*pool;
        float shadow=0.;
        for(int i=0;i<5;i++){
          vec2 q=(p.xz-stands[i])/vec2(.48,.34);
          shadow+=.42*exp(-dot(q,q));
        }
        vec3 c=mix(wall,floorCol*(1.-shadow)*smoothstep(-3.55,-2.4,p.z),floorMix);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  });
  loft.traverse(obj=>{if(obj.isMesh)obj.material=material});
  const bounce=rig.getObjectByName('SM_Studio_Reflector');
  bounce.traverse(o=>{
    if(!o.isMesh||!o.material.name.endsWith('Bouncer'))return;
    o.material.emissive.setRGB(.095,.088,.081);
  });
}

// The focal plane tracks the eyes. Use an orthographic depth texture so
// the circle of confusion is a function of distance in metres, independent
// of the screen dimensions. Reject samples crossing the silhouette.
function lens(renderer){
  let target;
  const quad=new T.Scene(),eye=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const uniforms={base:{value:null},depth:{value:null},pixel:{value:new T.Vector2()},
    focus:{value:0},span:{value:1},scale:{value:1},strength:{value:1}};
  const post=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D base,depth;
      uniform vec2 pixel;
      uniform float focus,span,scale,strength;
      void main(){
        vec3 col=sRGBTransferEOTF(texture2D(base,coord)).rgb;
        float d=texture2D(depth,coord).x;
        float distanceM=abs(d-focus)*span;
        float coc=smoothstep(.029,.25,distanceM)*1.85*scale*strength;
        // The sweep is a smooth procedural gradient at the clear depth.
        if(coc>.25 && d<.985){
          vec3 accum=col;
          float total=1.;
          vec2 v=vec2(1.,0.);
          for(int i=0;i<12;i++){
            v=mat2(-.737369,.67549,-.67549,-.737369)*v;
            vec2 xy=coord+v*sqrt((float(i)+.5)/12.)*coc*pixel;
            float z=texture2D(depth,xy).x;
            float w=1.-smoothstep(.055,.19,abs(z-d)*span);
            accum+=sRGBTransferEOTF(texture2D(base,xy)).rgb*w;
            total+=w;
          }
          col=accum/total;
        }
        vec2 r=coord-.5;
        float vignette=1.-.19*strength*dot(r,r);
        gl_FragColor=sRGBTransferOETF(vec4(col*vignette,1.));
      }`
  });
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),post);
  plane.frustumCulled=false;quad.add(plane);
  const size=new T.Vector2(),focus=new T.Vector3();
  // Retain one depth/colour pair across both directions of a zoom.
  // Only the drawing buffer size (including a real DPR change) can resize it.
  function resize(){
    renderer.getDrawingBufferSize(size);
    // Limit the extra colour and Z buffers on high-density phone screens.
    const ratio=Math.min(1,Math.sqrt(2950000/(size.x*size.y)));
    const w=Math.max(1,Math.round(size.x*ratio)),h=Math.max(1,Math.round(size.y*ratio));
    if(!target){
      target=new T.WebGLRenderTarget(w,h,{
        samples:Math.min(4,renderer.capabilities.maxSamples),
        depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType)
      });
    }
    target.setSize(w,h);
    renderer.initRenderTarget(target);
    uniforms.pixel.value.set(1/w,1/h);
    uniforms.scale.value=Math.min(1.65,h/1050);
  }
  function start(camera,strength){
    uniforms.strength.value=strength;
    // When the model turns away, shift focus to the visible side of
    // the head so the bun and collar do not blur against the background.
    const z=focus.setFromMatrixColumn(camera.matrixWorld,2).multiplyScalar(.085)
      .add(new T.Vector3(.006,1.568,0)).project(camera).z;
    uniforms.focus.value=(z+1)/2;
    uniforms.span.value=camera.far-camera.near;
    renderer.setRenderTarget(target);
  }
  function finish(){
    uniforms.base.value=target.texture;
    uniforms.depth.value=target.depthTexture;
    renderer.setRenderTarget(null);
    renderer.render(quad,eye);
  }
  return {resize,start,finish};
}

export async function buildStudio(renderer,scene){
  const gltf=await new GLTFLoader().parseAsync(studioBytes.buffer.slice(
    studioBytes.byteOffset,studioBytes.byteOffset+studioBytes.byteLength),'');
  const rig=gltf.scene;
  const paper=rig.getObjectByName('SM_Studio_Sweep');
  const positions=JSON.parse(paper.userData.lighting);
  const finish=seamless(),settings=finish.uniforms;
  settings.wash.value.fromArray(positions.Wash[1]);
  paper.material.dispose();paper.material=finish;
  finishRig(rig,settings);
  const backdrop=new T.Scene();
  const cove=new T.OrthographicCamera(-1,1,1,-1,.01,15);
  const overview=new T.PerspectiveCamera(30,1,.06,40);
  const DOF=lens(renderer);
  // Rectangular emitters are reconstructed from Blender metadata because
  // glTF's punctual lights cannot preserve the shape of a softbox.
  RectAreaLightUniformsLib.init();
  const lamps=new T.Group();
  lamps.name='Photographic lighting';
  for(const [name,[pos,aim,size,rgb,radiance]] of Object.entries(positions)){
    if(!radiance)continue;
    const power={Key:1.46,Fill:1.13,Rim:2.12}[name];
    const light=new T.RectAreaLight(new T.Color().fromArray(rgb),radiance*power,...size);
    light.position.fromArray(pos);
    light.lookAt(new T.Vector3().fromArray(aim));
    light.name=name;
    lamps.add(light);
  }
  const bounce=new T.HemisphereLight(0xfafaff,0xf2e7dd,1.08);
  scene.add(lamps,bounce);
  renderer.autoClear=false;
  const eye=new T.Vector3(),target=new T.Vector3();
  let showSet=false,portrait=0;
  function frame({W,H,unit,panX,level,feet,yaw,pitch,wide,aperture,openWidth,wideZoom,shoe}){
    showSet=wide;portrait=wide?0:aperture;
    lamps.rotation.y=yaw;
    settings.turn.value=yaw;
    settings.shoe.value=shoe;
    settings.depthScale.value=wide?1:Math.max(.25,Math.sin(pitch)/Math.sin(Math.max(.184,pitch)));
    settings.wide.value=wide?1:0;
    if(wide){
      if(rig.parent!==scene){rig.add(paper);scene.add(rig)}
      rig.rotation.y=yaw;
      paper.scale.setScalar(1);
      for(const [i,f] of feet.entries()){
        settings.feet.value[i].set(i?.097:-.097,.063).rotateAround(new T.Vector2(),yaw);
      }
      const dist=7.95;
      const height=Math.max(4.24,5.88*H/openWidth)/wideZoom;
      overview.fov=T.MathUtils.radToDeg(2*Math.atan(height/(2*dist)));
      overview.setViewOffset(W,H,(W-openWidth)*.5,0,W,H);
      const tilt=T.MathUtils.clamp(.112+(pitch-.045)*.36,.066,.25);
      target.set(0,1.27,0);
      eye.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt));
      overview.position.copy(target).addScaledVector(eye,dist);
      overview.lookAt(target);
      overview.updateProjectionMatrix();overview.updateMatrixWorld();
    }else{
      if(paper.parent!==backdrop){rig.removeFromParent();backdrop.add(paper)}
      const fw=W/unit,fh=H/unit;
      // Rotate only the character relative to the photographic sweep.
      // A grazing angle keeps a little visible floor below the shoes.
      const tilt=Math.max(.184,pitch),sy=Math.sin(tilt),cy=Math.cos(tilt);
      Object.assign(cove,{left:-fw*.5,right:fw*.5,top:fh*.5,bottom:-fh*.5});
      target.set(panX,level/cy,0);
      cove.position.copy(target).addScaledVector(eye.set(0,sy,cy),5);
      cove.lookAt(target);cove.updateProjectionMatrix();cove.updateMatrixWorld();
      paper.scale.set(Math.max(1,(fw+2*Math.abs(panX)+.08)/paper.userData.paperWidth),
        Math.max(1,(level+.5*fh+.05)/2.76/cy),
        Math.max(1,(.5*fh-level+.025)/3.8/sy));
      for(const [i,f] of feet.entries()){
        settings.feet.value[i].set(panX+(f.x-W*.5)/unit,((f.y-H*.5)/unit-level)/sy);
      }
    }
  }
  // The canvas and lens store the same sRGB values. Three normally builds
  // different programs for them, stalling the first zoom in each outfit.
  // Use a single raw output path with an explicit display transfer for lit
  // materials. The knit shaders already write their colours in display space.
  renderer.outputColorSpace=T.LinearSRGBColorSpace;
  const prepared=new WeakSet();
  function prepareMaterial(mat){
    if(!mat||prepared.has(mat))return;
    prepared.add(mat);
    const setup=mat.onBeforeCompile, key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key;
    mat.onBeforeCompile=function(shader,renderer){
      setup.call(this,shader,renderer);
      shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',
        'gl_FragColor=sRGBTransferOETF(gl_FragColor);');
    };
  }
  prepareMaterial(paper.material);
  // A new outfit may have shoes or a hem outside the portrait. Submit each
  // newly mounted mesh once so it never first compiles halfway through a zoom.
  const seen=new WeakSet(),restoreCulling=[];
  function prepare(object){
    if(!object.isMesh||seen.has(object))return;
    seen.add(object);
    if(Array.isArray(object.material))object.material.forEach(prepareMaterial);
    else prepareMaterial(object.material);
    if(object.frustumCulled){
      object.frustumCulled=false;
      restoreCulling.push(object);
    }
  }
  const floor=new T.Color().setHex(0xc5c2bd,T.LinearSRGBColorSpace);
  const loft=new T.Color().setHex(0x282625,T.LinearSRGBColorSpace);
  function render(camera){
    scene.traverseVisible(prepare);
    if(portrait)DOF.start(camera,portrait);
    renderer.setClearColor(showSet?loft:floor,1);
    renderer.clear();
    if(!showSet){
      renderer.render(backdrop,cove);
      renderer.clearDepth();
    }
    renderer.render(scene,showSet?overview:camera);
    for(const mesh of restoreCulling)mesh.frustumCulled=true;
    restoreCulling.length=0;
    if(portrait)DOF.finish();
  }
  return {frame,render,resize:DOF.resize,rig,lamps,paper,overview,get portrait(){return portrait>0}};
}
