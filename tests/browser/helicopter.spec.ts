import { test, expect } from '@playwright/test';
import { openFlightDialog, selectMap, selectSpeed, setObserver } from './helpers';

test('helicopter preset changes the aircraft, reaches F1 pace, saves custom tuning and restores the trainer', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await selectMap(page, 'silverstone');
  await expect(page.locator('#map-tip')).toHaveAttribute(
    'aria-description',
    /1 km of open approach space/,
  );
  await openFlightDialog(page, 'Drone parameters');
  await page.getByLabel('Drone preset', { exact: true }).selectOption('tracking-helicopter');
  await expect(page.getByLabel('Horizontal speed', { exact: true })).toHaveValue('90');
  await expect(page.getByLabel('Acceleration', { exact: true })).toHaveValue('20');
  await expect(page.locator('#preset-description')).toContainText('324 km/h');
  await expect(page.locator('#preset-source')).toBeHidden();
  await page.getByRole('button', { name: 'Apply settings' }).click();
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-aircraft-type', 'helicopter');
  await expect(page.locator('#flight-speed')).toHaveValue('90');
  await expect(page.locator('#altitude')).toContainText('0.0');
  await openFlightDialog(page, 'Drone parameters');
  await page.getByLabel('Drone preset', { exact: true }).selectOption('generic');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-aircraft-type', 'helicopter');
  await expect(page.locator('#flight-speed')).toHaveValue('90');
  await expect(page.locator('#observer-view')).toHaveAttribute('data-mode', 'follow');
  await page.locator('#takeoff').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10_000,
  });
  await expect(page.locator('#altitude')).toContainText('3.0');
  await page.locator('#pause').click();
  await page.screenshot({
    path: 'test-results/helicopter-silverstone.png',
    fullPage: true,
    style: '#toast { visibility: hidden; }',
  });
  await page.locator('#pause').click();
  await page.locator('#stage').focus();
  await page.keyboard.down('w');
  await expect
    .poll(async () => parseFloat(await page.locator('#altitude').innerText()), { timeout: 8_000 })
    .toBeGreaterThan(50);
  await page.keyboard.up('w');
  await page.keyboard.down('ArrowUp');
  await expect
    .poll(async () => parseFloat(await page.locator('#speed').innerText()), { timeout: 8_000 })
    .toBe(90);
  await selectSpeed(page, '85');
  await expect.poll(async () => parseFloat(await page.locator('#speed').innerText())).toBe(85);
  await page.keyboard.up('ArrowUp');
  await page.locator('#pause').click();
  await setObserver(page, 'overview');
  await page.screenshot({
    path: 'test-results/silverstone-expanded-overview.png',
    fullPage: true,
    style: '#toast { visibility: hidden; }',
  });
  await openFlightDialog(page, 'Drone parameters');
  await page.getByLabel('Horizontal speed', { exact: true }).fill('85');
  await expect(page.locator('#drone-preset')).toHaveValue('custom');
  await expect(page.locator('#drone-preset option[value="custom"]')).toHaveText(
    'Custom helicopter',
  );
  await page.getByRole('button', { name: 'Apply settings' }).click();
  await page.reload();
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-aircraft-type', 'helicopter');
  await expect(page.locator('#flight-speed')).toHaveValue('85');
  await selectMap(page, 'silverstone');
  await openFlightDialog(page, 'Drone parameters');
  await expect(page.locator('#drone-preset')).toHaveValue('custom');
  await expect(page.locator('#drone-preset option[value="custom"]')).toHaveText(
    'Custom helicopter',
  );
  await page.getByRole('button', { name: 'Restore trainer defaults' }).click();
  await page.getByRole('button', { name: 'Apply settings' }).click();
  await expect(page.locator('.world-canvas')).toHaveAttribute('data-aircraft-type', 'quadcopter');
  await expect(page.locator('#flight-speed')).toHaveValue('20');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded');
  await expect(page.locator('#altitude')).toContainText('0.0');
  expect(errors).toEqual([]);
});

test('Black Hawk flies in the orbit view and keeps its airframe through tuning and reload', async ({
  page,
}) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /shader|webgl/i.test(msg.text())) errors.push(msg.text());
  });
  await page.goto('/practice');
  const canvas = page.locator('.world-canvas');
  const apply = page.getByRole('button', { name: 'Apply settings' });
  const preset = page.locator('#drone-preset');
  await expect(canvas).toHaveAttribute('data-aircraft-model', 'generic');
  await setObserver(page, 'closeup');
  const view = page.locator('#observer-view');
  const shot = async (name: string) =>
    page.screenshot({
      path: 'test-results/' + name + '.png',
      style: '#toast {visibility:hidden;}',
    });
  for (const id of [
    'mini-4-pro',
    'air-3',
    'mavic-3-classic',
    'tracking-helicopter',
    'black-hawk',
  ]) {
    await openFlightDialog(page, 'Drone parameters');
    await preset.selectOption(id);
    await apply.click();
    await expect(canvas).toHaveAttribute('data-aircraft-model', id);
    await expect(view).toHaveAttribute('data-mode', 'closeup');
    await shot(id);
  }
  await expect(page.locator('#flight-speed')).toHaveValue('74.5');
  const before = await view.screenshot();
  await view.hover({ position: { x: 240, y: 205 } });
  await page.mouse.down();
  await page.mouse.move(360, 230, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, -120);
  expect((await view.screenshot()).equals(before)).toBe(false);
  await page.locator('#takeoff').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10000,
  });
  await page.locator('#pause').click();
  await shot('black-hawk-airborne');
  await openFlightDialog(page, 'Drone parameters');
  await page.locator('#parameter-speed').fill('65');
  await apply.click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying');
  await page.reload();
  await expect(canvas).toHaveAttribute('data-aircraft-model', 'black-hawk');
  await expect(page.locator('#flight-speed')).toHaveValue('65');
  await openFlightDialog(page, 'Drone parameters');
  await expect(preset).toHaveValue('custom');
  await expect(page.locator('#preset-description')).toContainText('Black Hawk');
  await preset.selectOption('tracking-helicopter');
  await apply.click();
  await expect(canvas).toHaveAttribute('data-aircraft-model', 'tracking-helicopter');
  expect(errors).toEqual([]);
});
