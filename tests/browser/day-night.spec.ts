import { test, expect } from '@playwright/test';
import { closePanel, openPanel, selectMap } from './helpers';

function collectErrors() {
  const errors: string[] = [];
  return {
    errors,
    listen(page: import('@playwright/test').Page) {
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (
          /GL_INVALID_OPERATION|GL_INVALID_VALUE|GL_INVALID_FRAMEBUFFER_OPERATION|Shader Error|WebGL: INVALID/i.test(
            message.text(),
          )
        ) {
          errors.push(message.text());
        }
      });
    },
  };
}

test('defaults to local clock time and lets users edit time of day in map config', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { errors, listen } = collectErrors();
  listen(page);
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  const canvas = page.locator('.world-canvas');
  await expect(canvas).toHaveAttribute('data-time-mode', 'clock');
  await openPanel(page, 'location');
  const clockSync = page.locator('#time-clock-sync');
  await expect(clockSync).toHaveAttribute('aria-pressed', 'true');

  const allowedMinutes = await page.evaluate(() => {
    const now = new Date();
    const minute = now.getHours() * 60 + now.getMinutes();
    return [minute - 1, minute, minute + 1].map((value) => ((value % 1440) + 1440) % 1440);
  });
  const display = await page.locator('#time-display').textContent();
  const shownMinutes = Number(display!.slice(0, 2)) * 60 + Number(display!.slice(3, 5));
  expect(allowedMinutes).toContain(shownMinutes);

  for (const [preset, minutes, time, label, phase] of [
    ['dawn', 360, '06:00', 'Sunrise', 'sunrise'],
    ['noon', 720, '12:00', 'Midday', 'midday'],
    ['sunset', 1080, '18:00', 'Sunset', 'sunset'],
    ['night', 1320, '22:00', 'Night', 'night'],
  ] as const) {
    const button = page.locator(`[data-time-preset="${preset}"]`);
    await button.click();
    await expect(clockSync).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas).toHaveAttribute('data-time-mode', 'custom');
    await expect(canvas).toHaveAttribute('data-time-phase', phase);
    await expect(page.locator('#time-display')).toHaveText(time);
    await expect(page.locator('#time-phase')).toHaveText(label);
    await expect(page.locator('#time-of-day')).toHaveValue(String(minutes));
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }

  await page.locator('#time-of-day').evaluate((element) => {
    const input = element as HTMLInputElement;
    input.value = '900';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#time-display')).toHaveText('15:00');
  await expect(page.locator('#time-phase')).toHaveText('Afternoon');
  await expect(canvas).toHaveAttribute('data-time-phase', 'afternoon');

  await clockSync.click();
  await expect(clockSync).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas).toHaveAttribute('data-time-mode', 'clock');
  expect(errors).toEqual([]);
});

test('custom time-of-day persists across map switches (including Ateneo campus) and reloads without graphics errors, and fits mobile viewport', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const { errors, listen } = collectErrors();
  listen(page);
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await openPanel(page, 'location');
  await page.locator('[data-time-preset="night"]').click();
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-time-mode', 'custom');
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-time-phase', 'night');
  await closePanel(page);

  await selectMap(page, 'ateneo');
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-time-mode', 'custom');
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-time-phase', 'night');

  await page.setViewportSize({ width: 390, height: 844 });
  await openPanel(page, 'location');
  for (const selector of ['#time-clock-sync', '#time-of-day', '.time-presets']) {
    await expect(page.locator(selector)).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(
    await page
      .locator('#location-panel')
      .evaluate((panel) => panel.scrollWidth <= panel.clientWidth),
  ).toBe(true);

  await page.reload();
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-time-mode', 'custom');
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-time-phase', 'night');
  expect(errors).toEqual([]);
});
