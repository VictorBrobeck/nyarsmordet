// Startsidan vid 390 px: kvällens kännetecken radbryts och ingenting sticker ut åt höger (Vizor 10).
import { expect, test } from '@playwright/test';

test('startsidan har ingen horisontell scroll', async ({ page }) => {
  await page.goto('/#/?code=ABCD&transport=local');
  await expect(page.locator('.sticker-parade__row img').first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/screens/00-start.png', fullPage: true });
});

test('startsidan och skapa-sidan har ingen horisontell scroll vid 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/#/?transport=local', '/#/new?transport=local']) {
    await page.goto(path);
    await expect(page.locator('.action-bar')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
  await page.screenshot({ path: 'test-results/screens/00-skapa-320.png' });
});
