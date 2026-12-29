import { test, expect } from '@playwright/test';
import { chooseLayout, closePanel, openPanel, selectMap, setObserver } from './helpers';

test('Silverstone renders the F1 car, tracks airborne laps, freezes, captures and resets across layouts', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (/GL_INVALID|Shader Error|WebGL: INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await selectMap(page, 'silverstone');
  await expect(page.locator('.world-canvas')).toHaveAttribute(
    'aria-label',
    'Silverstone · Formula One rendered from the observer and drone cameras',
  );
  await expect(page.locator('#course-name')).toHaveText('Formula One tracking');
  await expect(page.locator('#course-count')).toContainText(/Lap 1 · \d+ km\/h/);
  await expect(page.locator('#map-tip')).toHaveAttribute('aria-description', /300 m ceiling/);
  await openPanel(page, 'location');
  await expect(page.locator('#silverstone-credit')).toBeVisible();
  await expect(page.locator('#map-credit')).toBeHidden();
  // The local clock can change the lighting even when flight is paused.
  await page.locator('[data-time-preset="noon"]').click();
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-time-phase', 'midday');
  await closePanel(page);
  await chooseLayout(page, 'inset');
  await page.locator('#takeoff').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10_000,
  });
  await page.locator('#capture').click();
  await expect(page.locator('#photos img')).toHaveCount(1);
  await expect(page.locator('#camera-view')).not.toHaveClass(/flash/);
  await page.locator('#pause').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await expect(page.locator('#course-next')).toContainText('In frame');
  const stats = await page.locator('#course-progress').innerText();
  await page.mouse.move(0, 0);
  // Compare whole pixels inside the camera. The translucent outline at fractional
  // coordinates can be rounded differently when the browser composites a tooltip.
  const bounds = (await page.locator('#camera-view').boundingBox())!;
  const x = Math.ceil(bounds.x);
  const y = Math.ceil(bounds.y);
  const clip = {
    x,
    y,
    width: Math.floor(bounds.x + bounds.width) - x,
    height: Math.floor(bounds.y + bounds.height) - y,
  };
  const frozen = await page.screenshot({ clip, path: 'test-results/silverstone-camera.png' });
  // Hover hints must not obscure the inset or change the paused frame.
  const pause = page.locator('#pause');
  await pause.hover();
  await expect
    .poll(() => pause.evaluate((button) => getComputedStyle(button, '::after').visibility))
    .toBe('visible');
  const hovered = await page.screenshot({ clip });
  // Compare the PNGs byte for byte without expanding them into a huge array diff.
  expect(hovered.equals(frozen)).toBe(true);
  expect(await page.locator('#course-progress').innerText()).toBe(stats);
  await setObserver(page, 'overview');
  await page.screenshot({
    path: 'test-results/silverstone-overview.png',
    fullPage: true,
    style: '#toast { visibility: hidden; }',
  });
  await page.locator('#pause').click();
  await expect.poll(() => page.locator('#course-progress').innerText()).not.toBe(stats);
  await openPanel(page, 'menu');
  await page.locator('#reset').click();
  await expect(page.locator('#course-next')).toHaveText(
    'Take off to start · Keep the car in frame',
  );
  await expect(page.locator('#course-count')).toContainText('Lap 1');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded');
  await chooseLayout(page, 'camera');
  await expect(page.locator('#course-progress')).toBeVisible();
  await chooseLayout(page, 'split');
  await page.locator('#simulator-fullscreen').click();
  await expect(page.locator('#stage')).toHaveAttribute('data-layout', 'split');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#course-progress')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: 'test-results/silverstone-mobile.png',
    style: '#toast { visibility: hidden; }',
  });
  await page.locator('#simulator-fullscreen').click();
  await expect(page.locator('#stage')).toHaveAttribute('data-layout', 'split');
  await selectMap(page, 'park');
  await expect(page.locator('#course-progress')).toBeHidden();
  await openPanel(page, 'location');
  await expect(page.locator('#silverstone-credit')).toBeHidden();
  await closePanel(page);
  await selectMap(page, 'silverstone');
  await expect(page.locator('#course-next')).toHaveText(
    'Take off to start · Keep the car in frame',
  );
  await expect(page.locator('#photos img')).toHaveCount(1);
  expect(errors).toEqual([]);
});
