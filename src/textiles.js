// Artistic hosiery presets. Measurements for the local tear solver are cm,
// except roll radius and fibre radius (mm); force and damping are relative.
const preset=(d,label,optical,load,rupture)=> {
  const [depth,limb,sheen,velvet,lighten,knit]=optical;
  const [force,compliance,spring,loss,stiffness]=load;
  // rail is the run half-width as a fraction of the relaxed opening.
  const [width,height,power,radius,run,rail,pitch,fibre,fold,fray]=rupture;
  return {d,label,depth,limb,sheen,velvet,lighten,knit,force,compliance,spring,loss,stiffness,
    width,height,power,radius,run,rail,pitch,fibre,fold,fray};
};
export const yarns=[
  preset(5,  '轻薄透肤', [.124,.54,.90,0,.16,.48],  [.66,1.17,34,.63,.15], [.54,1.0,.91,.18,4.6,.64,.114,.033,.14,.20]),
  preset(10, '夏日薄透', [.39,.92,1.08,.01,.22,.94],[.82,1.1,32,.58,.20], [.82,1.08,.78,.35,5.3,.79,.143,.042,.30,.30]),
  preset(15, '轻盈薄透', [.79,1.09,1.03,.045,.35,.97],[.91,1.05,30,.56,.245], [.91,1.05,.74,.48,4.7,.7835,.159,.0485,.39,.35]),
  preset(20, '自然透肤', [1.19,1.26,.98,.08,.48,1], [1,1,28,.54,.29], [1,1.02,.70,.61,4.1,.777,.175,.055,.48,.40]),
  preset(40, '半透天鹅绒',[3.4,.83,.49,.57,.43,1], [1.18,.89,25,.54,.42], [1.15,.98,.57,.83,1.85,.462,.134,.072,.65,.60]),
  preset(60, '微透天鹅绒',[5.94,.32,.29,.80,.31,1.14],[1.35,.78,23,.60,.57], [1.23,.91,.54,1.04,0,0,0,.083,.81,.73]),
  preset(80, '厚实哑光', [12,0,.19,.92,0,1.19],      [1.53,.68,21,.68,.68], [1.32,.90,.50,1.24,0,0,0,.107,.95,.9]),
  preset(100,'加厚针织', [16,0,.16,1,0,1.32],        [1.73,.59,19,.72,.78], [1.38,.87,.48,1.50,0,0,0,.128,1.27,1.28])
];
export const dyes=[
  {name:'墨黑',rgb:[.067,.061,.073],sample:'#27262b',kind:0},
  {name:'烟灰',rgb:[.29,.28,.31],sample:'#726f75',kind:0},
  {name:'可可棕',rgb:[.319,.183,.126],sample:'#805243',kind:0},
  {name:'香槟裸肤',rgb:[.837,.650,.523],sample:'#deb192',kind:1},
  {name:'珍珠白',rgb:[.97,.968,.949],sample:'#f7f5ee',kind:2},
  {name:'烟熏咖',rgb:[.308,.245,.215],sample:'#70564a',kind:0},
  {name:'勃艮第红',rgb:[.439,.052,.154],sample:'#8f1e41',kind:0},
  {name:'钴蓝',rgb:[.085,.22,.73],sample:'#3156d8',kind:0},
  {name:'薄荷绿',rgb:[.274,.815,.648],sample:'#68deb6',kind:0},
  {name:'芭比粉',rgb:[.947,.165,.551],sample:'#f1469e',kind:0}
];
// The slider also reaches the 0D and 120D endpoints. Interpolate in
// denier space, keeping the spacing of surviving rungs finite as runs vanish.
const anchors=[
  preset(0,  '极致隐形', [0,.073,.02,0,0,0],         [.53,1.24,37,.69,.11], [.15,.85,1.05,.042,3.1,.39,.152,.018,.02,.06]),
  ...yarns,preset(120,'厚绒针织',[19,0,.132,1,0,1.43],
  [1.87,.55,18,.74,.84],[1.4,.85,.46,1.62,0,0,0,.144,1.36,1.4])];
export function getYarn(value){
  if(!Number.isFinite(+value))return yarns[3];
  const d=Math.min(120,Math.max(0,Math.round(+value)));
  const i=anchors.findIndex(a=>a.d>=d),b=anchors[i];
  if(b.d===d)return b;
  const a=anchors[i-1],t=(d-a.d)/(b.d-a.d),m={...a};
  for(const k in a)if(typeof a[k]==='number')m[k]=mix(a[k],b[k],t);
  m.d=d;m.label=t<.5?a.label:b.label;
  if(!b.pitch)m.pitch=a.pitch;
  return m;
}

// The presets tune the same local cloth solver as the thickness control.
// Stretch & gloss are user-facing values. Remaining multipliers adjust fabric
// weight, surface relief, extension at break and the length of a dropped wale.
export const weaves=[
  {name:'细旦尼龙',note:'织面细密轻薄，拉伸时均匀变透。',elasticity:50,shine:42,depth:1,knit:1,strength:1,run:1},
  {name:'高弹包芯丝',note:'弹性芯纱包裹细丝，延展充分，松手回弹快。',elasticity:87,shine:35,depth:1.16,knit:1.08,strength:1.13,run:.78},
  {name:'菱形网眼',note:'斜向网孔随拉伸张开，交叉处保留较厚的丝束。',elasticity:76,shine:24,depth:1.45,knit:.54,strength:.89,run:.48},
  {name:'蕾丝提花',note:'花纹与细网交织，花瓣处厚实，网底更透。',elasticity:39,shine:29,depth:.83,knit:.79,strength:.95,run:.56},
  {name:'波点薄纱',note:'轻透纱底上织入小圆点，拉伸时圆点随布面延展。',elasticity:47,shine:26,depth:.58,knit:.65,strength:.89,run:1.09},
  {name:'珠光闪丝',note:'闪丝散落在织面上，转动视角可见细碎珠光。',elasticity:52,shine:66,depth:.86,knit:.77,strength:.98,run:.94},
  {name:'细罗纹针织',note:'纵向凸棱分散拉力，松手后回缩，强拉时易纵向跑圈。',elasticity:63,shine:22,depth:1.32,knit:1.34,strength:1.04,run:1.19},
  {name:'油光超薄丝',note:'纤薄平滑，光带随视角移动，延伸时更加通透。',elasticity:56,shine:90,depth:.52,knit:.39,strength:.81,run:1.14},
  {name:'法式细竖纹',note:'细条纹沿经向排列，横向拉伸时纹距随之变宽。',elasticity:44,shine:38,depth:.81,knit:.86,strength:1.01,run:1.08}
];
export function makeYarn(d,id,elasticity=weaves[id].elasticity,shine=weaves[id].shine){
  const base=getYarn(d),w=weaves[id],stretch=(elasticity-50)/50;
  return {...base,weave:id,elasticity,shine,depth:base.depth*w.depth,
    limb:base.limb*Math.sqrt(w.depth),knit:base.knit*w.knit,
    sheen:base.sheen*shine/42,force:base.force*w.strength*(1+.22*stretch),
    compliance:base.compliance*(1+.28*stretch),spring:base.spring*(1+.20*stretch),
    loss:Math.min(.92,base.loss*(1-.14*stretch)),run:base.run*w.run};
}
const sat=x=>Math.max(0,Math.min(1,x));
const smooth=x=>sat(x)**2*(3-2*sat(x));
const mix=(a,b,t)=>a+(b-a)*t;
export const noise=x=>{const a=Math.sin(x*381.167+7.17)*9281.32;return a-Math.floor(a)};

// Analytic response of an underdamped spring to a sudden release of tension.
// Evaluated in real seconds, so long frames on a phone do not change the result.
export function recoil(yarn,t){
  const w=yarn.spring, z=yarn.loss, wd=w*Math.sqrt(1-z*z);
  return 1-Math.exp(-z*w*t)*(Math.cos(wd*t)+z*w/wd*Math.sin(wd*t));
}
// Width is measured on the relaxed fabric in cm. The base drag range
// already includes material.force. A thicker bridge also tolerates more
// load before failure. Normal pull mode always honours the auto switch.
export function bridgeLimit(m,width,tearMode){
  const fragile=1-smooth(width/.30);
  if(!tearMode)return .995-.24*fragile*(1-.8*m.velvet);
  const band=.26+.14*smooth(width/.30)+.22*smooth((width-.30)/.50)+.16*smooth((width-.80)/.70);
  return Math.min(.98,band*(.87+.37*m.velvet));
}
export function cutSize(c,m,girth){
  const {kind:k,scale:s}=c,heavy=smooth((m.d-20)/60),load=c.strain??.5;
  const half=Math.max(c.minHalf||0,[4.05,2.86,3.63][k]*m.height*s*(1+.09*load));
  const breadth=[1.05,1.68,.83][k]*m.width*s*(.91+.15*load)*Math.min(1,girth/27);
  // Broken wales can ladder in fine material. In heavy knits an '抽丝' is
  // a narrow snag with short broken ends, with no transparent run.
  const run=m.run*[1,.76,1.53][k]*Math.pow(s,1.13);
  const exponent=m.power+[.08,-.09,.135][k]*(1-.55*heavy);
  return {half,breadth,run,exponent};
}

// Open two independent strips of the cylindrical fabric. The released lateral
// tension is balanced by neighbouring intact courses above and below the cut.
// The left and right edge strips are relaxed independently under mild shear.
export function solveTear(c,m,girth,step,range){
  const {half,breadth,run,exponent}=cutSize(c,m,girth);
  if(half<.06)return [];
  const {seed,j:origin,kind:k}=c;
  const shear=c.shear||0;
  const lo=Math.max(Math.floor(range[0]/step),origin-Math.ceil((half+run)/step));
  const hi=Math.min(Math.ceil(range[1]/step),origin+Math.ceil((half+run)/step));
  const out=[];
  for(let j=lo;j<=hi;j++){
    const y=(j-origin)*step,q=y/half,t=Math.abs(q);
    const bound=smooth(Math.min((j*step-range[0]),(range[1]-j*step))/1.1);
    const dist=run>0?sat((Math.abs(y)-half)/run):1;
    const stop=j===lo||j===hi;
    const release=stop?0:Math.pow(Math.max(0,1-q*q),exponent);
    const elastic=breadth*release*(1-.065*q+.042*Math.sin(y*1.65+seed)+.014*Math.sin(y*3.42-seed));
    // The freed columns remain nearly parallel until the undamaged loops
    // catch them. Ease over from the open slit before its tip closes.
    const ladder=run>0?smooth((t-.60)/.33):0;
    const rail=run>0&&!stop?breadth*m.rail*[1,.998,1.11][k]*
      (1-.092*dist)*(1-smooth((dist-.67)/.33))*(1+.013*Math.sin(y*2.5+seed)):0;
    const widthBlend=smooth((t-(m.d>=40?.62:.465))/.36);
    const w=(run?mix(elastic,rail,widthBlend):elastic)*bound;
    const waviness=.066*Math.sin(y*1.13+seed)+.032*Math.sin(y*2.58+1.8*seed);
    const slip=waviness*(1-.84*ladder)+.17*shear*Math.max(-1,Math.min(1,q));
    const r=m.radius*.1*Math.min(1,Math.sqrt(c.scale))*bound*(1-.94*ladder);
    const fold=(1-.94*ladder)*m.fold*Math.min(1,w*2.4);
    out.push({j,y,w,ladder,dist,t,r,fold,left:w*(1-slip),right:w*(1+slip)});
  }
  if(out.length<3)return [];
  for(const lip of ['left','right']){
    const target=out.map(r=>r[lip]);
    const stiffness=m.stiffness*(.17/step)**2;
    for(let pass=0;pass<5;pass++){
      for(let j=1;j<out.length-1;j++){
        const row=out[j],k=stiffness*(1-.55*row.ladder)+
          (run>0?1.1*smooth(1-Math.abs(Math.abs(row.y)-half)/.87):0);
        row[lip]=(target[j]+k*(out[j-1][lip]+out[j+1][lip]))/(1+2*k);
      }
    }
  }
  for(const row of out){
    row.w=.5*(row.left+row.right);
    row.r=Math.min(row.w*.42,row.r*(1+.13*Math.sin(row.y*8.1+seed)+.047*Math.sin(row.y*19)));
  }
  return out;
}
