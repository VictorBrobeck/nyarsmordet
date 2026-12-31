// Röktest: en värd och 4 spelare, var och en i en egen browser context (390 × 844, mörkt läge), går hela
// spelet. Contexts delar varken localStorage eller BroadcastChannel, så servern körs i testprocessen
// (?transport=bridge, e2e/bridge-server.ts). Varje skärm skärmdumpas i shots/ och kontrolleras mot
// stilguiden (e2e/style-audit.ts). En spelare kör på engelska; värden har låtsaskamera med ansikte,
// en spelare väljer en bildfil och en hoppar över selfien (galleriet visar då klistermärket).
import { expect, test, type Browser, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { BridgeServer } from './bridge-server';
import { startFromLobby } from './lobby';
import { useFaceCamera } from './fake-camera';
import { auditStyle } from './style-audit';

const VIEWPORT = { width: 390, height: 844 };
const FACE_FILE = fileURLToPath(new URL('./fixtures/face.jpg', import.meta.url));
const SILENCING = /håll tyst|ska tiga|får inte (prata|tala|säga)|tyst under|stay silent|keep quiet|must not (speak|talk)|may not (speak|talk)/i;

interface Player {
  name: string;
  lang: 'sv' | 'en';
  page: Page;
}

const violations: string[] = [];

async function shot(p: Page, name: string): Promise<void> {
  await p.waitForTimeout(250); // övergångar (120–200 ms) klara
  await p.screenshot({ path: `shots/${name}.png`, scale: 'css' });
  for (const v of await auditStyle(p)) violations.push(`${name}: ${v}`);
}

async function newPlayer(browser: Browser, server: BridgeServer, name: string, lang: 'sv' | 'en', face = false): Promise<Player> {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    screen: VIEWPORT,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
    locale: lang === 'en' ? 'en-GB' : 'sv-SE',
    permissions: ['camera'],
  });
  await server.attach(context);
  const page = await context.newPage();
  if (face) await useFaceCamera(page);
  return { name, lang, page };
}

const L = (p: Player, sv: string, en: string) => (p.lang === 'en' ? en : sv);

test('värd och 4 spelare i egna contexts spelar hela flödet', async ({ browser }) => {
  test.setTimeout(240_000);
  const server = new BridgeServer();
  const errors: string[] = [];

  // Riktiga förnamn: spelarna heter förnamn + karaktärens efternamn i spelet (Victors testspel 1).
  const host = await newPlayer(browser, server, 'Victor', 'sv', true);
  const guests = [
    await newPlayer(browser, server, 'Linn', 'sv'),
    await newPlayer(browser, server, 'Grace', 'en'),
    await newPlayer(browser, server, 'Hack', 'sv'),
    await newPlayer(browser, server, 'Leka', 'sv'),
  ];
  const all = [host, ...guests];
  const [g1, g2, g3, g4] = guests as [Player, Player, Player, Player];
  for (const p of all) {
    p.page.on('pageerror', (e) => errors.push(`${p.name}: ${e.message}`));
    // CSP-brott (bara i produktionsbygget, PW_DIST=1) syns som konsolfel.
    p.page.on('console', (m) => m.type() === 'error' && /Content Security Policy/i.test(m.text()) && errors.push(`${p.name}: ${m.text()}`));
  }

  // Startsidan, sedan skapar värden ett spel för 5.
  const hp = host.page;
  await hp.goto('/#/?transport=bridge');
  await expect(hp.locator('.sticker-parade__row img').first()).toBeVisible();
  await shot(hp, '00-start');
  await hp.goto('/#/new?transport=bridge');
  await hp.getByLabel('Ditt namn').fill(host.name);
  const value = hp.locator('.stepper__value').first();
  while (Number(await value.textContent()) > all.length) await hp.getByRole('button', { name: 'Färre: Antal spelare' }).click();
  await expect(value).toHaveText(String(all.length));
  await shot(hp, '01-skapa');
  await hp.getByRole('button', { name: 'Skapa spelet' }).click();
  await hp.waitForURL(/#\/game\/[A-Z]{4}/);
  const code = /game\/([A-Z]{4})/.exec(hp.url())?.[1] as string;

  // Spelarna går med med koden i länken; Guest 2 väljer engelska.
  for (const g of guests) {
    await g.page.goto(`/#/?code=${code}&transport=bridge`);
    await g.page.getByRole('radio', { name: g.lang === 'en' ? 'English' : 'Svenska' }).click();
    await g.page.getByLabel(L(g, 'Ditt namn', 'Your name')).fill(g.name);
    if (g === g1) await shot(g.page, '02-ga-med');
    if (g === g2) await shot(g.page, '02-ga-med-en');
    await g.page.getByRole('button', { name: L(g, 'Gå med', 'Join'), exact: true }).click();
    await g.page.waitForURL(/#\/game\//);
  }
  await expect(hp.getByText(`${all.length} av ${all.length} är med`, { exact: true })).toBeVisible();
  for (const p of all) await expect(p.page.getByTestId('dealt-character')).toBeVisible();
  await shot(hp, '03-lobby-vard');
  await shot(g2.page, '03-lobby-spelare-en');

  // Roll.
  await startFromLobby(hp);
  for (const p of all) await expect(p.page.getByRole('heading', { name: L(p, 'Din hemliga roll', 'Your secret role') })).toBeVisible({ timeout: 30_000 });
  await shot(hp, '04-roll');
  await shot(g2.page, '04-roll-en');

  // Selfie, värden: låtsaskamera med ansikte, kännetecknet sitter redan i ramen, plus ett extra märke.
  await hp.getByRole('button', { name: 'Gör selfien' }).click();
  await expect(hp.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(1);
  await expect(hp.getByRole('button', { name: 'Ta bilden' })).toBeEnabled();
  await shot(hp, '05-selfie-kamera');
  await hp.getByRole('button', { name: 'Ta bilden' }).click();
  await hp.locator('.tray__btn[data-group="extra"]').first().click();
  await expect(hp.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(2);
  await shot(hp, '06-selfie-klistermarken');
  await hp.getByRole('button', { name: 'Klar med selfien' }).click();
  await expect(hp.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible();
  // Värden får en fråga om hen startar innan alla är klara.
  await hp.getByRole('button', { name: 'Starta omgång 1' }).click();
  await expect(hp.getByText(`${all.length - 1} har inte gjort sin selfie. Starta ändå?`)).toBeVisible();
  await shot(hp, '06b-starta-anda');
  await hp.getByRole('button', { name: 'Vänta' }).click();

  // Linn väljer en bildfil och lägger ett märke till; Grace och Hack tar bild med Chromiums kamera;
  // Leka hoppar över.
  await g1.page.getByRole('button', { name: 'Gör selfien' }).click();
  const chooser = g1.page.waitForEvent('filechooser');
  await g1.page.getByRole('button', { name: 'Välj en bild' }).click();
  await (await chooser).setFiles(FACE_FILE);
  await g1.page.locator('.tray__btn[data-group="trait"]').first().click();
  await expect(g1.page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(2);
  await shot(g1.page, '07-selfie-filval');
  await g1.page.getByRole('button', { name: 'Klar med selfien' }).click();
  for (const g of [g2, g3]) {
    await g.page.getByRole('button', { name: L(g, 'Gör selfien', 'Take the selfie') }).click();
    await g.page.getByRole('button', { name: L(g, 'Ta bilden', 'Take the photo') }).click();
    await g.page.getByRole('button', { name: L(g, 'Klar med selfien', 'Done with the selfie') }).click();
  }
  await g4.page.getByRole('button', { name: 'Gör selfien' }).click();
  await g4.page.getByRole('button', { name: 'Hoppa över' }).click();
  await expect(hp.getByText(`${all.length} av ${all.length} är klara. Starta omgång 1 när alla har läst.`)).toBeVisible();
  await hp.getByRole('button', { name: 'Starta omgång 1' }).click();

  // Gästgalleriet: alla gäster, selfie eller klistermärke, karaktärsnamn och alla kännetecken med prop-märket.
  await expect(g2.page.getByRole('heading', { name: 'The timeline' })).toBeVisible();
  for (const p of [hp, g2.page]) {
    await p.getByRole('button', { name: p === hp ? 'Gäster' : 'Guests', exact: true }).click();
    const items = p.locator('.guests__item');
    await expect(items).toHaveCount(all.length);
    await expect(p.locator('.guests__selfie')).toHaveCount(all.length - 1);
    await expect(p.locator('.guests__portrait .sticker-mark')).toHaveCount(1);
    for (let i = 0; i < all.length; i++) {
      const it = items.nth(i);
      await expect(it.locator('.guests__name')).not.toBeEmpty();
      await expect(it.locator('.guests__trait .sticker-mark .sticker-mark__tick')).toHaveCount(1);
      expect(await it.locator('.guests__trait').count()).toBeGreaterThanOrEqual(3);
    }
    const kinds = (await p.locator('.guests__trait .muted').allTextContents()).join(' ');
    for (const k of p === hp ? ['Klistermärke', 'Röst', 'Doft', 'Kläder'] : ['Sticker', 'Voice', 'Scent', 'Clothes']) expect(kinds).toContain(k);
    await shot(p, p === hp ? '08-gaster' : '08-gaster-en');
    await p.getByRole('button', { name: p === hp ? 'Stäng' : 'Close' }).click();
  }

  // Min profil går att öppna under spelet.
  await g2.page.getByRole('button', { name: 'My profile' }).click();
  await expect(g2.page.locator('dialog[open] .role-card')).toBeVisible();
  await shot(g2.page, '08b-min-roll-en');
  await g2.page.getByRole('button', { name: 'Close' }).click();

  // Omgång 1: alla lägger en rad; Linn ångrar och lägger igen.
  for (const p of all) {
    await p.page.locator('.choice-list__item').first().click();
    if (p === host) await shot(hp, '09-valj-rad');
    await p.page.getByRole('button', { name: L(p, 'Lägg på tidslinjen', 'Add to the timeline') }).click();
  }
  await g1.page.getByRole('button', { name: 'Ångra' }).click();
  await g1.page.locator('.choice-list__item').nth(2).click();
  await g1.page.getByRole('button', { name: 'Lägg på tidslinjen' }).click();
  await expect(hp.getByText(`${all.length} av ${all.length} har lagt en rad`, { exact: true })).toBeVisible();
  await expect(hp.locator('.timeline__item')).toHaveCount(all.length);
  await hp.locator('.timeline').scrollIntoViewIfNeeded();
  await shot(hp, '10-tidslinje');
  await g2.page.locator('.timeline').scrollIntoViewIfNeeded();
  await shot(g2.page, '10-tidslinje-en');
  // Vizor 79079df punkt 6: sista raden ryms ovanför foten (Undo) när listans slut scrollas fram.
  await g2.page.locator('.timeline').evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await g2.page.waitForTimeout(250);
  const lastRow = await g2.page.locator('.timeline__item').last().boundingBox();
  const bar = await g2.page.locator('.action-bar').boundingBox();
  expect(lastRow && bar ? lastRow.y + lastRow.height : 9999).toBeLessThanOrEqual(bar?.y ?? 0);
  await g2.page.screenshot({ path: 'test-results/fix-vizor/06-tidslinje-sista-raden.png', scale: 'css' });

  // Filter på rum (bara den egna vyn): välj rummet i den första raden.
  const roomFilter = g1.page.locator('.filter select').first();
  const firstMeta = ((await g1.page.locator('.timeline__item .line-text__body').first().textContent()) ?? '').toLowerCase();
  const roomOptions = await roomFilter.locator('option').allTextContents();
  const room = roomOptions.slice(1).find((r) => firstMeta.includes(r.toLowerCase())) ?? (roomOptions[1] as string);
  await roomFilter.selectOption({ label: room });
  expect(await g1.page.locator('.timeline__item').count()).toBeLessThanOrEqual(all.length);
  await g1.page.locator('.filter').scrollIntoViewIfNeeded();
  await shot(g1.page, '11-filter');
  await roomFilter.selectOption({ index: 0 });

  // Diskussion: gruppen ordnar raderna och sätter tidsfönstret.
  await hp.getByRole('button', { name: 'Till diskussionen' }).click();
  // Bara kort vars spann överlappar grannen går att flytta (tidslinjen sorterar sig själv).
  const movable = hp.locator('.timeline__move button[aria-label="Flytta ner"]:not([disabled])');
  if ((await movable.count()) > 0) await movable.first().click();
  const win = g3.page.locator('.window-editor select');
  await win.nth(1).selectOption({ index: 3 });
  await g3.page.getByRole('button', { name: 'Spara fönstret' }).click();
  await expect(hp.getByText(/Gruppens fönster/)).toBeVisible();
  await expect(g2.page.getByText(/The group's window/)).toBeVisible();
  await hp.locator('.window-editor').scrollIntoViewIfNeeded();
  await shot(hp, '12-tidsfonster');

  // Häktning: alla röstar på Hack.
  await hp.getByRole('button', { name: 'Till röstningen' }).click();
  for (const p of all) {
    await p.page.getByRole('radio', { name: /Hack/ }).click();
    if (p === host) await shot(hp, '13-rostning-haktning');
    await p.page.getByRole('button', { name: L(p, 'Rösta', 'Vote'), exact: true }).click();
    await expect(p.page.getByText(L(p, 'Din röst är inne', 'Your vote is in'), { exact: false }).first()).toBeVisible();
  }
  await shot(g2.page, '14-rost-inne-en');
  await hp.getByRole('button', { name: 'Stäng röstningen' }).click();

  // Häktningsfrågan: värden väljer rum och fönster; det tvingade kortet visas för alla i samma stil.
  await expect(hp.getByRole('heading', { name: 'Häktningen' })).toBeVisible();
  await hp.locator('.ask-form select').nth(1).selectOption({ index: 2 });
  await shot(hp, '15-haktning');
  await hp.getByRole('button', { name: 'Ställ frågan' }).click();
  for (const p of all) await expect(p.page.locator('.forced-card__text')).not.toBeEmpty();
  await shot(g3.page, '16-tvingat-kort-haktad');
  await shot(g2.page, '16-tvingat-kort-en');
  // Den häktade tystas inte: inga texter säger att hen ska vara tyst (B4).
  for (const p of all) expect(await p.page.locator('body').innerText()).not.toMatch(SILENCING);
  await hp.getByRole('button', { name: 'Nästa omgång' }).click();

  // Omgång 2: den häktades rader grånar med ordet Häktad, men hen kan läsa allt och knapparna finns kvar.
  await expect(g3.page.getByText('Du sitter häktad och lägger ingen rad den här omgången.')).toBeVisible();
  await expect(g3.page.getByRole('button', { name: 'Gäster', exact: true })).toBeEnabled();
  await expect(hp.locator('.timeline__item.nm-row-detained')).toHaveCount(1);
  await expect(hp.locator('.timeline__item.nm-row-detained').getByText('Häktad', { exact: true })).toBeVisible();
  expect(await g3.page.locator('body').innerText()).not.toMatch(SILENCING);
  for (const p of [host, g1, g2, g4]) {
    await p.page.locator('.choice-list__item').nth(1).click();
    await p.page.getByRole('button', { name: L(p, 'Lägg på tidslinjen', 'Add to the timeline') }).click();
  }
  await g3.page.locator('.nm-row-detained').first().scrollIntoViewIfNeeded();
  await shot(g3.page, '17-haktad-tidslinje');
  await hp.getByRole('button', { name: 'Till diskussionen' }).click();
  await hp.getByRole('button', { name: 'Till röstningen' }).click();

  // Omgång 2: häkta annan / behåll (ingen dom mitt i spelet). Alla behåller.
  await expect(hp.getByRole('radio', { name: 'Behåll' })).toBeVisible();
  await expect(hp.getByRole('radio', { name: 'Döm', exact: true })).toHaveCount(0);
  await shot(hp, '18-gruppens-val');
  for (const p of [host, g1, g2, g4]) {
    await p.page.getByRole('radio', { name: L(p, 'Behåll', 'Keep'), exact: true }).click();
    await p.page.getByRole('button', { name: L(p, 'Rösta', 'Vote'), exact: true }).click();
  }
  await hp.getByRole('button', { name: 'Stäng röstningen' }).click();

  // Omgång 3–5 utan röster; sedan slutröstningen.
  for (let round = 3; round <= 5; round++) {
    await expect(hp.getByText(`Omgång ${round} av 5`)).toBeVisible();
    for (const p of [host, g1, g2, g4]) {
      await p.page.locator('.choice-list__item').nth(round - 1).click();
      await p.page.getByRole('button', { name: L(p, 'Lägg på tidslinjen', 'Add to the timeline') }).click();
    }
    await hp.getByRole('button', { name: 'Till diskussionen' }).click();
    await hp.getByRole('button', { name: 'Till röstningen' }).click();
    await hp.getByRole('button', { name: 'Stäng röstningen' }).click();
  }

  // Slutröstningen: alla fyra icke-häktade pekar ut Linn (flest röster döms).
  await expect(hp.getByRole('heading', { name: 'Slutröstning: vem är mördaren?' })).toBeVisible();
  for (const p of [host, g1, g2, g4]) {
    await p.page.getByRole('radio', { name: /Linn/ }).click();
    if (p === host) await shot(hp, '19-dom');
    await p.page.getByRole('button', { name: L(p, 'Rösta', 'Vote'), exact: true }).click();
  }
  await expect(g3.page.getByText('Du sitter häktad och röstar inte.')).toBeVisible();
  await hp.getByRole('button', { name: 'Stäng röstningen' }).click();

  // Avslöjandet.
  for (const p of all) await expect(p.page.getByRole('heading', { name: L(p, 'Fallet är avslöjat', 'The case is revealed') })).toBeVisible();
  await shot(hp, '20-avslojande');
  await shot(g2.page, '20-avslojande-en');
  await hp.locator('#reveal-evening').scrollIntoViewIfNeeded();
  await expect(hp.locator('#reveal-evening .tag')).toContainText('Mordet');
  await shot(hp, '21-avslojande-offrets-kvall');

  await hp.getByRole('button', { name: 'Avsluta spelet' }).click();
  await expect(hp.getByText('Spelet är avslutat. Tack för i kväll!')).toBeVisible();
  await shot(hp, '22-avslutat');
  await expect(g2.page.getByText('The game has ended. Thank you for tonight!')).toBeVisible({ timeout: 20_000 });

  server.close();
  for (const p of all) await p.page.context().close();
  expect(errors).toEqual([]);
  expect(violations).toEqual([]);
});
