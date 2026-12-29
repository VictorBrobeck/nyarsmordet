/// <reference lib="dom" />
// Stilguiden som mätbara regler, körs i sidan vid varje skärmdump (design/stilguide.md 3, 5, 9 och PLAN 6):
// högst en guldfylld primärhandling och den längst ner utan scroll, guld bara på klickbart, tryckytor
// minst 44 × 44 px, ingen text under 15 px, inga interna id:n, valt = guldfyllning, klistermärken minst 32 px.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

/** Id:n i världen som aldrig får synas: de med bindestreck, understreck eller siffror (vanliga ord som "salong" räknas inte). */
function internalIds(): string[] {
  const world: unknown = JSON.parse(readFileSync(new URL('../src/worlds/silvervik.json', import.meta.url), 'utf8'));
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if ((k === 'id' || k === 'sticker') && typeof x === 'string' && /[-_0-9]/.test(x)) out.add(x);
        walk(x);
      }
    }
  };
  walk(world);
  return [...out];
}

const IDS = internalIds();

export async function auditStyle(page: Page): Promise<string[]> {
  return page.evaluate((ids: string[]) => {
    const out: string[] = [];
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0 && !el.closest('.visually-hidden,[hidden]');
    };
    const describe = (el: Element) => {
      const txt = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
      return `${el.tagName.toLowerCase()}${cls}${txt ? ` "${txt}"` : ''}`;
    };
    const probe = document.createElement('span');
    probe.style.color = 'var(--nm-accent)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();

    // Med ett öppet ark gäller bara arket (resten är inert bakom det).
    const dialog = document.querySelector('dialog[open]');
    const root: ParentNode = dialog ?? document;
    const all = [...root.querySelectorAll('*')].filter(visible);
    const clickable = 'button,[role=radio],[role=button],a[href],select,input,label,summary';

    // 1. En primärhandling, längst ner och nåbar utan scroll.
    const primaries = all.filter((el) => el.matches('.nm-button-primary'));
    if (primaries.length > 1) out.push(`${primaries.length} primärhandlingar: ${primaries.map(describe).join(', ')}`);
    for (const p of primaries) {
      if (!p.closest('.action-bar,.sheet__bar')) out.push(`primärhandling utanför handlingsraden: ${describe(p)}`);
      if (p.getBoundingClientRect().bottom > window.innerHeight + 1) out.push(`primärhandling kräver scroll: ${describe(p)}`);
      if (p.getBoundingClientRect().height < 51.5) out.push(`primärhandling lägre än 52 px: ${describe(p)}`);
    }

    // 2. Tryckytor minst 44 × 44 px (scenens märken är dragbara bilder, inte knappar).
    for (const el of all) {
      if (!el.matches('button,[role=radio],[role=button],a[href],select,input:not([type=hidden]):not([type=file]),summary')) continue;
      if (el.closest('.selfie-stage')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5) out.push(`tryckyta ${Math.round(r.width)}×${Math.round(r.height)} px: ${describe(el)}`);
    }

    // 3. Ingen text under 15 px.
    for (const el of all) {
      const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0);
      if (!hasText || el.tagName === 'OPTION') continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 15) out.push(`text ${fs} px: ${describe(el)}`);
    }

    // 4. Guld bara på klickbart (och fokus).
    for (const el of all) {
      const cs = getComputedStyle(el);
      const border = cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0 && cs.borderTopColor === accent;
      const gold = cs.backgroundColor === accent || cs.color === accent || border;
      // Signaturprickarna har stilguidens egna färger (glasogon-bryn-mustasch är #E2B75A).
      if (gold && !el.closest(clickable) && !el.matches('.sticker-mark__tick')) out.push(`guld på icke-klickbart: ${describe(el)}`);
    }

    // 5. Valt = guldfyllning.
    for (const el of all.filter((x) => x.matches('[aria-checked=true],[aria-pressed=true]'))) {
      if (getComputedStyle(el).backgroundColor !== accent) out.push(`valt utan guldfyllning: ${describe(el)}`);
    }

    // 6. Klistermärken minst 32 px.
    for (const el of all.filter((x) => x.matches('.sticker-mark,.tray__btn img'))) {
      const r = el.getBoundingClientRect();
      if (r.width < 31.5 || r.height < 31.5) out.push(`klistermärke ${Math.round(r.width)} px: ${describe(el)}`);
    }

    // 7. Inga interna id:n i synlig text.
    const text = ((dialog ?? document.body) as HTMLElement).innerText;
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const id of ids) if (new RegExp(`(^|[^\\p{L}-])${esc(id)}($|[^\\p{L}-])`, 'u').test(text)) out.push(`internt id i texten: ${id}`);
    if (/\b[0-9a-f]{8}-[0-9a-f]{4}-|\bsub-\d+\b/i.test(text)) out.push('uuid eller internt nummer i texten');
    return out;
  }, IDS);
}
