import * as T from 'three';
import {finishHair} from './hair.js';
import {finishSkin} from './shaders.js';

// The original presets and random mixes are three-piece looks.
export const slots=['top','bottom','shoes'];
export const names={top:['盘扣绣花衫','一字领针织衫'],bottom:['金边褶裙','高腰百褶裙'],dress:['紫藤蕾丝裙','月蓝长裙'],shoes:['方扣跟鞋','马衔扣乐福鞋','黑色红底高跟鞋','光脚','只穿丝袜']};
export const tones=[
 ['原色',null],['霜白','#ece3d3'],['松柏','#27473f'],['雾蓝','#6d849a'],
 ['枣红','#782e40'],['藕粉','#c79796'],['可可','#74503e'],['墨黑','#24252a']
];
export const finishes=['原面料','真丝','棉麻','针织','丝绒','亮皮','麂皮'];
export const options={top:[0,1,2,3,4],bottom:[0,1,2,3,4],dress:[0,1,2,3,4],shoes:[0,5,6]};
// Each slot holds [cut, colour, finish]. The first two looks match the original scans.
export const looks=[
 {name:'玉兰映翠',top:[0,0,0],bottom:[0,0,0],shoes:[0,0,0]},
 {name:'云白烟灰',top:[1,0,0],bottom:[1,0,0],shoes:[1,0,0]},
 {name:'绛红流金',top:[0,4,1],bottom:[1,7,4],shoes:[0,4,5]},
 {name:'雾蓝月白',top:[1,3,3],bottom:[0,1,2],shoes:[1,6,6]}
];
const basics=looks[0];
export const signature=o=>o.dress?'dress/'+o.dress.join('-')+'/'+o.shoes.join('-'):
  slots.map(key=>o[key].join('-')).join('/');

// Only worn pieces are returned in state. Split history is independent of
// the selected dress, including the dye and finish of each remembered piece.
export function createOutfits(initial=basics){
  let current,previous={},regularShoes=basics.shoes;
  const dresses=names.dress.map((_,index)=>[index,0,0]);
  const splitItem=(key,value)=>value??previous[key]??basics[key];
  function wear(next){
    const selected=next.shoes??current?.shoes??basics.shoes;
    // Fixed patent finish and unshod states do not inherit shoe dyes.
    const shoes=selected[0]>=2?[selected[0],0,0]:selected;
    const active=next.dress?{dress:next.dress,shoes}:
      {top:splitItem('top',next.top),bottom:splitItem('bottom',next.bottom),shoes};
    for(const [key,part] of Object.entries(active)){
      const [i,t,f]=part;
      if(!names[key][i]||!tones[t]||!options[key].includes(f))throw new Error('无效服装 '+key);
      active[key]=Object.freeze([...part]);
    }
    if(shoes[0]<2)regularShoes=active.shoes;
    if(active.dress)dresses[active.dress[0]]=active.dress;
    else previous={top:active.top,bottom:active.bottom};
    return current=Object.freeze(active);
  }
  function choose(key,field,value){
    if(key==='shoes'&&field===0&&value<2){
      return wear({...current,shoes:[value,regularShoes[1],regularShoes[2]]});
    }
    if(key==='dress'&&field===0){
      return current.dress?.[0]===value?wear({}):wear({dress:dresses[value]});
    }
    const part=current[key]??previous[key]??basics[key];
    if(!part)return current;
    const edited=[...part];
    edited[field]=value;
    if(key==='shoes')return wear({...current,shoes:edited});
    // Selecting either half restores the other from split history, including
    // when the chosen cut happens to be the last one worn.
    return wear({[key]:edited});
  }
  wear(initial);
  return {wear,choose,get state(){return current},get mode(){return current.dress?'dress':'split'},
    get pair(){return {top:splitItem('top'),bottom:splitItem('bottom')}}};
}

// Precompute all cuts from the unmodified index. Repeated changes never
// trim an already trimmed mesh, and the skin always returns intact.
function covered(geometry,limits,withAnkles=false){
  const full=geometry.index,pos=geometry.attributes.position;
  const masks=limits.map(edge=>{
    const indices=[];
    for(let i=0;i<full.count;i+=3){
      const a=full.getX(i),b=full.getX(i+1),c=full.getX(i+2);
      if(Math.min(pos.getY(a),pos.getY(b),pos.getY(c))<edge)indices.push(a,b,c);
    }
    return new T.Uint32BufferAttribute(indices,1);
  });
  const shod=[full,...masks];
  const flat=withAnkles&&shod.map(index=>{
    const keep=[];
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
      if(Math.min(pos.getY(a),pos.getY(b),pos.getY(c))>=.196)keep.push(a,b,c);
    }
    return new T.Uint32BufferAttribute(keep,1);
  });
  return (n,bare=false)=>geometry.setIndex((bare?flat:shod)[n]);
}
function fitFootwear(model,legs,buckets){
  const covers=legs.map((leg,i)=>{
    const find=id=>{
      const part=model.getObjectByName('SM_'+id+'_'+i);
      if(!part)throw Error('缺少鞋履或脚部模型 '+id);
      return part;
    };
    const pump=find('RedHeel'),foot=find('BareFoot'),raised=find('Instep');
    finishSkin(foot.material);
    finishSkin(raised.material);
    // Two narrow studio reflectors describe the polished, curved leather
    // even when none of the large softboxes is in the reflection.
    pump.traverse(({material})=>{
      if(material?.name!=='MAT_PatentBlack')return;
      material.customProgramCacheKey=()=>'polished-pumps';
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 r=reflect(-geometryViewDir,normalize(normal));
          float card=1.-smoothstep(.018,.115,abs(r.x+.715+.126*r.y));
          card*=smoothstep(-.37,-.17,r.y)*(1.-smoothstep(.38,.73,r.y))*smoothstep(-.36,.46,r.z);
          float line=1.-smoothstep(.035,.146,abs(r.x-.79+.145*r.y));
          line*=smoothstep(-.39,-.23,r.y)*(1.-smoothstep(.62,.85,r.y))*smoothstep(-.6,-.15,r.z);
          outgoingLight+=vec3(.86,.915,1.)*(card*.078+line*.053);
          #include <opaque_fragment>
        `);
      };
    });
    buckets[2].push({obj:pump},{obj:raised});
    buckets[3].push({obj:foot});
    buckets[4].push({obj:foot});
    return ['InstepSilk','FootSilk'].map(name=>{
      const cover=find(name);
      const geo=cover.geometry;
      geo.computeTangents();
      const tangent=geo.attributes.tangent;
      for(let j=0;j<tangent.count;j++)tangent.setW(j,1);
      geo.setAttribute('weft',tangent);
      for(const attr of ['lift','selvedge'])geo.setAttribute(attr,new T.BufferAttribute(new Float32Array(tangent.count),1));
      cover.material=leg.mat;
      cover.renderOrder=2;
      leg.layer.add(cover);
      return cover;
    });
  });
  return cut=>legs.forEach((leg,i)=>{
    leg.setFootInsert(cut>=2,cut===2?covers[i][0]:cut===4?covers[i][1]:null);
    covers[i][0].visible=cut===2;
    covers[i][1].visible=cut===4;
    leg.layer.visible=cut!==3;
    leg.mat.uniforms.elevated.value=+(cut===2);
  });
}
export function wardrobe(figure,second,third,legs,footwear,rig){
  const selection=createOutfits();
  const buckets=Object.fromEntries(slots.map(s=>[s,names[s].map(()=>[])]));
  const switchFeet=fitFootwear(footwear,legs,buckets.shoes);
  const sash=second.getObjectByName('SM_Sash');
  sash.removeFromParent();
  const styleSash=tailor(sash.material,'bottom',0);
  finishHair(figure.getObjectByName('SM_Hair'));
  const faceMap=figure.getObjectByName('SM_Face').material.map;
  faceMap.anisotropy=8;
  // These are separate glTF material primitives on the permanent accessory.
  // Keep both the gold and stone free from the garment recolour pass.
  figure.getObjectByName('SM_Detail_17').traverse(obj=>{
    const mat=obj.material;
    if(!['MAT_Jade','MAT_PinJade'].includes(mat?.name))return;
    mat.customProgramCacheKey=()=>'carved-jade';
    mat.onBeforeCompile=s=>{
      s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
        // Polished jade has a softer centre and a band of light that
        // transmits through its narrow edge opposite the main softbox.
        vec3 nGem=normalize(normal);
        float front=clamp(dot(nGem,geometryViewDir),0.,1.);
        float lip=pow(1.-front,1.85);
        float scatter=pow(max(0.,dot(nGem,normalize(vec3(.46,-.74,.48)))),4.);
        vec3 transmitted=vec3(.057,.235,.153)*scatter+vec3(.105,.276,.192)*lip;
        outgoingLight*=.68+.24*front;
        outgoingLight+=transmitted+vec3(.025,.076,.049)*smoothstep(-.37,.7,nGem.y);
        #include <opaque_fragment>
      `);
    };
  });
  const hands=[0,1].map(i=>figure.getObjectByName('SM_Hand_'+i));
  for(const hand of hands)finishWrist(hand.material);
  for(const id of ['08','11']){
    const arm=third.getObjectByName('SM_Dress_'+id).material;
    arm.roughness=.505;
    arm.specularIntensity=.76;
    finishWrist(arm);
  }
  const linings=legs.map(({body})=>covered(body.geometry,[.793,.758,.728,.605],true));
  const wrists=hands.map(hand=>covered(hand.geometry,[.932]));
  const alignNeck=fitNeck(figure.getObjectByName('SM_Face'));
  const blendNeck=joinCollar(figure.getObjectByName('SM_Face'),second.getObjectByName('SM_Sweater_20'),third.getObjectByName('SM_Dress_13'));
  for(const [idx,model] of [figure,second].entries()){
    for(const obj of [...model.children]){
      const label=obj.name.slice(3);
      if(/^(Face|Hair|Detail_17|Hand_)/.test(label))continue;
      const key=/^(Belt|Skirt|Pleat_|Detail_20)/.test(label)?'bottom':/^(Shoe_|Loafer_)/.test(label)?'shoes':'top';
      const dyeable=/^(Bodice|Jacket|Sleeve_|Rib_|Sweater_(01|04|05)|Detail_(13|18|19|21|22|23|24)|Skirt|Pleat_|Belt|Shoe_|Loafer_)/.test(label);
      const style=dyeable?tailor(obj.material,key,idx,!!obj.geometry.attributes.uv && label.startsWith('Sweater_')):null;
      buckets[key][idx].push({obj,style});
      obj.removeFromParent();
    }
  }
  const dressParts=[],hems=[];
  for(const obj of [...third.children]){
    obj.removeFromParent();
    obj.material.side=T.DoubleSide;
    const hem=/^SM_Dress_Hem_(\d+)$/.exec(obj.name);
    if(hem){
      const i=Number(hem[1]);
      hems[i]={obj,style:tailor(obj.material,'lining',i)};
    }else{
      // The insert replaces the covered arms and hands. Preserve skin,
      // buckles and the black belt when changing the lace colour.
      const fixed=/^SM_Dress_(05|08|11|13|Strap_[LR]|Trim)$/.test(obj.name);
      const bodice=obj.name==='SM_Dress_03';
      dressParts.push({obj,style:fixed?null:tailor(obj.material,'dress',bodice?1:0)});
    }
  }
  if(!dressParts.length||!names.dress.every((_,i)=>hems[i]))throw Error('连衣裙衣片不完整');
  buckets.dress=hems.map(hem=>[...dressParts,hem]);
  let mounted=new Set(hands);
  function render(active){
    rig.setOutfit(active);
    const next=new Set();
    for(const [key,[shape,tone,finish]] of Object.entries(active)){
      for(const {obj,style} of buckets[key][shape]){
        next.add(obj);
        style?.(tone,finish,shape);
      }
    }
    const {dress,top,bottom}=active;
    if(!dress){
      hands.forEach(o=>next.add(o));
      if(top[0]&&!bottom[0]){next.add(sash);styleSash(...bottom.slice(1))}
    }
    // All assets are already decoded. Retire old meshes before attaching
    // new ones in this same task, including their raycast surfaces.
    for(const obj of mounted)if(!next.has(obj))obj.removeFromParent();
    for(const obj of next)if(obj.parent!==figure)figure.add(obj);
    mounted=next;
    alignNeck(!dress&&top[0]===1);
    blendNeck(dress?1:top[0],!dress&&top[0]===1);
    for(const mask of wrists)mask(dress?0:top[0]);
    const shoe=active.shoes[0];
    switchFeet(shoe);
    for(const mask of linings)mask(dress?3+dress[0]:1+bottom[0],shoe>=2);
    const hem=dress?[8,24][dress[0]]:bottom[0]?14:7;
    for(const leg of legs)leg.mat.uniforms.range.value.x=hem;
    figure.updateMatrixWorld(true);
  }
  render(selection.state);
  return {
    wear:next=>render(selection.wear(next)),
    choose:(...args)=>render(selection.choose(...args)),
    get state(){return selection.state},get pair(){return selection.pair},
    get mode(){return selection.mode},get hem(){return legs[0].mat.uniforms.range.value.x}
  };
}
// The original collar seam on the face is scalloped. Turn that hidden
// allowance into the neck while wearing the wide knit neckline only.
function fitNeck(face){
  const pos=face.geometry.attributes.position,original=pos.array.slice();
  let fitted=false;
  return knit=>{
    if(fitted===knit)return;
    fitted=knit;
    pos.array.set(original);
    if(knit){
      for(let i=0;i<pos.count;i++){
        const w=1-T.MathUtils.smoothstep(pos.getY(i),1.467,1.483);
        if(w)pos.setXYZ(i,T.MathUtils.lerp(pos.getX(i),.0057,.23*w),pos.getY(i),
                         T.MathUtils.lerp(pos.getZ(i),-.0032,.23*w));
      }
    }
    pos.needsUpdate=true;
  };
}
function finishWrist(mat){
  mat.customProgramCacheKey=()=>'wrist';
  mat.onBeforeCompile=s=>{
    positionVarying(s);
    s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      // Remove tiny dark texture flecks on the retained thumb scan without
      // painting over the new nail beds or the shadows between the fingers.
      float thumb=(1.-smoothstep(.227,.238,abs(garmentPos.x)))*smoothstep(.062,.074,garmentPos.z)
        *(1.-smoothstep(.843,.87,garmentPos.y));
      float cuff=smoothstep(.875,.909,garmentPos.y);
      vec3 swatch=mix(vec3(.657,.354,.255),vec3(.70,.418,.28),cuff);
      float dirty=max(1.-smoothstep(.20,.37,diffuseColor.r),smoothstep(1.51,2.08,diffuseColor.g/max(.01,diffuseColor.b)));
      diffuseColor.rgb=mix(diffuseColor.rgb,swatch,max(thumb*dirty,cuff*max(.91,dirty)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.663,.411,.301),smoothstep(.914,.981,garmentPos.y));
    `);
  };
}
function joinCollar(face,...collars){
  const active={value:0},knit={value:0};
  for(const obj of [face,...collars]){
    const upper=obj===face;
    obj.material.roughness=.505;
    obj.material.specularIntensity=.76;
    obj.material.customProgramCacheKey=()=>'studio-collar-'+upper;
    obj.material.onBeforeCompile=s=>{
      s.uniforms.blendCollar=active;s.uniforms.knitCollar=knit;
      positionVarying(s);
      s.fragmentShader=`
        uniform float blendCollar,knitCollar;
        float portraitNoise(vec3 p){
          vec3 h=fract(floor(p)*vec3(.1031,.1030,.0973));
          h+=dot(h,h.yxz+33.33);
          return fract((h.x+h.y)*h.z)-.5;
        }
      `+s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float atJoin=${upper?'1.-smoothstep(1.469,1.49,garmentPos.y)':'smoothstep(1.41,1.453,garmentPos.y)'};
        vec3 skinBase=vec3(.643,.409,.299);
        // The chin and neck overlap in height. Extend the head's blend only
        // near the fitted neck, leaving the original jaw and its normals intact.
        if(knitCollar>.5){
          vec2 axis=garmentPos.xz-vec2(.0057,-.0032);
          float radius=length(axis);
          float front=smoothstep(-.24,.82,axis.y/max(.001,radius));
          // Follow the rise of the jaw toward the ears on both sides of the join.
          float jawHeight=1.485+.010*(1.-front);
          float shadow=smoothstep(jawHeight-.020,jawHeight,garmentPos.y)*(.075+.300*front);
          ${upper?`float seam=1.-smoothstep(.050,.065,radius);
          atJoin=mix(atJoin,1.-smoothstep(1.4875,1.498,garmentPos.y),seam);
          skinBase*=1.-shadow*seam;`:`atJoin=smoothstep(1.414,1.457,garmentPos.y);
          skinBase*=1.-shadow;`}
        }
        ${upper?`float inside=1.-smoothstep(1.472,1.494,garmentPos.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,skinBase,inside*(1.-blendCollar)*(.25+.75*(1.-smoothstep(.25,.46,diffuseColor.r))));`:'diffuseColor.rgb=mix(diffuseColor.rgb,skinBase,.85*(1.-smoothstep(.21,.38,diffuseColor.r)));'}
        diffuseColor.rgb=mix(diffuseColor.rgb,skinBase,atJoin*blendCollar);
        ${upper?'':`float armTone=(1.-knitCollar)*(1.-smoothstep(1.34,1.395,garmentPos.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.663,.411,.301),armTone);`}
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 neckN=mat3(viewMatrix)*normalize(vec3(garmentPos.x-.0057,.0018,garmentPos.z+.0032));
        normal=normalize(mix(normal,neckN,atJoin*blendCollar));
      `).replace('#include <opaque_fragment>',`
        // Micro-contrast in object space. Attenuate it below pixel size,
        // without softening the original eyes, brows or lip texture.
        float mask=smoothstep(.22,.53,diffuseColor.r)*smoothstep(.12,.25,diffuseColor.g);
        // Fade portrait lighting down the upper arm before its wrist mesh.
        ${upper?'':'mask*=mix(smoothstep(1.19,1.29,garmentPos.y),1.,knitCollar);'}
        float pixel=length(fwidth(garmentPos));
        float grain=portraitNoise(garmentPos*986.)*(1.-smoothstep(.0013,.004,pixel));
        float fine=portraitNoise(garmentPos*1846.)*(1.-smoothstep(.00071,.0018,pixel));
        float side=smoothstep(.13,.91,normal.x+.19*normal.y);
        float edge=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),1.9);
        outgoingLight*=1.+mask*(.034*grain+.031*fine);
        outgoingLight+=mask*(vec3(.035,.023,.019)+edge*side*vec3(.148,.12,.084));
        #include <opaque_fragment>
      `);
    };
  }
  return (on,isKnit)=>{active.value=on;knit.value=isKnit?1:0};
}
function positionVarying(shader){
  const varying='varying vec3 garmentPos;\n';
  shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n garmentPos=position;');
  shader.fragmentShader=varying+shader.fragmentShader;
}
function tailor(mat,key,idx,hasGrain=false){
  const original=mat.onBeforeCompile.bind(mat);
  const dye={value:new T.Color()},mixDye={value:0},textile={value:0};
  const isTop=key==='top',isShoe=key==='shoes',lace=key==='dress',lining=key==='lining';
  const reference=lace?.102:lining?(idx?.108:.149):isTop?.736:isShoe?(idx?.009:.016):idx?.034:.028;
  const mask=lace?'smoothstep(.009,.07,luma)':lining?'1.':isTop?(idx?'1.':'smoothstep(.08,.29,luma)*(1.-smoothstep(1.35,1.89,base.r/max(.01,base.g)))'):
    isShoe?'1.-smoothstep(.048,.17,luma)':idx?'1.':'1.-smoothstep(.07,.2,luma)';
  // Keep the scanned trims, gold hardware and embroidery. Use object-space
  // coordinates across UV seams and filter the weave at a distance.
  mat.customProgramCacheKey=()=>'cloth-'+key+idx+'-'+hasGrain;
  mat.onBeforeCompile=s=>{
    original(s);positionVarying(s);
    if(hasGrain){
      s.vertexShader='varying vec2 stitch;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n stitch=uv;');
      s.fragmentShader='varying vec2 stitch;\n'+s.fragmentShader;
    }
    Object.assign(s.uniforms,{clothDye:dye,clothMix:mixDye,finishKind:textile});
    s.fragmentShader=`
      uniform vec3 clothDye;
      uniform float clothMix;
      uniform int finishKind;
      float yarnWave(float a){
        return cos(a)*(1.-smoothstep(1.35,4.2,fwidth(a)));
      }
    `+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 base=diffuseColor.rgb;
      ${lace&&idx?`// The upper edge was cut across the old UV islands.
      // Keep the binding black when changing the colour of the lace.
      base=max(base,vec3(.011,.008,.012));
      float spill=smoothstep(.015,.07,base.r-base.b)*smoothstep(.02,.11,base.r);
      base=mix(base,vec3(.014,.009,.014),spill);`:''}
      ${lace&&!idx?`// The lower lace originally contains baked colour from the scan background.
      float edge=1.-smoothstep(.70,.765,garmentPos.y);
      vec3 underlay=vec3(.175,.099,.206)*clamp(dot(base,vec3(.28,.51,.21))/.21,.04,1.22);
      base=mix(base,underlay,edge*.92);`:''}
      ${isTop&&!idx?`
      vec3 cm=garmentPos*100.;
      float th=atan(abs(cm.x),cm.z-2.71);
      float back=smoothstep(1.17,1.72,th);
      float hem=103.08+.63*smoothstep(1.52,2.32,th)+.035*cos(5.*th);
      float belt=1.-smoothstep(hem-.038,hem+.038,cm.y);
      float clean=back*(1.-smoothstep(104.,104.6,cm.y))*(1.-step(15.,abs(cm.x)));
      vec3 jade=vec3(.013,.027,.019);
      vec3 ivory=vec3(.829,.719,.578);
      vec3 fabric=mix(ivory,base,smoothstep(.26,.53,base.g));
      base=mix(base,mix(fabric,jade,belt),clean);
      // No repeated dyed triangle on either side of the back collar joint.
      float side=atan(abs(cm.x-.57),cm.z+.32);
      float arc=min(side,2.67);
      float center=144.54+1.34*arc-.77*pow(max(0.,arc-1.8),2.);
      float drop=center-cm.y;
      float rear=smoothstep(.32,.69,side)*smoothstep(143.3,144.36,cm.y);
      vec3 rolled=mix(jade,vec3(.68,.445,.174),1.-smoothstep(.039,.10,drop));
      base=mix(base,mix(rolled,fabric,smoothstep(.63,.705,drop)),rear);
      // At the front the piping forks towards the top fastening.
      float neck=smoothstep(143.35,145.,cm.y)*(1.-smoothstep(.32,.69,side));
      float stain=smoothstep(1.19,1.53,base.r/max(.02,base.g))*smoothstep(.095,.24,base.r);
      base=mix(base,vec3(.72,.49,.212),neck*stain);
      `:''}
      ${isTop&&!idx?`
      // Local coordinates on the five original raised frog closures. Keep the
      // crossing threads and hardware separate from the dyeable silk behind them.
      vec4 knot=cm.y>139.4?vec4(.62,141.6,2.93,0.):
                cm.y>133.?vec4(-4.79,136.9,2.77,-.234):
                cm.y>125.?vec4(-8.69,128.94,2.51,.064):
                cm.y>116.?vec4(-6.25,120.05,2.49,.03):vec4(-6.68,111.67,1.855,-.082);
      float u=(cm.x-knot.x)/knot.z, v=cm.y-knot.y-knot.w*(cm.x-knot.x);
      float guard=(1.-smoothstep(1.11,1.17,abs(u)))*(1.-smoothstep(1.27,1.37,abs(v)))*step(3.2,cm.z);
      vec2 wing=vec2((abs(u)-.594)/.414,v/(.654+.216*abs(u)));
      float dist=length(wing);
      float eye=length(vec2(u*knot.z,v));
      float strand=min(dist-1.,(eye-.666)*1.43);
      float inside=1.-smoothstep(-.056,.025,strand);
      // Inward-facing cord shadows and golden thread are part of the clasp.
      // Pale atlas bleed at its rim should follow the surrounding blouse.
      float gilt=smoothstep(1.24,1.79,base.g/max(.008,base.b));
      float shine=smoothstep(.07,.46,base.g);
      float silk=shine*(1.-gilt);
      float rim=(1.-smoothstep(.008,.21,strand))*guard;
      vec3 thread=mix(base,mix(vec3(.012,.021,.016),vec3(.54,.34,.099),gilt),silk*.87);
      base=mix(base,thread,inside*guard);
      base=mix(base,ivory,guard*(1.-inside)*silk*smoothstep(.08,.37,strand)*.36);
      `:''}
      float luma=dot(base,vec3(.2126,.7152,.0722));
      float textileMask=${mask};
      ${isTop&&!idx?'textileMask*=1.-max(rim*max(inside,gilt),rear*(1.-smoothstep(.63,.705,drop)));':''}
      float relative=clamp(luma/${reference},.18,1.44);
      vec3 dyed=clothDye*mix(.14+relative*.86,relative,.45);
      diffuseColor.rgb=mix(base,dyed,textileMask*clothMix);
      vec2 millimetres=vec2(garmentPos.x+.52*garmentPos.z,garmentPos.y)*1000.;
      float a=millimetres.x,b=millimetres.y;
      float warp=yarnWave(3.98*a+.16*sin(b*.54));
      float weft=yarnWave(4.48*b+.24*sin(a*.44));
      float rib=yarnWave(a*1.94+.44*sin(b*2.32));
      float weave=.016*(warp+weft);
      if(finishKind==1)weave=.016*weft;
      if(finishKind==2)weave=.072*(warp+weft)+.034*yarnWave(a*.71+b*.11);
      if(finishKind==3)weave=.111*rib+.054*weft+.032*warp;
      if(finishKind==4||finishKind==6)weave=.026*yarnWave(a*4.32+b*2.38);
      if(finishKind==5)weave=0.;
      ${hasGrain?`
      // The ribs follow the circumference of each turned band.
      float radiusX=stitch.x>100.?1.52:1.;
      vec2 q=vec2(garmentPos.x,garmentPos.z);
      if(stitch.x<90.){
        float y=100.*garmentPos.y;
        float cx=sign(q.x)*mix(22.6-(y-88.)*.217,15.3,smoothstep(108.,127.,y));
        q-=vec2(cx,mix(2.,-1.8,smoothstep(99.,114.,y)))*.01;
      }else{
        q-=vec2(.002,mix(.029,-.01,smoothstep(111.,136.,100.*garmentPos.y)));
      }
      float phase=atan(q.x,radiusX*q.y)*stitch.x;
      float roll=yarnWave(phase+.13*sin(2.08*b));
      float raised=step(90.,stitch.x);
      float wide=atan(q.x,radiusX*q.y)*92.+.16*sin(.23*b+q.x*50.);
      float yarn=raised*(.081*yarnWave(wide)+.023*yarnWave(2.*wide))+stitch.y*(.051*roll+.033*yarnWave(phase*2.+.15*sin(b*1.9))+.024*yarnWave(phase+4.4*b));
      weave+=yarn;
      `:''}
      diffuseColor.rgb*=1.+textileMask*weave;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      if(finishKind!=0){
        float nap=finishKind==1?.285:finishKind==2?.88:finishKind==3?.74:finishKind==5?.19:.95;
        roughnessFactor=mix(roughnessFactor,nap,textileMask);
      }
    `).replace('#include <opaque_fragment>',`
      float grazing=1.-abs(dot(normalize(vViewPosition),normal));
      if(finishKind==4||finishKind==6){
        float fuzz=pow(clamp(grazing,0.,1.),2.05);
        outgoingLight=mix(outgoingLight,outgoingLight*(.78+.21*fuzz)+sqrt(diffuseColor.rgb+.01)*fuzz*.43,textileMask);
      }else if(finishKind==1){
        outgoingLight+=textileMask*sqrt(diffuseColor.rgb)*(.21*pow(max(0.,grazing),1.7)+.086*pow(max(0.,dot(normal,normalize(vec3(-.6,.18,.8)))),13.));
      }
      ${isShoe?`
      // Polished metal has its own highlight, independent of the dye on the upper.
      float glint=pow(max(0.,dot(normal,normalize(vec3(-.36,.51,.79)))),14.);
      float reflection=.44+.19*normal.y+.20*abs(normal.x)+.49*smoothstep(.1,.36,normal.y)+.32*glint;
      outgoingLight=mix(outgoingLight,outgoingLight*reflection+vec3(.32,.29,.25)*glint,1.-textileMask);
      `:''}
      #include <opaque_fragment>
    `);
  };
  return (tone,finish,shape)=>{
    const color=tones[tone][1]||(lace&&shape===1?'#3e688e':null);
    mixDye.value=color?1:0;
    if(color)dye.value.set(color);
    textile.value=finish;
  };
}
