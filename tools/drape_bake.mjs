// Cache the default cloth response into native Actions and scrubbable poses.
import {readFileSync} from 'node:fs';
import {Matrix4} from 'three';
import {createDrape} from '../src/garment-physics.js';

const {spec,frames,fps}=JSON.parse(readFileSync(0,'utf8'));
const bones=Object.fromEntries(Object.keys(frames[0]).map(k=>[k,{matrixWorld:new Matrix4()}]));
const cloth=createDrape(spec);
const cache=frames.map((frame,i)=>{
  for(const k in frame)bones[k].matrixWorld.fromArray(frame[k]);
  if(!i){
    cloth.advance(bones,0);
    for(let j=0;j<12;j++)cloth.advance(bones,1/fps);
  }
  const result=cloth.advance(bones,1/fps);
  // The native timeline abuts five different takes at the neutral pose.
  // Live loops retain inertia and do not use this end taper.
  const t=Math.min(1,(frames.length-1-i)/(fps*.32));
  const gain=i===0?0:t*t*(3-2*t);
  return result.flatMap(({delta})=>delta.toArray().map(v=>gain*v));
});
process.stdout.write(JSON.stringify(cache));
