// Victor 13:50 (30 dec): värden kan pausa (B22) och en spelare kan alltid komma tillbaka (B21), även från en
// annan webbläsare utan sparad session: spelkod + samma namn, och värden släpper in igen. En ansluten
// spelare går inte att ta över. Servern (BridgeServer) har en egen klocka som testet spolar fram.
// Skärmdumpar 390 × 844 i test-results/rejoin-pause/.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { BridgeServer } from './bridge-server';
import { startFromLobby } from './lobby';

const VIEWPORT = { width: 390, height: 844 };
const DIR = 'test-results/rejoin-pause';

async function newPage(browser: Browser, server: BridgeServer): Promise<Page> {
  const context = await browser.newContext({ viewport: VIEWPORT, screen: VIEWPORT, isMobile: true, hasTouch: true, locale: 'sv-SE' });
  await server.attach(context);
  return context.newPage();
}

async function join(page: Page, code: string, name: string): Promise<void> {
  await page.goto(`/#/?code=${code}&transport=bridge`);
  await page.getByRole('radio', { name: 'Svenska' }).click();
  await page.getByLabel('Ditt namn').fill(name);
  await page.getByRole('button', { name: 'Gå med', exact: true }).click();
}

const nowRow = (p: Page) => p.locator('.now-row');
const shot = (p: Page, name: string) => p.screenshot({ path: `${DIR}/${name}.png` });

test('paus, skydd mot kapning och återanslutning med värdens godkännande', async ({ browser }) => {
  test.setTimeout(180_000);
  let skew = 0;
  const server = new BridgeServer(() => Date.now() + skew);
  const hp = await newPage(browser, server);
  await hp.goto('/#/new?transport=bridge');
  await hp.getByLabel('Ditt namn').fill('Victor');
  const value = hp.locator('.stepper__value').first();
  while (Number(await value.textContent()) > 4) await hp.getByRole('button', { name: 'Färre: Antal spelare' }).click();
  await hp.getByRole('button', { name: 'Skapa spelet' }).click();
  await hp.waitForURL(/#\/game\/[A-Z]{4}/);
  const code = /game\/([A-Z]{4})/.exec(hp.url())?.[1] as string;
  const guests: Page[] = [];
  for (const name of ['Linn', 'Grace', 'Hack']) {
    const p = await newPage(browser, server);
    await join(p, code, name);
    await p.waitForURL(/#\/game\//);
    guests.push(p);
  }
  const [linn, grace] = guests as [Page, Page, Page];

  await startFromLobby(hp, false);
  for (const p of [hp, ...guests]) {
    await p.getByRole('button', { name: 'Gör selfien' }).click();
    await p.getByRole('button', { name: 'Hoppa över' }).click();
  }
  await hp.getByRole('button', { name: 'Starta omgång 1' }).click();
  await linn.locator('.choice-list__item').first().click();
  await linn.getByRole('button', { name: 'Lägg på tidslinjen' }).click();
  await expect(hp.getByText('1 av 4 har lagt en rad', { exact: true })).toBeVisible();

  // Paus: bara värden har knappen; alla ser "Pausat" och nedräkningen står still.
  await expect(grace.getByRole('button', { name: 'Pausa' })).toHaveCount(0);
  await hp.getByRole('button', { name: 'Pausa' }).click();
  for (const p of [hp, ...guests]) await expect(nowRow(p)).toContainText('Pausat');
  const clock = grace.locator('.game-meta__clock .game-meta__value').first();
  const frozen = await clock.textContent();
  skew += 5_000;
  await grace.waitForTimeout(1500);
  await expect(clock).toHaveText(frozen ?? '');
  await shot(grace, '01-pausat-gast');
  await shot(hp, '01b-pausat-vard');
  await hp.getByRole('button', { name: 'Fortsätt' }).click();
  for (const p of [hp, ...guests]) await expect(nowRow(p)).not.toContainText('Pausat');

  // Kapning: Grace är ansluten, så någon annan som skriver "Grace" kommer inte in.
  const thief = await newPage(browser, server);
  await join(thief, code, 'grace');
  await expect(nowRow(thief)).toContainText('Den spelaren är ansluten just nu');
  await expect(hp.getByText(/vill komma tillbaka in i spelet/)).toHaveCount(0);
  await shot(thief, '02-kapning-nekad');

  // Linns mobil dör. Från en lånad mobil (ingen sparad session) går Linn med igen med samma namn.
  await linn.context().close();
  skew += 31_000;
  const back = await newPage(browser, server);
  await join(back, code, 'Linn');
  await expect(nowRow(back)).toContainText('Väntar på att värden släpper in dig igen');
  await shot(back, '03-vantar-pa-vard');
  // Gästerna kan inte släppa in; värden får frågan.
  await expect(grace.getByRole('button', { name: 'Släpp in igen' })).toHaveCount(0);
  await expect(hp.getByText('Linn vill komma tillbaka in i spelet.', { exact: true })).toBeVisible({ timeout: 15_000 });
  await shot(hp, '04-slapp-in-igen');
  await hp.getByRole('button', { name: 'Släpp in igen' }).click();

  // Linn landar i rätt fas med rollen och raden kvar.
  await back.waitForURL(new RegExp(`#/game/${code}`), { timeout: 15_000 });
  await expect(back.getByRole('button', { name: 'Lägg på tidslinjen' })).toHaveCount(0);
  await expect(hp.getByText('1 av 4 har lagt en rad', { exact: true })).toBeVisible();
  await back.getByRole('button', { name: 'Min profil' }).click();
  await expect(back.locator('dialog[open] .role-card__name')).toContainText('Linn');
  await shot(back, '05-tillbaka-i-spelet');
  await expect(hp.getByText(/vill komma tillbaka in i spelet/)).toHaveCount(0);
  server.close();
});
