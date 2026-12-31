// Reglerna och storyn från 30–31 dec i webbläsaren (390 × 844): klockan per omgång och ångbåtsvisslan i sista
// omgången, röstbannern högst upp (täcker varken NU-raden eller innehållet), obligatorisk slutröstning efter
// omgång 5, utdelade karaktärer och reserverade rekvisita i selfiebrickan. Skärmdumpar i test-results/regler/ (390 × 844).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { startFromLobby } from './lobby';

const DIR = 'test-results/regler';
const N = 4;
const shot = (p: Page, name: string) => p.screenshot({ path: `${DIR}/${name}.png` });
test.use({ viewport: { width: 390, height: 844 } });

/** a ligger helt ovanför b (ingen överlappning). */
async function above(a: Locator, b: Locator): Promise<void> {
  const ba = await a.boundingBox();
  const bb = await b.boundingBox();
  expect(ba && bb).toBeTruthy();
  if (ba && bb) expect(ba.y + ba.height).toBeLessThanOrEqual(bb.y + 0.5);
}

async function toTop(p: Page): Promise<void> {
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(150);
}

async function noSideScroll(p: Page): Promise<void> {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

async function create(page: Page, place = '', address = ''): Promise<{ code: string; all: Page[] }> {
  await page.goto('/#/new?transport=local');
  await page.getByLabel('Ditt namn').fill('Victor');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Färre: Antal spelare' }).click();
  // Punkt 1: antalet omgångar går inte att välja.
  await expect(page.getByText('Antal omgångar')).toHaveCount(0);
  await expect(page.getByTestId('rounds-fixed')).toHaveText('Alltid 5 omgångar, sedan en slutröstning om vem som är mördaren.');
  if (place) await page.getByLabel('Platsens namn (valfritt)').fill(place);
  if (address) await page.getByLabel('Adress (valfritt)').fill(address);
  await page.getByRole('button', { name: 'Skapa spelet' }).click();
  await page.waitForURL(/#\/game\/[A-Z]{4}/);
  const code = /game\/([A-Z]{4})/.exec(page.url())?.[1] as string;
  const all = [page];
  for (const name of ['Linn', 'Grace', 'Hack']) {
    const p = await page.context().newPage();
    await p.goto(`/#/?code=${code}&transport=local`);
    await p.getByRole('radio', { name: 'Svenska' }).click();
    await p.getByLabel('Ditt namn').fill(name);
    await p.getByRole('button', { name: 'Gå med', exact: true }).click();
    await p.waitForURL(/#\/game\//);
    all.push(p);
  }
  await page.bringToFront();
  await expect(page.getByText(`${N} av ${N} är med`, { exact: true })).toBeVisible();
  return { code, all };
}

test('klockan, båtsignalen, röstbannern, slutröstningen och reserverade rekvisita', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { all } = await create(page);
  const guests = all.slice(1);

  // Punkt 8: ingen väljare; alla har fått en karaktär med olika kännetecken.
  await expect(page.locator('.attribute-grid')).toHaveCount(0);
  await expect(page.getByTestId('dealt-character')).toBeVisible();
  await shot(page, 'lobby-utdelad-karaktar');

  await startFromLobby(page);
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible({ timeout: 30_000 });
  // Klockan börjar i omgång 1; i introt står storyn i rollkortet.
  await expect(page.locator('.story-clock')).toHaveCount(0);
  // Storyn i rollkortet kommer ur världen: polisen med ångbåten kl. 01.30.
  await expect(page.getByTestId('story-intro')).toContainText('Polisen kommer med ångbåten');
  await expect(page.getByTestId('story-intro')).toContainText('01.30');
  await expect(page.getByText('Det här får polisen inte hitta.')).toBeVisible();

  // Punkt 9: selfiebrickan. De tre andras kännetecken är reserverade (avstängda, sist i raden).
  await page.getByRole('button', { name: 'Gör selfien' }).click();
  await expect(page.getByRole('button', { name: 'Ta bilden' })).toBeEnabled();
  await page.getByRole('button', { name: 'Ta bilden' }).click();
  const reserved = page.locator('.tray__btn--reserved');
  await expect(reserved).toHaveCount(N - 1);
  for (let i = 0; i < N - 1; i++) await expect(reserved.nth(i)).toBeDisabled();
  await expect(page.locator('.tray__btn--own')).toHaveCount(1);
  await page.locator('.tray__row').evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  await page.waitForTimeout(200);
  // v7: Pausa (värden) skärs inte av under NU-raden; sidan ryms utan att scrolla.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  await above(page.locator('.screen__top'), page.getByRole('button', { name: 'Pausa' }));
  await shot(page, 'selfiebricka-reserverad');
  await page.getByRole('button', { name: 'Klar med selfien' }).click();
  for (const p of guests) {
    await p.getByRole('button', { name: 'Gör selfien' }).click();
    await p.getByRole('button', { name: 'Hoppa över' }).click();
  }
  await page.getByRole('button', { name: 'Starta omgång 1' }).click();

  // Punkt 3: klockan under omgångsraden, 00.30 i omgång 1, inte över NU-raden.
  await expect(page.getByRole('heading', { name: 'Tidslinjen' })).toBeVisible();
  const clock = page.locator('.story-clock');
  await toTop(page);
  await expect(page.getByTestId('story-time')).toHaveText('00.30');
  await expect(clock).toContainText('Klockan på Villa Silvervik');
  await expect(clock).toContainText('Ångbåten lägger till kl. 01.30');
  await above(page.locator('.screen__top'), clock);
  await above(clock, page.locator('.screen__title'));
  await noSideScroll(page);
  await shot(page, 'klocka-omgang');

  for (const p of all) {
    await p.locator('.choice-list__item').first().click();
    await p.getByRole('button', { name: 'Lägg på tidslinjen' }).click();
  }
  await page.getByRole('button', { name: 'Till diskussionen' }).click();
  await page.getByRole('button', { name: 'Till röstningen' }).click();

  // Punkt 6: röstbannern högst upp, under NU-raden, ovanför innehållet; följer med när man scrollar.
  const banner = page.getByTestId('vote-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Röstningen stänger om');
  await toTop(page);
  await above(page.locator('.now-row'), banner);
  await above(banner, page.locator('.screen__title'));
  await noSideScroll(page);
  await shot(page, 'rostbanner');
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(200);
  const b = await banner.boundingBox();
  expect(b && b.y >= 0 && b.y < 200).toBe(true);
  await page.mouse.wheel(0, -600);
  await page.getByRole('button', { name: 'Stäng röstningen' }).click();

  // Omgång 2–5 utan röster: klockan flyttas fram 15 minuter per omgång.
  const times = ['00.45', '01.00', '01.15', '01.30'];
  for (let round = 2; round <= 5; round++) {
    await expect(page.getByText(`Omgång ${round} av 5`)).toBeVisible();
    await toTop(page);
    await expect(page.getByTestId('story-time')).toHaveText(times[round - 2] as string);
    if (round === 5) {
      // Sista omgången: ångbåtsvisslan som visuell signal.
      await expect(clock.locator('.steam-whistle')).toBeVisible();
      await expect(clock).toContainText('Ångbåten visslar ute på fjärden');
      await above(page.locator('.screen__top'), clock);
      await shot(page, 'klocka-batsignal');
    } else {
      await expect(clock.locator('.steam-whistle')).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Till diskussionen' }).click();
    await page.getByRole('button', { name: 'Till röstningen' }).click();
    await page.getByRole('button', { name: 'Stäng röstningen' }).click();
  }

  // Punkt 2: slutröstningen efter omgång 5, med båten och polisen ur världen.
  await expect(page.getByRole('heading', { name: 'Slutröstning: vem är mördaren?' })).toBeVisible();
  await expect(banner).toContainText('Slutröstningen stänger om');
  await expect(page.getByTestId('final-story')).toContainText('polisen kliver i land');
  await expect(page.getByText('Flest röster döms. Blir det lika vinner mördaren.', { exact: false })).toBeVisible();
  await toTop(page);
  await expect(page.getByTestId('story-time')).toHaveText('01.30');
  await expect(page.locator('.game-meta__round')).toHaveText('Slutröstning');
  await above(page.locator('.now-row'), banner);
  await above(banner, page.locator('.screen__title'));
  await noSideScroll(page);
  // v7: storykortet går att läsa, helt ovanför knappraden, både överst och när det scrollas fram.
  await above(page.getByTestId('final-story'), page.locator('.action-bar'));
  await page.getByTestId('final-story').evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
  await page.waitForTimeout(150);
  await above(page.getByTestId('final-story'), page.locator('.action-bar'));
  await toTop(page);
  await shot(page, 'slutrostning');

  // Flest röster döms (ingen majoritet krävs): 2 på Linn, 1 på Grace, Hack röstar inte.
  const votes: [Page, RegExp][] = [
    [all[0] as Page, /Linn/],
    [all[2] as Page, /Linn/],
    [all[1] as Page, /Grace/],
  ];
  for (const [p, who] of votes) {
    await p.getByRole('radio', { name: who }).first().click();
    await p.getByRole('button', { name: 'Rösta', exact: true }).click();
    await expect(p.getByText(/Din röst är inne/).first()).toBeVisible();
  }
  await page.getByRole('button', { name: 'Stäng röstningen' }).click();
  await expect(page.getByRole('heading', { name: 'Fallet är avslöjat' })).toBeVisible();
  await expect(page.getByTestId('reveal-outcome')).toContainText(/Gruppen vann|Mördaren vann/);
  await expect(page.getByTestId('reveal-outcome')).toContainText('Villa Silvervik');
  await shot(page, 'avslojande');
  expect(errors).toEqual([]);
});

test('valfritt platsnamn och adress ersätter platsen och visas som text', async ({ page }) => {
  test.setTimeout(120_000);
  await create(page, '<b>Villa Rosendal</b>', 'Strandvägen 1 <i>B</i>');
  await startFromLobby(page);
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible({ timeout: 30_000 });
  const intro = page.getByTestId('story-intro');
  await expect(intro).toContainText('på <b>Villa Rosendal</b> i Saltsjöbaden');
  await expect(intro).toContainText('Adress: Strandvägen 1 <i>B</i>');
  await expect(intro).not.toContainText('Villa Silvervik');
  await expect(intro.locator('b, i')).toHaveCount(0);
  await shot(page, 'plats-och-adress');
  for (const p of (await page.context().pages()).slice(1)) {
    await p.getByRole('button', { name: 'Gör selfien' }).click();
    await p.getByRole('button', { name: 'Hoppa över' }).click();
  }
  await page.getByRole('button', { name: 'Gör selfien' }).click();
  await page.getByRole('button', { name: 'Hoppa över' }).click();
  await page.getByRole('button', { name: 'Starta omgång 1' }).click();
  await expect(page.locator('.story-clock')).toContainText('Klockan på <b>Villa Rosendal</b>');
});
