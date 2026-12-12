import type { Telemetry } from '../../shared/protocol';
import { elementLookup } from './dom';
import { setIconButton } from './icons';

const COMPASS_HEADINGS = [
  'North',
  'North east',
  'East',
  'South east',
  'South',
  'South west',
  'West',
  'North west',
];

interface InstrumentReadings {
  status: Telemetry;
  verticalSpeed: number;
  ceiling: number;
  speedLimit: number;
  source: 'keyboard' | 'phone';
  blocked: boolean;
  framed: boolean;
  fps: number;
}

export function bindFlightInstruments(root: HTMLElement): (readings: InstrumentReadings) => void {
  const getElement = elementLookup(root);
  const cache = new Map<string, string>();
  const setHtml = (id: string, value: string) => {
    if (cache.get(id) === value) return;
    cache.set(id, value);
    getElement(id).innerHTML = value;
  };
  const setText = (id: string, value: string) => {
    if (cache.get(id) === value) return;
    cache.set(id, value);
    getElement(id).textContent = value;
  };
  const setWidth = (id: string, value: string) => {
    if (cache.get(id) === value) return;
    cache.set(id, value);
    getElement(id).style.width = value;
  };
  return ({ status, verticalSpeed, ceiling, speedLimit, source, blocked, framed, fps }) => {
    setHtml('altitude', `${status.altitude.toFixed(1)} <small>m</small>`);
    setHtml('speed', `${status.speed.toFixed(1)} <small>m/s</small>`);
    setHtml(
      'heading',
      `${Math.round(status.heading).toString().padStart(3, '0')} <small>°</small>`,
    );
    setHtml('gimbal-value', `${Math.round(status.gimbal)} <small>°</small>`);
    const compass = COMPASS_HEADINGS[Math.round(status.heading / 45) % 8];
    if (cache.get('heading-title') !== compass) {
      cache.set('heading-title', compass);
      getElement('heading').title = compass;
    }
    setWidth('altitude-scale', `${Math.min(100, (status.altitude / ceiling) * 100).toFixed(1)}%`);
    setWidth('speed-scale', `${Math.min(100, (status.speed / speedLimit) * 100).toFixed(1)}%`);
    setText('vertical-speed', `${verticalSpeed >= 0 ? '+' : ''}${verticalSpeed.toFixed(1)}`);
    const gimbalInput = getElement<HTMLInputElement>('gimbal');
    const gimbalStr = String(status.gimbal);
    if (gimbalInput.value !== gimbalStr) gimbalInput.value = gimbalStr;
    gimbalInput.disabled = source === 'phone';
    const pauseButton = getElement<HTMLButtonElement>('pause');
    const pauseKey = status.paused ? 'play' : 'pause';
    if (cache.get('pause-btn') !== pauseKey) {
      cache.set('pause-btn', pauseKey);
      setIconButton(
        pauseButton,
        pauseKey,
        status.paused ? 'Start practice' : 'Pause practice',
        `${status.paused ? 'Start practice' : 'Pause practice'} · Space`,
      );
      pauseButton.setAttribute('aria-pressed', String(!status.paused));
    }
    pauseButton.disabled = status.paused && blocked;
    const flightLabel =
      status.mode === 'collided'
        ? 'Collision'
        : status.paused
          ? 'Paused'
          : {
              grounded: 'Grounded',
              'taking-off': 'Taking off',
              flying: 'Flying',
              landing: 'Landing',
            }[status.mode];
    const statusBadge = getElement('flight-status');
    const pausedStr = String(status.paused);
    if (statusBadge.dataset.paused !== pausedStr) statusBadge.dataset.paused = pausedStr;
    if (statusBadge.dataset.mode !== status.mode) statusBadge.dataset.mode = status.mode;
    const tooltip = `${flightLabel} · ${status.reason}`;
    if (statusBadge.dataset.tooltip !== tooltip) statusBadge.dataset.tooltip = tooltip;
    setText('flight-state', flightLabel);
    setText('pause-reason', status.reason);
    getElement<HTMLButtonElement>('takeoff').disabled = status.mode !== 'grounded' || blocked;
    getElement<HTMLButtonElement>('land').disabled = status.paused || status.mode !== 'flying';
    getElement<HTMLButtonElement>('capture').disabled = status.paused || status.mode === 'collided';
    const framedStr = String(framed);
    if (cache.get('framed') !== framedStr) {
      cache.set('framed', framedStr);
      const framingEl = getElement('framing');
      framingEl.title = framed ? 'Subject in frame' : 'Subject not framed';
      framingEl.setAttribute('aria-label', framingEl.title);
      framingEl.classList.toggle('framed', framed);
    }
    setText(
      'performance',
      `${fps} FPS · 60 Hz simulation${source === 'phone' ? ` · receipt → frame ${Math.round(status.receiptToFrameMs)} ms` : ''}`,
    );
  };
}
