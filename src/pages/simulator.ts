import { bindFlightInstruments } from '../ui/flight-instruments';
import { bindFlightHud } from '../ui/flight-hud';
import '../styles/practice.css';
import { displayStalled, FlightClock, STATUS_INTERVAL_MS } from '../flight/clock';
import {
  neutralControls,
  type Action,
  type ServerMessage,
  type Telemetry,
} from '../../shared/protocol';
import { KeyboardInput, RemoteInput } from '../flight/input';
import { interpolateFpvAttitude } from '../flight/fpv';
import {
  initialState,
  stepFlight,
  takeoff,
  land,
  aircraftEnvelope,
  type DroneState,
  type Obstacle,
} from '../flight/simulation';
import { PhonePairing } from '../network/pairing';
import { PRACTICE_PAIRING_COPY } from '../ui/pairing-copy';
import { practiceMarkup } from '../ui/templates/practice';
import { elementLookup, requiredElement } from '../ui/dom';
import { bindToast } from '../ui/toast';
import { PhotoGallery } from '../ui/photo-gallery';
import { readPreference, savePreference } from '../ui/storage';
import { launchSpot } from '../maps/launch';
import { TrainingWorld, type ObserverMode } from '../rendering/world';
import {
  TIME_OF_DAY_STORAGE_KEY,
  clockHours,
  formatTimeOfDay,
  hoursFromMinutes,
  minutesFromHours,
  parseDayNightConfig,
  type DayNightConfig,
} from '../rendering/day-night';
import {
  loadCampusTextures,
  loadCircuitTextures,
  loadParkTextures,
} from '../rendering/campus-textures';
import { bindFullscreen } from '../ui/fullscreen';
import { flightObstacles, PRACTICE_MAP, type TrainingMap } from '../maps/core';
import { bindWorkspace } from '../ui/workspace';
import { setIconButton } from '../ui/icons';
import { advanceCourse, PRACTICE_COURSES } from '../maps/practice';
import { bindAssistance } from '../ui/assistance';
import {
  parseDroneSettings,
  selectedAircraft,
  PROFILE_STORAGE_KEY,
  DRONE_PRESETS,
  type DroneSettings,
} from '../flight/profiles';
import {
  advanceRally,
  initialRallySession,
  rallyCarObstacle,
  recordTracking,
  type RallySession,
} from '../maps/rally';
import '../styles/workspace.css';

// Give taps a fine response near center. Releasing or reversing a key clears
// the ramp immediately, leaving just the quad's own rotational inertia.
function fpvKeyAxis(previous: number, key: number, dt: number): number {
  return key * Math.min(0.75, Math.max(0, previous * key) + (0.75 * dt) / 0.09);
}

export async function mount(app: HTMLElement): Promise<void> {
  app.innerHTML = '<div class="flight-loading" role="status">Loading flight…</div>';
  await loadParkTextures();
  app.innerHTML = practiceMarkup();
  const getElement = elementLookup(app);
  const station = requiredElement(app, '.simulator');
  const instruments = bindFlightInstruments(app);
  const setMapTip = (tip: string) => {
    const hint = `${tip} ${getElement('map-boundary').textContent}`;
    getElement('map-tip').textContent = tip;
    getElement('map-tip').setAttribute('aria-description', hint);
  };
  const workspace = bindWorkspace(station);
  const world = new TrainingWorld(
    getElement('stage'),
    getElement('observer-view'),
    getElement('camera-view'),
  );
  const hud = bindFlightHud(station, {
    switchCamera: workspace.switchCamera,
    showAids: (visible) => {
      world.aids = visible && getElement('aids').getAttribute('aria-pressed') === 'true';
    },
  });
  let activeMap: TrainingMap = PRACTICE_MAP;
  let spot = activeMap.spots[0];
  let loadingMap = false;
  let graphicsLost = false;
  let treesVisible = readPreference('trainer-trees-visible') !== 'false';
  world.setTreesVisible(treesVisible);
  let timeConfig = parseDayNightConfig(readPreference(TIME_OF_DAY_STORAGE_KEY));
  const syncTimeControls = (state = world.getDayNightState()) => {
    const synced = timeConfig.mode === 'clock';
    getElement('time-clock-sync').setAttribute('aria-pressed', String(synced));
    getElement<HTMLInputElement>('time-of-day').value = String(state.minutes);
    getElement('time-display').textContent = formatTimeOfDay(state.hours);
    getElement('time-phase').textContent = state.phaseLabel;
    for (const button of app.querySelectorAll<HTMLButtonElement>('[data-time-preset]')) {
      const minutes = minutesFromHours(Number(button.dataset.hours));
      button.setAttribute('aria-pressed', String(!synced && state.minutes === minutes));
    }
  };
  const applyTimeConfig = (next: DayNightConfig, persist = true) => {
    timeConfig = next;
    const state = world.setTimeOfDay(timeConfig);
    syncTimeControls(state);
    if (persist) savePreference(TIME_OF_DAY_STORAGE_KEY, JSON.stringify(timeConfig));
  };
  applyTimeConfig(timeConfig, false);
  getElement('time-clock-sync').addEventListener('click', () => {
    applyTimeConfig(
      timeConfig.mode === 'clock'
        ? { mode: 'custom', hours: world.getDayNightState().hours }
        : { mode: 'clock', hours: clockHours() },
    );
  });
  getElement<HTMLInputElement>('time-of-day').oninput = (event) => {
    applyTimeConfig({
      mode: 'custom',
      hours: hoursFromMinutes(Number((event.target as HTMLInputElement).value)),
    });
  };
  for (const button of app.querySelectorAll<HTMLButtonElement>('[data-time-preset]')) {
    button.addEventListener('click', () => {
      applyTimeConfig({ mode: 'custom', hours: Number(button.dataset.hours) });
    });
  }
  let obstacles = flightObstacles(activeMap, treesVisible);
  let rallyObstacles: Obstacle[] = [];
  const syncObstacles = (next: Obstacle[]) => {
    obstacles = next;
    rallyObstacles = next.slice();
  };
  syncObstacles(obstacles);
  let droneSettings = parseDroneSettings(readPreference(PROFILE_STORAGE_KEY));
  let model = selectedAircraft(droneSettings).id;
  let savedAircraftUnavailable = false;
  const envelope = () => aircraftEnvelope(model);
  try {
    await world.setAircraft(model);
  } catch {
    droneSettings = parseDroneSettings(null);
    model = selectedAircraft(droneSettings).id;
    savedAircraftUnavailable = true;
  }
  const placeAircraft = (mapChanged = false) => {
    const original = activeMap.spots.find((site) => site.id === spot.id)!;
    const launch = launchSpot(activeMap, original, envelope(), obstacles);
    if (mapChanged || launch.pad.x !== spot.pad.x || launch.pad.z !== spot.pad.z)
      world.setMap(activeMap, launch);
    spot = launch;
  };
  placeAircraft();
  const profile = { ...droneSettings.profile };
  const updateSpeedMenu = () => {
    getElement('aircraft-name').textContent = selectedAircraft(droneSettings).name;
    const select = getElement<HTMLSelectElement>('flight-speed');
    select.replaceChildren();
    const choices =
      droneSettings.aircraftType === 'helicopter'
        ? [5, 10, 20, 50, 85, droneSettings.profile.speed]
        : [5, 10, droneSettings.profile.speed];
    for (const speed of [...new Set(choices)]
      .filter((speed) => speed <= droneSettings.profile.speed)
      .sort((a, b) => a - b)) {
      select.add(new Option(`${speed} m/s`, String(speed)));
    }
    select.value = String(droneSettings.profile.speed);
  };
  const updateCameraSpecs = () => {
    world.setCameraFov(profile.fov);
    const label = `16:9 · ${profile.fov}° vertical field of view · 1280 × 720 PNG captures`;
    const specs = requiredElement(app, '.camera-spec');
    specs.textContent = label;
    specs.title = label;
    specs.setAttribute('aria-label', label);
  };
  updateSpeedMenu();
  updateCameraSpecs();
  const launchState = () => {
    const launch = initialState(spot.pad, spot.heading, activeMap.ground, envelope());
    if (!envelope().fpv && spot.initialGimbal !== undefined) launch.gimbal = spot.initialGimbal;
    return launch;
  };
  let state = launchState();
  const prevState: DroneState = { ...state };
  const renderState: DroneState = { ...state };
  let paused = true;
  let reason = 'Take off to begin.';
  let course = PRACTICE_COURSES.find((route) => route.id === spot.courseId);
  let nextGate = 0;
  let rally: RallySession | undefined;
  let prevRallyDistance = 0;
  const updateCourse = () => {
    const panel = getElement('course-progress');
    panel.hidden = !course && !rally;
    panel.setAttribute('aria-live', rally ? 'off' : 'polite');
    panel.dataset.complete = String(Boolean(course && nextGate === course.gates.length));
    if (rally) {
      const pose = activeMap.circuit!.pose(rally.distance);
      getElement('course-name').textContent =
        activeMap.id === 'silverstone' ? 'Formula One tracking' : 'Rally tracking';
      getElement('course-count').textContent =
        `Lap ${pose.lap} · ${activeMap.id === 'silverstone' ? `${(pose.speed * 3.6).toFixed(0)} km/h` : `${pose.speed.toFixed(0)} m/s`}`;
      const percent = rally.flyingTime
        ? Math.round((rally.framedTime / rally.flyingTime) * 100)
        : 0;
      getElement('course-next').textContent = rally.flyingTime
        ? `In frame ${percent}% · Streak ${rally.streak.toFixed(1)} s · Best ${rally.bestStreak.toFixed(1)} s`
        : 'Take off to start · Keep the car in frame';
      return;
    }
    if (!course) return;
    getElement('course-name').textContent = course.name;
    getElement('course-count').textContent = `${nextGate} / ${course.gates.length}`;
    const gate = course.gates[nextGate];
    getElement('course-next').textContent = gate
      ? `Next: ${String(nextGate + 1).padStart(2, '0')} · ${(gate.center[1] - envelope().restHeight).toFixed(1)} m AGL · ${gate.width.toFixed(1)} m opening`
      : 'Course complete · Reset to fly again';
    world.setCourseProgress(nextGate);
  };
  let source: 'keyboard' | 'phone' = 'keyboard';
  let connectedPhone = false;
  let pairing: PhonePairing | undefined;
  let receiptToFrameMs = 0;
  let renderedSequence = -1;
  const remote = new RemoteInput();
  const fpvKeys = neutralControls();
  const toast = bindToast(getElement('toast'));
  if (savedAircraftUnavailable) toast('Saved aircraft could not load. Using the Takeoff trainer.');
  bindFullscreen(getElement<HTMLButtonElement>('simulator-fullscreen'), station, {
    onError: toast,
    onChange: (active) => {
      setIconButton(
        getElement<HTMLButtonElement>('simulator-fullscreen'),
        active ? 'minimize' : 'fullscreen',
        active ? 'Exit fullscreen' : 'Fullscreen',
      );
    },
  });
  const pause = (message: string, notify = true) => {
    hud.show();
    paused = true;
    reason = message;
    keyboard.clear();
    fpvKeys.forward = fpvKeys.right = 0;
    if (notify && remote.ready) {
      remote.ready = false;
      pairing?.send({ type: 'suspend', reason: message });
    }
  };
  const startBlock = (): string | undefined => {
    if (graphicsLost) return 'Wait for graphics to recover or reload the simulator.';
    if (loadingMap || world.preparingScene) return 'Wait for the location to finish loading.';
    if (document.hidden) return 'Return to the laptop page before starting.';
    if (app.querySelector('dialog[open]'))
      return 'Close the open dialog on the laptop before starting.';
    if (state.mode === 'collided') return 'Reset the flight after a collision.';
    if (source === 'phone' && (!connectedPhone || !remote.available(performance.now())))
      return 'Pair a phone and enable its controls before starting.';
  };
  let previous = performance.now();
  const start = () => {
    const blocked = startBlock();
    if (blocked) return { ok: false, message: blocked };
    keyboard.clear();
    paused = false;
    previous = performance.now();
    reason = 'Practice in progress.';
    return { ok: true, message: reason };
  };
  const gallery = new PhotoGallery(
    getElement('photos'),
    getElement('photo-count'),
    getElement('camera-view'),
  );
  const perform = async (action: Action): Promise<{ ok: boolean; message: string }> => {
    if (action === 'resume') return start();
    if (action === 'takeoff' && state.mode === 'grounded' && paused) {
      const result = start();
      if (!result.ok) return result;
    }
    if (paused || state.mode === 'collided')
      return { ok: false, message: 'Resume practice to use flight or camera controls.' };
    if (action === 'takeoff')
      return {
        ok: takeoff(state),
        message:
          state.mode === 'taking-off'
            ? 'Taking off to 3 m.'
            : 'Takeoff is available on the ground.',
      };
    if (action === 'land')
      return {
        ok: land(state),
        message:
          state.mode === 'landing'
            ? 'Landing at the current position.'
            : 'Finish takeoff before landing.',
      };
    try {
      const captureNumber = gallery.add(await world.capture());
      return {
        ok: true,
        message: `Photo ${captureNumber} saved to the gallery.`,
      };
    } catch {
      return { ok: false, message: 'Photo could not be captured. Try again.' };
    }
  };
  const togglePause = () => {
    if (!paused) {
      pause('Practice paused. Center the sticks before resuming.');
      return;
    }
    const result = start();
    if (!result.ok) toast(result.message);
  };
  const localAction = (action: Action) =>
    void perform(action).then((result) => {
      if (!result.ok || action === 'capture') toast(result.message);
    });
  const keyboard = new KeyboardInput((action) => {
    if (action === 'pause') togglePause();
    else if (source === 'keyboard') localAction(action);
  });
  getElement('pause').onclick = togglePause;
  getElement('resume').onclick = () => localAction('resume');
  getElement('takeoff').onclick = () => localAction('takeoff');
  getElement('land').onclick = () => localAction('land');
  getElement('capture').onclick = () => localAction('capture');
  const resetFlight = (message: string) => {
    const collided = state.mode === 'collided';
    pause(message);
    placeAircraft();
    state = launchState();
    Object.assign(prevState, state);
    world.resetTrail();
    rally = activeMap.circuit ? initialRallySession() : undefined;
    prevRallyDistance = 0;
    world.updateRally(0);
    nextGate = 0;
    updateCourse();
    getElement('collision-prompt').hidden = true;
    if (collided) getElement('stage').focus({ preventScroll: true });
  };
  const reset = () =>
    resetFlight(
      source === 'phone'
        ? 'Flight reset. Enable phone controls to take off.'
        : 'Flight reset. Take off when ready.',
    );
  getElement('reset').onclick = getElement('collision-reset').onclick = reset;
  getElement<HTMLSelectElement>('source').onchange = (event) => {
    pause('Control source changed. Resume when ready.');
    source = (event.target as HTMLSelectElement).value as typeof source;
  };
  const updateObserverReset = () => {
    const resetButton = getElement<HTMLButtonElement>('observer-reset');
    const mode = getElement<HTMLSelectElement>('observer-mode').value as ObserverMode;
    resetButton.hidden = mode !== 'fixed' && mode !== 'follow';
    resetButton.dataset.modified = String(mode === 'follow' && world.isFollowCustom());
    if (mode === 'follow')
      setIconButton(resetButton, 'reset', 'Reset follow view', 'Restore the normal follow view');
    else setIconButton(resetButton, 'reset', 'Reset fixed view', 'Restore the launch viewpoint');
  };
  const setObserverMode = (value: ObserverMode) => {
    world.setObserverMode(value);
    getElement<HTMLSelectElement>('observer-mode').value = value;
    workspace.updateViewName();
    getElement('stage').classList.toggle('map-overview', value === 'overview');
    const hint = getElement('fixed-view-hint');
    hint.hidden = value !== 'fixed' && value !== 'follow';
    hint.textContent =
      value === 'follow'
        ? 'Drag to orbit · Scroll to zoom'
        : 'Drag to orbit · Shift-drag to pan · Scroll to zoom';
    updateObserverReset();
  };
  world.onFollowCustomChange = () => updateObserverReset();
  setObserverMode('follow');
  getElement<HTMLSelectElement>('observer-mode').onchange = (event) => {
    if (station.dataset.layout === 'camera') workspace.switchCamera();
    setObserverMode((event.target as HTMLSelectElement).value as ObserverMode);
  };
  getElement('workspace-reset').addEventListener('click', () => {
    setObserverMode('follow');
    world.resetObserverView();
    world.aids = false;
    getElement('aids').setAttribute('aria-pressed', 'false');
    getElement('grid').setAttribute('aria-pressed', 'false');
    getElement('thirds').hidden = true;
  });
  getElement('observer-reset').onclick = () => world.resetObserverView();
  for (const [id, change] of [
    ['aids', (active: boolean) => (world.aids = active)],
    ['grid', (active: boolean) => (getElement('thirds').hidden = !active)],
    ['quality', (active: boolean) => world.setQuality(active)],
  ] as const) {
    getElement(id).onclick = () => {
      const active = getElement(id).getAttribute('aria-pressed') !== 'true';
      getElement(id).setAttribute('aria-pressed', String(active));
      change(active);
    };
  }
  getElement('trees').setAttribute('aria-pressed', String(treesVisible));
  getElement('trees').onclick = () => {
    treesVisible = !treesVisible;
    world.setTreesVisible(treesVisible);
    syncObstacles(flightObstacles(activeMap, treesVisible));
    if (state.mode === 'grounded' && droneSettings.aircraftType === 'helicopter') {
      const pad = spot.pad;
      placeAircraft();
      if (pad.x !== spot.pad.x || pad.z !== spot.pad.z) {
        state = launchState();
        Object.assign(prevState, state);
      }
    }
    getElement('trees').setAttribute('aria-pressed', String(treesVisible));
    savePreference('trainer-trees-visible', String(treesVisible));
  };
  getElement<HTMLSelectElement>('flight-speed').onchange = (event) => {
    profile.speed = Number((event.target as HTMLSelectElement).value);
  };
  getElement<HTMLInputElement>('gimbal').oninput = (event) => {
    if (source === 'keyboard' && !envelope().fpv) {
      state.gimbal = Number((event.target as HTMLInputElement).value);
      prevState.gimbal = state.gimbal;
    }
  };
  const applyMap = () => {
    course = PRACTICE_COURSES.find((route) => route.id === spot.courseId);
    getElement('stage').dataset.tracking = String(Boolean(activeMap.circuit));
    syncObstacles(flightObstacles(activeMap, treesVisible));
    placeAircraft(true);
    resetFlight('Location changed. Take off when ready.');
    getElement('trees').hidden = activeMap.id !== 'ateneo';
    getElement('map-credit').hidden = activeMap.id !== 'ateneo';
    getElement('osm-credit').hidden = activeMap.id !== 'ateneo';
    getElement('silverstone-credit').hidden = activeMap.id !== 'silverstone';
    const b = activeMap.bounds;
    getElement('map-boundary').textContent =
      `${activeMap.id === 'ateneo' ? 'Loyola Heights, Katipunan & Marikina · ' : ''}${b.maxX - b.minX} × ${b.maxZ - b.minZ} m · ${b.ceiling} m ceiling`;
    setMapTip(spot.tip);
    setObserverMode('follow');
    populateSpots();
  };
  const populateSpots = () => {
    getElement('location-name').textContent = activeMap.name.split(' · ')[0];
    getElement('spot-label').textContent = activeMap.id === 'ateneo' ? 'Launch location' : 'Route';
    const select = getElement<HTMLSelectElement>('photo-spot');
    select.replaceChildren();
    activeMap.spots.forEach((site) => {
      const option = document.createElement('option');
      option.value = site.id;
      option.textContent = site.name;
      select.append(option);
    });
    select.value = spot.id;
    select.setAttribute(
      'aria-label',
      activeMap.id === 'ateneo' ? 'Choose a photo spot' : 'Choose a practice route',
    );
    getElement('spot-control').title =
      activeMap.id === 'ateneo' ? 'Launch location' : 'Practice route';
  };
  populateSpots();
  setMapTip(spot.tip);
  updateCourse();
  getElement<HTMLSelectElement>('map').onchange = async (event) => {
    const select = event.target as HTMLSelectElement;
    const previous = activeMap;
    loadingMap = true;
    getElement('location-name').textContent = 'Loading…';
    select.disabled = true;
    getElement<HTMLSelectElement>('photo-spot').disabled = true;
    pause('Loading practice location…');
    setMapTip('Loading practice location…');
    try {
      const targetId = select.value as TrainingMap['id'];
      if (targetId === 'ateneo') {
        [activeMap] = await Promise.all([
          import('../maps/campus-loader').then(({ loadCampus }) => loadCampus()),
          loadCampusTextures(treesVisible),
          world.preloadMap('ateneo'),
        ]);
      } else if (targetId === 'rally' || targetId === 'silverstone') {
        const [{ RALLY_MAP, SILVERSTONE_MAP }] = await Promise.all([
          import('../maps/circuit-maps'),
          world.preloadMap(targetId),
          targetId === 'silverstone' && loadCircuitTextures(),
        ]);
        activeMap = targetId === 'rally' ? RALLY_MAP : SILVERSTONE_MAP;
      } else {
        activeMap = PRACTICE_MAP;
      }
      spot = activeMap.spots[0];
      applyMap();
    } catch (error) {
      activeMap = previous;
      select.value = previous.id;
      getElement('location-name').textContent = previous.name.split(' · ')[0];
      setMapTip(spot.tip);
      pause('Map could not be loaded. Resume when ready.');
      toast(error instanceof Error ? error.message : 'Map could not be loaded.');
    } finally {
      loadingMap = false;
      select.disabled = false;
      getElement<HTMLSelectElement>('photo-spot').disabled = false;
    }
  };
  getElement<HTMLSelectElement>('photo-spot').onchange = (event) => {
    spot = activeMap.spots.find((site) => site.id === (event.target as HTMLSelectElement).value)!;
    applyMap();
  };
  window.addEventListener('blur', () => {
    if (source === 'keyboard') pause('Laptop lost focus. Resume when ready.');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause('Laptop page hidden. Resume when ready.');
  });
  window.addEventListener('pagehide', () => {
    pause('Simulator page closed.');
    pairing?.close();
    gallery.dispose();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
  window.addEventListener('trainer-context-lost', () => {
    graphicsLost = true;
    pause('Graphics interrupted. Reload if the view stays blank.');
  });
  window.addEventListener('trainer-context-restored', () => {
    graphicsLost = false;
    if (state.mode !== 'collided') {
      reason =
        state.mode === 'grounded'
          ? 'Graphics restored. Take off when ready.'
          : 'Graphics restored. Resume when ready.';
    }
  });
  const showPair = () => pairing?.show();
  bindAssistance(station, {
    settings: () => droneSettings,
    pause,
    pair: showPair,
    apply: async (settings: DroneSettings) => {
      const nextModel = selectedAircraft(settings).id;
      const modelChanged = nextModel !== model;
      await world.setAircraft(nextModel);
      model = nextModel;
      droneSettings = settings;
      Object.assign(profile, settings.profile);
      updateSpeedMenu();
      updateCameraSpecs();
      if (modelChanged) {
        if (envelope().fpv) workspace.showCamera();
        resetFlight('Aircraft changed. Take off when ready.');
      }
      savePreference(PROFILE_STORAGE_KEY, JSON.stringify(settings));
      const name =
        DRONE_PRESETS.find((preset) => preset.id === settings.presetId)?.name ??
        `Custom ${settings.aircraftType === 'fpv' ? 'FPV quad' : settings.aircraftType === 'helicopter' ? 'helicopter' : 'drone'}`;
      toast(
        `${name} settings applied. ${modelChanged ? 'Take off when ready.' : 'Resume when ready.'}`,
      );
    },
  });
  const onMessage = (message: ServerMessage) => {
    if (message.type === 'connection') {
      const newlyPaired = message.connected && !connectedPhone;
      connectedPhone = message.connected;
      remote.reset(message.generation, message.ready);
      if (newlyPaired) {
        source = 'phone';
        getElement<HTMLSelectElement>('source').value = source;
      }
      if (source === 'phone' || newlyPaired) pause(message.reason, false);
      getElement<HTMLButtonElement>('pause').disabled = paused && source === 'phone';
      getElement('connection-status').textContent = message.connected
        ? message.ready
          ? 'Phone controls ready'
          : 'Phone paired'
        : 'Keyboard · ready';
    }
    if (
      message.type === 'input' &&
      remote.accept(message.generation, message.seq, message.controls, performance.now())
    ) {
      if (paused && source === 'phone') getElement<HTMLButtonElement>('pause').disabled = false;
    }
    if (message.type === 'action') {
      if (message.generation !== remote.generation) return;
      if (source !== 'phone' || !remote.available(performance.now())) {
        pairing?.send({
          type: 'ack',
          generation: message.generation,
          id: message.id,
          ok: false,
          message: 'Phone control is paused.',
        });
        return;
      }
      void perform(message.action).then((result) => {
        toast(result.message);
        pairing?.send({ type: 'ack', generation: message.generation, id: message.id, ...result });
      });
    }
  };
  pairing = new PhonePairing(app, {
    copy: PRACTICE_PAIRING_COPY,
    receive: onMessage,
    pause,
    toast,
    unavailable: () => {
      getElement('connection-status').textContent = 'Keyboard · phone pairing unavailable';
    },
  });
  void pairing.connect();
  let lastStatus = 0;
  let frames = 0;
  let fps = 0;
  let fpsAt = previous;
  const altitude = () =>
    Math.max(0, state.y - activeMap.ground(state.x, state.z) - envelope().restHeight);
  const telemetry = (): Telemetry => ({
    ...(envelope().fpv && { flightMode: 'acro' }),
    altitude: altitude(),
    heading: (state.heading * 180) / Math.PI,
    speed: Math.hypot(state.vx, state.vz),
    gimbal: state.gimbal,
    mode: state.mode,
    paused,
    reason: world.preparingScene ? 'Preparing lighting…' : reason,
    captures: gallery.total,
    receiptToFrameMs,
    lastInputSeq: remote.sequence,
  });
  const clock = new FlightClock();
  const stepBefore = { x: 0, y: 0, z: 0 };
  const frame = (now: number) => {
    const elapsed = Math.max(0, now - previous);
    previous = now;
    if (!paused && displayStalled(elapsed, source))
      pause('Display stalled. Resume when ready.', false);
    const currentEnvelope = envelope();
    if (!paused && source === 'phone' && !remote.available(now))
      pause('Waiting for phone input. Resume when the connection returns.', false);
    // Acro keeps its tilt with centered sticks. Hold the aircraft in place
    // during a brief gap so it cannot drift or fall before fresh input arrives.
    const holdFpv = currentEnvelope.fpv === true && source === 'phone' && !remote.fresh(now);
    const simulate = !paused && !holdFpv;
    let trackingSeconds = 0;
    const controls = simulate
      ? source === 'phone'
        ? remote.read(now)
        : keyboard.read()
      : undefined;
    clock.advance(elapsed, !simulate, (seconds) => {
      Object.assign(prevState, state);
      stepBefore.x = state.x;
      stepBefore.y = state.y;
      stepBefore.z = state.z;
      const wasFlying = state.mode === 'flying';
      const circuit = activeMap.circuit;
      if (rally && circuit) {
        prevRallyDistance = rally.distance;
        if (wasFlying) advanceRally(rally, seconds, circuit.pose);
        const { distance } = rally;
        rallyObstacles[obstacles.length] = rallyCarObstacle(
          circuit.pose(distance),
          circuit.car,
          circuit.carName,
        );
        circuit.followers?.forEach((car, i) => {
          rallyObstacles[obstacles.length + 1 + i] = rallyCarObstacle(
            circuit.pose(car.distanceAt(distance)),
            circuit.car,
            circuit.carName,
          );
        });
      }
      let input = controls!;
      if (source === 'keyboard' && currentEnvelope.fpv && wasFlying) {
        fpvKeys.forward = fpvKeyAxis(fpvKeys.forward, input.forward, seconds);
        fpvKeys.right = fpvKeyAxis(fpvKeys.right, input.right, seconds);
        fpvKeys.climb = input.climb;
        fpvKeys.yaw = input.yaw;
        input = fpvKeys;
      } else {
        fpvKeys.forward = fpvKeys.right = 0;
      }
      stepFlight(
        state,
        input,
        seconds,
        profile,
        rally ? rallyObstacles : obstacles,
        activeMap.bounds,
        activeMap.ground,
        currentEnvelope,
      );
      if (state.mode === 'collided') {
        Object.assign(prevState, state);
        if (rally) prevRallyDistance = rally.distance;
        pause(`Collision with ${state.collision}. Reset the flight to try again.`);
        hud.closePanel();
        getElement('collision-details').textContent =
          `Hit ${state.collision}. Reset to the launch point.`;
        getElement('collision-prompt').hidden = false;
        getElement('collision-reset').focus({ preventScroll: true });
        return false;
      }
      if (course && wasFlying && state.mode === 'flying') {
        const advanced = advanceCourse(course, nextGate, stepBefore, state, currentEnvelope);
        if (advanced !== nextGate) {
          nextGate = advanced;
          updateCourse();
        }
      }
      if (rally && wasFlying && state.mode === 'flying') trackingSeconds += seconds;
      return true;
    });
    const frameDt = Math.min(elapsed / 1000, 0.05);
    const activeFlight = simulate && state.mode !== 'collided';
    const alpha = activeFlight ? clock.alpha : 1;
    let displayState = state;
    if (activeFlight && alpha < 1) {
      Object.assign(renderState, state);
      renderState.x = prevState.x + (state.x - prevState.x) * alpha;
      renderState.y = prevState.y + (state.y - prevState.y) * alpha;
      renderState.z = prevState.z + (state.z - prevState.z) * alpha;
      renderState.gimbal = prevState.gimbal + (state.gimbal - prevState.gimbal) * alpha;
      if (currentEnvelope.fpv) interpolateFpvAttitude(renderState, prevState, state, alpha);
      else {
        const dHeading =
          ((state.heading - prevState.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        renderState.heading = (prevState.heading + dHeading * alpha + Math.PI * 2) % (Math.PI * 2);
        renderState.bank = prevState.bank + (state.bank - prevState.bank) * alpha;
        renderState.pitch = prevState.pitch + (state.pitch - prevState.pitch) * alpha;
      }
      displayState = renderState;
    } else if (paused || holdFpv) {
      Object.assign(prevState, state);
      if (rally) prevRallyDistance = rally.distance;
    }
    if (rally) {
      const displayDistance =
        activeFlight && alpha < 1
          ? prevRallyDistance + (rally.distance - prevRallyDistance) * alpha
          : rally.distance;
      world.updateRally(displayDistance);
    }
    const rotorSeconds = activeFlight && state.mode !== 'grounded' ? frameDt : 0;
    world.update(displayState, rotorSeconds, frameDt, activeFlight ? frameDt : 0);
    instruments.orient((displayState.heading * 180) / Math.PI);
    world.render();
    if (rally && trackingSeconds) recordTracking(rally, trackingSeconds, world.subjectInFrame());
    if (remote.sequence !== renderedSequence && remote.receivedAt > 0) {
      receiptToFrameMs = Math.max(0, performance.now() - remote.receivedAt);
      renderedSequence = remote.sequence;
    }
    frames++;
    if (now - fpsAt >= 1000) {
      fps = Math.round((frames * 1000) / (now - fpsAt));
      frames = 0;
      fpsAt = now;
    }
    if (now - lastStatus > STATUS_INTERVAL_MS) {
      lastStatus = now;
      if (timeConfig.mode === 'clock') {
        const updated = world.syncClockTime(new Date());
        if (updated) {
          timeConfig.hours = updated.hours;
          syncTimeControls(updated);
        }
      }
      const status = telemetry();
      pairing?.send({ type: 'status', status });
      instruments.render({
        status,
        verticalSpeed: state.vy,
        homeDistance: Math.hypot(state.x - spot.pad.x, state.z - spot.pad.z),
        ceiling: activeMap.bounds.ceiling,
        speedLimit: profile.speed,
        source,
        blocked: Boolean(startBlock()),
        framed: world.subjectInFrame(),
        fps,
      });
      if (rally) updateCourse();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
