// Spelarna bär sina riktiga förnamn, så inga karaktärstexter får ha könade pronomen (beslut B19).
// Skannar världsdatan för varje karaktär och de texter som spelet visar: rollkortets intro,
// kännetecken, motiv, hemlighet, avslöjande och alla genererade rader över flera seeds.
import { describe, expect, it } from 'vitest';
import { generateCase } from '../src/engine/generator';
import { renderObservation } from '../src/engine/lines';
import { LANGS, type Character, type Lang } from '../src/engine/world';
import { fillVictim, victimName } from '../src/app/game/format';
import { STRINGS } from '../src/i18n/strings';
import { WORLDS } from './helpers';

const GENDERED: Record<Lang, RegExp> = {
  sv: /(?<!\p{L})(han|hon|honom|henne|hans|hennes)(?!\p{L})/iu,
  en: /(?<!\p{L})(he|she|him|her|his|hers|himself|herself)(?!\p{L})/iu,
};

const SCAN_SEEDS = [1, 2, 3, 4, 5];

function gendered(text: string, lang: Lang): string | undefined {
  return text.match(GENDERED[lang])?.[0];
}

/** Alla lokaliserade strängar i en karaktär utom själva pronomenfältet, med sökväg. */
function characterTexts(c: Character): { path: string; lang: Lang; text: string }[] {
  const out: { path: string; lang: Lang; text: string }[] = [];
  const walk = (node: unknown, path: string): void => {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'pronoun') continue;
      const p = `${path}.${key}`;
      if (typeof value === 'string' && (key === 'sv' || key === 'en')) out.push({ path: p, lang: key, text: value });
      else walk(value, p);
    }
  };
  walk(c, c.id);
  return out;
}

describe.each(WORLDS)('könsneutrala karaktärstexter i $name', (w) => {
  const chars = w.idx.world.characters;

  it('världsdatan har inga han/hon (he/she) i någon karaktärstext', () => {
    const hits = chars.flatMap(characterTexts).filter((x) => gendered(x.text, x.lang));
    expect(hits.map((x) => `${x.path}: ${x.text}`)).toEqual([]);
  });

  it('rollkortets intro, motiv, hemlighet och avslöjande är neutrala med offret ifyllt', () => {
    const hits: string[] = [];
    for (const lang of LANGS) {
      for (const victim of w.idx.world.victims) {
        const vName = victimName(w.idx, victim.id, lang);
        for (const c of chars) {
          const texts = [
            `${STRINGS[lang].roleIntro(c.name[lang], c.title?.[lang] ?? '')} ${c.bio?.[lang] ?? ''}`,
            fillVictim(c.motive[lang], vName),
            c.secret.text[lang],
            c.secret.revealText[lang],
            ...c.traits.map((t) => t.label[lang]),
          ];
          for (const text of texts) if (gendered(text, lang)) hits.push(`${lang} ${c.id}: ${text}`);
        }
      }
    }
    expect([...new Set(hits)]).toEqual([]);
  });

  it('genererade rader har inga könade pronomen (flera seeds och spelarantal)', () => {
    const hits: string[] = [];
    for (const players of [4, 8, w.idx.maxPlayers]) {
      for (const seed of SCAN_SEEDS) {
        const gc = generateCase(w.idx, { players, seed: `pronomen-${seed}` });
        for (const obs of gc.observations) {
          for (const lang of LANGS) {
            const text = renderObservation(obs, { idx: w.idx, victimId: gc.victimId }, lang);
            if (gendered(text, lang)) hits.push(`${lang} ${players}p/${seed}: ${text}`);
          }
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
