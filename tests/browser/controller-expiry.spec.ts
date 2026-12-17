import { expect, test } from '@playwright/test';
import { openFlightDialog } from './helpers';
import {
  neutralControls,
  parseClientMessage,
  CONTROLLER_TIMEOUT_MS,
  HOST_TIMEOUT_MS,
  type ClientMessage,
  type Controls,
  type ServerMessage,
} from '../../shared/protocol';

for (const peer of ['phone', 'laptop']) {
  test(`a stalled ${peer} socket reconnects to the same flight even if the relay never sees it close`, async ({
    page,
    browser,
  }) => {
    const phone = await browser.newPage({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      let stalled = false;
      let connections = 0;
      let stations = 0;
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/session') stations++;
      });
      const target = peer === 'phone' ? phone : page;
      await target.routeWebSocket('**/ws', (socket) => {
        const server = socket.connectToServer();
        if (++connections !== 1) return;
        // Simulate a one-way outage. Telemetry can still reach the phone, and the
        // server-side socket stays open even after the client gives up on it.
        socket.onClose(() => {});
        if (peer === 'phone') {
          socket.onMessage((raw) => {
            if (!stalled) server.send(raw);
          });
        } else {
          server.onMessage((raw) => {
            if (!stalled) socket.send(raw);
          });
        }
      });
      await page.goto('/practice');
      await openFlightDialog(page, 'Pair phone');
      await expect(page.locator('#pair-url')).not.toHaveValue('');
      await phone.goto(await page.locator('#pair-url').inputValue());
      await page.locator('#close-pair').click();
      await phone.locator('#enable').click();
      await phone.locator('#phone-takeoff').click();
      const flight = page.locator('#flight-status');
      await expect(flight).toHaveAttribute('data-mode', 'flying', { timeout: 10_000 });
      stalled = true;
      await expect(flight).toHaveAttribute('data-paused', 'true');
      await expect.poll(() => connections, { timeout: 12_000 }).toBe(2);
      await expect(phone.locator('#phone-connection')).toHaveText('Controls paused');
      await expect(page.locator('#connection-status')).toHaveText('Phone paired');
      expect(stations).toBe(1);
      await phone.locator('#enable').click();
      await expect(phone.locator('#phone-resume')).toBeEnabled();
      await expect(flight).toHaveAttribute('data-paused', 'true');
      await phone.locator('#phone-resume').click();
      await expect(flight).toHaveAttribute('data-paused', 'false');
    } finally {
      await phone.close();
    }
  });
}

for (const mode of ['practice', 'game']) {
  test(`${mode} tolerates brief input gaps, restores neutral controls, and lets the user cancel recovery`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/${mode}`);
    if (mode === 'practice') await openFlightDialog(page, 'Pair phone');
    else await page.locator('#pair').click();
    await expect(page.locator('#pair-url')).not.toHaveValue('');
    const url = await page.locator('#pair-url').inputValue();
    await page.locator('#close-pair').click();
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      const phone = await context.newPage();
      phone.on('pageerror', (error) => errors.push(error.message));
      let dropInputs = false;
      let dropStatus = false;
      let lastInput: Controls | undefined;
      const resumes: Extract<ClientMessage, { type: 'resume' }>[] = [];
      await phone.routeWebSocket('**/ws', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => {
          const message = parseClientMessage(String(raw));
          if (message?.type === 'resume') resumes.push(message);
          if (message?.type === 'input') {
            if (dropInputs) return;
            lastInput = message.controls;
          }
          server.send(raw);
        });
        server.onMessage((raw) => {
          const message = JSON.parse(String(raw)) as ServerMessage;
          if (message.type === 'status' && dropStatus) return;
          socket.send(raw);
        });
      });
      await phone.goto(url);
      await expect(phone.locator('#enable')).toBeEnabled();
      await phone.locator('#enable').click();
      await expect(phone.locator('#phone-takeoff')).toBeEnabled();
      await phone.locator('#phone-takeoff').click();
      const flight = page.locator(mode === 'game' ? '#game-stage' : '#flight-status');
      const attribute = mode === 'game' ? 'data-phase' : 'data-paused';
      const flying = mode === 'game' ? 'running' : 'false';
      const paused = mode === 'game' ? 'paused' : 'true';
      await expect(flight).toHaveAttribute(attribute, flying, { timeout: 12_000 });
      if (mode === 'practice')
        await expect(flight).toHaveAttribute('data-mode', 'flying', { timeout: 10_000 });

      const initialResumes = resumes.length;
      // Repeated slow laptop frames (e.g. GPU readbacks) must not disable a live controller.
      for (let hitch = 0; hitch < 2; hitch++) {
        await page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => {
                const until = performance.now() + 400;
                while (performance.now() < until) {}
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
              });
            }),
        );
      }
      await expect(phone.locator('#phone-connection')).toHaveText('Controls ready');
      await expect(flight).toHaveAttribute(attribute, flying);

      dropInputs = true;
      await phone.waitForTimeout(900);
      await expect(flight).toHaveAttribute(attribute, flying);
      await expect(phone.locator('#phone-connection')).toHaveText('Controls ready');
      expect(resumes.length).toBe(initialResumes);
      if (mode === 'practice') {
        await phone.locator('#phone-capture').click();
        await expect(phone.locator('#capture-state')).toContainText('Photo 1 saved');
      }
      dropInputs = false;
      await expect.poll(() => lastInput).toEqual(neutralControls());

      // Hold a stick across repeated focus changes and then a longer interruption.
      const cdp = await context.newCDPSession(phone);
      const stick = (await phone.locator('#left-stick').boundingBox())!;
      for (let id = 1; id <= 2; id++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ id, x: stick.x + stick.width * 0.86, y: stick.y + stick.height / 2 }],
        });
        await expect.poll(() => lastInput?.yaw ?? 0).toBeGreaterThan(0.99);
        // A mobile browser overlay can take focus without hiding the controller.
        await phone.evaluate(() => window.dispatchEvent(new Event('blur')));
        await expect.poll(() => lastInput).toEqual(neutralControls());
        await expect(phone.locator('#phone-connection')).toHaveText('Controls ready');
        await expect(flight).toHaveAttribute(attribute, flying);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ id: 3, x: stick.x + stick.width * 0.86, y: stick.y + stick.height / 2 }],
      });
      await expect.poll(() => lastInput?.yaw ?? 0).toBeGreaterThan(0.99);
      dropInputs = true;
      await expect(flight).toHaveAttribute(attribute, paused, {
        timeout: CONTROLLER_TIMEOUT_MS + 5000,
      });
      dropInputs = false;
      await expect(phone.locator('#phone-connection')).toHaveText('Controls ready');
      await expect.poll(() => resumes.length).toBeGreaterThan(initialResumes);
      for (const resume of resumes) expect(resume.controls).toEqual(neutralControls());
      await expect.poll(() => lastInput).toEqual(neutralControls());
      await expect(phone.locator('#left-value')).toHaveText('YAW 0% · THROTTLE 0%');
      await expect(flight).toHaveAttribute(attribute, paused);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(phone.locator('#phone-resume')).toBeEnabled();
      await phone.locator('#phone-resume').click();
      await expect(flight).toHaveAttribute(attribute, flying);

      // Lose laptop telemetry while the socket stays open; cancel the automatic retry.
      await phone.setViewportSize({ width: 568, height: 320 });
      const recoveredResumes = resumes.length;
      dropStatus = true;
      await expect(phone.locator('#phone-connection')).toHaveText('Restoring controls…', {
        timeout: HOST_TIMEOUT_MS + 5000,
      });
      await expect(phone.locator('#enable')).toHaveText('Pause controls');
      expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        568,
      );
      expect(await phone.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
        320,
      );
      await phone.screenshot({ path: `test-results/controller-recovering-${mode}.png` });
      await phone.locator('#enable').click();
      dropStatus = false;
      await expect(phone.locator('#enable')).toHaveText('Enable controls');
      await expect(phone.locator('#phone-connection')).toHaveText('Controls paused');
      await phone.waitForTimeout(700);
      expect(resumes.length).toBe(recoveredResumes);
      await expect(flight).toHaveAttribute(attribute, paused);
      await expect(phone.locator('#phone-resume')).toBeDisabled();

      // Re-enable, resume, then verify hiding the controller page still pauses controls.
      await phone.locator('#enable').click();
      await expect(phone.locator('#phone-resume')).toBeEnabled();
      await phone.locator('#phone-resume').click();
      await expect(flight).toHaveAttribute(attribute, flying);
      await phone.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(flight).toHaveAttribute(attribute, paused);
      await expect(phone.locator('#phone-connection')).toHaveText('Controls paused');
      await expect(phone.locator('#enable')).toHaveText('Enable controls');
      await expect(phone.locator('#enable')).toBeDisabled();
      await phone.evaluate(() => {
        delete (document as { hidden?: boolean }).hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(phone.locator('#enable')).toBeEnabled();
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
