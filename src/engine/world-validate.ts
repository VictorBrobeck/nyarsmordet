// Validering av en världsfil: JSON Schema (ajv, strikt) + semantiska kontroller som schemat inte kan uttrycka.
import Ajv2020Module from 'ajv/dist/2020.js';
import schema from '../../docs/world/world.schema.json';
import { ANCHOR_REF_RE } from './core';
import {
  buildWorldIndex,
  honorificMatches,
  isExtraSticker,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type ObservationType,
  type Placeholder,
  type World,
} from './world';

export interface WorldValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** Max antal spelare som världen klarar (olika prop-stickers, antal karaktärer, 16). */
  maxPlayers: number;
}

type AjvCtor = new (opts: Record<string, unknown>) => {
  compile: (s: unknown) => ((d: unknown) => boolean) & { errors?: { instancePath: string; message?: string }[] | null };
};
const Ajv2020 = ((Ajv2020Module as unknown as { default?: AjvCtor }).default ?? Ajv2020Module) as unknown as AjvCtor;

let compiled: ReturnType<InstanceType<AjvCtor>['compile']> | null = null;
function schemaValidator() {
  if (!compiled) compiled = new Ajv2020({ allErrors: true, strict: true }).compile(schema);
  return compiled;
}

const PLACEHOLDER_RE = /\{([a-zA-Z0-9]+)\}/g;
const REQUIRED_TYPES: ObservationType[] = ['movement', 'presence', 'sound', 'lastSeen', 'foundDead', 'objectMissing'];

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER_RE)].map((m) => m[1] as string);
}

export function validateWorld(data: unknown, knownStickers?: readonly string[]): WorldValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const validate = schemaValidator();
  if (!validate(data)) {
    for (const e of validate.errors ?? []) errors.push(`schema ${e.instancePath || '/'}: ${e.message ?? 'fel'}`);
    return { ok: false, errors, warnings, maxPlayers: 0 };
  }
  const world = data as World;
  const roomIds = new Set(world.house.rooms.map((r) => r.id));
  const anchorIds = new Set(world.anchors.map((a) => a.id));
  const objectIds = new Set([...world.props.map((p) => p.id), ...world.weapons.map((w) => w.id)]);

  const dupes = (label: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) errors.push(`${label}: dubblett-id ${id}`);
      seen.add(id);
    }
  };
  dupes('rum', world.house.rooms.map((r) => r.id));
  dupes('karaktärer', [...world.characters.map((c) => c.id), ...world.victims.map((v) => v.id)]);
  dupes('vapen/föremål', [...world.props.map((p) => p.id), ...world.weapons.map((w) => w.id)]);
  dupes('mallar', world.observationTemplates.map((t) => t.id));
  dupes('tvingade kort', world.forcedCardTemplates.map((t) => t.id));

  for (const r of world.house.rooms) {
    for (const a of r.adjacent) {
      if (!roomIds.has(a)) errors.push(`rum ${r.id}: okänt grannrum ${a}`);
      else if (!world.house.rooms.find((x) => x.id === a)?.adjacent.includes(r.id)) {
        warnings.push(`rum ${r.id} -> ${a} är inte symmetriskt (tolkas som dörr åt båda hållen)`);
      }
    }
    for (const h of r.hearsFrom ?? []) if (!roomIds.has(h)) errors.push(`rum ${r.id}: okänt hearsFrom ${h}`);
  }
  if (!world.house.rooms.some((r) => r.canBeMurderRoom !== false && r.adjacent.length > 0)) {
    errors.push('inget rum kan vara mordrum');
  }

  const checkRef = (where: string, ref: string) => {
    const m = ref.match(ANCHOR_REF_RE);
    if (m) {
      if (!anchorIds.has(m[1] as string)) errors.push(`${where}: okänt ankare i ${ref}`);
    } else if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(ref)) {
      errors.push(`${where}: ogiltigt tidsfönster ${ref}`);
    }
  };

  for (const p of [...world.characters, ...world.victims]) {
    for (const lang of ['sv', 'en'] as const) {
      const h = p.honorific?.[lang];
      if (h && !honorificMatches(p.name[lang], h)) errors.push(`${p.id}: namnet (${lang}) börjar inte med titeln "${h}"`);
    }
  }
  for (const a of world.anchors) {
    if (a.dark && !(a.durationMin && a.durationMin > 0)) errors.push(`ankare ${a.id}: dark kräver durationMin`);
  }
  for (const c of world.characters) {
    const props = c.traits.filter((t) => t.kind === 'prop');
    if (props.length !== 1) errors.push(`karaktär ${c.id}: ska ha exakt ett prop-kännetecken (har ${props.length})`);
    const sticker = props[0]?.sticker;
    if (sticker && isExtraSticker(sticker)) {
      errors.push(`karaktär ${c.id}: ${sticker} är ett extra-klistermärke och får inte vara ett kännetecken`);
    } else if (sticker && knownStickers && !knownStickers.includes(sticker)) {
      warnings.push(`karaktär ${c.id}: sticker ${sticker} saknas bland kännetecknen`);
    }
    for (const t of c.traits) if (!t.phrase) warnings.push(`karaktär ${c.id}: kännetecken ${t.id} saknar phrase`);
    const s = c.secret;
    if (s.room && !roomIds.has(s.room)) errors.push(`karaktär ${c.id}: okänt hemlighetsrum ${s.room}`);
    if (s.window) {
      checkRef(`karaktär ${c.id}`, s.window.from);
      checkRef(`karaktär ${c.id}`, s.window.to);
    }
    if (s.object && !objectIds.has(s.object)) errors.push(`karaktär ${c.id}: okänt föremål ${s.object}`);
    if (!s.room || !s.window) warnings.push(`karaktär ${c.id}: hemligheten saknar rum/fönster`);
  }
  for (const w of world.weapons) {
    for (const r of w.rooms) if (!roomIds.has(r)) errors.push(`vapen ${w.id}: okänt rum ${r}`);
    if (!w.silent && !w.sound) warnings.push(`vapen ${w.id}: varken sound eller silent`);
  }
  for (const p of world.props) for (const r of p.rooms ?? []) if (!roomIds.has(r)) errors.push(`föremål ${p.id}: okänt rum ${r}`);
  for (const h of world.redHerrings) for (const r of h.rooms ?? []) if (!roomIds.has(r)) errors.push(`falskt spår ${h.id}: okänt rum ${r}`);

  for (const t of world.observationTemplates) {
    for (const lang of ['sv', 'en'] as const) {
      for (const p of placeholders(t.text[lang])) {
        if (!(t.requires ?? []).includes(p as Placeholder)) errors.push(`mall ${t.id} (${lang}): {${p}} saknas i requires`);
      }
    }
  }
  for (const t of world.observationTemplates) {
    if (t.type === 'movement' && !t.direction) errors.push(`mall ${t.id}: movement kräver direction (to/from)`);
    if (t.social && !(t.requires ?? []).includes('person')) errors.push(`mall ${t.id}: social kräver {person}`);
  }
  if (!world.observationTemplates.some((t) => t.social)) warnings.push('ingen mall med social: true – inga rader kommer att nämna namn');
  for (const type of REQUIRED_TYPES) {
    if (!world.observationTemplates.some((t) => t.type === type)) errors.push(`saknar mall av typen ${type}`);
  }
  for (const kind of ['match', 'none', 'ambiguous'] as const) {
    if (!world.forcedCardTemplates.some((t) => t.kind === kind)) errors.push(`saknar tvingat kort av typen ${kind}`);
  }
  const match = world.forcedCardTemplates.filter((t) => t.kind === 'match');
  if (match.some((t) => !t.text.sv.includes('{line}') || !t.text.en.includes('{line}'))) {
    errors.push('match-kort måste innehålla {line} på båda språken');
  }
  for (const p of world.timePhrases) {
    if (p.precision === 'relative' && !p.relation) errors.push(`tidsfras ${p.id}: relative kräver relation`);
    const need = p.precision === 'relative' ? '{anchor}' : '{time}';
    if (!p.text.sv.includes(need) || !p.text.en.includes(need)) errors.push(`tidsfras ${p.id}: saknar ${need}`);
  }
  if (!world.timePhrases.some((p) => p.precision === 'approx')) errors.push('saknar tidsfras med precision approx');

  if (errors.length > 0) return { ok: false, errors, warnings, maxPlayers: 0 };

  const idx = buildWorldIndex(world);
  if (idx.murderWindow.from >= idx.murderWindow.to || idx.murderWindow.to > idx.duration) {
    errors.push('murderWindow ligger utanför festen eller är tomt');
  }
  if (idx.maxPlayers < MAX_PLAYERS) {
    warnings.push(
      `världen har ${idx.distinctPropStickers} olika prop-stickers och ${world.characters.length} karaktärer: max ${idx.maxPlayers} spelare (i stället för ${MAX_PLAYERS})`,
    );
  }
  if (idx.maxPlayers < MIN_PLAYERS) errors.push(`världen räcker inte till ${MIN_PLAYERS} spelare`);
  return { ok: errors.length === 0, errors, warnings, maxPlayers: idx.maxPlayers };
}
