import '../styles/controller.css';
import { controllerMarkup } from '../ui/templates/controller';
import { TouchStick } from '../ui/touch-stick';
import { elementLookup, requiredElement } from '../ui/dom';
import { readPreference, savePreference } from '../ui/storage';
import {
  neutralControls,
  isNeutral,
  HOST_TIMEOUT_MS,
  INPUT_TIMEOUT_MS,
  MAX_QUEUE_BYTES,
  type Controls,
  type Action,
  type ServerMessage,
  type Telemetry,
} from '../../shared/protocol';
import { TrainerSocket } from '../network/socket';
import { bindFullscreen } from '../ui/fullscreen';
import {
  STICK_AXES,
  STICK_MODES,
  parseStickMode,
  stickInput,
  stickReadout,
} from '../flight/stick-modes';

const ACTIVE_INPUT_INTERVAL_MS = 16;
const IDLE_INPUT_INTERVAL_MS = 50;

const controlsEqual = (a: Controls, b: Controls): boolean =>
  a.climb === b.climb &&
  a.yaw === b.yaw &&
  a.forward === b.forward &&
  a.right === b.right &&
  a.gimbal === b.gimbal;

export function mount(app: HTMLElement): void {
  document.body.classList.add('phone-page');
  app.innerHTML = controllerMarkup();
  const getElement = elementLookup(app);
  const textCache = new Map<string, string>();
  const setText = (id: string, value: string) => {
    if (textCache.get(id) === value) return;
    textCache.set(id, value);
    getElement(id).textContent = value;
  };
  const controller = requiredElement(app, '.controller');
  let stickMode = parseStickMode(readPreference('trainer-stick-mode'));
  let fpv = false;
  const fpvAxisLabels = {
    ...STICK_AXES,
    climb: { label: 'Throttle', positive: 'More power', negative: 'Less power' },
    forward: { label: 'Pitch', positive: 'Nose down', negative: 'Nose up' },
  };
  const renderStickMode = () => {
    getElement<HTMLSelectElement>('stick-mode').value = stickMode;
    const labels = fpv ? fpvAxisLabels : STICK_AXES;
    for (const side of ['left', 'right'] as const) {
      const axes = STICK_MODES[stickMode][side];
      const horizontal = labels[axes.horizontal];
      const vertical = labels[axes.vertical];
      const stick = getElement(`${side}-stick`);
      setText(`${side}-axes`, `${vertical.label} · ${horizontal.label}`);
      stick.setAttribute(
        'aria-label',
        `${side === 'left' ? 'Left' : 'Right'} control stick: ${vertical.label.toLowerCase()} up / down, ${horizontal.label.toLowerCase()} left / right`,
      );
      stick.querySelector<HTMLElement>('.axis.up')!.textContent =
        `▲ ${vertical.positive.toUpperCase()}`;
      stick.querySelector<HTMLElement>('.axis.down')!.textContent =
        `▼ ${vertical.negative.toUpperCase()}`;
      stick.querySelector<HTMLElement>('.axis.left')!.textContent =
        axes.horizontal === 'yaw' ? '↶' : '◀';
      stick.querySelector<HTMLElement>('.axis.right')!.textContent =
        axes.horizontal === 'yaw' ? '↷' : '▶';
      setText(`${side}-value`, stickReadout(stickMode, side));
    }
  };
  renderStickMode();
  let pauseForLayout = () => {};
  getElement<HTMLSelectElement>('stick-mode').onchange = (event) => {
    const next = parseStickMode((event.target as HTMLSelectElement).value);
    if (next === stickMode) return;
    pauseForLayout();
    stickMode = next;
    savePreference('trainer-stick-mode', stickMode);
    renderStickMode();
  };
  bindFullscreen(getElement<HTMLButtonElement>('fullscreen'), controller, {
    onError: (message) => setText('phone-message', message),
  });
  let clearForSize = () => {};
  getElement<HTMLSelectElement>('stick-size').onchange = (event) => {
    clearForSize();
    controller.setAttribute('data-stick-size', (event.target as HTMLSelectElement).value);
  };
  const params = new URLSearchParams(location.hash.slice(1));
  const sessionId = params.get('session');
  const token = params.get('token');
  if (!sessionId || !token) {
    setText('phone-connection', 'Pairing needed');
    setText('phone-message', 'Scan the QR code from Pair phone on the laptop.');
    return;
  }
  let ready = false;
  let restoreControls = false;
  let restoring = false;
  let clearing = false;
  let lastResumeAttempt = -Infinity;
  let lastInputSentAt = -Infinity;
  let lastSentControls: Controls = neutralControls();
  let inputDirty = false;
  let generation = -1;
  let seq = 0;
  let welcomed = false;
  let status: Telemetry | undefined;
  let controls: Controls = neutralControls();
  let lastStatus = -Infinity;
  let resumeError: string | undefined;
  let wakeLock: WakeLockSentinel | undefined;
  const pending = new Map<
    string,
    { generation: number; action: Action; at: number; tries: number }
  >();
  const holds = new Map<number, number>();
  const sendInput = (force = false, now = performance.now()) => {
    if (!ready || document.hidden) return;
    const changed = inputDirty || !controlsEqual(controls, lastSentControls);
    const transition = changed && (isNeutral(controls) || isNeutral(lastSentControls));
    const minInterval = changed ? ACTIVE_INPUT_INTERVAL_MS : IDLE_INPUT_INTERVAL_MS;
    if (!force && !transition && now - lastInputSentAt < minInterval) {
      inputDirty = changed;
      return;
    }
    if (
      !force &&
      socket.bufferedAmount > 0 &&
      !(changed && isNeutral(controls) && socket.bufferedAmount < MAX_QUEUE_BYTES / 2) &&
      now - lastInputSentAt < INPUT_TIMEOUT_MS
    ) {
      inputDirty = changed;
      return;
    }
    const snapshot = { ...controls };
    if (!socket.send({ type: 'input', generation, seq: ++seq, controls: snapshot })) {
      restoreControls = restoring = false;
      deactivate('Connection unavailable. Enable controls after reconnecting.');
      return;
    }
    lastSentControls = snapshot;
    lastInputSentAt = now;
    inputDirty = false;
  };
  const left = new TouchStick(
    getElement('left-stick'),
    getElement('left-knob'),
    (x, y) => {
      Object.assign(controls, stickInput(stickMode, 'left', x, y));
      setText('left-value', stickReadout(stickMode, 'left', x, y));
      if (!clearing) {
        inputDirty = true;
        sendInput();
      }
    },
    () => ready,
  );
  const right = new TouchStick(
    getElement('right-stick'),
    getElement('right-knob'),
    (x, y) => {
      Object.assign(controls, stickInput(stickMode, 'right', x, y));
      setText('right-value', stickReadout(stickMode, 'right', x, y));
      if (!clearing) {
        inputDirty = true;
        sendInput();
      }
    },
    () => ready,
  );
  const clear = (emitIfReady = true) => {
    clearing = true;
    holds.clear();
    controls = neutralControls();
    left.clear();
    right.clear();
    clearing = false;
    if (emitIfReady && ready) {
      inputDirty = true;
      sendInput(true);
    }
  };
  const updateButtons = () => {
    getElement<HTMLButtonElement>('enable').disabled = !welcomed || document.hidden;
    setText('enable', ready || restoring ? 'Pause controls' : 'Enable controls');
    const active = ready && status && !status.paused;
    getElement<HTMLButtonElement>('phone-takeoff').disabled = !ready || status?.mode !== 'grounded';
    getElement<HTMLButtonElement>('phone-land').disabled = !active || status?.mode !== 'flying';
    getElement<HTMLButtonElement>('phone-capture').disabled =
      !active || status?.mode === 'collided';
    getElement<HTMLButtonElement>('tilt-up').disabled = getElement<HTMLButtonElement>(
      'tilt-down',
    ).disabled = !ready || fpv;
    const gamePaused = !!status?.paused && status.mode !== 'grounded';
    const collided = status?.mode === 'collided';
    if (!gamePaused || !ready) resumeError = undefined;
    getElement('phone-pause-prompt').hidden = !gamePaused;
    setText('phone-pause-title', collided ? 'Flight stopped' : 'Game paused');
    const hint = collided
      ? 'Reset the flight on the laptop to continue.'
      : !welcomed
        ? 'Reconnect your phone to resume.'
        : ready
          ? (resumeError ?? 'Tap Resume game to continue.')
          : restoring
            ? 'Reconnecting controls with centered sticks. Then tap Resume game.'
            : 'Center both sticks, enable controls, then tap Resume game.';
    setText('phone-resume-hint', hint);
    const resumeButton = getElement<HTMLButtonElement>('phone-resume');
    resumeButton.hidden = !gamePaused || collided;
    let resumePending = false;
    for (const request of pending.values()) {
      if (request.action === 'resume') {
        resumePending = true;
        break;
      }
    }
    resumeButton.disabled = !ready || document.hidden || !gamePaused || collided || resumePending;
    controller.classList.toggle('game-paused', gamePaused);
    controller.classList.toggle('controls-disabled', !ready);
  };
  const deactivate = (message: string) => {
    ready = false;
    clear(false);
    pending.clear();
    setText('phone-message', message);
    setText(
      'phone-connection',
      welcomed ? (restoring ? 'Restoring controls…' : 'Controls paused') : 'Disconnected',
    );
    updateButtons();
  };
  const suspend = (message: string, recoverable = false) => {
    const wasActive = welcomed && (ready || restoring);
    if (!recoverable) restoreControls = false;
    restoring = recoverable && restoreControls;
    clear(wasActive && ready);
    if (wasActive) socket.send({ type: 'suspend', reason: message, recoverable });
    if (wasActive || !welcomed) deactivate(message);
    else updateButtons();
  };
  pauseForLayout = () =>
    suspend('Stick mode changed. Center both sticks and enable controls to resume.');
  clearForSize = () => clear(true);
  const receive = (message: ServerMessage) => {
    if (message.type === 'welcome') {
      welcomed = true;
      generation = message.generation;
      deactivate('Connected. Enable controls to take off.');
    }
    if (message.type === 'connection') {
      if (!message.ready && !message.recoverable) restoreControls = false;
      restoring = !message.ready && !!message.recoverable && restoreControls;
      ready = false;
      clear(false);
      generation = message.generation;
      seq = 0;
      ready = message.ready;
      pending.clear();
      if (ready) {
        lastStatus = performance.now();
        lastInputSentAt = -Infinity;
        lastSentControls = neutralControls();
        sendInput(true);
      }
      setText(
        'phone-connection',
        ready ? 'Controls ready' : restoring ? 'Restoring controls…' : 'Controls paused',
      );
      setText('phone-message', message.reason);
      updateButtons();
    }
    if (message.type === 'status') {
      status = message.status;
      const nextFpv = status.flightMode === 'acro';
      if (fpv !== nextFpv) {
        fpv = nextFpv;
        renderStickMode();
        setText('controller-title', fpv ? 'FPV Acro controls' : 'Phone controller');
        setText('phone-gimbal-label', fpv ? 'FIXED TILT' : 'GIMBAL');
        getElement('gimbal-buttons').hidden = fpv;
      }
      lastStatus = performance.now();
      setText('phone-altitude', `${status.altitude.toFixed(1)} m`);
      setText('phone-speed', `${status.speed.toFixed(1)} m/s`);
      setText('phone-heading', `${((Math.round(status.heading) % 360) + 360) % 360}°`);
      setText('phone-gimbal', `${Math.round(status.gimbal)}°`);
      setText(
        'phone-timing',
        `RTT ${Math.round(socket.rtt)} ms · receipt → frame ${Math.round(status.receiptToFrameMs)} ms`,
      );
      if (ready)
        setText(
          'phone-message',
          status.paused && status.mode === 'grounded'
            ? 'Controls ready. Take off when ready.'
            : status.reason,
        );
      updateButtons();
    }
    if (message.type === 'ack' && message.generation === generation && pending.has(message.id)) {
      const request = pending.get(message.id)!;
      if (request.action === 'resume') resumeError = message.ok ? undefined : message.message;
      pending.delete(message.id);
      if (request.action === 'capture') setText('capture-state', message.message);
      setText('phone-message', message.message);
      updateButtons();
    }
  };
  const socket = new TrainerSocket({ role: 'controller', sessionId, token }, receive, (message) => {
    restoreControls = restoring = false;
    welcomed = false;
    status = undefined;
    lastStatus = -Infinity;
    deactivate(message);
  });
  const requestWake = async () => {
    if ('wakeLock' in navigator && isSecureContext) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        setText('wake-status', 'Screen kept awake');
        wakeLock.addEventListener('release', () =>
          setText('wake-status', 'Keep your screen awake'),
        );
      } catch {
        setText('wake-status', 'Set screen timeout manually');
      }
    } else setText('wake-status', 'Set screen timeout manually');
  };
  getElement('enable').onclick = () => {
    if (ready || restoring) {
      suspend('Phone controls paused. Enable controls to resume.');
      return;
    }
    clear(false);
    if (!isNeutral(controls)) return;
    restoreControls = true;
    lastResumeAttempt = performance.now();
    socket.send({ type: 'resume', generation, controls });
    void requestWake();
  };
  const action = (name: Action) => {
    if (
      !ready ||
      !status ||
      (status.paused && name !== 'resume' && !(name === 'takeoff' && status.mode === 'grounded'))
    )
      return;
    const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    pending.set(id, { generation, action: name, at: performance.now(), tries: 1 });
    socket.send({ type: 'action', generation, id, action: name });
    updateButtons();
  };
  getElement('phone-takeoff').onclick = () => action('takeoff');
  getElement('phone-land').onclick = () => action('land');
  getElement('phone-capture').onclick = () => action('capture');
  getElement('phone-resume').onclick = () => {
    if (!ready || !status?.paused || status.mode === 'collided') return;
    resumeError = undefined;
    clear(true);
    action('resume');
  };
  for (const [id, value] of [
    ['tilt-up', 1],
    ['tilt-down', -1],
  ] as const) {
    const button = getElement(id);
    button.onpointerdown = (event) => {
      if (!ready || fpv) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      holds.set(event.pointerId, value);
      controls.gimbal = value;
      inputDirty = true;
      sendInput(true);
    };
    const release = (event: PointerEvent) => {
      if (!holds.delete(event.pointerId)) return;
      controls.gimbal = ready ? ([...holds.values()].at(-1) ?? 0) : 0;
      inputDirty = true;
      sendInput(true);
    };
    button.onpointerup = release;
    button.onpointercancel = release;
    button.onlostpointercapture = release;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      holds.clear();
      suspend('Phone page hidden. Enable controls to resume.');
      void wakeLock?.release();
    } else updateButtons();
  });
  window.addEventListener('blur', () => {
    // Browser overlays can take focus while the controller stays visible.
    // Release held touches now. visibilitychange handles leaving the page.
    clear();
  });
  const interval = setInterval(() => {
    const now = performance.now();
    if (ready && now - lastStatus > HOST_TIMEOUT_MS)
      suspend('Waiting for the laptop. Controls will reconnect automatically.', true);
    if (
      restoring &&
      welcomed &&
      !document.hidden &&
      now - lastStatus <= HOST_TIMEOUT_MS &&
      now - lastResumeAttempt >= 500
    ) {
      lastResumeAttempt = now;
      socket.send({ type: 'resume', generation, controls: neutralControls() });
    }
    sendInput(false, now);
    for (const [id, request] of pending) {
      if (now - request.at < 500) continue;
      if (request.tries >= 3) {
        pending.delete(id);
        setText('phone-message', 'Action was not confirmed. Check the laptop.');
        updateButtons();
        continue;
      }
      request.at = now;
      request.tries++;
      socket.send({ type: 'action', generation: request.generation, id, action: request.action });
    }
  }, 1000 / 60);
  window.addEventListener(
    'pagehide',
    () => {
      clearInterval(interval);
      holds.clear();
      suspend('Phone page closed.');
      void wakeLock?.release();
      socket.close();
    },
    { once: true },
  );
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
  updateButtons();
}
