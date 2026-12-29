
import { readFileSync } from 'node:fs';
import { generateCase } from '../nyarsmordet-repo/src/engine/generator';
import { buildWorldIndex } from '../nyarsmordet-repo/src/engine/world';
const world = JSON.parse(readFileSync('/workspace/nyarsmordet/world.json','utf8'));
const idx = buildWorldIndex(world);
const [p,s,who] = process.argv.slice(2);
const c = generateCase(idx, { players: Number(p), seed: s });
const rooms = world.house.rooms.map((r:any)=>r.id);
const id = who==='M'? c.solution.murdererId : who;
const pos = c.positions[id]; let prev=''; const out:string[]=[];
pos.forEach((r:number,m:number)=>{ if(rooms[r]!==prev){ out.push(idx.clock.toClock(m)+' '+rooms[r]); prev=rooms[r]; } });
console.log(id, 'murder', idx.clock.toClock(c.solution.murderMinute), 'discovery', idx.clock.toClock(c.discoveryMinute));
console.log(out.join(' | '));
