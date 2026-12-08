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
