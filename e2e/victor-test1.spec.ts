// Victors testspel 1 (30 dec): skärmdumpar 390 × 844 i test-results/victor-test1/ av det som ändrades –
// lobby med val av kännetecken, rollkort med intro, Min profil, selfie med automatiskt placerat märke,
// röstning vid 0:00 (låst av servern) och tidslinjen med en rad per spelare plus historiken.
// Servern (BridgeServer) har en egen klocka som testet spolar fram; sidorna följer den via serverNow.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { BridgeServer } from './bridge-server';
import { useFaceCamera } from './fake-camera';
import { startFromLobby } from './lobby';

const VIEWPORT = { width: 390, height: 844 };
const DIR = 'test-results/victor-test1';

interface Player {
  name: string;
  lang: 'sv' | 'en';
  page: Page;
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

async function shot(p: Page, name: string): Promise<void> {
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${DIR}/${name}.png`, scale: 'css' });
}

test('Victors testspel 1: lobby, rollkort, profil, selfie, röstning vid 0:00 och tidslinjen', async ({ browser }) => {
  test.setTimeout(240_000);
  let skew = 0;
  const server = new BridgeServer(() => Date.now() + skew);
  const host = await newPlayer(browser, server, 'Victor', 'sv', true);
  const linn = await newPlayer(browser, server, 'Linn', 'sv');
  const grace = await newPlayer(browser, server, 'Grace', 'en');
  const hack = await newPlayer(browser, server, 'Hack', 'sv');
  const all = [host, linn, grace, hack];
  const hp = host.page;

  // Skapa och gå med.
  await hp.goto('/#/new?transport=bridge');
  await hp.getByLabel('Ditt namn').fill(host.name);
  const value = hp.locator('.stepper__value').first();
  while (Number(await value.textContent()) > all.length) await hp.getByRole('button', { name: 'Färre: Antal spelare' }).click();
  await hp.getByRole('button', { name: 'Skapa spelet' }).click();
  await hp.waitForURL(/#\/game\/[A-Z]{4}/);
  const code = /game\/([A-Z]{4})/.exec(hp.url())?.[1] as string;
  for (const g of [linn, grace, hack]) {
    await g.page.goto(`/#/?code=${code}&transport=bridge`);
    await g.page.getByRole('radio', { name: g.lang === 'en' ? 'English' : 'Svenska' }).click();
    await g.page.getByLabel(L(g, 'Ditt namn', 'Your name')).fill(g.name);
    await g.page.getByRole('button', { name: L(g, 'Gå med', 'Join'), exact: true }).click();
    await g.page.waitForURL(/#\/game\//);
  }

  // Lobbyn: servern har delat ut karaktärerna (punkt 8). Testet ger var och en en bestämd karaktär, så att
  // namnen nedan går att kontrollera.
  server.forceCharacter(code, 'Victor', 'baron-fredrik', 'hog-hatt');
  server.forceCharacter(code, 'Linn', 'madame-zelda', 'djavulsglasogon');
  server.forceCharacter(code, 'Grace', 'countess-viveka', 'fjadermask');
  server.forceCharacter(code, 'Hack', 'bertil-strand', 'prickig-fluga');
  await expect(hp.locator('.zebra-list__item').filter({ hasText: 'Linn Morell' })).toBeVisible();
  await expect(linn.page.getByTestId('dealt-character')).toContainText('Linn Morell');
  await shot(linn.page, '01-lobby-utdelad-karaktar');
  await hp.locator('.zebra-list').scrollIntoViewIfNeeded();
  await shot(hp, '01b-lobby-spelare-med-kannetecken');

  // Rollkortet börjar med introt: namn (förnamn + efternamn), titel och beskrivning ur världen.
  await startFromLobby(hp);
  await expect(hp.locator('.role-card__intro')).toContainText('Du är Victor af Lejonklo', { timeout: 30_000 });
  await expect(grace.page.locator('.role-card__intro')).toContainText('You are Grace');
  await shot(hp, '02-rollkort-intro');

  // Min profil: fast knapp i alla vyer, modal med namn, intro, kännetecken och hemlig roll.
  await linn.page.getByRole('button', { name: 'Min profil' }).click();
  await expect(linn.page.locator('dialog[open] .role-card__name')).toHaveText('Linn Morell');
  await shot(linn.page, '03-profilmodal');
  await linn.page.getByRole('button', { name: 'Stäng' }).click();

  // Selfie: det riktiga fotot i stort format, hatten placeras automatiskt på huvudet.
  await hp.getByRole('button', { name: 'Gör selfien' }).click();
  await expect(hp.getByRole('button', { name: 'Ta bilden' })).toBeEnabled();
  await hp.waitForTimeout(800);
  const anchor = await hp.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').getAttribute('style');
  await hp.getByRole('button', { name: 'Ta bilden' }).click();
  await expect.poll(() => hp.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').getAttribute('style'), { timeout: 10_000 }).not.toBe(anchor);
  await hp.waitForTimeout(400);
  await shot(hp, '06-selfie-auto-placerat-mark');
  await hp.getByRole('button', { name: 'Klar med selfien' }).click();
  for (const g of [linn, grace, hack]) {
    await g.page.getByRole('button', { name: L(g, 'Gör selfien', 'Take the selfie') }).click();
    await g.page.getByRole('button', { name: L(g, 'Hoppa över', 'Skip') }).click();
  }
  await hp.getByRole('button', { name: 'Starta omgång 1' }).click();

  // Omgång 1: alla lägger en rad.
  for (const p of all) {
    await p.page.locator('.choice-list__item').first().click();
    await p.page.getByRole('button', { name: L(p, 'Lägg på tidslinjen', 'Add to the timeline') }).click();
  }
  await expect(hp.getByText(`${all.length} av ${all.length} har lagt en rad`, { exact: true })).toBeVisible();
  await hp.getByRole('button', { name: 'Till diskussionen' }).click();
  await hp.getByRole('button', { name: 'Till röstningen' }).click();

  // Röstning: Linn och Grace röstar, Victor och Hack hinner inte. Vid 0:00 låser servern rösterna.
  await linn.page.getByRole('radio', { name: /Hack/ }).click();
  await linn.page.getByRole('button', { name: 'Rösta', exact: true }).click();
  await grace.page.getByRole('radio', { name: /Linn/ }).click();
  await grace.page.getByRole('button', { name: 'Vote', exact: true }).click();
  await expect(hp.getByText('2 av 4 har röstat', { exact: true })).toBeVisible();
  server.holdVoteClose = true;
  skew += 61_000;
  await expect(linn.page.getByText(/^Röstningen är stängd\. Din röst räknas\.\s*Resultatet visas strax\.$/)).toBeVisible({ timeout: 20_000 });
  await expect(hack.page.getByText(/^Röstningen är stängd\. Du hann inte rösta den här gången\.\s*Resultatet visas strax\.$/)).toBeVisible({ timeout: 20_000 });
  await expect(hack.page.getByRole('button', { name: 'Rösta', exact: true })).toHaveCount(0);
  await shot(linn.page, '05-rostning-0-00');
  await shot(hack.page, '05b-rostning-0-00-missad');

  // Automatisk stängning (vilken mobil som helst): 1–1 ger ingen häktning, nästa omgång börjar.
  server.holdVoteClose = false;
  await expect(hp.getByText('Omgång 2 av 5')).toBeVisible({ timeout: 20_000 });

  // Omgång 2: en ny rad var. Den delade vyn visar bara senaste raden per spelare; historiken går att öppna.
  for (const p of all) {
    await p.page.locator('.choice-list__item').nth(1).click();
    await p.page.getByRole('button', { name: L(p, 'Lägg på tidslinjen', 'Add to the timeline') }).click();
  }
  await expect(hp.getByText(`${all.length} av ${all.length} har lagt en rad`, { exact: true })).toBeVisible();
  await expect(hp.locator('.timeline__item')).toHaveCount(all.length);
  await shot(hp, '04-tidslinje-en-rad-per-spelare');
  await hp.getByRole('button', { name: `Visa hela tidslinjen (${all.length * 2})` }).click();
  await expect(hp.locator('.timeline__item')).toHaveCount(all.length * 2);
  await hp.locator('.timeline-view').scrollIntoViewIfNeeded();
  await shot(hp, '04b-tidslinje-historik');

  server.close();
});
