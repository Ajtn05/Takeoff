import { test, expect } from '@playwright/test';
import { openFlightDialog } from './helpers';

test('the FPV preset opens the onboard camera and updates the paired controller', async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  await page.goto('/practice');
  await openFlightDialog(page, 'Drone parameters');
  await page.locator('#drone-preset').selectOption('fpv');
  await expect(page.locator('#preset-description')).toContainText('Manual throttle');
  await expect(page.locator('#parameter-gimbalRate')).toBeHidden();
  await page.getByRole('button', { name: 'Apply settings' }).click();
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-aircraft-model', 'fpv');
  await expect(page.locator('#stage')).toHaveAttribute('data-layout', 'camera');
  await expect(page.locator('#camera-tilt')).toHaveText('20°');

  await page.reload();
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-aircraft-model', 'fpv');
  await openFlightDialog(page, 'Pair phone');
  await expect(page.locator('#pair-url')).not.toHaveValue('');
  const url = await page.locator('#pair-url').inputValue();
  await page.locator('#close-pair').click();

  const phone = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true });
  try {
    let holdInputs = false;
    await phone.routeWebSocket('**/ws', (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((raw) => {
        if (holdInputs && JSON.parse(String(raw)).type === 'input') return;
        server.send(raw);
      });
    });
    await phone.goto(url);
    await expect(phone.locator('#stick-mode')).toHaveValue('2');
    await expect(phone.locator('#controller-title')).toHaveText('FPV Acro controls');
    await expect(phone.locator('#left-stick .axis.up')).toContainText('MORE POWER');
    await expect(phone.locator('#right-stick .axis.up')).toContainText('NOSE DOWN');
    await expect(phone.locator('#gimbal-buttons')).toBeHidden();
    await phone.locator('#enable').click();
    await phone.locator('#phone-takeoff').click();
    await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', /taking-off|flying/);
    holdInputs = true;
    await phone.waitForTimeout(900);
    holdInputs = false;
    await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
      timeout: 10_000,
    });
    await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'false');
    await expect(phone.locator('#phone-pause-prompt')).toBeHidden();

    await openFlightDialog(page, 'Drone parameters');
    await page.locator('#drone-preset').selectOption('generic');
    await page.getByRole('button', { name: 'Apply settings' }).click();
    await expect(page.locator('.world-canvas')).toHaveAttribute('data-aircraft-model', 'generic');
    await expect(phone.locator('#controller-title')).toHaveText('Phone controller');
    await expect(phone.locator('#right-stick .axis.up')).toContainText('FORWARD');
    await expect(phone.locator('#gimbal-buttons')).toBeVisible();
  } finally {
    await phone.close();
  }
});
