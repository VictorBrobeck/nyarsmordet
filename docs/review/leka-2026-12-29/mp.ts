
import { readFileSync } from 'node:fs';
import { generateCase } from '../nyarsmordet-repo/src/engine/generator';
import { buildWorldIndex } from '../nyarsmordet-repo/src/engine/world';
import { timeInterval } from '../nyarsmordet-repo/src/engine/lines';
const world = JSON.parse(readFileSync('/workspace/nyarsmordet/world.json','utf8'));
const idx = buildWorldIndex(world);
const rooms = world.house.rooms.map((r:any)=>r.id);
let tot=0, towardAfter=0, backBefore=0, notMatchingPos=0; const ex:string[]=[]; let foundBeforeMurderPresence=0;
for (const players of [4,6,9,14,16]) for (let s=1;s<=40;s++){
  const c = generateCase(idx,{players,seed:String(s)});
  const mid = c.solution.murdererId; const pos = c.positions[mid];
  for (const o of c.observations){ if(c.meta[o.id]?.clue!=='murdererPresence') continue; tot++;
    const iv = timeInterval(o.time, idx); const toward = /headed|hurried|slipped/.test(o.templateId);
    // when did murderer actually transition between o.room and o.room2?
    let tr:number[]=[]; for(let m=1;m<pos.length;m++){ const a=rooms[pos[m-1]], b=rooms[pos[m]]; if(toward? (a===o.room&&b===o.room2):(a===o.room2&&b===o.room)) tr.push(m); }
    const ok = tr.some(m=>m>=iv.from && m<=iv.to);
    if(!ok){ notMatchingPos++; if(ex.length<6) ex.push(players+'/'+s+' '+o.templateId+' iv '+idx.clock.toClock(iv.from)+'-'+idx.clock.toClock(iv.to)+' transitions '+tr.map(m=>idx.clock.toClock(m)).join(',')+' murder '+idx.clock.toClock(c.solution.murderMinute)+' found '+idx.clock.toClock(c.discoveryMinute)); }
    if (iv.from > c.discoveryMinute) foundBeforeMurderPresence++;
  }
}
console.log({tot,notMatchingPos,foundBeforeMurderPresence}); console.log(ex.join('\n'));
