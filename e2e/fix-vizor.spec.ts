// Vizors fynd för 79079df: uppladdad överkroppsbild (kännetecknet på ansiktet, inte på bröstet), svart hög
// hatt, mustasch och cigarr. Karikatyren är borttagen (Victors testspel 1). Skärmdumpar 390 × 844 i
// test-results/fix-vizor/.
// Tidslinjens sista rad tas i smoke.spec.ts (kräver en hel omgång).
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { forceLocalCharacter, startFromLobby } from './lobby';
import { useFaceCamera } from './fake-camera';

const N = 4;
const DIR = 'test-results/fix-vizor';
const FACE = readFileSync(new URL('./fixtures/face.jpg', import.meta.url)).toString('base64');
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
  // Glasögon med ögonbryn (professorn): sitter mitt i ansiktet. Punkt 8: annars delas karaktären ut på måfå.
  await forceLocalCharacter(page, code, 'Värd', 'professor-ivar', 'glasogon-bryn-mustasch');
  // Punkt 9: andras kännetecken är reserverade i brickan. Gästerna får märken som testet inte provar, så att
  // hatten, mustaschen, cigarren och pipan går att välja.
  await forceLocalCharacter(page, code, 'Gäst 1', 'madame-zelda', 'djavulsglasogon');
  await forceLocalCharacter(page, code, 'Gäst 2', 'teddy-wallin', 'partyglasogon-randiga');
  await forceLocalCharacter(page, code, 'Gäst 3', 'countess-viveka', 'fjadermask');
  await startFromLobby(page);
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible({ timeout: 30_000 });
}

/**
 * En överkroppsbild (900 × 1200) av testporträttet: ansiktet litet och högt (mitt ≈ 17 % av höjden,
 * bredd ≈ 14 % av bredden) och en mörk kavaj nedanför, som en vanlig bild ur kamerarullen.
 */
async function upperBodyPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(async (src: string) => {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${src}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 1200;
    const ctx = c.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = '#6b6258';
    ctx.fillRect(0, 0, c.width, c.height);
    // Porträttets ansikte ≈ (400, 205), bredd ≈ 250 px; skala 0,52 → mitt (450, 200).
    const s = 0.52;
    const bottom = 200 - 205 * s + img.height * s;
    ctx.drawImage(img, 450 - 400 * s, 200 - 205 * s, img.width * s, img.height * s);
    ctx.fillStyle = '#1c1a1f';
    ctx.beginPath();
    ctx.moveTo(240, bottom);
    ctx.lineTo(660, bottom);
    ctx.lineTo(900, 1200);
    ctx.lineTo(0, 1200);
    ctx.closePath();
    ctx.fill();
    return c.toDataURL('image/png').split(',')[1] as string;
  }, FACE);
  return Buffer.from(b64, 'base64');
}

async function openSelfie(page: Page): Promise<void> {
  await useFaceCamera(page);
  await startGame(page);
  await page.getByRole('button', { name: 'Gör selfien' }).click();
  await expect(page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(1);
}

/** Märkets mitt i andelar av scenens bredd/höjd. */
async function stickerCenter(page: Page): Promise<{ x: number; y: number }> {
  const stage = await page.locator('.selfie-stage').boundingBox();
  const s = await page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)').first().boundingBox();
  if (!stage || !s) throw new Error('ingen scen');
  return { x: (s.x + s.width / 2 - stage.x) / stage.width, y: (s.y + s.height / 2 - stage.y) / stage.height };
}

/** Tar bort det som ligger och lägger märket via märkesraden. */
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
  await page.locator('.selfie-stage').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
}

test('uppladdad överkroppsbild: kännetecknet hamnar på ansiktet', async ({ page }) => {
  test.setTimeout(120_000);
  await openSelfie(page);
  const anchor = await stickerCenter(page);
  await page.locator('input[type=file]').setInputFiles({ name: 'overkropp.png', mimeType: 'image/png', buffer: await upperBodyPng(page) });
  await expect(page.locator('.selfie-stage__photo')).toHaveAttribute('src', /^data:image\/jpeg/);
  // Ansiktet hittas: märket lämnar ovalen för det lilla ansiktet högt upp, och ingen uppmaning att dra det.
  await expect.poll(async () => (await stickerCenter(page)).y, { timeout: 8_000 }).toBeLessThan(anchor.y - 0.1);
  await expect(page.getByText('Hittade inget ansikte – dra märket på plats', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/^Märket sitter på ansiktet/)).toBeVisible();
  expect((await stickerCenter(page)).y).toBeLessThan(0.4);
  await page.locator('.selfie-stage').scrollIntoViewIfNeeded();
  await shot(page, '01-uppladdad-overkropp');
});

test('kamerabild: svart hög hatt, mustasch, cigarr och pipa', async ({ page }) => {
  test.setTimeout(120_000);
  await openSelfie(page);
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Ta bilden' }).click();
  await expect(page.locator('.selfie-stage__photo')).toHaveAttribute('src', /^data:image\/jpeg/);
  await page.waitForTimeout(1500);

  await only(page, /hög hatt/i);
  await shot(page, '02-svart-hog-hatt');
  await only(page, /^Mustasch$/);
  await shot(page, '03-mustasch');
  await only(page, /^Cigarr$/);
  await shot(page, '04-cigarr');
  // V9: pipan har samma greppunkt i mungipan som cigarren och får en egen kontrollbild.
  await only(page, /^Pipa$/);
  await shot(page, '05-pipa');

});
