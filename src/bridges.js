// Geometry is in metres, the knit profiles and circumferences are in cm.
// Each material column has two independent lips, even across the UV seam.
import {solveTear} from './textiles.js';
const sat=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=sat(x);return x*x*(3-2*x)};
const decay=(d,len)=>Math.exp(-d/len)*sat((8.2-d)*.48);

// Overlapping runs on the very same wale share one physical pair of rims.
function profilesFor(cuts,yarn,C,step,range){
  const out=[];
  const runs=cuts.map(c=>({c,rows:solveTear(c,yarn,C[c.j],step,range)}))
    .filter(run=>run.rows.length);
  // A later, longer run can start above the first one. Order by the
  // actual tip to keep indices contiguous when their ranges overlap.
  runs.sort((a,b)=>a.c.i-b.c.i||a.rows[0].j-b.rows[0].j||a.c.j-b.c.j);
  for(const {c,rows} of runs){
    for(const r of rows)r.source=c;
    const prev=out.at(-1);
    if(prev?.c.i!==c.i||prev.rows.at(-1).j<=rows[0].j){
      out.push({c,rows});continue;
    }
    for(const r of rows){
      const k=r.j-prev.rows[0].j,a=prev.rows[k];
      if(!a){prev.rows.push(r);continue}
      if(!r.w)continue;
      // A surviving run cannot cover a second opening on this wale.
      const widest=r.w>a.w?r:a;
      if(a.w){
        widest.ladder=Math.min(a.ladder,r.ladder);
        widest.t=Math.min(a.t,r.t);
        widest.dist=Math.min(a.dist,r.dist);
      }
      prev.rows[k]=widest;
    }
  }
  return out;
}

export function makeCourses(U,H,step,C,range){
  const wrap=i=>(i%U+U)%U;
  const gone=new Uint8Array(U*H);
  const bands=[],caps=[],breaks=[];
  const lengths=new Float64Array(U+1);
  const remap=new Float32Array(2*U*(H+1));
  const curl=new Float32Array(remap.length);
  const first=(i,j)=>2*(j*U+wrap(i));
  const left=(i,j)=>first(i-1,j)+1;
  function layout(cuts,yarn){
    gone.fill(0);remap.fill(0);curl.fill(0);
    bands.length=caps.length=breaks.length=0;
    const profiles=profilesFor(cuts,yarn,C,step,range);
    const courses=[];
    for(const c of cuts)for(const join of c.joins||[]){
      const {to,at,top,bottom,progress}=join;
      const lo=at-Math.max(1,Math.round(top*progress));
      const hi=at+Math.max(1,Math.round(bottom*progress));
      const count=wrap(to-c.i);
      breaks.push({start:c.i,count,lo,hi});
      for(let j=lo;j<hi;j++)for(let k=0;k<count;k++)gone[j*U+wrap(c.i+k)]=1;
      for(const dir of [-1,1]){
        const j=dir===-1?lo:hi;
        const ids=[];
        for(let k=0;k<=count;k++)ids.push(k===count?left(c.i+k,j):first(c.i+k,j));
        caps.push({ids,dir,seed:c.seed+j,j,i:c.i,count,progress});
      }
    }
    for(const {c,rows} of profiles)for(const r of rows){
      if(r.w<1e-6)continue;
      const {j}=r,p=j*U+c.i,l=j*U+wrap(c.i-1);
      r.hideA=gone[l]&&gone[l-U];
      r.hideB=gone[p]&&gone[p-U];
      const entry={c:r.source,r,spread:3.6+Math.max(r.left,r.right)*.69};
      (courses[j]??=[]).push(entry);
    }
    for(let j=0;j<courses.length;j++){
      const row=courses[j];
      if(!row)continue;
      const unit=C[j]/U;
      // Small tips ride on the displaced surface of larger neighbouring
      // openings. Avoid snapping them back to their original meridian.
      for(const e of row){
        let drift=0;
        if(row.length>1&&e.r.w<.85)for(const other of row){
          if(other===e)continue;
          const x=(wrap(e.c.i-other.c.i+U/2)-U/2)*unit;
          drift+=(x>0?other.r.right:-other.r.left)*decay(Math.abs(x),other.spread);
        }
        e.drift=drift*(1-smooth(e.r.w/.85));
      }
      // Reserve room for every roll before compressing either side.
      // Bounding the centre drift jointly prevents a third opening
      // from forcing the two lips of a small neighbouring slit to cross.
      for(let q=0;q<row.length;q++){
        const a=row[q],b=row[(q+1)%row.length];
        const gap=(wrap(b.c.i-a.c.i)||U)*unit;
        a.r.r=Math.min(a.r.r,.17*gap);
        b.r.r=Math.min(b.r.r,.17*gap);
      }
      for(let q=0;q<row.length;q++){
        const a=row[q],b=row[(q+1)%row.length];
        const gap=(wrap(b.c.i-a.c.i)||U)*unit;
        a.space=gap-Math.min(gap*.64,Math.max(.095,(a.r.r+b.r.r)*1.28+.04));
        const free=Math.max(0,a.space-1.12*(a.r.r+b.r.r));
        const demand=Math.max(0,a.drift)+Math.max(0,-b.drift);
        if(demand>free){
          if(a.drift>0)a.drift*=free/demand;
          if(b.drift<0)b.drift*=free/demand;
        }
      }
      // Lay out each intact arc exactly once, between consecutive openings.
      // Integrate positive rest lengths and normalise to the space left by
      // the two lips. No vertex ever switches to a competing displacement.
      for(let q=0;q<row.length;q++){
        const a=row[q],b=row[(q+1)%row.length],i=a.c.i;
        const n=wrap(b.c.i-i)||U,gap=n*unit;
        const reserveA=Math.min(a.r.right,1.12*a.r.r),reserveB=Math.min(b.r.left,1.12*b.r.r);
        const avail=a.space-a.drift+b.drift-reserveA-reserveB;
        const factor=sat(avail/Math.max(1e-8,a.r.right+b.r.left-reserveA-reserveB));
        const from=reserveA+(a.r.right-reserveA)*factor+a.drift;
        const to=reserveB+(b.r.left-reserveB)*factor-b.drift;
        const width=gap-from-to;
        if(n<U&&width<1.5&&!a.r.hideB&&!b.r.hideA){
          const ids=[];
          for(let k=0;k<=n;k++)ids.push(k===n?left(i+n,j):first(i+k,j));
          bands.push({j,i,n,ids,width,gap,a:a.c,b:b.c,
            open:a.r.ladder<.3&&b.r.ladder<.3&&!gone[j*U+i]&&!gone[(j-1)*U+i]});
        }
        const da=decay(gap,a.spread),db=decay(gap,b.spread);
        let last=from;
        lengths[0]=0;
        for(let k=1;k<=n;k++){
          const x=k*unit;
          const s=x+from*(decay(x,a.spread)-da)/(1-da)
                   -to*(decay(gap-x,b.spread)-db)/(1-db);
          lengths[k]=lengths[k-1]+Math.max(.15*unit,s-last);
          last=s;
        }
        for(let k=0;k<=n;k++){
          const d=(from+width*lengths[k]/lengths[n])/unit-k;
          // Duplicate vertices belong to adjacent panels. Leave each of
          // the two banks of a real slit independent.
          if(k<n)remap[first(i+k,j)]=d;
          if(k>0)remap[left(i+k,j)]=d;
        }
      }
    }
    // A severed end curls back most at the two corners. Fade the turn
    // along surviving yarn and taper the curve on very narrow strands.
    for(const {j,i,count,dir,progress,seed} of caps){
      const span=count+remap[left(i+count,j)]-remap[first(i,j)];
      const round=sat(span*C[j]/U/.8);
      for(let k=0;k<=count;k++){
        const t=k/count;
        const bow=.74+round*(1.12-1.45*Math.sqrt(4*t*(1-t))+.12*Math.sin(t*7+seed));
        for(let h=0;h<6;h++){
          const y=j+dir*h;
          if(!courses[y]?.some(e=>e.c.i===i)||!courses[y].some(e=>e.c.i===wrap(i+count)))break;
          const amount=dir*bow*smooth(1-h/6)*progress;
          if(k<count)curl[first(i+k,y)]=amount;
          if(k>0)curl[left(i+k,y)]=amount;
        }
      }
    }
    return profiles;
  }
  function at(grip){
    const j=Math.round(grip.s/step),col=grip.panel??Math.floor(grip.u*U);
    return bands.find(b=>b.j===j&&b.open&&wrap(col-b.i)<b.n&&
      !b.a.joins?.some(link=>link.to===b.b.i&&link.row===b.b.j));
  }
  function join(b,yarn){
    // Retain both source outlines. Store only the failed span in material
    // coordinates so changing the dye or thickness cannot heal a tear.
    const {a,b:other,j}=b;
    const span=Math.max(3,Math.round((1.80+1.50*yarn.compliance+.42*(1-sat(b.width/1.5)))/step));
    const extent=dir=>{
      let k=1;
      while(k<span&&bands.some(r=>r.j===j+dir*(k+1)&&r.a===a&&r.b===other&&r.open))k++;
      return k;
    };
    const link={at:j,to:other.i,row:other.j,top:extent(-1),bottom:extent(1),progress:0};
    a.joins=[...(a.joins||[]),link];
    for(const c of [a,other]){
      const span=Math.max(c.j-j+link.top,j+link.bottom-c.j);
      c.minHalf=Math.max(c.minHalf||0,(span+1)*step/.92);
    }
    return link;
  }
  return {layout,remap,curl,gone,bands,caps,breaks,at,join};
}

// Keep the original cuts for undo, material changes and re-picking, but
// report one visible opening per connected group, including chains.
export function openingCount(cuts){
  const owner=new Map(cuts.map(c=>[c,c]));
  function find(c){
    while(owner.get(c)!==c)c=owner.get(c);
    return c;
  }
  for(const c of cuts)for(const link of c.joins||[]){
    const other=cuts.find(b=>b.side===c.side&&b.i===link.to&&b.j===link.row);
    if(other)owner.set(find(other),find(c));
  }
  return new Set(cuts.map(find)).size;
}
