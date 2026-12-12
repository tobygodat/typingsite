// The practice controls' "more" menu: all modes and the way into lessons, behind one disclosure.
import { chooseMore, test, expect, openApp, passageText } from './fixtures.js';

const MORE = ['time', 'words', 'quote', 'code', 'standard', 'book', 'compose', 'custom', 'drill', 'learn to type'];

test('mode, lengths and options sit in one borderless line, side by side; "more" names the mode chosen inside it', async ({ page }) => {
  await openApp(page);
  const rail = page.locator('.practice-rail');
  await expect(rail).toHaveCSS('border-top-style', 'none');
  await expect(rail).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  let previous;

  for (const group of ['.mode-options', '#duration-options', '#test-options-label']) {
    await expect(rail.locator(group)).toBeVisible();
    await expect(rail.locator(group)).toHaveCSS('border-top-style', 'none');
    const box = await rail.locator(group).boundingBox();

    if (previous) {
      expect(box.x).toBeGreaterThanOrEqual(previous.x + previous.width);
      expect(box.y).toBe(previous.y);
    }

    previous = box;
  }

  await expect(page.locator('#mode-words')).toBeHidden();
  await expect(page.locator('.mode-more-menu')).toBeHidden();
  await expect(page.locator('#mode-more-label')).toHaveText('time');

  await page.locator('#mode-more-label').click();
  await expect(page.locator('.mode-more-menu button')).toHaveText(MORE);
  await page.locator('#mode-standard').click();
  await expect(page.locator('.mode-more-menu')).toBeHidden();
  await expect(page.locator('#mode-more-label')).toHaveText('standard');
  await expect(page.locator('#mode-standard')).toHaveAttribute('aria-pressed', 'true');

  await chooseMore(page, 'mode-time');
  await expect(page.locator('#mode-more-label')).toHaveText('time');
  await expect(page.locator('#punctuation-switch')).toBeHidden();
  await page.locator('#test-options-label').click();
  await expect(page.locator('#punctuation-switch')).toBeVisible();
  await expect(page.locator('#adaptive-switch')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#test-options-label')).toBeFocused();
  await expect(page.locator('#punctuation-switch')).toBeHidden();
});

test('Escape closes "more" without restarting, and a click elsewhere closes it too', async ({ page }) => {
  await openApp(page);
  const text = await passageText(page);
  await page.locator('#mode-more-label').click();
  await page.locator('#mode-code').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#mode-more')).not.toHaveAttribute('open');
  await expect(page.locator('#mode-more-label')).toBeFocused();
  expect(await passageText(page)).toBe(text);

  await page.locator('#mode-more-label').click();
  await expect(page.locator('.mode-more-menu')).toBeVisible();
  await page.locator('#typing-wrap').click();
  await expect(page.locator('#mode-more')).not.toHaveAttribute('open');
});

test('at 320px the open menu stays on screen and above the lengths', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await openApp(page);
  await page.locator('#mode-more-label').click();
  const menu = await page.locator('.mode-more-menu').boundingBox();
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // Every item is the topmost thing under its own centre, so nothing after the row covers it.
  for (const item of await page.locator('.mode-more-menu button').all()) {
    expect(await item.evaluate((node) => {
      const box = node.getBoundingClientRect();

      return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    })).toBe(true);
  }
});

const PANELS = [['standard', '#standard-options'], ['custom', '#custom-options'], ['drill', '#manual-target']];

for (const width of [1280, 390]) {
  test(`at ${width}px quote filters share the setup bar and expanded panels clear it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openApp(page);
    await chooseMore(page, 'mode-quote');
    await expect(page.locator('.practice-rail #quote-options')).toBeVisible();
    await expect(page.locator('#duration-options')).toBeHidden();
    const setup = await page.locator('.practice-controls').boundingBox();
    const filters = await page.locator('#quote-options').boundingBox();
    expect(filters.y).toBeGreaterThanOrEqual(setup.y);
    expect(filters.y + filters.height).toBeLessThanOrEqual(setup.y + setup.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);

    if (width > 900) {
      const modes = await page.locator('.practice-rail .mode-options').boundingBox();
      await expect(page.locator('#test-options-label')).toBeHidden();
      expect(filters.y + filters.height / 2).toBe(modes.y + modes.height / 2);
      expect(filters.x).toBeGreaterThanOrEqual(modes.x + modes.width);
      expect(filters.x + filters.width).toBeLessThanOrEqual(setup.x + setup.width);
    }

    for (const [mode, panel] of PANELS) {
      await page.locator('#mode-more-label').click();
      await page.locator(`#mode-${mode}`).click();
      await expect(page.locator(panel)).toBeVisible();

      // The standard recipe may sit inside the controls' box (on a phone it takes the lengths' row);
      // it still clears every visible control.
      const overlaps = await page.locator(panel).evaluate((node) => {
        const a = node.getBoundingClientRect();

        return [...document.querySelectorAll('.practice-controls :is(.segmented, .compact-switch)')]
          .flatMap((control) => {
            if (control === node || !control.checkVisibility({ visibilityProperty: true })) return [];
            const b = control.getBoundingClientRect();

            return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom ? [control.id || control.className] : [];
          });
      });

      expect(overlaps, `${mode} options clear the controls`).toEqual([]);
    }
  });
}

test('the footer opens the current word list in Practice settings and follows the selected list', async ({ page }) => {
  await openApp(page);
  const picker = page.locator('.word-list-trigger');
  await expect(picker).toHaveText('English 200');
  await picker.click();
  await expect(page.locator('#settings-practice')).toBeVisible();
  await page.locator('#word-list input[value="1k"]').check();
  await page.locator('#settings-done').click();
  await expect(picker).toHaveText('English 1k');
  await expect(page.locator('#condition-line')).toContainText('1k');
  await chooseMore(page, 'mode-quote');
  await expect(picker).toBeHidden();
});
