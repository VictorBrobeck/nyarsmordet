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

  // Autojusteringen (MediaPipe, lokalt) flyttar kännetecknet till ansiktet strax efter bilden.
  const anchorStyle = await page.locator('.selfie-stage__sticker').getAttribute('style');
  await page.getByRole('button', { name: 'Ta bilden' }).click();
  await expect(page.locator('.face-frame')).toHaveCount(0);
  await expect(page.locator('.selfie-stage__sticker')).toHaveCount(1);
  await expect.poll(() => page.locator('.selfie-stage__sticker').getAttribute('style'), { timeout: 5_000 }).not.toBe(anchorStyle);
  // Ansiktet hittades: NU-raden säger att märket sitter på ansiktet.
  await expect(page.getByText(/^Märket sitter på ansiktet/)).toBeVisible();
  await expect(page.getByText('Hittade inget ansikte – dra märket på plats', { exact: true })).toHaveCount(0);
  await page.waitForTimeout(400);
  await shot(page, '02b-autojusterad');
  // Det riktiga fotot i stort format (karikatyren är borttagen, Victors testspel 1): hela bredden.
  await expect(page.locator('.selfie-stage__photo')).toHaveAttribute('src', /^data:image\/jpeg/);
  const stage = await page.locator('.selfie-stage').boundingBox();
  expect(stage?.width ?? 0).toBeGreaterThan(330);
  await expect(page.getByRole('radio', { name: 'Karikatyr' })).toHaveCount(0);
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

test('ingen ansiktsigenkänning (modellen laddas inte): NU-raden ber spelaren dra märket på plats', async ({ page }) => {
  test.setTimeout(120_000);
  // Samma som när MediaPipe saknar stöd eller inget ansikte hittas: detectFace ger null.
  await page.route('**/mediapipe/**', (route) => route.abort());
  await useFaceCamera(page);
  await startGame(page);
  await page.getByRole('button', { name: 'Gör selfien' }).click();
  await expect(page.getByRole('button', { name: 'Ta bilden' })).toBeEnabled();
  const anchorStyle = await page.locator('.selfie-stage__sticker').getAttribute('style');
  await page.getByRole('button', { name: 'Ta bilden' }).click();
  await expect(page.getByText('Hittade inget ansikte – dra märket på plats', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/^Märket sitter på ansiktet/)).toHaveCount(0);
  // Märket ligger kvar på ankaret i ramen.
  expect(await page.locator('.selfie-stage__sticker').getAttribute('style')).toBe(anchorStyle);
  await shot(page, '04-inget-ansikte');
});
