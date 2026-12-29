// Startsidan vid 390 px: kvällens kännetecken radbryts och ingenting sticker ut åt höger (Vizor 10).
import { expect, test } from '@playwright/test';

test('startsidan har ingen horisontell scroll', async ({ page }) => {
  await page.goto('/#/?code=ABCD&transport=local');
  await expect(page.locator('.sticker-parade__row img').first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/screens/00-start.png', fullPage: true });
});
