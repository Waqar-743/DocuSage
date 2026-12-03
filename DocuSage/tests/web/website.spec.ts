import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Wait for every finite CSS animation/transition (reveals, highlights) to finish before auditing. */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => {
          const timing = animation.effect?.getComputedTiming();
          return timing && timing.iterations !== Infinity && timing.endTime !== Infinity;
        })
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
}

async function expectNoAxeViolations(page: Page) {
  await settle(page);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(
    result.violations.map((violation) => ({
      id: violation.id,
      elements: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

async function revealAll(page: Page) {
  await page.locator('footer').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('is-revealed')));
}

test('website has real assets, valid anchors, SEO metadata, no third-party requests and no overflow', async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('./');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ask your files');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://waqar-743.github.io/DocuSage/');

  await page.locator('footer').scrollIntoViewIfNeeded();
  await page.evaluate(async () => {
    for (const image of document.images) image.loading = 'eager';
    await Promise.all([...document.images].map((image) => image.decode()));
  });

  expect(
    await page.evaluate(() =>
      [...document.images].filter((image) => !image.complete || !image.naturalWidth).map((image) => image.src),
    ),
  ).toEqual([]);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const links = await page
    .locator('a[href^="#"]')
    .evaluateAll((elements) => elements.map((element) => (element as HTMLAnchorElement).hash));
  for (const target of new Set(links)) {
    expect(await page.locator(target).count(), `anchor ${target}`).toBe(1);
  }

  // The footer promises that the page loads nothing from other sites (fonts are self-hosted).
  const origin = new URL(page.url()).origin;
  expect(requests.filter((url) => !url.startsWith(origin) && !url.startsWith('data:'))).toEqual([]);

  expect(errors).toEqual([]);
});

test('every footnote cites a source file in the repository, and back', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Sources', exact: true })).toBeVisible();
  const refs = page.locator('sup.ref a');
  const sources = page.locator('#sources ol > li');
  expect(await refs.count()).toBeGreaterThanOrEqual(10);
  await expect(sources).toHaveCount(await refs.count());

  const numbers = await refs.allTextContents();
  expect(numbers).toEqual(numbers.map((_, i) => String(i + 1)));

  for (const href of await sources.locator('a[target="_blank"]').evaluateAll((els) => els.map((el) => (el as HTMLAnchorElement).href))) {
    expect(href).toMatch(/^https:\/\/github\.com\/Waqar-743\/DocuSage\/blob\/main\/DocuSage\//);
  }

  await refs.first().click();
  await expect(page).toHaveURL(/#src-formats$/);
  await expect(page.locator('#src-formats')).toBeInViewport();
});

test('interactive demos, toggles, Spotlight simulator, FAQ, and accessibility pass', async ({ page }, testInfo) => {
  await page.goto('./');

  // Hero desk: switching files streams a new cited answer and reports what would leave the machine.
  const hero = page.getByRole('region', { name: /Ask your files/ });
  await hero.getByRole('button', { name: /hybrid_search\.rs/ }).click();
  await expect(hero.getByText(/Reciprocal Rank Fusion \(k = 60\)/)).toBeVisible();
  await expect(hero.getByText('hybrid_search.rs · lines 42–45')).toBeVisible();
  await expect(hero.getByText('Read in full', { exact: true })).toBeVisible();
  await expect(hero.getByText('Nothing — 0 bytes')).toBeVisible();
  await hero.getByRole('button', { name: 'Cloud AI', exact: true }).click();
  await expect(hero.getByText('Your question + this file’s text (8.4 KB)')).toBeVisible();
  await hero.getByRole('button', { name: /lease_agreement\.pdf/ }).click();
  await expect(hero.getByText('Smart search', { exact: true })).toBeVisible();
  await expect(hero.getByText('Your question + the 8 best-matching passages')).toBeVisible();

  // How it works: tabs respond to clicks and arrow keys.
  const checkStep = page.getByRole('tab', { name: /Get answers you can check/ });
  await checkStep.click();
  await expect(checkStep).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Lisbon opens in March')).toBeVisible();
  await checkStep.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: /Ask in plain words/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: /Ask in plain words/ })).toBeFocused();

  // Smart search slider: small files are read whole, big ones are searched.
  const size = page.getByLabel(/File size/);
  await size.fill('0');
  await expect(page.getByText('Reads the whole file', { exact: true })).toBeVisible();
  await size.fill('6');
  await expect(page.getByText('Searches for the 8 best passages', { exact: true })).toBeVisible();

  // Theme preview and window opacity.
  await page.getByRole('button', { name: 'Navy Blue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Navy Blue', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel(/Window opacity/).fill('35');
  await expect(page.getByText('35%', { exact: true })).toBeVisible();

  // Privacy switch.
  await page.getByRole('button', { name: 'Cloud provider', exact: true }).click();
  await expect(page.getByText('Your question, the recent chat, and the text needed to answer it.')).toBeVisible();
  await page.getByRole('button', { name: 'Offline model', exact: true }).click();
  await expect(page.getByText(/^Nothing\. Not a byte/)).toBeVisible();

  // Screenshot tour: theme switch and tabs.
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Light', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Dark', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('tab', { name: 'Offline models', exact: true }).click();
  await expect(page.getByRole('img', { name: /offline model store/ })).toBeVisible();

  // FAQ disclosure.
  await page.getByText('Which documents can I import?', { exact: true }).click();
  await expect(page.getByText(/Image-only scans need OCR/)).toBeVisible();

  // Spotlight simulator: open, ask, close with Escape.
  await page.getByRole('button', { name: /Try the live demo/ }).click();
  const dialog = page.getByRole('dialog', { name: 'DocuSage Spotlight' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox')).toBeFocused();
  await dialog.getByRole('textbox').fill('Are my files uploaded?');
  await dialog.getByRole('button', { name: 'Send question' }).click();
  await expect(dialog.getByText(/read and indexed on your computer/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Alt+Space summons it, like the desktop app.
  await page.keyboard.press('Alt+Space');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Privacy', exact: true })
      .click();
    await expect(page.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false');
  }

  await revealAll(page);
  await expectNoAxeViolations(page);
});

test('dark theme toggle persists and stays accessible', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'dark');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();

  // Reveal everything so the audit covers the whole page in dark mode, including the cloud state.
  await page.getByRole('button', { name: 'Cloud provider', exact: true }).click();
  await revealAll(page);
  await expectNoAxeViolations(page);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('content is visible immediately and answers are not animated', async ({ page }) => {
    await page.goto('./');
    const hero = page.getByRole('region', { name: /Ask your files/ });
    await hero.getByRole('button', { name: /thesis_notes\.md/ }).click();
    // The full answer is present at once instead of streaming in.
    await expect(hero.locator('.answer-text')).toContainText('back-to-back sessions.', { timeout: 300 });
    expect(await page.evaluate(() => document.documentElement.classList.contains('reveal-ready'))).toBe(false);
    await expect(page.locator('#faq .faq-list')).toHaveCSS('opacity', '1');
  });
});

test('layout remains usable across phone, tablet, and wide desktop widths', async ({ page }, testInfo) => {
  await page.goto('./');
  const widths = testInfo.project.name === 'mobile' ? [320, 390] : [768, 1024, 1440, 1920];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(overflow, `Horizontal overflow at ${width}px`).toBe(false);
    const download = page.getByRole('link', { name: 'Download for Windows', exact: true });
    const box = await download.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  }
});
