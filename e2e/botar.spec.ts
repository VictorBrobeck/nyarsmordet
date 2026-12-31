// Botar (31 dec) och flödet mellan faserna i webbläsaren (390 × 844): 3 gäster fyller på med 13 botar i lobbyn
// (16 spelare), botarna är klara i introt och lägger sina rader själva, värden ser i NU-raden när det är dags att
// gå vidare, en häktad bot "förklarar sig inte", och spelet går hela vägen till avslöjandet.
// Skärmdumpar i test-results/botar/.
import { expect, test, type Page } from '@playwright/test';
import { startFromLobby } from './lobby';

const DIR = 'test-results/botar';
const shot = (p: Page, name: string) => p.screenshot({ path: `${DIR}/${name}.png`, fullPage: true });
const nowRow = (p: Page) => p.locator('.now-row');
test.use({ viewport: { width: 390, height: 844 } });

async function create(page: Page): Promise<Page[]> {
  await page.goto('/#/new?transport=local');
  await page.getByLabel('Ditt namn').fill('Victor');
  await page.getByRole('button', { name: 'Skapa spelet' }).click();
  await page.waitForURL(/#\/game\/[A-Z]{4}/);
  const code = /game\/([A-Z]{4})/.exec(page.url())?.[1] as string;
  const all = [page];
  for (const name of ['Linn', 'Grace']) {
    const p = await page.context().newPage();
    await p.goto(`/#/?code=${code}&transport=local`);
    await p.getByRole('radio', { name: 'Svenska' }).click();
    await p.getByLabel('Ditt namn').fill(name);
    await p.getByRole('button', { name: 'Gå med', exact: true }).click();
    await p.waitForURL(/#\/game\//);
    all.push(p);
  }
  await page.bringToFront();
  return all;
}

test('3 gäster och 13 botar spelar hela vägen till avslöjandet', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const all = await create(page);
  const guest = all[1] as Page;

  // Lobbyn: 3 gäster, minst 4 behövs, värden lägger till botar upp till 16 spelare.
  await expect(nowRow(page)).toContainText('lägg till botar');
  const more = page.getByRole('button', { name: 'Fler: Botar' });
  for (let i = 0; i < 13; i++) {
    await expect(more).toBeEnabled();
    await more.click();
  }
  await expect(page.getByTestId('bots').locator('output')).toHaveText('13');
  await expect(more).toBeDisabled();
  await expect(page.getByText('Spelet är fullt: 16 spelare.')).toBeVisible();
  await expect(page.getByText('3 av 8 är med + 13 botar')).toBeVisible();
  await expect(page.locator('.zebra-list__item')).toHaveCount(16);
  await expect(nowRow(page)).toContainText('Tryck Starta spelet');
  // Gästerna ser botarna men ingen väljare.
  await expect(guest.locator('.zebra-list__item')).toHaveCount(16);
  await expect(guest.getByTestId('bots')).toHaveCount(0);
  await shot(page, '1-lobby');

  await startFromLobby(page);
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible({ timeout: 60_000 });
  // Introt räknar bara gästerna (botarna är klara).
  await expect(guest.getByText('0 av 3 är klara')).toBeVisible();
  for (const p of all) {
    await p.getByRole('button', { name: 'Gör selfien' }).click();
    await p.getByRole('button', { name: 'Hoppa över' }).click();
  }
  await expect(nowRow(page)).toHaveText(/Alla är klara\. Tryck Starta omgång 1\./);
  await shot(page, '2-intro-alla-klara');
  await page.getByRole('button', { name: 'Starta omgång 1' }).click();

  // Omgång 1: botarnas 13 rader ligger ute direkt.
  await expect(page.getByRole('heading', { name: 'Tidslinjen' })).toBeVisible();
  await expect(page.getByText('13 av 16 har lagt en rad')).toBeVisible();
  for (const p of all) {
    await p.locator('.choice-list__item').first().click();
    await p.getByRole('button', { name: 'Lägg på tidslinjen' }).click();
  }
  await expect(nowRow(page)).toContainText('Alla rader ligger ute');
  await expect(nowRow(guest)).toContainText('Din rad ligger ute');
  await shot(page, '3-omgang1-alla-rader');
  await page.getByRole('button', { name: 'Till diskussionen' }).click();
  await page.getByRole('button', { name: 'Till röstningen' }).click();

  // Röstningen: bara gästerna röstar. Alla tre häktar samma bot.
  await expect(page.getByText('0 av 3 har röstat Botarna röstar inte.')).toBeVisible();
  const botName = (await page.locator('.person-choices__item').nth(3).locator('.player-chip__name').textContent()) as string;
  for (const p of all) {
    await p.locator('.person-choices__item').filter({ hasText: botName }).click();
    await p.getByRole('button', { name: 'Rösta', exact: true }).click();
  }
  await expect(nowRow(page)).toContainText('Alla har röstat');
  await shot(page, '4-rostning-alla-har-rostat');
  await page.getByRole('button', { name: 'Stäng röstningen' }).click();

  // Häktningen av en bot: kortet visas, och NU-raden säger att boten inte förklarar sig.
  await expect(page.getByRole('heading', { name: 'Häktningen' })).toBeVisible();
  await page.getByRole('button', { name: 'Ställ frågan' }).click();
  await expect(nowRow(guest)).toContainText('är en bot och förklarar sig inte');
  await shot(guest, '5-haktad-bot');
  await page.getByRole('button', { name: 'Nästa omgång' }).click();

  // Omgång 2–5: den häktade boten lägger ingen rad (12 botrader av 15 aktiva).
  for (let round = 2; round <= 5; round++) {
    await expect(page.getByText(`Omgång ${round} av 5`)).toBeVisible();
    await expect(page.getByText('12 av 15 har lagt en rad')).toBeVisible();
    for (const p of all) {
      await p.locator('.choice-list__item').nth(round - 1).click();
      await p.getByRole('button', { name: 'Lägg på tidslinjen' }).click();
    }
    await expect(nowRow(page)).toContainText('Alla rader ligger ute');
    await page.getByRole('button', { name: 'Till diskussionen' }).click();
    await page.getByRole('button', { name: 'Till röstningen' }).click();
    await page.getByRole('button', { name: 'Stäng röstningen' }).click();
  }

  // Slutröstningen: botar går att peka ut; flest röster döms.
  await expect(page.getByRole('heading', { name: 'Slutröstning: vem är mördaren?' })).toBeVisible();
  for (const p of all) {
    await p.locator('.person-choices__item').filter({ hasText: botName }).click();
    await p.getByRole('button', { name: 'Rösta', exact: true }).click();
  }
  await shot(page, '6-slutrostning');
  await page.getByRole('button', { name: 'Stäng röstningen' }).click();
  await expect(page.getByRole('heading', { name: 'Fallet är avslöjat' })).toBeVisible();
  await shot(page, '7-avslojande');
  expect(errors).toEqual([]);
});
