import {
  beaconInFrame,
  gateZ,
  multiplier,
  nextRushGate,
  runPace,
  type RushRun,
} from '../game/engine';
import { icon } from './icons';
import { elementLookup } from './dom';

interface GameViewState {
  run: RushRun;
  best: number;
  newBest: boolean;
  paused: boolean;
  reason: string;
  source: 'keyboard' | 'phone';
  connectedPhone: boolean;
  controlsReady: boolean;
  startBlocked: boolean;
}

export function bindGameView(root: HTMLElement): (state: GameViewState) => void {
  const getElement = elementLookup(root);
  const cache = new Map<string, string>();
  const setText = (id: string, value: string) => {
    if (cache.get(id) === value) return;
    cache.set(id, value);
    getElement(id).textContent = value;
  };
  const setHtml = (id: string, value: string) => {
    if (cache.get(id) === value) return;
    cache.set(id, value);
    getElement(id).innerHTML = value;
  };
  return ({
    run,
    best,
    newBest,
    paused,
    reason,
    source,
    connectedPhone,
    controlsReady,
    startBlocked,
  }: GameViewState) => {
    const over = run.phase === 'over';
    const ready = run.phase === 'ready';
    const gate = nextRushGate(run);
    const move = gate?.maneuver;
    const phase = over ? 'over' : paused && !ready ? 'paused' : run.phase;
    const stageEl = getElement('game-stage');
    if (stageEl.dataset.phase !== phase) stageEl.dataset.phase = phase;
    setText('game-score', run.score.toLocaleString());
    setText('game-best', Math.max(best, run.score).toLocaleString());
    setHtml('game-combo', `${run.combo} <small>×${multiplier(run)}</small>`);
    const shieldsText = Array.from({ length: 3 }, (_, i) => (i < run.shields ? '●' : '○')).join(
      ' ',
    );
    if (cache.get('game-shields') !== shieldsText) {
      cache.set('game-shields', shieldsText);
      const shieldsEl = getElement('game-shields');
      shieldsEl.textContent = shieldsText;
      shieldsEl.setAttribute('aria-label', `${run.shields} shields remaining`);
    }
    setText('game-level', String(run.level).padStart(2, '0'));
    setText('game-altitude', Math.max(0, run.drone.y - 0.065).toFixed(1));
    setText('game-speed', runPace(run).toFixed(1));
    setText(
      'game-heading',
      String(Math.round((run.drone.heading * 180) / Math.PI) % 360).padStart(3, '0'),
    );
    setText('game-distance', Math.floor(run.distance).toLocaleString());
    setText('game-tilt', `${Math.round(run.drone.gimbal)}°`);
    setText('game-instrument-tilt', String(Math.round(run.drone.gimbal)));
    setText(
      'game-position',
      `${Math.abs(run.drone.z) < 0.1 ? 'CENTER' : run.drone.z < 0 ? 'AHEAD' : 'BACK'} ${Math.abs(run.drone.z).toFixed(1)}`,
    );
    const status = over
      ? run.endReason
      : paused
        ? reason
        : run.phase === 'takeoff'
          ? 'Taking off · course starts at hover'
          : 'Run in progress';
    setText('game-status', status);
    setText(
      'connection-status',
      source === 'keyboard'
        ? 'Keyboard · ready'
        : connectedPhone
          ? controlsReady
            ? 'Phone · ready'
            : 'Phone · enable controls'
          : 'Phone · pairing needed',
    );
    getElement('game-beacon').hidden = !beaconInFrame(run);
    if (move && gate) {
      setText(
        'game-gate-number',
        `GATE ${String(gate.id + 1).padStart(2, '0')} / ${run.cleared} CLEARED`,
      );
      setText('game-move', move.label);
      setText('game-move-symbol', move.symbol);
      setText('game-key', source === 'phone' ? move.phone : move.key);
      setText('game-hint', move.hint);
      const amount = move.photo
        ? Number(gate.captured)
        : Math.min(1, gate.evidence / (move.hover ? 1 : 0.25));
      const width = `${(amount * 100).toFixed(1)}%`;
      if (cache.get('game-move-progress') !== width) {
        cache.set('game-move-progress', width);
        getElement('game-move-progress').style.width = width;
      }
      setText(
        'game-requirement',
        gate.captured
          ? 'BEACON CAPTURED · CLEAR THE OPENING'
          : amount >= 1
            ? 'MOVE REGISTERED · CLEAR THE OPENING'
            : 'COMPLETE THE MOVE + CLEAR THE OPENING',
      );
      setText('game-gate-distance', `${Math.max(0, Math.round(run.drone.z - gateZ(run, gate)))} m`);
    }
    getElement('game-overlay').hidden = !paused && !over;
    getElement('game-results').hidden = !over;
    getElement('game-ready-rules').hidden = !ready;
    setText(
      'game-prompt-eyebrow',
      over
        ? newBest
          ? 'NEW PERSONAL BEST'
          : 'FLIGHT COMPLETE'
        : ready
          ? 'Flight Rush'
          : 'Run paused',
    );
    setHtml(
      'game-title',
      over
        ? `${run.score.toLocaleString()}<br><em>points banked.</em>`
        : ready
          ? 'Ready for the rush?'
          : 'Flight on hold.',
    );
    setText(
      'game-prompt-copy',
      over
        ? run.endReason
        : ready
          ? 'An endless course. Your usual drone controls. Make the move and clear the gate to build your score.'
          : reason,
    );
    setText('result-gates', String(run.cleared));
    setText('result-distance', `${Math.floor(run.distance)} m`);
    setText('result-combo', String(run.bestCombo));
    const startButton = getElement<HTMLButtonElement>('game-start');
    setHtml(
      'game-start',
      `${icon(over ? 'reset' : ready ? 'takeoff' : 'play')}<span>${over ? 'Fly again' : ready ? 'Launch run' : 'Resume run'}</span>`,
    );
    startButton.disabled = !over && startBlocked;
    setText(
      'game-start-hint',
      source === 'phone'
        ? connectedPhone && controlsReady
          ? 'Take off or resume from your phone'
          : 'Pair phone → Enable controls → Take off'
        : ready
          ? 'T to launch · Space to pause'
          : over
            ? 'Try again. The next flight is yours.'
            : 'Space to resume',
    );
    const pauseButton = getElement<HTMLButtonElement>('game-pause');
    pauseButton.disabled = ready || over;
    const pauseKey = paused ? 'play' : 'pause';
    if (cache.get('game-pause-btn') !== pauseKey) {
      cache.set('game-pause-btn', pauseKey);
      pauseButton.innerHTML = icon(pauseKey);
      pauseButton.setAttribute('aria-label', paused ? 'Resume run' : 'Pause run');
      pauseButton.setAttribute('aria-pressed', String(paused));
    }
  };
}
