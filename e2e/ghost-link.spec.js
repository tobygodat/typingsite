import { test, expect, openApp, openView, signInWithEmail, chooseWords, completePassage, typeInto, passageText } from './fixtures.js';

async function finishIn(page, ms) {
  const text = await passageText(page);
  await typeInto(page, text[0]);
  await page.clock.fastForward(ms);
  await typeInto(page, text.slice(1));
  await expect(page.locator('#run-card')).toBeVisible();

  return text;
}

test('race the matching best, see the gap and retry without setting a best on repeated text @compat', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await openApp(page);
  await chooseWords(page);
  // Browser input dispatch time must not change the 4.2 s versus 2 s margin.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const first = await finishIn(page, 4200);
  const best = await page.locator('#result-wpm').textContent();
  await expect(page.locator('.result-best')).toHaveText('Personal best');
  await page.locator('#run-again').click();
  expect(await finishIn(page, 13000)).not.toEqual(first);
  await expect(page.locator('.result-best')).toHaveCount(0);
  await expect(page.locator('#race-best')).toContainText(best);
  await page.locator('#race-best').click();
  await expect(page.locator('#typing-input')).toBeFocused();
  await expect(page.locator('.ghost-target')).toContainText(best);
  expect(await passageText(page)).toEqual(first);
  await typeInto(page, first.slice(0, 4));
  // Let the ghost paint its first recorded character before comparing carets.
  await page.clock.runFor(32);
  await expect(page.locator('#ghost-gap')).toHaveText('3 chars ahead');
  await page.clock.fastForward(2000 - 32);
  await typeInto(page, first.slice(4));
  await expect(page.locator('#ghost-result-heading')).toHaveText('You finished first.');
  await expect(page.locator('.ghost-finish .num')).toHaveText(/By 2\.\d+ s/);
  await expect(page.locator('#ghost-result-action')).toBeFocused();
  await expect(page.locator('.result-best')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#typing-input')).toBeFocused();
  expect(await passageText(page)).toEqual(first);
  await finishIn(page, 6200);
  await page.keyboard.press('Escape');
  await expect(page.locator('#typing-input')).toBeFocused();
  expect(await passageText(page)).toEqual(first);
  await finishIn(page, 4900);
  await page.locator('#run-again').click();
  await expect(page.locator('body')).toHaveAttribute('data-session', 'practice');
  await expect(page.locator('#best')).toContainText(best);
  expect(await passageText(page)).not.toEqual(first);
});

test('two guests exchange a playable link and a rematch with clipboard fallback @compat', async ({ page, browser, supabase }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText(link) { window.copied = link; } } });
  });
  await openApp(page);
  await chooseWords(page);
  const text = await completePassage(page, { delay: 22 });
  await page.getByRole('button', { name: 'Challenge a friend' }).click();
  await expect(page.locator('.challenge-link:visible')).toHaveText('Link copied');
  const url = await page.evaluate(() => window.copied);
  expect(url).toContain('/#duel=');
  const friend = await browser.newPage({ viewport: { width: 360, height: 720 } });

  try {
    await supabase.attach(friend);
    await friend.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); });
    await openApp(friend, url);
    await expect(friend.locator('#session-title')).toHaveText('Race a friend');
    expect(await passageText(friend)).toEqual(text);
    await expect(friend.locator('#text-display .ghost-caret[data-replay]')).toHaveCSS('opacity', '1');
    await completePassage(friend, { delay: 34 });
    await expect(friend.locator('#ghost-result-status')).toHaveText('Only you can see this result.');
    await expect(friend.locator('#ghost-result-rows')).toContainText('Your friend');
    await expect(friend.locator('#ghost-offer')).toBeHidden();
    await friend.getByRole('button', { name: 'Copy rematch link' }).click();
    const field = friend.getByLabel('Challenge link', { exact: true });
    await expect(field).toBeFocused();
    const reply = await field.inputValue();
    expect(reply).not.toEqual(url);
    expect(await friend.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.goto(reply);
    await expect(page.locator('#session-title')).toHaveText('Race a friend');
    expect(await passageText(page)).toEqual(text);
    await completePassage(page, { delay: 12 });
    await expect(page.locator('#ghost-result-heading')).toHaveText('You finished first.');
    await expect(page.locator('#ghost-result-action')).toBeFocused();
    expect(supabase.requests.filter((request) => request.includes('ghost_challenge'))).toEqual([]);
  } finally {
    await friend.close();
  }
});

test('a guest can share the finished passage from Challenge without signing in @compat', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.clock.install();
  await openApp(page);
  await chooseWords(page);
  const passage = await finishIn(page, 7500);
  const speed = await page.locator('#result-wpm').textContent();
  await openView(page, 'Challenge');
  const guest = page.locator('.guest-run');
  await expect(guest).toContainText(`${speed} wpm`);
  await guest.getByRole('button').click();
  const link = guest.getByLabel('Challenge link', { exact: true });
  await expect(link).toBeFocused();
  await expect(page.locator('#account-dialog')).toBeHidden();
  await page.goto(await link.inputValue());
  await expect(page.locator('#session-title')).toHaveText('Race a friend');
  expect(await passageText(page)).toBe(passage);
});

test('broken links leave practice playable and an incoming link never takes over active input', async ({ page }) => {
  await openApp(page, '/#duel=bad');
  await expect(page.locator('body')).toHaveAttribute('data-session', 'practice');
  await chooseWords(page);
  await completePassage(page, { delay: 12 });
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); });
  await page.locator('.challenge-link:visible').click();
  const link = await page.getByLabel('Challenge link', { exact: true }).inputValue();
  await page.locator('#run-again').click();
  const text = await passageText(page);
  await typeInto(page, text.slice(0, 3));
  await page.goto(link);
  await expect.poll(() => new URL(page.url()).hash).toEqual('');
  await expect(page.locator('body')).toHaveAttribute('data-session', 'practice');
  expect(await passageText(page)).toEqual(text);
  await typeInto(page, text.slice(3));
  await expect(page.locator('#result-accuracy')).toHaveText('100');
});

test('the default timed race keeps its clock, correct-character margin and original best', async ({ page }) => {
  await page.clock.install();
  await openApp(page);
  const text = await passageText(page);
  await typeInto(page, text.slice(0, 40));
  await page.clock.fastForward(31000);
  await expect(page.locator('#race-best')).toContainText('16 wpm');
  await page.locator('#race-best').click();
  const ghost = await passageText(page);
  expect(text.startsWith(ghost)).toBe(true);
  await expect(page.locator('#timer')).toHaveText('30');
  await typeInto(page, ghost.slice(0, 44));
  await page.clock.fastForward(31000);
  await expect(page.locator('.ghost-finish .num')).toHaveText('By 4 characters');
  await expect(page.locator('#ghost-result-rows')).toContainText('30.0 s');
  await page.locator('#run-again').click();
  await expect(page.locator('#best')).toContainText('16 wpm');
});

test('a signed-in best can be raced after reload only on the device that holds its recording', async ({ page, browser, supabase }) => {
  const email = 'racer@stilltype.test';
  const member = supabase.addUser(email);
  await openApp(page);
  await signInWithEmail(page, email);
  await chooseWords(page);
  const first = await completePassage(page, { delay: 12 });
  await expect(page.locator('#race-best')).toBeVisible();
  await expect(page.locator('#account')).toHaveAttribute('data-sync', 'synced');
  await expect.poll(() => supabase.profiles.get(member.id)?.data.runs?.length).toBe(1);
  expect(supabase.profiles.get(member.id).data.attempts ?? []).toHaveLength(0);

  await openApp(page);
  await chooseWords(page);
  await completePassage(page, { delay: 45 });
  await page.locator('#race-best').click();
  expect(await passageText(page)).toEqual(first);
  const other = await browser.newPage();

  try {
    await supabase.attach(other);
    await openApp(other, page.url());
    await signInWithEmail(other, email);
    await chooseWords(other);
    await completePassage(other, { delay: 50 });
    await expect(other.locator('#race-best')).toHaveCount(0);
    await expect(other.locator('#run-card .challenge-link')).toBeVisible();
  } finally {
    await other.close();
  }
});
