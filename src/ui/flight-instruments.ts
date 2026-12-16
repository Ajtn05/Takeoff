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
  homeDistance: number;
  ceiling: number;
  speedLimit: number;
  source: 'keyboard' | 'phone';
  blocked: boolean;
  framed: boolean;
  fps: number;
}

export function bindFlightInstruments(root: HTMLElement) {
  const getElement = elementLookup(root);
  const setText = (id: string, value: string) => {
    const element = getElement(id);
    if (element.textContent !== value) element.textContent = value;
  };
  const dial = (id: string) => {
    const scale = getElement(id + '-scale');
    const needle = getElement(id + '-needle');
    let lastFraction = -1;
    return (value: number, limit: number) => {
      setText(id, value.toFixed(1));
      const fraction = Math.min(1, Math.max(0, value / limit));
      if (lastFraction === fraction) return;
      lastFraction = fraction;
      scale.style.strokeDashoffset = String(100 - fraction * 100);
      needle.style.transform = `rotate(${fraction * 240 - 120}deg)`;
    };
  };
  const altitude = dial('altitude');
  const speed = dial('speed');
  const statusBadge = getElement('flight-status');
  const gimbal = getElement<HTMLInputElement>('gimbal');
  const pause = getElement<HTMLButtonElement>('pause');
  const takeoff = getElement<HTMLButtonElement>('takeoff');
  const land = getElement<HTMLButtonElement>('land');
  const resume = getElement<HTMLButtonElement>('resume');
  const capture = getElement<HTMLButtonElement>('capture');
  let controlSource: InstrumentReadings['source'] | undefined;
  let fixedCamera: boolean | undefined;
  const updateShortcuts = (source: InstrumentReadings['source']) => {
    if (source === controlSource) return;
    controlSource = source;
    const onPhone = source === 'phone';
    for (const [button, key] of [
      [takeoff, 'T'],
      [land, 'L'],
      [capture, 'C'],
    ] as const) {
      if (onPhone) button.removeAttribute('aria-keyshortcuts');
      else button.setAttribute('aria-keyshortcuts', key);
      const hint = button.querySelector('kbd');
      if (hint) hint.hidden = onPhone;
    }
    capture.dataset.tooltip = onPhone ? 'Capture photo' : 'Capture photo · C';
  };
  const framing = getElement('framing');
  const tape = getElement('compass-tape');
  let lastHeading = NaN;
  const orient = (degrees: number) => {
    if (degrees === lastHeading) return;
    lastHeading = degrees;
    const bearing = ((degrees % 360) + 360) % 360;
    const rounded = Math.round(bearing) % 360;
    tape.style.transform = `translateX(${-bearing * 4}px)`;
    setText('heading', `${String(rounded).padStart(3, '0')}°`);
    const compass = COMPASS_HEADINGS[Math.round(bearing / 45) % 8];
    if (getElement('heading').title !== compass) getElement('heading').title = compass;
  };
  const render = ({
    status,
    verticalSpeed,
    homeDistance,
    ceiling,
    speedLimit,
    source,
    blocked,
    framed,
    fps,
  }: InstrumentReadings) => {
    altitude(status.altitude, ceiling);
    speed(status.speed, speedLimit);
    const tilt = `${Math.round(status.gimbal)}°`;
    setText('gimbal-value', tilt);
    setText('camera-tilt', tilt);
    setText('vertical-speed', `${verticalSpeed >= 0 ? '+' : ''}${verticalSpeed.toFixed(1)}`);
    setText('home-distance', homeDistance.toFixed(0));
    if (gimbal.valueAsNumber !== Math.round(status.gimbal))
      gimbal.valueAsNumber = Math.round(status.gimbal);
    const fpv = status.flightMode === 'acro';
    if (fixedCamera !== fpv || source !== controlSource) {
      fixedCamera = fpv;
      gimbal.disabled = fpv || source === 'phone';
      gimbal.hidden = fpv;
      setText('gimbal-label', fpv ? 'Fixed camera tilt' : 'Camera tilt');
      setText(
        'gimbal-hint',
        fpv
          ? 'The camera tilts and rolls with the aircraft.'
          : source === 'phone'
            ? 'Use your phone to tilt the camera.'
            : 'Use R and F to tilt the camera.',
      );
    }
    updateShortcuts(source);
    const { mode, paused } = status;
    const grounded = mode === 'grounded';
    const collided = mode === 'collided';
    const pauseLabel = paused
      ? grounded
        ? 'Start practice'
        : 'Resume practice'
      : 'Pause practice';
    if (pause.getAttribute('aria-label') !== pauseLabel || !pause.dataset.icon) {
      setIconButton(pause, paused ? 'play' : 'pause', pauseLabel, `${pauseLabel} · Space`);
      pause.setAttribute('aria-pressed', String(!paused));
    }
    pause.disabled = paused && blocked;
    const flightLabel = collided
      ? 'Collision'
      : paused && blocked && source === 'phone'
        ? 'Enable phone controls'
        : paused && !grounded
          ? 'Paused'
          : {
              grounded: 'On ground',
              'taking-off': 'Taking off',
              flying: 'Flying',
              landing: 'Landing',
            }[mode];
    if (statusBadge.dataset.paused !== String(paused)) statusBadge.dataset.paused = String(paused);
    if (statusBadge.dataset.mode !== mode) statusBadge.dataset.mode = mode;
    if (statusBadge.title !== status.reason) statusBadge.title = status.reason;
    setText('flight-state', flightLabel);
    setText('pause-reason', status.reason);
    takeoff.hidden = !grounded;
    takeoff.disabled = !grounded || blocked;
    resume.hidden = !paused || grounded || collided;
    resume.disabled = blocked;
    land.hidden = grounded || paused || collided;
    land.disabled = paused || mode !== 'flying';
    capture.disabled = paused || collided;
    if (framing.classList.contains('framed') !== framed) {
      framing.title = framed ? 'Subject in frame' : 'Subject not framed';
      framing.setAttribute('aria-label', framing.title);
      framing.classList.toggle('framed', framed);
    }
    setText(
      'performance',
      `${fps} FPS · 60 Hz simulation${source === 'phone' ? ` · receipt → frame ${Math.round(status.receiptToFrameMs)} ms` : ''}`,
    );
  };
  return { orient, render };
}
