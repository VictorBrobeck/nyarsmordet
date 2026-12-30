// Selfien med huvudram: kännetecknet sitter i ramen redan i kameravyn och hamnar på samma ställe i bilden.
// Låtsaskamera med ett riktigt ansikte (e2e/fake-camera.ts). Skärmdumpar 390 × 844 i test-results/selfie-ram/.
import { expect, test, type Page } from '@playwright/test';
import { pickTrait, startFromLobby } from './lobby';
import { useFaceCamera } from './fake-camera';

const N = 4;
const DIR = 'test-results/selfie-ram';
test.use({ viewport: { width: 390, height: 844 } });

const shot = (p: Page, name: string) => p.screenshot({ path: `${DIR}/${name}.png` });

async function startGame(page: Page): Promise<void> {
  const context = page.context();
  await page.goto('/#/new?transport=local');
  await page.getByLabel('Ditt namn').fill('Värd');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Färre: Antal spelare' }).click();
  await page.getByRole('button', { name: 'Skapa spelet' }).click();
  await page.waitForURL(/#\/game\/[A-Z]{4}/);
  const code = /game\/([A-Z]{4})/.exec(page.url())?.[1] as string;
  for (let i = 1; i < N; i++) {
    const p = await context.newPage();
    await p.goto(`/#/?code=${code}&transport=local`);
    await p.getByRole('radio', { name: 'Svenska' }).click();
    await p.getByLabel('Ditt namn').fill(`Gäst ${i}`);
    await p.getByRole('button', { name: 'Gå med', exact: true }).click();
    await p.waitForURL(/#\/game\//);
  }
  await page.bringToFront();
  await pickTrait(page, 0);
  await startFromLobby(page, false);
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible({ timeout: 30_000 });
}

/** Tar bort det som ligger och lägger märket via märkesraden (samma ankare som rollens eget kännetecken). */
async function only(page: Page, label: RegExp): Promise<void> {
  while ((await page.locator('.selfie-stage__sticker').count()) > 0) {
    if (await page.getByRole('button', { name: 'Ta bort' }).isDisabled()) await page.locator('.selfie-stage__sticker').first().click({ force: true });
    await page.getByRole('button', { name: 'Ta bort' }).click();
  }
  await page.getByRole('button', { name: label }).first().click();
  await expect(page.locator('.selfie-stage__sticker')).toHaveCount(1);
}

test('selfie med huvudram: kameravy, glasögon och hatt', async ({ page }) => {
  test.setTimeout(120_000);
  await useFaceCamera(page);
  await startGame(page);

  await page.getByRole('button', { name: 'Gör selfien' }).click();
  await expect(page.getByText('Passa in ansiktet i ramen', { exact: true })).toBeVisible();
  await expect(page.locator('.face-frame')).toBeVisible();
  // Kännetecknet ligger redan i ramen innan bilden tas.
  await expect(page.locator('.selfie-stage__sticker')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Ta bilden' })).toBeEnabled();
  await page.waitForTimeout(800);
  await shot(page, '01-kameravy');

  // Autojusteringen (MediaPipe, lokalt) flyttar kännetecknet till ansiktet inom ~1,5 s efter bilden.
  const anchorStyle = await page.locator('.selfie-stage__sticker').getAttribute('style');
  await page.getByRole('button', { name: 'Ta bilden' }).click();
  await expect(page.locator('.face-frame')).toHaveCount(0);
  await expect(page.locator('.selfie-stage__sticker')).toHaveCount(1);
  await expect.poll(() => page.locator('.selfie-stage__sticker').getAttribute('style'), { timeout: 5_000 }).not.toBe(anchorStyle);
  await page.waitForTimeout(400);
  await shot(page, '02b-autojusterad');
  // Karikatyren är förvald (guldfyllning); ett tryck byter till fotot utan att layouten hoppar.
  await expect(page.getByRole('radio', { name: 'Karikatyr' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.selfie-stage__photo')).toHaveAttribute('src', /^data:image\/jpeg/);
  const before = await page.locator('.tray__group--own').boundingBox();
  await shot(page, '04-karikatyr');
  await page.getByRole('radio', { name: 'Foto' }).click();
  await expect(page.getByRole('radio', { name: 'Foto' })).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(400);
  expect(await page.locator('.tray__group--own').boundingBox()).toEqual(before);
  await shot(page, '05-foto');
  await page.getByRole('radio', { name: 'Karikatyr' }).click();
  // Ditt kännetecken syns utan scroll (Vizor MÅSTE 1).
  const own = await page.locator('.tray__group--own').boundingBox();
  const bar = await page.locator('.action-bar').boundingBox();
  expect(own && bar ? own.y + own.height : 9999).toBeLessThanOrEqual(bar?.y ?? 0);
  await shot(page, '02a-efter-bilden');

  await only(page, /Djävulsglasögon/);
  await page.locator('.selfie-stage').scrollIntoViewIfNeeded();
  await shot(page, '02-bild-glasogon');
  await only(page, /hög hatt/i);
  await page.locator('.selfie-stage').scrollIntoViewIfNeeded();
  await shot(page, '03-bild-hatt');

  // Klar = 3:e trycket; den sparade bilden är stående 3:4.
  await page.getByRole('button', { name: 'Klar med selfien' }).click();
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible();
});
