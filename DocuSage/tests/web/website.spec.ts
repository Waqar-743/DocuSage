import { test, expect } from '@playwright/test';

test('website loads cleanly with zero page errors, valid images, and no horizontal overflow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /Download for Windows/i }).first()).toBeVisible();

  await page.evaluate(async () => {
    for (const image of document.images) image.loading = 'eager';
    await Promise.all([...document.images].map((image) => image.decode()));
  });

  const brokenImages = await page.evaluate(() =>
    [...document.images]
      .filter((image) => !image.complete || !image.naturalWidth)
      .map((image) => image.src),
  );
  expect(brokenImages).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('the search demo marks the matching clause and admits when nothing matches', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'How much notice ends the agreement?' }).click();
  await expect(page.locator('mark')).toHaveText(/two months of written notice/);
  await page.getByLabel('Ask about the rental agreement').fill('What is the wifi password?');
  await page.getByRole('button', { name: 'Find', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Nothing in this document matches');
  await expect(page.locator('mark')).toHaveCount(0);
});

test('the menu opens on a phone and the page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('link', { name: 'Questions' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
