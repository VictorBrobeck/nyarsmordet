// Hela spelet i webbläsaren med LocalTransport (?transport=local): en flik per spelare i samma kontext,
// BroadcastChannel mellan flikarna. Skärmdumpar vid 390 px i test-results/screens/.
import { expect, test, type Page } from '@playwright/test';
import { startFromLobby } from './lobby';

// Riktiga förnamn: i spelet heter man förnamn + karaktärens efternamn, så förnamnen måste skilja sig åt.
const GUESTS = ['Linn', 'Grace', 'Hack'];

const N = 4;
const shot = (p: Page, name: string, fullPage = true) => p.screenshot({ path: `test-results/screens/${name}.png`, fullPage });

test('fyra spelare spelar från lobby till avslöjande', async ({ page, context }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const watch = (p: Page, who: string) => p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  watch(page, 'värd');

  await page.goto('/#/new?transport=local');
  await page.getByLabel('Ditt namn').fill('Värd');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Färre: Antal spelare' }).click();
  await expect(page.locator('.stepper__value').first()).toHaveText(String(N));
  await shot(page, '01-skapa');
  await page.getByRole('button', { name: 'Skapa spelet' }).click();
  await page.waitForURL(/#\/game\/[A-Z]{4}/);
  const code = /game\/([A-Z]{4})/.exec(page.url())?.[1] as string;

  const guests: Page[] = [];
  for (let i = 1; i < N; i++) {
    const p = await context.newPage();
    watch(p, `gäst ${i}`);
    await p.goto(`/#/?code=${code}&transport=local`);
    // Språkvalet sparas per webbläsare (delas mellan flikarna), så varje gäst väljer uttryckligen.
    await p.getByRole('radio', { name: i === 2 ? 'English' : 'Svenska' }).click();
    if (i === 1) {
      // Dubblettnamn (trim och stora/små bokstäver) tar inte över en ansluten spelare (B21).
      await p.getByLabel('Ditt namn').fill(' VÄRD ');
      await p.getByRole('button', { name: 'Gå med', exact: true }).click();
      await expect(p.locator('.now-row')).toContainText('Den spelaren är ansluten just nu');
    }
    await p.getByLabel(i === 2 ? 'Your name' : 'Ditt namn').fill(GUESTS[i - 1] as string);
    await p.getByRole('button', { name: i === 2 ? 'Join' : 'Gå med', exact: true }).click();
    await p.waitForURL(/#\/game\//);
    guests.push(p);
  }
  const all = [page, ...guests];
  await expect(page.getByText(`${N} av ${N} är med`, { exact: true })).toBeVisible();
  // Punkt 8: ingen väljer kännetecken; servern har redan delat ut en karaktär till var och en, alla olika.
  await expect(page.locator('.attribute-grid')).toHaveCount(0);
  for (const p of all) await expect(p.getByTestId('dealt-character')).toBeVisible();
  // Långa kännetecken får inte ge sidled-scroll (då hamnar foten fel på mobilen).
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.bringToFront();
  await shot(page, '02-lobby-vard');
  await shot(guests[0] as Page, '03-lobby-spelare');

  // Start: fallet skrivs i en Worker och laddas upp.
  // Svårighet: medel är förvalt, värden kan välja lätt.
  await expect(page.getByRole('radio', { name: 'Medel' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Lätt' }).click();
  await expect(page.getByRole('radio', { name: 'Lätt' })).toHaveAttribute('aria-checked', 'true');
  await startFromLobby(page);
  for (const p of all) await expect(p.getByRole('heading', { name: /Din hemliga roll|Your secret role/ })).toBeVisible({ timeout: 30_000 });
  await shot(page, '04-roll');

  // Selfie med Chromiums låtsaskamera: kännetecknet sitter redan i huvudramen; ta bilden och spara.
  await page.getByRole('button', { name: 'Gör selfien' }).click();
  await expect(page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(1);
  await page.getByRole('button', { name: 'Ta bilden' }).click();
  await expect(page.locator('.selfie-stage__sticker:not(.selfie-stage__sticker--hair)')).toHaveCount(1);
  // Justera fäller upp verktygen (V1) och NU-raden täcker inte fotots överkant.
  await page.getByRole('button', { name: 'Justera' }).click();
  await expect(page.getByRole('button', { name: 'Mindre' })).toBeEnabled();
  const stageBox = await page.locator('.selfie-stage').boundingBox();
  const nowBox = await page.locator('.now-row').boundingBox();
  const gap = stageBox && nowBox ? stageBox.y - (nowBox.y + nowBox.height) : -1;
  expect(gap).toBeGreaterThanOrEqual(0);
  await shot(page, '05-selfie');
  await page.getByRole('button', { name: 'Klar med selfien' }).click();
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible();
  // Starta omgång 1 ser inaktiv ut tills alla är klara; värden får en fråga i stället för en direktstart.
  await expect(page.getByText(`Väntar på selfies: 1 av ${N} klara`)).toBeVisible();
  // Min profil går att öppna i alla vyer (Victors testspel 1).
  await expect(page.getByRole('button', { name: 'Min profil' })).toBeVisible();
  await page.getByRole('button', { name: 'Starta omgång 1' }).click();
  await expect(page.getByText(`${N - 1} har inte gjort sin selfie. Starta ändå?`)).toBeVisible();
  await shot(page, '04b-starta-anda', false);
  await page.getByRole('button', { name: 'Vänta' }).click();
  await expect(page.getByRole('heading', { name: 'Din hemliga roll' })).toBeVisible();
  for (const p of guests) await p.getByRole('button', { name: /Gör selfien|Take the selfie/ }).click().then(() => p.getByRole('button', { name: /Hoppa över|Skip/ }).click());
  await expect(page.getByText(`${N} av ${N} är klara. Starta omgång 1 när alla har läst.`)).toBeVisible();
  await page.getByRole('button', { name: 'Starta omgång 1' }).click();

  // Gästgalleriet: alla gäster med alla kännetecken, går att öppna under hela spelet.
  await expect(page.getByRole('heading', { name: 'Tidslinjen' })).toBeVisible();
  await page.getByRole('button', { name: 'Gäster', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Gästerna' })).toBeVisible();
  await expect(page.locator('.guests__item')).toHaveCount(N);
  await expect(page.locator('.guests__traits li').first()).toBeVisible();
  await shot(page, '05b-gaster');
  await page.getByRole('button', { name: 'Stäng' }).click();

  // Omgång 1: alla lägger en rad.
  for (const p of all) {
    await expect(p.getByRole('heading', { name: /Tidslinjen|The timeline/ })).toBeVisible();
    await p.locator('.choice-list__item').first().click();
    await p.getByRole('button', { name: /Lägg på tidslinjen|Add to the timeline/ }).click();
  }
  await expect(page.getByText(`${N} av ${N} har lagt en rad`, { exact: true })).toBeVisible();
  await expect(page.locator('.timeline__item')).toHaveCount(N);
  await shot(page, '06-tidslinje');
  await shot(guests[1] as Page, '07-tidslinje-en');
  await page.getByRole('button', { name: 'Till diskussionen' }).click();
  // Bara kort vars spann överlappar grannen går att flytta (tidslinjen sorterar sig själv).
  const movable = page.locator('.timeline__move button[aria-label="Flytta ner"]:not([disabled])');
  if ((await movable.count()) > 0) await movable.first().click();
  await page.getByRole('button', { name: 'Spara fönstret' }).click();
  await expect((guests[0] as Page).getByText(/Gruppens fönster/)).toBeVisible();
  await page.getByRole('button', { name: 'Till röstningen' }).click();

  // Häktning: alla röstar på gäst 3.
  for (const p of all) {
    await p.getByRole('radio', { name: /Hack/ }).click();
    await p.getByRole('button', { name: /^(Rösta|Vote)$/ }).click();
    await expect(p.getByText(/Din röst är inne|Your vote is in/).first()).toBeVisible();
  }
  await shot(page, '08-rostning');
  await page.getByRole('button', { name: 'Stäng röstningen' }).click();
  await expect(page.getByRole('heading', { name: 'Häktningen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nästa omgång' })).toBeDisabled();
  await page.getByRole('button', { name: 'Ställ frågan' }).click();
  for (const p of all) await expect(p.locator('.forced-card__text')).not.toBeEmpty();
  await shot(page, '09-haktning');
  await shot(guests[2] as Page, '10-haktad');
  await page.getByRole('button', { name: 'Nästa omgång' }).click();

  // Omgång 2: den häktade lägger ingen rad; gruppen behåller (ingen dom mitt i spelet, punkt 2).
  for (const p of all.slice(0, 3)) {
    await p.locator('.choice-list__item').nth(1).click();
    await p.getByRole('button', { name: /Lägg på tidslinjen|Add to the timeline/ }).click();
  }
  await expect((guests[1] as Page).getByText("Detained", { exact: true }).first()).toBeVisible();
  await expect((guests[2] as Page).getByText('Du sitter häktad och lägger ingen rad den här omgången.')).toBeVisible();
  await page.getByRole('button', { name: 'Till diskussionen' }).click();
  await page.getByRole('button', { name: 'Till röstningen' }).click();
  await expect(page.getByRole('radio', { name: 'Döm', exact: true })).toHaveCount(0);
  for (const p of all.slice(0, 3)) {
    await p.getByRole('radio', { name: /^(Behåll|Keep)$/ }).click();
    await p.getByRole('button', { name: /^(Rösta|Vote)$/ }).click();
  }
  await shot(page, '11-gruppens-val');
  await page.getByRole('button', { name: 'Stäng röstningen' }).click();

  // Omgång 3–5: en rad var, inga röster (behåll). Efter omgång 5 kommer slutröstningen.
  for (let round = 3; round <= 5; round++) {
    await expect(page.getByText(`Omgång ${round} av 5`)).toBeVisible();
    for (const p of all.slice(0, 3)) {
      await p.locator('.choice-list__item').nth(round - 1).click();
      await p.getByRole('button', { name: /Lägg på tidslinjen|Add to the timeline/ }).click();
    }
    await page.getByRole('button', { name: 'Till diskussionen' }).click();
    await page.getByRole('button', { name: 'Till röstningen' }).click();
    await page.getByRole('button', { name: 'Stäng röstningen' }).click();
  }

  // Slutröstningen: alla som inte sitter häktade pekar ut Linn; flest röster döms.
  await expect(page.getByRole('heading', { name: 'Slutröstning: vem är mördaren?' })).toBeVisible();
  await expect((guests[2] as Page).getByText('Du sitter häktad och röstar inte.')).toBeVisible();
  for (const p of all.slice(0, 3)) {
    await p.getByRole('radio', { name: /Linn/ }).click();
    await p.getByRole('button', { name: /^(Rösta|Vote)$/ }).click();
  }
  await shot(page, '11b-slutrostning');
  await page.getByRole('button', { name: 'Stäng röstningen' }).click();
  for (const p of all) await expect(p.getByRole('heading', { name: /Fallet är avslöjat|The case is revealed/ })).toBeVisible();
  await shot(page, '12-avslojande');
  await shot(guests[1] as Page, '13-avslojande-en');

  await page.getByRole('button', { name: 'Avsluta spelet' }).click();
  await expect(page.getByText('Spelet är avslutat. Tack för i kväll!')).toBeVisible();
  await expect((guests[0] as Page).getByText('Spelet är avslutat. Tack för i kväll!')).toBeVisible({ timeout: 20_000 });
  await expect((guests[1] as Page).getByText('The game has ended. Thank you for tonight!')).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});
