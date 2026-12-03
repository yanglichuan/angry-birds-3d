import { test, expect } from '@playwright/test';

const URL = 'http://127.0.0.1:5192/';

test('real slingshot drag, launch, mid-air ability, explosion motion, and retry', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__THREE_GAME_DIAGNOSTICS__));

  // Click "Launch Siege" on title screen
  await page.click('#btn-play');
  await page.waitForTimeout(350);

  // Switch to overview so both slingshot and fortress are framed cleanly
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(450);

  // Drag slingshot on the left side of the canvas and release to launch
  const canvasBox = await page.locator('#game-canvas').boundingBox();
  expect(canvasBox).not.toBeNull();
  if (!canvasBox) return;

  const slingX = canvasBox.x + canvasBox.width * 0.27;
  const slingY = canvasBox.y + canvasBox.height * 0.56;

  await page.mouse.move(slingX, slingY);
  await page.mouse.down();
  await page.mouse.move(slingX - 95, slingY + 46, { steps: 10 });
  await page.waitForTimeout(160);
  await page.mouse.up();

  // Trigger mid-air ability (Red Battle Cry)
  await page.waitForTimeout(480);
  await page.keyboard.press('Space');
  await page.waitForTimeout(900);

  // Trigger 5-beat explosion climax via hook and capture 3 unpaused motion frames
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('explosion-climax'));
  await page.screenshot({ path: 'artifacts/pass-1/motion-1-anticipation.png' });
  await page.waitForTimeout(210);
  await page.screenshot({ path: 'artifacts/pass-1/motion-2-climax.png' });
  await page.waitForTimeout(420);
  await page.screenshot({ path: 'artifacts/pass-1/motion-3-aftermath.png' });

  const diagAfterBlast = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagAfterBlast).toBeTruthy();
  expect(diagAfterBlast!.score).toBeGreaterThan(0);

  // Test instant retry with R key
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(250);
  const diagAfterReset = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagAfterReset!.score).toBe(0);
  expect(errors).toEqual([]);
});
