// Selfien med huvudram: kännetecknet sitter i ramen redan i kameravyn och hamnar på samma ställe i bilden.
// Låtsaskamera med ett riktigt ansikte (e2e/fake-camera.ts). Skärmdumpar 390 × 844 i test-results/selfie-ram/ (och baronen med frisyr och hög hatt i test-results/hair/).
import { expect, test, type Page } from '@playwright/test';
import { forceLocalCharacter, startFromLobby } from './lobby';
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
  // Värden blir baronen (hög hatt), så att Vizors riktiga frisyr och hatten provas (punkt 8: annars på måfå).
  await forceLocalCharacter(page, /game\/([A-Z]{4})/.exec(page.url())?.[1] as string, 'Värd', 'baron-fredrik', 'hog-hatt');
  await startFromLobby(page);
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible({ timeout: 30_000 });
}

/** Tar bort det som ligger och lägger märket via märkesraden (samma ankare som rollens eget kännetecken). */
async function only(page: Page, label: RegExp): Promise<void> {
  // Ta bort ligger under Justera i märkesraden (V1).
  const adjust = page.getByRole('button', { name: 'Justera' });
  if ((await adjust.getAttribute('aria-expanded')) !== 'true') await adjust.click();
  while ((await page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').count()) > 0) {
    if (await page.getByRole('button', { name: 'Ta bort' }).isDisabled()) await page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').first().click({ force: true });
    await page.getByRole('button', { name: 'Ta bort' }).click();
  }
  await page.getByRole('button', { name: label }).first().click();
  await expect(page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(1);
}

test('selfie med huvudram: kameravy, glasögon och hatt', async ({ page }) => {
  test.setTimeout(120_000);
  await useFaceCamera(page);
  await startGame(page);

  await page.getByRole('button', { name: 'Gör selfien' }).click();
  await expect(page.getByText('Passa in ansiktet i ramen', { exact: true })).toBeVisible();
  await expect(page.locator('.face-frame')).toBeVisible();
  // Kännetecknet ligger redan i ramen innan bilden tas.
  await expect(page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Ta bilden' })).toBeEnabled();
  await page.waitForTimeout(800);
  await shot(page, '01-kameravy');

  // Autojusteringen (MediaPipe, lokalt) flyttar kännetecknet till ansiktet strax efter bilden.
  const anchorStyle = await page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').getAttribute('style');
  await page.getByRole('button', { name: 'Ta bilden' }).click();
  await expect(page.locator('.face-frame')).toHaveCount(0);
  await expect(page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(1);
  await expect.poll(() => page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').getAttribute('style'), { timeout: 5_000 }).not.toBe(anchorStyle);
  // Ansiktet hittades: NU-raden säger att märket sitter på ansiktet.
  await expect(page.getByText(/^Märket sitter på ansiktet/)).toBeVisible();
  await expect(page.getByText('Hittade inget ansikte – dra märket på plats', { exact: true })).toHaveCount(0);
  await page.waitForTimeout(400);
  await shot(page, '02b-autojusterad');
  // Frisyrlagret (1c): ritas under kännetecknet (hatten vilar på frisyren) och klipps inte i överkanten.
  const hair = page.locator('.selfie-stage__sticker--hair');
  await expect(hair).toHaveCount(1);
  await expect(hair).toHaveAttribute('data-key', /^hair\//);
  const order = await page.locator('.selfie-stage__sticker').evaluateAll((els) => els.map((e) => e.classList.contains('selfie-stage__sticker--hair')));
  expect(order[0]).toBe(true);
  // Första kännetecknet i lobbyn är den höga hatten, alltså baronen: Vizors riktiga frisyr, inte platshållaren.
  await expect(hair).toHaveAttribute('data-key', 'hair/baron-fredrik');
  await expect(hair).toHaveAttribute('src', /hair\/baron-fredrik\.png$/);
  // Hatten vilar i frisyren (underkanten under frisyrens överkant), svävar inte ovanför den.
  const hairBox = await hair.boundingBox();
  const hatBox = await page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').boundingBox();
  expect((hatBox?.y ?? 0) + (hatBox?.height ?? 0)).toBeGreaterThan((hairBox?.y ?? 0) + 0.1 * (hairBox?.height ?? 0));
  await shot(page, '05-frisyr-och-hog-hatt');
  await page.screenshot({ path: 'test-results/hair/baron-frisyr-hog-hatt.png' });
  // Det riktiga fotot (V1): ca 400 px högt (värden, med Pausa i fasraden, ca 360 px, v7), och fotot, märkesraden
  // med Justera, Ta om och Klar syns utan scroll i 390 × 844.
  await expect(page.locator('.selfie-stage__photo')).toHaveAttribute('src', /^data:image\/jpeg/);
  const stage = await page.locator('.selfie-stage').boundingBox();
  expect(stage?.height ?? 0).toBeGreaterThan(350);
  const vh = page.viewportSize()?.height ?? 0;
  const tray = await page.locator('.tray').boundingBox();
  const bar = await page.locator('.action-bar').boundingBox();
  expect((stage?.y ?? -1)).toBeGreaterThanOrEqual(0);
  expect((tray?.y ?? 0) + (tray?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
  expect((stage?.y ?? 0) + (stage?.height ?? 0)).toBeLessThanOrEqual(tray?.y ?? 0);
  expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThanOrEqual(vh + 1);
  await expect(page.getByRole('button', { name: 'Ta om' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Hoppa över' })).toHaveCount(0);
  await expect(page.locator('.selfie-tools')).toHaveCount(0);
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
  const anchorStyle = await page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').getAttribute('style');
  await page.getByRole('button', { name: 'Ta bilden' }).click();
  await expect(page.getByText('Hittade inget ansikte – dra märket på plats', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/^Märket sitter på ansiktet/)).toHaveCount(0);
  // Märket ligger kvar på ankaret i ramen.
  expect(await page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').getAttribute('style')).toBe(anchorStyle);
  await shot(page, '04-inget-ansikte');
});
