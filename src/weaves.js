// One seamless 4.4 cm repeat. The 3D cloth and swatch samples read the same
// packed coverage, extra yarn, fibre reflection and slope at different scales.
import * as T from 'three';
const size=256,tiles=new Map(),tau=2*Math.PI;
const sat=n=>Math.max(0,Math.min(1,n));
const wrap=x=>x-Math.floor(x+.5);
const line=(x,w,aa=.034)=>sat((w-Math.abs(wrap(x)))/aa+.5);
const hash=(x,y)=>{const a=Math.sin(53*x+283*y)*7851;return a-Math.floor(a)};

function motif(id,u,v,p,k){
  let cover=1,fill=0,light=0,slope=0;
  switch(id){
    case 1:{ // crossed wraps around the core
      const turn=tau*(32*u+.136*Math.sin(tau*28*v));
      light=.15+.14*Math.cos(turn);
      slope=.12*Math.sin(turn);
      break;
    }
    case 2:{
      const a=4*u+3*v,b=4*u-3*v;
      const strand=Math.max(line(a,.048,.027),line(b,.048,.027));
      cover=.042+.958*strand;
      fill=.36*strand+.35*line(a,.06)*line(b,.06);
      light=.67*Math.max(line(a+.013,.012,.02),line(b+.013,.012,.02));
      slope=.45*strand*(Math.sin(tau*a)+Math.sin(tau*b));
      break;
    }
    case 3:{
      // Stagger two sizes of guipure rosette on a fine diagonal ground.
      // Hollow centres and narrow picot edges remain visible in close-up.
      const flower=(x,y,scale,phase)=>{
        const r=Math.hypot(x,y)*scale,a=Math.atan2(y,x)+phase+r*1.72;
        const petal=.5+.5*Math.cos(5*a+.46*Math.sin(8*r));
        const rim=.119+.116*petal;
        const edge=sat(1.59-Math.abs(r-rim)*100);
        const scallop=sat(1.28-Math.abs(r-rim-.029)*83)*(.55+.45*Math.cos(26*a));
        const inner=sat((rim-r)*59)*sat((r-.064)*52);
        const veins=line(a*15/tau,.139,.13)*inner;
        const eye=sat(1.53-Math.abs(r-.054)*101)+sat((.023-r)*120);
        return sat(.07*inner+.33*veins+.72*edge+.75*eye+.48*scallop);
      };
      const a=flower(wrap(u-.24),wrap(v-.29),.93,.2);
      const b=flower(wrap(u-.74),wrap(v-.75),1.23,1.12);
      const stem=wrap(u-.5+.158*Math.cos(tau*v+.06));
      const sprig=wrap(u+.074*Math.cos(tau*v-.75));
      const leaf=(x,y,lean)=>{
        const s=Math.hypot((x-lean*y)*21,y*8.5);
        return .56*sat((1.13-s)*10)+.21*sat(1.-s*3);
      };
      const buds=Math.max(leaf(wrap(u-.77),wrap(v-.29),-.61),
        leaf(wrap(u-.925),wrap(v-.28),.37),leaf(wrap(u-.27),wrap(v-.75),-.85));
      const vine=Math.max(line(stem,.009,.01),line(sprig,.009,.01));
      const net=Math.max(line(10*u+9*v,.047,.04),line(10*u-9*v,.047,.04));
      cover=.29+.63*net;
      fill=sat(a+b+.52*vine+buds);
      light=.38*fill+.16*net;
      break;
    }
    case 4:{
      const y=v*4,x=u*4+.5*Math.floor(y);
      const r=Math.hypot(wrap(x),wrap(y-.5));
      fill=sat((.131-r)*39);
      light=.23*fill;
      break;
    }
    case 5:{
      const x=u*12,y=v*12,i=Math.floor(x),j=Math.floor(y);
      const dx=(x-i-.22-.56*hash(i,j)),dy=(y-j-.22-.56*hash(j+1,i));
      const g=hash(i+3,j+5);
      light=(.48+.52*g)*sat(1.75-Math.hypot(dx,dy)*12);
      slope=light*(hash(j,i+1)-.5);
      break;
    }
    case 6:{
      const q=tau*(16*u+.052*Math.sin(tau*v*26));
      const rib=.5+.5*Math.cos(q);
      cover=.68+.32*rib;fill=.37*rib;
      slope=.98*Math.sin(q);
      light=.29*rib;
      break;
    }
    case 7:light=.36+.09*Math.sin(tau*21*u);break;
    case 8:{
      const stripe=line(u*4,.047,.018);
      const seam=line(u*4+.091,.012,.015);
      fill=stripe*.85+seam*.54;
      light=.3*seam+.17*stripe;
      slope=.44*(seam-stripe);
      break;
    }
  }
  p[k]=255*cover;p[k+1]=255*fill;p[k+2]=255*light;p[k+3]=128+127*slope;
}

export function knitTile(id){
  if(tiles.has(id))return tiles.get(id);
  const data=new Uint8Array(size*size*4);
  for(let y=0,k=0;y<size;y++)for(let x=0;x<size;x++,k+=4)
    motif(id,(x+.5)/size,(y+.5)/size,data,k);
  const tile=new T.DataTexture(data,size,size);
  tile.wrapS=tile.wrapT=T.RepeatWrapping;
  tile.magFilter=T.LinearFilter;tile.minFilter=T.LinearMipMapLinearFilter;
  tile.generateMipmaps=true;tile.anisotropy=4;tile.needsUpdate=true;
  tiles.set(id,tile);
  return tile;
}

// Miniature swatches laid over a warm card under a strip light. Repaint only
// on colour change. The controls remain readable even at 0 D or zero gloss.
export function paintSample(canvas,id,dye){
  const map=knitTile(id).image.data;
  const ctx=canvas.getContext('2d'),w=canvas.width=384,h=canvas.height=108;
  const out=ctx.createImageData(w,h),pixels=out.data;
  const rgb=dye.sample.slice(1).match(/../g).map(s=>parseInt(s,16)),base=[175,136,111];
  const gloss=[.25,.34,.1,.17,.13,.29,.15,.62,.19][id];
  for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k+=4){
    const v=j/h,u=i/w,t=u+.113*v+.033*Math.sin(7*u+v*2);
    const x=Math.floor(512*(u+.018*Math.sin(6*u+v*2)))%size;
    const y=Math.floor(17+j*1.54+8*Math.sin(6*u))%size;
    const a=(y*size+x)*4;
    const cover=map[a]/255,fill=map[a+1]/255,light=map[a+2]/255,slope=(map[a+3]-128)/127;
    const mix=sat(cover*.87+.88*fill);
    const shade=.77+.17*Math.cos(12*t)+.055*Math.sin(t*21)+.16*slope;
    const strip=Math.exp(-(((t-.49)/(id===7?.052:.135))**2))+.43*Math.exp(-(((t-1)/.1)**2));
    const sheen=(gloss*strip+.088*light+(id===5?.76*light:0))*(1-.63*fill);
    const grain=(hash(i,j)-.5)*6+1.7*Math.cos(.6*i+.9*Math.sin(j));
    for(let c=0;c<3;c++){
      const thread=rgb[c]*shade+sheen*(250-rgb[c]*.41)+17*slope;
      pixels[k+c]=((1-mix)*base[c]*(.47+.56*shade+.33*strip)+thread*mix)*(1-.16*fill)+grain;
    }
    pixels[k+3]=255;
  }
  ctx.putImageData(out,0,0);
}
