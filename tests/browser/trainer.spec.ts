import { test, expect, type Page } from '@playwright/test';
import {
  chooseLayout,
  closePanel,
  openFlightDialog,
  openPanel,
  selectMap,
  selectSpeed,
  setObserver,
} from './helpers';

async function resetFlight(page: Page) {
  await openPanel(page, 'menu');
  await page.locator('#reset').click();
  await expect(page.locator('#flight-menu')).toBeHidden();
}

test('park routes launch, count flown hoops, reset, and remain usable in fullscreen and on mobile', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await openPanel(page, 'location');
  const routes = page.getByRole('combobox', { name: 'Choose a practice route' });
  await expect(routes).toBeVisible();
  await expect(page.locator('#photo-spot option')).toHaveCount(4);
  await expect(page.locator('#course-progress')).toBeHidden();
  await page.locator('#flight-speed').selectOption('5');
  await routes.selectOption('hoop-slalom');
  await closePanel(page);
  await expect(page.locator('#course-name')).toHaveText('Hoop slalom');
  await expect(page.locator('#course-count')).toHaveText('0 / 7');
  await expect(page.locator('#observer-mode')).toHaveValue('follow');
  await page.locator('#takeoff').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10_000,
  });
  await page.keyboard.down('ArrowUp');
  await expect(page.locator('#course-count')).toHaveText('1 / 7', { timeout: 8_000 });
  await page.keyboard.up('ArrowUp');
  await expect(page.locator('#course-next')).toContainText('Next: 02');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying');
  await page.locator('#pause').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await page.mouse.move(0, 0);
  await page.screenshot({
    style: '#toast { visibility: hidden; }',
    path: 'test-results/park-hoop-slalom.png',
    fullPage: true,
  });
  await resetFlight(page);
  await expect(page.locator('#course-count')).toHaveText('0 / 7');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded');
  for (const [id, name, count] of [
    ['window-gaps', 'Window gaps', '0 / 5'],
    ['tight-corridor', 'Tight corridor', '0 / 6'],
  ]) {
    await openPanel(page, 'location');
    await routes.selectOption(id);
    await closePanel(page);
    await expect(page.locator('#course-name')).toHaveText(name);
    await expect(page.locator('#course-count')).toHaveText(count);
    await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
    await page.locator('#takeoff').click();
    await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
      timeout: 10_000,
    });
    await page.locator('#pause').click();
    await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
    await page.mouse.move(0, 0);
    await page.screenshot({
      style: '#toast { visibility: hidden; }',
      path: `test-results/park-${id}.png`,
      fullPage: true,
    });
  }
  await page.locator('#simulator-fullscreen').click();
  await expect(page.locator('#course-progress')).toBeVisible();
  await page.locator('#simulator-fullscreen').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await openPanel(page, 'location');
  await expect(routes).toBeVisible();
  await closePanel(page);
  await expect(page.locator('#course-progress')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({
    style: '#toast { visibility: hidden; }',
    path: 'test-results/park-route-mobile.png',
    fullPage: true,
  });
  await page.locator('#simulator-fullscreen').click();
  const progress = (await page.locator('#course-progress').boundingBox())!,
    compass = (await page.locator('.compass').boundingBox())!;
  expect(progress.y).toBeGreaterThanOrEqual(compass.y + compass.height);
  await page.screenshot({
    style: '#toast { visibility: hidden; }',
    path: 'test-results/park-route-mobile-fullscreen.png',
  });
  await page.locator('#simulator-fullscreen').click();
  await openPanel(page, 'location');
  await routes.selectOption('sculpture');
  await closePanel(page);
  await expect(page.locator('#course-progress')).toBeHidden();
  await setObserver(page, 'overview');
  await page.setViewportSize({ width: 1440, height: 1050 });
  await expect(page.locator('#stage')).toHaveAttribute('data-layout', 'observer');
  await page.mouse.move(0, 0);
  await page.screenshot({
    style: '#toast { visibility: hidden; }',
    path: 'test-results/park-courses-overview.png',
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test('campus trees toggle immediately and the preference survives location changes and reloads', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (/GL_INVALID_OPERATION|Shader Error/.test(message.text())) errors.push(message.text());
  });
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  const trees = page.getByRole('button', { name: 'Campus trees', exact: true });
  await openPanel(page, 'view');
  await expect(trees).toBeHidden();
  await selectMap(page, 'ateneo');
  await openPanel(page, 'location');
  await page.locator('#photo-spot').selectOption('25766555');
  await setObserver(page, 'fixed');
  await page.screenshot({ path: 'test-results/ateneo-trees-optimized.png', fullPage: true });
  await openPanel(page, 'view');
  await expect(trees).toBeVisible();
  await expect(trees).toHaveAttribute('aria-pressed', 'true');
  await trees.click();
  await expect(trees).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('trainer-trees-visible'))).toBe('false');
  await closePanel(page);
  await page.screenshot({ path: 'test-results/ateneo-trees-off.png', fullPage: true });
  await openPanel(page, 'location');
  await page.locator('#photo-spot').selectOption('1363092068');
  await openPanel(page, 'view');
  await expect(trees).toHaveAttribute('aria-pressed', 'false');
  await selectMap(page, 'park');
  await page.screenshot({ path: 'test-results/park-after-campus.png' });
  await openPanel(page, 'view');
  await expect(trees).toBeHidden();
  await selectMap(page, 'ateneo');
  await openPanel(page, 'view');
  await expect(trees).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await selectMap(page, 'ateneo');
  await openPanel(page, 'view');
  await expect(trees).toHaveAttribute('aria-pressed', 'false');
  await trees.click();
  await expect(trees).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#quality').click();
  await expect(page.locator('#quality')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#quality').click();
  await expect(page.locator('#quality')).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('campus spots switch cleanly and preserve photos', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await expect(page.locator('.photo-library')).toBeHidden();
  await selectMap(page, 'ateneo');
  await expect(page.locator('#osm-credit')).toBeVisible();
  await expect(page.locator('#photo-spot')).toBeEnabled();
  await expect(page.locator('#photo-spot option')).toHaveCount(18);
  await expect(page.locator('#gimbal')).toHaveValue(/^[1-9]\d*$/);
  await setObserver(page, 'overview');
  await expect(page.locator('.world-canvas')).toBeVisible();
  await page.screenshot({ path: 'test-results/ateneo-overview.png', fullPage: true });
  await setObserver(page, 'follow');
  await expect(page.locator('#camera-view')).toBeHidden();
  await expect(page.locator('#flight-speed')).toHaveValue('20');
  await selectSpeed(page, '5');
  await page.locator('#takeoff').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10_000,
  });
  // Stay in the open flight corridor below the raised acacia branches.
  await page.keyboard.down('w');
  await page.waitForTimeout(500);
  await page.keyboard.up('w');
  await page.waitForTimeout(800);
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying');
  await page.locator('#capture').click();
  await expect(page.locator('#photos img')).toHaveCount(1);
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'false');
  await expect(page.locator('#camera-view')).not.toHaveClass(/flash/);
  await chooseLayout(page, 'inset');
  await expectCameraFrame(page);
  await page.screenshot({ path: 'test-results/ateneo-architecture.png', fullPage: true });
  await page.locator('#land').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded', {
    timeout: 20_000,
  });
  await expect(page.locator('#altitude')).toContainText('0.0');
  await openPanel(page, 'location');
  await page.locator('#flight-speed').selectOption('20');
  for (const site of [
    '568930822',
    '160456354',
    '24911828',
    '25850724',
    '25766486',
    '25766779',
    '3812734',
    '133805064',
    '11034659',
    '11034660',
    '1363092068',
    '25766701',
    '25766748',
    '25766591',
    '25766621',
    '25766834',
    '25766555',
  ]) {
    await page.locator('#photo-spot').selectOption(site);
    await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded');
    await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
    if (site === '24911828') {
      await expect(page.locator('#gimbal')).toHaveValue(/^[1-9]\d*$/);
      await closePanel(page);
      await page.screenshot({ path: 'test-results/ateneo-gym.png', fullPage: true });
      await openPanel(page, 'location');
    }
    await expect(page.locator('#altitude')).toContainText('0.0');
  }
  await setObserver(page, 'fixed');
  await page.screenshot({ path: 'test-results/ateneo-acacias-and-halls.png', fullPage: true });
  await setObserver(page, 'follow');
  await page.screenshot({ path: 'test-results/ateneo-flight.png', fullPage: true });
  await openPanel(page, 'location');
  await page.locator('#map').selectOption('park');
  await expect(page.locator('#osm-credit')).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Choose a practice route' })).toBeVisible();
  await expect(page.locator('#photo-spot option')).toHaveCount(4);
  await expect(page.locator('#course-progress')).toBeHidden();
  await expect(page.locator('#map-boundary')).toContainText('240 × 240');
  await openPanel(page, 'gallery');
  await expect(page.locator('#photos img')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});

test('keyboard flight, two camera views, clean capture, pause and reset', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await expect(page.locator('.world-canvas')).toBeVisible();
  await chooseLayout(page, 'inset');
  await page.keyboard.press('t');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10_000,
  });
  await page.keyboard.down('w');
  await page.waitForTimeout(500);
  await page.keyboard.up('w');
  await expect(page.locator('#land')).toBeEnabled();
  await expect(page.locator('#takeoff')).toBeHidden();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(650);
  await page.keyboard.up('ArrowRight');
  await expect
    .poll(async () => parseFloat(await page.locator('#speed').innerText()))
    .toBeGreaterThan(0);
  await expect(page.locator('#speed')).toContainText('0.0');
  await page.keyboard.down('f');
  await expect(page.locator('#camera-tilt')).not.toHaveText('-12°');
  await page.keyboard.up('f');
  await page.keyboard.down('a');
  await expect(page.locator('#heading')).toHaveText(/^3\d{2}°$/);
  await page.keyboard.up('a');
  await page.locator('#capture').click();
  await expect(page.locator('#photos img')).toHaveCount(1);
  const image = page.locator('#photos img');
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([1280, 720]);
  await expect(page.locator('#photo-count')).toHaveText('1');
  await expect(page.locator('.photo-library')).toBeHidden();
  await expect(page.locator('#camera-view')).not.toHaveClass(/flash/);
  await page.screenshot({ path: 'test-results/simulator.png', fullPage: true });
  await openPanel(page, 'gallery');
  await expect(image).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('.photo-thumb').click();
  const download = await downloadPromise;
  await download.saveAs('test-results/camera-photo.png');
  await closePanel(page);
  await page.locator('#pause').click();
  await expect(page.locator('#resume')).toBeEnabled();
  await expect(page.locator('#land')).toBeHidden();
  await page.locator('#resume').click();
  await expect(page.locator('#land')).toBeEnabled();
  await page.keyboard.press('Space');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await resetFlight(page);
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded');
  await expect(page.locator('#altitude')).toContainText('0.0');
  expect(errors).toEqual([]);
});

test('phone pairing, simultaneous sticks, release, cancellation and disconnect pause', async ({
  page,
  browser,
}) => {
  await page.goto('/practice');
  await openFlightDialog(page, 'Pair phone');
  await expect(page.locator('#pair-url')).not.toHaveValue('');
  const url = await page.locator('#pair-url').inputValue();
  await page.locator('#close-pair').click();
  const phoneContext = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  const phone = await phoneContext.newPage();
  await phone.goto(url);
  await expect(phone.locator('#enable')).toBeEnabled();
  await expect(phone.locator('#phone-takeoff')).toBeDisabled();
  await phone.locator('#enable').click();
  await expect(page.locator('#connection-status')).toContainText('ready');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await expect(phone.locator('#phone-takeoff')).toBeEnabled();
  await expect(page.locator('#takeoff')).toBeEnabled();
  await openPanel(page, 'instruments');
  await expect(page.locator('#gimbal')).toBeDisabled();
  await expect(page.locator('#takeoff kbd')).toBeHidden();
  await expect(page.locator('#capture')).not.toHaveAttribute('aria-keyshortcuts', 'C');
  await expect(page.locator('#pause')).toHaveAttribute('aria-keyshortcuts', 'Space');
  await closePanel(page);
  await expect(phone.locator('#phone-land')).toBeDisabled();
  await expect(phone.locator('#phone-capture')).toBeDisabled();
  await phone.locator('#phone-takeoff').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10_000,
  });
  await expect(phone.locator('#phone-takeoff')).toBeDisabled();
  const left = await phone.locator('#left-stick').boundingBox(),
    right = await phone.locator('#right-stick').boundingBox();
  if (!left || !right) throw new Error('Stick bounds unavailable');
  const cdp = await phoneContext.newCDPSession(phone);
  const points = [
    { id: 1, x: left.x + left.width / 2, y: left.y + left.height * 0.3 },
    { id: 2, x: right.x + right.width * 0.7, y: right.y + right.height / 2 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
  await expect(phone.locator('#left-value')).not.toHaveText('YAW 0% · THROTTLE 0%');
  await expect(phone.locator('#right-value')).not.toHaveText('ROLL 0% · PITCH 0%');
  await phone.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(phone.locator('#left-value')).toHaveText('YAW 0% · THROTTLE 0%');
  await expect(phone.locator('#right-value')).toHaveText('ROLL 0% · PITCH 0%');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'false');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[1]] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(phone.locator('#right-value')).toHaveText('ROLL 0% · PITCH 0%');
  await phone.screenshot({ path: 'test-results/controller.png', fullPage: true });
  await phoneContext.close();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await expect(page.locator('#pause-reason')).toContainText(/Phone|Controller/i);
});

test('phone takeoff is gated by readiness and works from desktop after landing and reset', async ({
  page,
  browser,
}) => {
  test.setTimeout(45_000);
  await page.goto('/practice');
  await openFlightDialog(page, 'Pair phone');
  await expect(page.locator('#pair-url')).not.toHaveValue('');
  const url = await page.locator('#pair-url').inputValue();
  await page.locator('#close-pair').click();
  const phoneContext = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  const phone = await phoneContext.newPage();
  await phone.goto(url);
  await expect(phone.locator('#enable')).toBeEnabled();
  await expect(page.locator('#takeoff')).toBeDisabled();
  await phone.locator('#enable').click();
  await expect(phone.locator('#phone-takeoff')).toBeEnabled();
  await phone.locator('#enable').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await expect(page.locator('#takeoff')).toBeDisabled();
  await expect(phone.locator('#phone-takeoff')).toBeDisabled();
  await phone.locator('#enable').click();
  await expect(page.locator('#takeoff')).toBeEnabled();
  await page.locator('#takeoff').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10_000,
  });
  await expect(phone.locator('#phone-land')).toBeEnabled();
  await phone.locator('#phone-land').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded', {
    timeout: 10_000,
  });
  await expect(phone.locator('#phone-takeoff')).toBeEnabled();
  await resetFlight(page);
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await expect(page.locator('#takeoff')).toBeDisabled();
  await expect(phone.locator('#phone-takeoff')).toBeDisabled();
  await phone.locator('#enable').click();
  await expect(phone.locator('#phone-takeoff')).toBeEnabled();
  await phone.locator('#phone-takeoff').click();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'false');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', /taking-off|flying/);
  await phoneContext.close();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
});

test('hidden laptop pauses flight and camera-only mode stays usable', async ({ page }) => {
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  await page.locator('#pause').click();
  await chooseLayout(page, 'camera');
  await expect(page.locator('#observer-view')).toBeHidden();
  await expect(page.locator('#camera-view')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#pause')).toHaveAttribute('aria-label', 'Start practice');
  await expect(page.locator('#capture')).toBeDisabled();
  await expect(page.locator('#takeoff')).toBeDisabled();
  await page.keyboard.press('t');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded');
});

async function expectFullWindow(page: Page) {
  const size = page.viewportSize()!;
  const bounds = { x: 0, y: 0, ...size };
  await expect.poll(() => page.locator('#stage').boundingBox()).toEqual(bounds);
  expect(await page.locator('.world-canvas').boundingBox()).toEqual(bounds);
  const documentSize = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
  }));
  expect(documentSize.width).toBeLessThanOrEqual(size.width);
  expect(documentSize.height).toBeLessThanOrEqual(size.height);
}

async function expectCameraFrame(page: Page) {
  const camera = page.locator('#camera-view');
  await expect(camera).toBeVisible();
  const frame = (await camera.boundingBox())!;
  expect(frame.width / frame.height).toBeCloseTo(16 / 9, 2);
}

test('full-window follow view starts with only core instruments and opens one panel at a time', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('#takeoff')).toBeEnabled();
  await expectFullWindow(page);
  const stage = page.locator('#stage');
  const observer = page.locator('#observer-view');
  await expect(stage).toHaveAttribute('data-layout', 'observer');
  await expect(observer).toHaveAttribute('data-mode', 'follow');
  expect(await observer.boundingBox()).toEqual(await stage.boundingBox());
  await expect(page.locator('#camera-view')).toBeHidden();
  await expect(page.locator('#heading')).toHaveText('000°');
  for (const id of ['speed', 'altitude', 'takeoff', 'capture', 'pause', 'simulator-fullscreen']) {
    await expect(page.locator('#' + id)).toBeVisible();
  }
  await expect(page.locator('.hud-panel:visible')).toHaveCount(0);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/workspace-desktop.png' });

  const menu = page.getByRole('button', { name: 'Flight menu', exact: true });
  await menu.hover();
  await expect
    .poll(() => menu.evaluate((button) => getComputedStyle(button, '::after').visibility))
    .toBe('visible');
  await menu.press('Enter');
  await expect(page.locator('#flight-menu')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.locator('#flight-menu :focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await openPanel(page, 'location');
  await expect(page.locator('#flight-menu')).toBeHidden();
  await page.locator('#flight-speed').selectOption('5');
  await observer.click();
  await expect(page.locator('#location-panel')).toBeHidden();
  await openPanel(page, 'location');
  await expect(page.locator('#flight-speed')).toHaveValue('5');
  await page.locator('#location-toggle').click();
  await expect(page.locator('#location-panel')).toBeHidden();
  await expect(stage).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'false');
  await openPanel(page, 'menu');
  await closePanel(page);
  await page.keyboard.press('Space');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');

  await openPanel(page, 'instruments');
  const tilt = page.getByRole('slider', { name: 'Camera gimbal angle' });
  await tilt.press('Home');
  await expect(page.locator('#gimbal-value')).toHaveText('-90°');
  await tilt.press('ArrowRight');
  await expect(page.locator('#gimbal-value')).toHaveText('-89°');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel-collapse')).toBeFocused();
  await expect(tilt).toBeHidden();
  await page.keyboard.press('?');
  await expect(page.getByRole('tabpanel', { name: 'Controls', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#guide-dialog')).toBeHidden();
});

test('camera shortcut and hidden HUD preserve the selected view, aid settings and keyboard flight', async ({
  page,
}) => {
  await page.goto('/practice');
  await chooseLayout(page, 'inset');
  await expectCameraFrame(page);
  await openPanel(page, 'view');
  const grid = page.getByRole('button', { name: 'Thirds grid', exact: true });
  await expect(grid).toHaveAttribute('aria-pressed', 'false');
  await grid.click();
  await expect(page.locator('#thirds')).toBeVisible();
  await grid.press('Space');
  await expect(page.locator('#thirds')).toBeHidden();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await grid.click();
  await page.locator('#aids').click();
  await closePanel(page);

  const stage = page.locator('#stage');
  const hud = page.locator('#flight-hud');
  await page.keyboard.press('v');
  await expect(stage).toHaveAttribute('data-layout', 'camera');
  await expect(page.locator('#observer-view')).toBeHidden();
  await expectCameraFrame(page);
  await page.keyboard.press('h');
  await expect(hud).toBeHidden();
  await expect(page.locator('.camera-crosshair')).toBeHidden();
  await expect(page.locator('#thirds')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(hud).toBeVisible();
  await expect(page.locator('#thirds')).toBeVisible();
  await page.locator('#camera-switch').click();
  await expect(stage).toHaveAttribute('data-layout', 'inset');
  await page.locator('#inset-close').click();
  await expect(stage).toHaveAttribute('data-layout', 'observer');

  await openPanel(page, 'menu');
  await page.locator('#hide-hud').click();
  await expect(hud).toBeHidden();
  await page.locator('#show-hud').click();
  await expect(hud).toBeVisible();
  await expect(page.locator('#flight-menu')).toBeHidden();
  await openPanel(page, 'view');
  await expect(page.locator('#aids')).toHaveAttribute('aria-pressed', 'true');
  await closePanel(page);
  await page.keyboard.press('h');
  await page.keyboard.press('t');
  await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
    timeout: 10_000,
  });
  await expect(hud).toBeHidden();
  await page.keyboard.press('Space');
  await expect(hud).toBeVisible();
  await expect(page.locator('#resume')).toBeEnabled();
  await page.keyboard.press('Space');
  await expect(page.locator('#land')).toBeEnabled();
  await page.keyboard.press('l');
  await expect(page.locator('#takeoff')).toBeEnabled({ timeout: 10_000 });
});

test('legacy defaults upgrade to full-window flight while resized layouts and instruments persist', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    if (!localStorage.getItem('trainer-workspace-v1')) {
      localStorage.setItem(
        'trainer-workspace-v1',
        JSON.stringify({
          layout: 'split',
          split: 62,
          stackedSplit: 50,
          glass: true,
          collapsed: false,
        }),
      );
    }
  });
  await page.goto('/practice');
  await expect(page.locator('#takeoff')).toBeEnabled();
  const stage = page.locator('#stage');
  const observer = page.locator('#observer-view');
  const divider = page.getByRole('separator');
  const instruments = page.getByRole('region', { name: 'Flight parameters' });
  await expect(stage).toHaveAttribute('data-layout', 'observer');
  await expect(divider).toBeHidden();
  await chooseLayout(page, 'split');
  await expect(divider).toHaveAttribute('aria-valuenow', '62');
  await expect(divider).toHaveAttribute('aria-orientation', 'vertical');
  const initialObserver = (await observer.boundingBox())!;
  const stageBox = (await stage.boundingBox())!,
    dividerBox = (await divider.boundingBox())!;
  await page.mouse.move(dividerBox.x + dividerBox.width / 2, dividerBox.y + dividerBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(stageBox.x + stageBox.width * 0.45, dividerBox.y + dividerBox.height / 2);
  await page.mouse.up();
  expect((await observer.boundingBox())!.width).toBeLessThan(initialObserver.width);
  await divider.press('ArrowRight');
  await expect(divider).toHaveAttribute('aria-valuenow', '47');
  await expectCameraFrame(page);
  await openPanel(page, 'instruments');
  const glass = page.locator('#panel-glass');
  await glass.click();
  await expect(instruments).not.toHaveClass(/is-glass/);
  await glass.press('Space');
  await expect(instruments).toHaveClass(/is-glass/);
  await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
  await glass.click();
  await page.reload();
  await expect(stage).toHaveAttribute('data-layout', 'split');
  await expect(divider).toHaveAttribute('aria-valuenow', '47');
  await expect(instruments).not.toHaveClass(/is-glass/);
  await expect(page.locator('#flight-panel-body')).toBeHidden();
  await chooseLayout(page, 'stacked');
  await expect(divider).toHaveAttribute('aria-orientation', 'horizontal');
  await divider.press('ArrowUp');
  await expect(divider).toHaveAttribute('aria-valuenow', '48');
  expect((await page.locator('#camera-column').boundingBox())!.y).toBeGreaterThan(
    (await observer.boundingBox())!.y,
  );
  await expectCameraFrame(page);
  await page.screenshot({ path: 'test-results/workspace-stacked.png' });
  await openPanel(page, 'view');
  await page.locator('#split-reset').click();
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
  await chooseLayout(page, 'split');
  await expect(divider).toHaveAttribute('aria-valuenow', '47');
  await chooseLayout(page, 'classic');
  await expect(divider).toBeHidden();
  expect((await observer.boundingBox())!.width / stageBox.width).toBeCloseTo(0.65);
  await expectCameraFrame(page);
  await expect(observer).toBeVisible();
  await page.screenshot({ path: 'test-results/workspace-classic.png' });

  await setObserver(page, 'fixed');
  await openPanel(page, 'view');
  await page.locator('#grid').click();
  await page.locator('#workspace-reset').click();
  await expect(page.locator('#grid')).toHaveAttribute('aria-pressed', 'false');
  await expect(stage).toHaveAttribute('data-layout', 'observer');
  await expect(instruments).toHaveClass(/is-glass/);
  await expect(observer).toHaveAttribute('data-mode', 'follow');
  await chooseLayout(page, 'split');
  await expect(divider).toHaveAttribute('aria-valuenow', '62');
  await page.reload();
  await expect(stage).toHaveAttribute('data-layout', 'split');
  expect(errors).toEqual([]);
});

test('the simulator fills short and narrow windows with reachable controls and panels', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/practice');
  await expect(page.locator('#takeoff')).toBeEnabled();
  for (const [width, height] of [
    [1920, 720],
    [900, 720],
    [844, 390],
    [568, 320],
    [390, 500],
    [320, 480],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await expectFullWindow(page);
    expect(await page.locator('#observer-view').boundingBox()).toEqual({
      x: 0,
      y: 0,
      width,
      height,
    });
    const controls = [
      'menu-toggle',
      'location-toggle',
      'view-toggle',
      'pause',
      'simulator-fullscreen',
      'panel-collapse',
      'takeoff',
      'camera-switch',
      'capture',
      'gallery-toggle',
    ];
    const inaccessible = await page.evaluate(
      (ids) =>
        ids.filter((id) => {
          const button = document.getElementById(id)!;
          const b = button.getBoundingClientRect();
          const center = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
          const overlaps = ids.some((other) => {
            if (other === id) return false;
            const r = document.getElementById(other)!.getBoundingClientRect();
            return r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom;
          });
          return (
            overlaps ||
            b.x < 0 ||
            b.y < 0 ||
            b.right > innerWidth ||
            b.bottom > innerHeight ||
            !button.contains(center)
          );
        }),
      controls,
    );
    expect(inaccessible, `Clipped or obscured controls at ${width} × ${height}`).toEqual([]);
    if (width === 390) await page.screenshot({ path: 'test-results/workspace-mobile.png' });
    if (width > 320 && height > 320) continue;
    for (const id of ['menu', 'location', 'view', 'gallery', 'instruments'] as const) {
      await openPanel(page, id);
      const panel = page.locator('.hud-panel:visible');
      await expect(panel).toBeInViewport({ ratio: 1 });
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await closePanel(page);
    }
  }
  for (const layout of ['split', 'stacked', 'classic', 'inset', 'camera', 'observer'] as const) {
    await chooseLayout(page, layout);
    await expectFullWindow(page);
    await expect(page.locator('#flight-panel')).toBeVisible();
    if (layout !== 'camera') await expect(page.locator('#observer-view')).toBeVisible();
    if (layout !== 'observer') await expectCameraFrame(page);
    if (layout === 'split' || layout === 'stacked') {
      await expect(page.getByRole('separator')).toHaveAttribute('aria-orientation', 'horizontal');
    }
  }
  await page.setViewportSize({ width: 320, height: 480 });
  await openPanel(page, 'location');
  await page.locator('#photo-spot').selectOption('hoop-slalom');
  await closePanel(page);
  await chooseLayout(page, 'inset');
  const progress = (await page.locator('#course-progress').boundingBox())!;
  const inset = (await page.locator('#camera-view').boundingBox())!;
  expect(progress.x + progress.width).toBeLessThan(inset.x);
});

test('native fullscreen keeps the active layout, controls, and gallery available', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/practice');
  const fullscreen = page.locator('#simulator-fullscreen');
  const stage = page.locator('#stage');
  for (const layout of ['observer', 'camera', 'split', 'classic', 'stacked', 'inset'] as const) {
    await chooseLayout(page, layout);
    await fullscreen.click();
    await expect(fullscreen).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.simulator:fullscreen')).toBeVisible();
    await expect(stage).toHaveAttribute('data-layout', layout);
    await expectFullWindow(page);
    if (layout !== 'camera') await expect(page.locator('#observer-view')).toBeVisible();
    if (layout !== 'observer') await expectCameraFrame(page);
    if (layout === 'inset') {
      await page.locator('#takeoff').click();
      await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
        timeout: 10_000,
      });
      await expect(page.locator('#altitude')).toHaveText('3.0');
      await page.keyboard.press('c');
      await expect(page.locator('#photo-count')).toHaveText('1');
      await openPanel(page, 'gallery');
      await expect(page.locator('.photo-thumb')).toBeVisible();
      await closePanel(page);
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: 'test-results/workspace-fullscreen.png',
        style: '#toast { visibility: hidden; }',
      });
    }
    await fullscreen.click();
    await expect(fullscreen).toHaveAttribute('aria-pressed', 'false');
    await expect(stage).toHaveAttribute('data-layout', layout);
    await expectFullWindow(page);
  }
});

test('without browser fullscreen, flight still fills the window and explains the limitation', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false });
    Object.defineProperty(document, 'webkitFullscreenEnabled', {
      configurable: true,
      value: false,
    });
  });
  await page.goto('/practice');
  await expectFullWindow(page);
  const fullscreen = page.locator('#simulator-fullscreen');
  await fullscreen.click();
  await expect(page.locator('#toast')).toHaveClass(/visible/);
  await expect(page.locator('#toast')).toContainText(/fullscreen is unavailable/i);
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#takeoff')).toBeEnabled();
  await expectFullWindow(page);
});

test('collision reset prompt stays visible and resets the flight in desktop and fullscreen', async ({
  page,
}) => {
  await page.goto('/practice');
  await expect(page.locator('#connection-status')).toContainText('Keyboard');
  for (const fullscreen of [false, true]) {
    if (fullscreen) await page.locator('#simulator-fullscreen').click();
    await page.locator('#takeoff').click();
    await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'flying', {
      timeout: 10_000,
    });
    if (fullscreen) await page.keyboard.press('h');
    await page.keyboard.down('s');
    await expect(page.locator('#collision-prompt')).toBeVisible({ timeout: 8_000 });
    await page.keyboard.up('s');
    await expect(page.locator('#flight-status')).toHaveAttribute('data-paused', 'true');
    await expect(page.locator('#collision-details')).toContainText(/ground/i);
    await expect(page.locator('#flight-hud')).toBeVisible();
    await expect(page.locator('#collision-reset')).toBeFocused();
    await expect(page.locator('#takeoff')).toBeDisabled();
    await page.mouse.move(0, 0);
    await page.screenshot({
      style: '#toast { visibility: hidden; }',
      path: `test-results/collision-${fullscreen ? 'fullscreen' : 'desktop'}.png`,
    });
    await page.locator('#collision-reset').press('Space');
    await expect(page.locator('#collision-prompt')).toBeHidden();
    await expect(page.locator('#flight-status')).toHaveAttribute('data-mode', 'grounded');
    await expect(page.locator('#altitude')).toContainText('0.0');
    await expect(page.locator('#takeoff')).toBeEnabled();
  }
});
