// Lobbyhjälp för e2e (Victors testspel 1): välj kännetecken i lobbyn och starta spelet.
import { expect, type Page } from '@playwright/test';

/** Väljer det n:te kännetecknet i lobbyns rutnät och väntar tills servern bekräftat valet (fyllt). */
export async function pickTrait(page: Page, index: number): Promise<void> {
  const item = page.locator('.attribute-grid__item').nth(index);
  await item.scrollIntoViewIfNeeded();
  await item.click();
  await expect(item).toHaveAttribute('aria-checked', 'true');
}

/** Värden startar. Har någon inte valt kännetecken frågar appen först; svaret är Starta ändå. */
export async function startFromLobby(page: Page, everyonePicked: boolean): Promise<void> {
  await page.getByRole('button', { name: 'Starta spelet' }).click();
  if (!everyonePicked) await page.getByRole('button', { name: 'Starta ändå' }).click();
}
