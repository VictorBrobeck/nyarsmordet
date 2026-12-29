
import { readFileSync } from 'node:fs';
import { checkCase, contextFor, solveVisible } from '../nyarsmordet-repo/src/engine/checks';
import { DEFAULT_CONFIG, generateCase } from '../nyarsmordet-repo/src/engine/generator';
import { renderObservation, parseLine } from '../nyarsmordet-repo/src/engine/lines';
import { buildWorldIndex, propSticker } from '../nyarsmordet-repo/src/engine/world';
import { forcedCard, renderForcedCard } from '../nyarsmordet-repo/src/engine/forced-cards';
import { Rng } from '../nyarsmordet-repo/src/engine/core';
const world = JSON.parse(readFileSync('/workspace/nyarsmordet/world.json','utf8'));
const idx = buildWorldIndex(world);
const mode = process.argv[2] ?? 'stats';
const rows:any[] = [];
const cardSamples:string[] = [];
const lenM:number[] = [], lenI:number[] = []; const kindM:Record<string,number>={}, kindI:Record<string,number>={};
for (const players of [4,5,6,8,9,12,14,16]) for (let s=1;s<=20;s++) {
  const c = generateCase(idx, { players, seed: String(s) });
  const lc = contextFor(idx, c);
  const nm = (id:string)=> idx.characters.get(id)?.name.sv ?? id;
  const stickers = c.cast.map(m=>propSticker(idx.characters.get(m.charId)!));
  const dupSt = stickers.length - new Set(stickers).size;
  const mp = c.observations.filter(o=>c.meta[o.id]?.clue==='murdererPresence');
  const mpName = mp.filter(o=>o.person?.via==='name' && o.person.charId===c.solution.murdererId).length;
  const mpTraitUnique = mp.filter(o=>o.person && o.person.via!=='name' && (lc.traitOwners.get((idx.characters.get(o.person.charId)!.traits.find(t=>t.id===o.person!.traitId)!.phrase?.sv)!)??[]).length===1).length;
  const clues:Record<string,number> = {}; for (const o of c.observations){const k=c.meta[o.id]?.clue; if(k) clues[k]=(clues[k]??0)+1;}
  const herr = c.observations.filter(o=>o.herringId).length;
  const fals = c.observations.filter(o=>c.meta[o.id]?.isFalse).length;
  const rep = checkCase(idx,c,DEFAULT_CONFIG);
  const per = new Map<string,number>(); for (const o of c.observations) per.set(o.ownerId,(per.get(o.ownerId)??0)+1);
  const bad10 = [...per.values()].filter(v=>v!==10).length + (per.size!==players?1:0);
  // forced cards: query murder room, window around murder
  const q = { room: c.solution.murderRoom, window: { from: c.solution.murderMinute-10, to: c.solution.murderMinute+10 } };
  for (const m of c.cast) {
    const card = forcedCard(idx,c,lc,DEFAULT_CONFIG,m.charId,q,[],new Rng(s*31+m.charId.length));
    const txt = renderForcedCard(idx,c,card,'sv');
    if (m.role==='murderer'){lenM.push(txt.length);kindM[card.kind]=(kindM[card.kind]??0)+1;} else {lenI.push(txt.length);kindI[card.kind]=(kindI[card.kind]??0)+1;}
    if (players===14 && s<=2) cardSamples.push((m.role==='murderer'?'[M] ':m.role==='accomplice'?'[A] ':'    ')+card.kind+': '+txt);
  }
  rows.push({players,s,att:c.attempts,mm:idx.clock.toClock(c.solution.murderMinute),win:c.solution.window.to-c.solution.window.from,noAlibi:c.noAlibi.length,acc:!!c.solution.accompliceId,dupSt,mp:mp.length,mpName,mpTraitUnique,clues:JSON.stringify(clues),herr,fals,ok:rep.ok?'OK':rep.failures.join('|'),bad10, room:c.solution.murderRoom, weapon:c.solution.weaponId, victim:c.victimId, murderer:c.solution.murdererId});
}
console.log(JSON.stringify({rows,cardSamples,lenM,lenI,kindM,kindI}));
