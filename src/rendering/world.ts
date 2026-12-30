import { encodePhoto } from './photo';
import { renderViewport, resizeRenderer } from './viewport';
import {
  createFlightRenderer,
  FlightDisplay,
  flightBuffer,
  setReverseProjection,
} from './flight-renderer';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GENERIC_PROFILE, type DroneState } from '../flight/simulation';
import { aircraftEnvelope, isHelicopter, type AircraftModel } from '../flight/aircraft';
import { poseAircraft, type Aircraft } from './airframe';
import { PRACTICE_MAP, type TrainingMap, type PhotoSpot } from '../maps/core';
import { createDrone } from './drone';
import {
  createDynamicCampusSky,
  createDynamicSky,
  CAMPUS_HAZE,
  HORIZON,
  type DynamicCampusSky,
  type DynamicTrainingSky,
} from './sky';
import { campusTextures, setCampusReflections, setCampusReflectionTint } from './campus-textures';
import { CAMPUS_SHADOW_RADIUS, CampusShadows } from './campus-shadows';
import { TrainingEnvironment } from './training-environment';
import {
  clockHours,
  defaultDayNightConfig,
  evaluateDayNight,
  minutesFromHours,
  resolveDayNightHours,
  type DayNightConfig,
  type DayNightState,
} from './day-night';

export type ObserverMode = 'fixed' | 'follow' | 'closeup' | 'overview';
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const MAX_TRAIL_POINTS = 400;
const MAX_TRAIL_STEP_SQ = 0.3 * 0.3;
const SUN_OFFSET_X = -60;
const SUN_OFFSET_Y = 100;
const SUN_OFFSET_Z = 45;
const SUN_RAY_LENGTH = Math.hypot(SUN_OFFSET_X, SUN_OFFSET_Y, SUN_OFFSET_Z);

function isIdentityMatrix(m: ArrayLike<number>): boolean {
  return (
    m[0] === 1 &&
    m[1] === 0 &&
    m[2] === 0 &&
    m[3] === 0 &&
    m[4] === 0 &&
    m[5] === 1 &&
    m[6] === 0 &&
    m[7] === 0 &&
    m[8] === 0 &&
    m[9] === 0 &&
    m[10] === 1 &&
    m[11] === 0 &&
    m[12] === 0 &&
    m[13] === 0 &&
    m[14] === 0 &&
    m[15] === 1
  );
}

export function sunShadowFrame(
  x: number,
  y: number,
  z: number,
  ground: (x: number, z: number) => number,
  direction?: THREE.Vector3,
): {
  position: [number, number, number];
  target: [number, number, number];
  far: number;
} {
  let offsetX = SUN_OFFSET_X;
  let offsetY = SUN_OFFSET_Y;
  let offsetZ = SUN_OFFSET_Z;
  if (direction) {
    const dir = direction.clone().normalize();
    dir.y = Math.max(0.22, dir.y);
    dir.normalize();
    offsetX = dir.x * SUN_RAY_LENGTH;
    offsetY = dir.y * SUN_RAY_LENGTH;
    offsetZ = dir.z * SUN_RAY_LENGTH;
  }
  const localGround = ground(x, z);
  const altitude = Math.max(0, y - localGround);
  const targetX = x - (offsetX / offsetY) * altitude;
  const targetZ = z - (offsetZ / offsetY) * altitude;
  const shadowGround = Math.min(localGround, ground(targetX, targetZ));
  const rayToGround = ((y + offsetY - shadowGround) * SUN_RAY_LENGTH) / offsetY;
  return {
    position: [x + offsetX, y + offsetY, z + offsetZ],
    target: [targetX, localGround, targetZ],
    far: Math.max(250, Math.ceil((rayToGround + 120) / 40) * 40),
  };
}

function cyclicHourDiff(a: number, b: number): number {
  const diff = Math.abs(a - b) % 24;
  return Math.min(diff, 24 - diff);
}
export class TrainingWorld {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(GENERIC_PROFILE.fov, 16 / 9, 0.01, 2500);
  readonly observer = new THREE.PerspectiveCamera(47, 1, 0.1, 3000);
  readonly renderer: THREE.WebGLRenderer;
  readonly drone = new THREE.Group();
  private aircraft!: Aircraft;
  private createHelicopter?: typeof import('./helicopter').createHelicopter;
  private aidCamera = new THREE.PerspectiveCamera(GENERIC_PROFILE.fov, 16 / 9, 0.15, 12);
  private frustum = new THREE.CameraHelper(this.aidCamera);
  private directionPositions = new Float32Array(6);
  private directionAttribute = new THREE.BufferAttribute(this.directionPositions, 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  private direction = new THREE.Line(
    new THREE.BufferGeometry().setAttribute('position', this.directionAttribute),
    new THREE.LineBasicMaterial({ color: 0xe8ac49 }),
  );
  private trailPositions = new Float32Array(MAX_TRAIL_POINTS * 3);
  private trailAttribute = new THREE.BufferAttribute(this.trailPositions, 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  private trail = new THREE.Line(
    new THREE.BufferGeometry().setAttribute('position', this.trailAttribute),
    new THREE.LineBasicMaterial({ color: 0x428980, transparent: true, opacity: 0.65 }),
  );
  private trailCount = 0;
  private lastTrailPoint = new THREE.Vector3(NaN, NaN, NaN);
  private model: AircraftModel = 'generic';
  private orbitNeedsReset = true;
  private ray = new THREE.Raycaster();
  private rayHits: THREE.Intersection[] = [];
  private rayBox = new THREE.Box3();
  private rayBoxHit = new THREE.Vector3();
  private photoTarget?: THREE.WebGLRenderTarget;
  private readonly display?: FlightDisplay;
  private readonly displaySamples: number;
  private pixelRatio = Math.min(devicePixelRatio, 2);
  private environment = new TrainingEnvironment();
  private hasShadowPose = false;
  private lastShadowX = 0;
  private lastShadowY = 0;
  private lastShadowZ = 0;
  private lastShadowQuat = new THREE.Quaternion();
  private lastShadowHeading = 0;
  private lastShadowPitch = 0;
  private lastShadowBank = 0;
  private lastShadowRally = 0;
  private shadowThrottleElapsed = 0;
  private trafficShadowDirty = false;
  private aidPosition = new THREE.Vector3(NaN, NaN, NaN);
  private aidRotation = new THREE.Quaternion();
  private hasFramingPose = false;
  private lastFramingPos = new THREE.Vector3();
  private lastFramingQuat = new THREE.Quaternion();
  private lastFramingAspect = 0;
  private framingResult = false;
  private map = PRACTICE_MAP;
  private spot = PRACTICE_MAP.spots[0];
  private sun = new THREE.DirectionalLight('#fff1d1', 3.2);
  private hemisphere = new THREE.HemisphereLight('#dceaff', '#647147', 1.4);
  private trainingSky: DynamicTrainingSky;
  private campusSkyDome?: DynamicCampusSky;
  private dayNightConfig: DayNightConfig = defaultDayNightConfig();
  private dayNightState: DayNightState = evaluateDayNight(
    resolveDayNightHours(this.dayNightConfig),
  );
  private lastSkyHours = NaN;
  private lastBakedSkyMap: TrainingMap['id'] | '' = '';
  private lastReflectionHours = NaN;
  private clearColor = '#0d2631';
  private scratchGroundColor = new THREE.Color();
  private districtShadows = new CampusShadows();
  private droneMarker = new THREE.Sprite(
    new THREE.SpriteMaterial({ color: '#b7f7d4', depthTest: false }),
  );
  private observerControls: OrbitControls;
  private fixedPosition = new THREE.Vector3();
  private fixedTarget = new THREE.Vector3();
  private fpvChaseHeading = NaN;
  private followOffset = new THREE.Vector3();
  private followCustom = false;
  private followNeedsSnap = true;
  private updatingControls = false;
  private lastState?: DroneState;
  private flightPanel: HTMLElement | null;
  private scratchFollowFocus = new THREE.Vector3();
  private scratchFollowDesired = new THREE.Vector3();
  private scratchCloseupFocus = new THREE.Vector3();
  private scratchCloseupOffset = new THREE.Vector3();
  private scratchDirection = new THREE.Vector3();
  private scratchProjected = new THREE.Vector3();
  private scratchDelta = new THREE.Vector3();
  private scratchDirNorm = new THREE.Vector3();
  onFollowCustomChange?: (custom: boolean) => void;
  private _aids = false;
  private dirty = true;
  private preparing?: Promise<THREE.Object3D>;
  get preparingScene(): boolean {
    return this.preparing !== undefined;
  }
  private lastRenderX = NaN;
  private lastRenderY = NaN;
  private lastRenderZ = NaN;
  private lastRenderQuat = new THREE.Quaternion();
  private lastRenderHeading = NaN;
  private lastRenderPitch = NaN;
  private lastRenderBank = NaN;
  private lastRenderGimbal = NaN;
  private lastRenderMode = '';
  private lastShowAids = true;
  private lastObserverPos = new THREE.Vector3(NaN, NaN, NaN);
  private lastObserverQuat = new THREE.Quaternion(NaN, NaN, NaN, NaN);
  private layoutDirty = true;
  private cachedStageW = 0;
  private cachedStageH = 0;
  private cachedStageRect!: DOMRect;
  private cachedObsRect!: DOMRect;
  private cachedCamRect!: DOMRect;
  private cachedPanelRect?: DOMRect;
  private lastStageW = 0;
  private lastStageH = 0;
  private lastObsL = 0;
  private lastObsT = 0;
  private lastObsW = 0;
  private lastObsH = 0;
  private lastCamL = 0;
  private lastCamT = 0;
  private lastCamW = 0;
  private lastCamH = 0;
  private lastTrafficCam = new THREE.Vector3(NaN, NaN, NaN);
  private lastTrafficObs = new THREE.Vector3(NaN, NaN, NaN);
  get aids(): boolean {
    return this._aids;
  }
  set aids(value: boolean) {
    if (this._aids === value) return;
    this._aids = value;
    this.dirty = true;
  }
  private observerMode: ObserverMode = 'fixed';
  get overview(): boolean {
    return this.observerMode === 'overview';
  }
  isFollowCustom(): boolean {
    return this.followCustom;
  }

  constructor(
    private stage: HTMLElement,
    private observerView: HTMLElement,
    private cameraView: HTMLElement,
  ) {
    this.flightPanel = stage.parentElement!.querySelector<HTMLElement>('#flight-panel');
    const { renderer, samples } = createFlightRenderer();
    this.renderer = renderer;
    this.displaySamples = samples;
    if (renderer.capabilities.reversedDepthBuffer) {
      this.display = new FlightDisplay(samples);
      setReverseProjection(this.observer);
      setReverseProjection(this.camera);
    }
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Reuse the same shadow map for both views and while the aircraft is stationary.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.domElement.className = 'world-canvas';
    this.renderer.domElement.setAttribute(
      'aria-label',
      'Practice park rendered from the observer and drone cameras',
    );
    stage.prepend(this.renderer.domElement);
    this.observerControls = new OrbitControls(this.observer, observerView);
    this.observerControls.minDistance = 2;
    this.observerControls.maxDistance = 2500;
    this.observerControls.maxPolarAngle = Math.PI / 2 - 0.03;
    const observerKeys = document.createElement('div');
    this.observerControls.listenToKeyEvents(observerKeys);
    this.observerControls.addEventListener('change', () => {
      this.dirty = true;
      if (this.observerMode === 'fixed') {
        this.fixedPosition.copy(this.observer.position);
        this.fixedTarget.copy(this.observerControls.target);
      } else if (this.observerMode === 'follow' && !this.updatingControls) {
        const wasCustom = this.followCustom;
        this.followCustom = true;
        this.followNeedsSnap = false;
        this.followOffset.copy(this.observer.position).sub(this.observerControls.target);
        if (!wasCustom) this.onFollowCustomChange?.(true);
      }
    });
    observerView.addEventListener('keydown', (event) => {
      if (event.target !== observerView || this.observerMode !== 'fixed' || !event.altKey) return;
      if (event.code.startsWith('Arrow')) {
        observerKeys.dispatchEvent(
          new KeyboardEvent('keydown', { code: event.code, shiftKey: event.shiftKey }),
        );
        event.preventDefault();
        return;
      }
      if (!['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'].includes(event.code)) return;
      event.preventDefault();
      const offset = this.observer.position.clone().sub(this.observerControls.target);
      offset.setLength(
        THREE.MathUtils.clamp(
          offset.length() * (['Equal', 'NumpadAdd'].includes(event.code) ? 0.85 : 1.15),
          2,
          this.observerControls.maxDistance,
        ),
      );
      this.observer.position.copy(this.observerControls.target).add(offset);
      this.observerControls.update();
    });
    observerView.addEventListener('contextmenu', (event) => {
      if (this.observerMode === 'fixed') event.preventDefault();
    });
    this.trainingSky = createDynamicSky(this.renderer);
    this.scene.add(this.hemisphere);
    this.sun.intensity = 2.2;
    const sun = this.sun;
    sun.position.set(-20, 35, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, {
      left: -45,
      right: 45,
      top: 40,
      bottom: -40,
      near: 1,
      far: 100,
    });
    sun.shadow.bias = this.display ? 0.001 : -0.001;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.scene.add(this.environment.group);
    this.setMap(PRACTICE_MAP, this.spot);
    this.attachAircraft(createDrone('generic'));
    this.observer.layers.enable(1);
    this.observer.layers.enable(2);
    this.frustum.layers.set(2);
    this.direction.layers.set(2);
    this.direction.frustumCulled = false;
    this.trail.layers.set(2);
    this.trail.frustumCulled = false;
    this.trail.geometry.setDrawRange(0, 0);
    this.scene.add(this.frustum, this.direction, this.trail);
    const markerCanvas = document.createElement('canvas');
    markerCanvas.width = markerCanvas.height = 64;
    const markerContext = markerCanvas.getContext('2d')!;
    markerContext.strokeStyle = '#b7f7d4';
    markerContext.lineWidth = 4;
    markerContext.beginPath();
    markerContext.arc(32, 32, 20, 0, Math.PI * 2);
    markerContext.stroke();
    markerContext.fillStyle = '#b7f7d4';
    markerContext.beginPath();
    markerContext.arc(32, 32, 4, 0, Math.PI * 2);
    markerContext.fill();
    this.droneMarker.material.map = new THREE.CanvasTexture(markerCanvas);
    this.droneMarker.material.color.set('#ffffff');
    this.droneMarker.layers.set(2);
    this.droneMarker.scale.set(0.6, 0.6, 1);
    this.scene.add(this.droneMarker);
    this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.preparing = undefined;
      window.dispatchEvent(new CustomEvent('trainer-context-lost'));
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      // Render targets lose their contents when the GPU context is lost.
      // Rebuild both the visible sky and the convolved reflection map.
      this.trainingSky.dispose();
      this.campusSkyDome?.dispose();
      this.trainingSky = createDynamicSky(this.renderer);
      this.campusSkyDome = undefined;
      this.lastBakedSkyMap = '';
      this.lastReflectionHours = NaN;
      this.applyDayNight(this.dayNightState.hours, true);
      this.districtShadows.dirty = true;
      this.renderer.shadowMap.needsUpdate = true;
      this.display?.invalidate();
      this.dirty = true;
      this.warmUpShaders();
      window.dispatchEvent(new CustomEvent('trainer-context-restored'));
    });
    const invalidateLayout = () => {
      this.layoutDirty = true;
    };
    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(invalidateLayout);
      resizeObserver.observe(stage);
      resizeObserver.observe(observerView);
      resizeObserver.observe(cameraView);
      if (this.flightPanel) resizeObserver.observe(this.flightPanel);
    }
    if (typeof MutationObserver !== 'undefined') {
      const mutationObserver = new MutationObserver(invalidateLayout);
      mutationObserver.observe(stage, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-layout', 'data-tracking'],
      });
    }
    window.addEventListener('resize', invalidateLayout, { passive: true });
    window.addEventListener('scroll', invalidateLayout, { passive: true });
    // Set up the lighting before Three's first shadow pass. Otherwise
    // the first moving frame can recompile both depth shaders (solid
    // geometry and instanced foliage) after the pilot has taken off.
    this.warmUpShaders();
  }
  private syncLayout(): void {
    if (!this.layoutDirty) return;
    this.layoutDirty = false;
    this.cachedStageW = this.stage.clientWidth;
    this.cachedStageH = this.stage.clientHeight;
    this.cachedStageRect = this.stage.getBoundingClientRect();
    this.cachedObsRect = this.observerView.getBoundingClientRect();
    this.cachedCamRect = this.cameraView.getBoundingClientRect();
    const panel = this.flightPanel;
    this.cachedPanelRect = panel ? panel.getBoundingClientRect() : undefined;
    if (
      this.cachedStageW !== this.lastStageW ||
      this.cachedStageH !== this.lastStageH ||
      this.cachedObsRect.left !== this.lastObsL ||
      this.cachedObsRect.top !== this.lastObsT ||
      this.cachedObsRect.width !== this.lastObsW ||
      this.cachedObsRect.height !== this.lastObsH ||
      this.cachedCamRect.left !== this.lastCamL ||
      this.cachedCamRect.top !== this.lastCamT ||
      this.cachedCamRect.width !== this.lastCamW ||
      this.cachedCamRect.height !== this.lastCamH
    ) {
      this.dirty = true;
      this.display?.invalidate();
      this.lastStageW = this.cachedStageW;
      this.lastStageH = this.cachedStageH;
      this.lastObsL = this.cachedObsRect.left;
      this.lastObsT = this.cachedObsRect.top;
      this.lastObsW = this.cachedObsRect.width;
      this.lastObsH = this.cachedObsRect.height;
      this.lastCamL = this.cachedCamRect.left;
      this.lastCamT = this.cachedCamRect.top;
      this.lastCamW = this.cachedCamRect.width;
      this.lastCamH = this.cachedCamRect.height;
    }
  }
  private cacheStaticBounds(): void {
    this.environment.group.updateMatrixWorld(true);
    for (const { group } of this.environment.landmarks.values()) {
      group.userData.worldBox = new THREE.Box3().setFromObject(group);
    }
  }
  private warmUpShaders(): void {
    const traffic = this.environment.traffic;
    const compile = () => {
      // Leave the controls responsive while the driver links the programs.
      const pending = this.renderer.compileAsync(this.scene, this.observer);
      this.preparing = pending;
      const finish = () => {
        if (this.preparing !== pending) return;
        this.preparing = undefined;
        this.dirty = true;
      };
      pending.then(finish, finish);
    };
    if (traffic) traffic.withMaterialsVisible(compile);
    else compile();
  }
  getDayNightState(): DayNightState {
    return this.dayNightState;
  }
  setTimeOfDay(config: DayNightConfig, date = new Date()): DayNightState {
    this.dayNightConfig = { mode: config.mode, hours: resolveDayNightHours(config, date) };
    this.applyDayNight(this.dayNightConfig.hours, true);
    return this.dayNightState;
  }
  syncClockTime(date = new Date()): DayNightState | undefined {
    if (this.dayNightConfig.mode !== 'clock') return undefined;
    const hours = clockHours(date);
    if (
      Number.isFinite(this.lastSkyHours) &&
      minutesFromHours(hours) === minutesFromHours(this.lastSkyHours)
    )
      return undefined;
    this.dayNightConfig.hours = hours;
    this.applyDayNight(hours, false);
    return this.dayNightState;
  }
  private applyDayNight(hours: number, force = false): void {
    const state = evaluateDayNight(hours);
    this.dayNightState = state;
    const canvas = this.renderer.domElement;
    canvas.dataset.timeMode = this.dayNightConfig.mode;
    canvas.dataset.timePhase = state.phase;
    canvas.dataset.timeHours = state.hours.toFixed(2);
    const campus = this.map.id === 'ateneo';
    this.sun.color.copy(state.sunColor);
    this.sun.intensity = campus ? state.campusSunIntensity : state.sunIntensity;
    this.hemisphere.color.copy(state.hemiSkyColor);
    const groundTint = campus ? '#b4ab94' : this.map.id === 'park' ? '#aaa497' : '#647147';
    this.hemisphere.groundColor
      .copy(state.hemiGroundColor)
      .lerp(this.scratchGroundColor.set(groundTint), state.dayFactor * 0.35);
    // Indirect urban light reaches the shaded sides of the campus buildings.
    if (campus)
      this.hemisphere.groundColor.lerp(
        this.scratchGroundColor.set('#aa9583'),
        0.35 * state.nightGlow,
      );
    this.hemisphere.intensity = state.hemiIntensity + (campus ? 0.23 * state.nightGlow : 0);
    this.renderer.toneMappingExposure = state.exposure;
    this.clearColor = '#' + state.clearColor.getHexString();
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.color.copy(state.campusFogColor);
    else if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.copy(state.fogColor);
    setCampusReflectionTint(state.campusReflectionTint);
    this.scene.environmentIntensity = campus ? state.campusEnvironmentIntensity : 1;
    this.environment.setNightGlow(state.nightGlow);
    const skyNeedsUpdate =
      this.lastBakedSkyMap !== this.map.id ||
      !Number.isFinite(this.lastSkyHours) ||
      cyclicHourDiff(hours, this.lastSkyHours) >= 1e-4;
    if (campus) {
      if (!this.campusSkyDome && campusTextures.sky && campusTextures.horizon) {
        this.campusSkyDome = createDynamicCampusSky(
          this.renderer,
          campusTextures.sky,
          campusTextures.horizon,
        );
      }
      if (this.campusSkyDome) {
        const updateReflection =
          !Number.isFinite(this.lastReflectionHours) ||
          cyclicHourDiff(hours, this.lastReflectionHours) >= 0.25;
        if (skyNeedsUpdate || updateReflection) {
          this.campusSkyDome.update(state, updateReflection);
          if (updateReflection) this.lastReflectionHours = hours;
        }
        this.scene.background = this.campusSkyDome.background.texture;
        this.scene.environment = this.campusSkyDome.reflection.texture;
        this.lastBakedSkyMap = this.map.id;
      }
    } else {
      if (skyNeedsUpdate) this.trainingSky.update(state);
      this.scene.background = this.trainingSky.texture;
      this.scene.environment = this.map.id === 'silverstone' ? this.trainingSky.texture : null;
      if (this.map.id === 'silverstone') this.scene.environmentIntensity = 0.37;
      this.lastBakedSkyMap = this.map.id;
    }
    const center = this.lastState ?? {
      x: this.spot.pad.x,
      y: this.map.ground(this.spot.pad.x, this.spot.pad.z),
      z: this.spot.pad.z,
    };
    if (campus) {
      const moved = this.districtShadows.setLightDirection(state.lightDirection);
      if (moved || force) {
        this.positionSun(center.x, center.y, center.z);
        if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
      }
    } else {
      this.positionSun(center.x, center.y, center.z);
      if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    }
    this.lastSkyHours = hours;
    this.dirty = true;
    this.display?.invalidate();
  }
  preloadMap(id: TrainingMap['id']): Promise<void> {
    return this.environment.preloadMap(id);
  }
  setMap(map: TrainingMap, spot: PhotoSpot): void {
    const changed = this.map !== map;
    if (changed && this.map.id === 'ateneo') this.districtShadows.dispose();
    this.map = map;
    this.spot = spot;
    this.environment.setMap(map, spot);
    this.dirty = true;
    this.hasFramingPose = false;
    this.hasShadowPose = false;
    this.aidPosition.set(NaN, NaN, NaN);
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    this.resetTrail();
    const campus = map.id === 'ateneo';
    if (changed && campus) {
      setCampusReflections(this.environment.treesVisible, () => {
        this.dirty = true;
      });
      this.districtShadows.dirty = true;
    }
    const park = map.id === 'park';
    const silverstone = map.id === 'silverstone';
    const bias = campus || silverstone ? 0.00012 : park ? 0.000035 : 0.001;
    this.sun.shadow.bias = this.display ? bias : -bias;
    this.sun.shadow.normalBias = campus ? 0.075 : park ? 0.004 : 0;
    this.sun.shadow.radius = campus ? 1.45 : 1;
    this.renderer.domElement.setAttribute(
      'aria-label',
      `${map.name} rendered from the observer and drone cameras`,
    );
    this.observerControls.maxDistance = silverstone ? 10000 : 2500;
    this.scene.fog = campus
      ? new THREE.FogExp2(CAMPUS_HAZE, 0.00092)
      : new THREE.Fog(HORIZON, silverstone ? 180 : park ? 30 : 400, silverstone ? 3400 : 1500);
    this.camera.far = silverstone ? 8000 : campus ? 3800 : 2500;
    this.camera.updateProjectionMatrix();
    this.observer.far = silverstone ? 16000 : campus ? 12000 : 3000;
    this.observer.updateProjectionMatrix();
    const shadowRadius = park ? 36 : campus ? CAMPUS_SHADOW_RADIUS : 100;
    Object.assign(this.sun.shadow.camera, {
      left: -shadowRadius,
      right: shadowRadius,
      top: shadowRadius,
      bottom: -shadowRadius,
      near: 1,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.lastState = undefined;
    this.applyDayNight(this.dayNightState.hours, true);
    this.resetFixedView();
    this.clearFollowCustom(true);
    this.lastTrafficCam.set(NaN, NaN, NaN);
    this.trafficShadowDirty = false;
    this.lastTrafficObs.set(NaN, NaN, NaN);
    this.layoutDirty = true;
    if (changed) {
      this.preparing = undefined;
      this.cacheStaticBounds();
      if (campus) {
        this.districtShadows.receiveAircraft(this.drone);
        this.districtShadows.bake(this.renderer, this.environment.group, this.sun);
        this.warmUpShaders();
      }
    }
  }
  private positionSun(x: number, y: number, z: number): void {
    const camera = this.sun.shadow.camera;
    let far: number;
    if (this.map.id === 'ateneo') {
      this.districtShadows.positionSun(this.sun, x, y, z);
      far = 1100;
    } else {
      const frame = sunShadowFrame(x, y, z, this.map.ground, this.dayNightState.lightDirection);
      this.sun.position.set(...frame.position);
      this.sun.target.position.set(...frame.target);
      far = frame.far;
    }
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  }
  private updateObserverControls(): void {
    this.updatingControls = true;
    this.observerControls.update();
    this.updatingControls = false;
  }
  private followFocus(
    s: DroneState,
    envelope = aircraftEnvelope(this.model),
    target = this.scratchFollowFocus,
  ): THREE.Vector3 {
    const helicopter = isHelicopter(this.model);
    return target.set(s.x, s.y + (helicopter ? -0.16 * envelope.radius : 0.1), s.z);
  }
  private defaultFollowPosition(
    s: DroneState,
    envelope = aircraftEnvelope(this.model),
    target = this.scratchFollowDesired,
  ): THREE.Vector3 {
    const helicopter = isHelicopter(this.model);
    // Start close to the pad, then widen smoothly to show the flight path at a hover.
    const height = s.y - this.map.ground(s.x, s.z) - envelope.restHeight;
    const lift = THREE.MathUtils.smoothstep(height, 0, 3);
    const view = this.cachedObsRect;
    const aspect = view?.width && view.height ? view.width / view.height : 1;
    const fit = Math.max(1, 1.03 / aspect);
    const distance = (helicopter ? envelope.radius * 2.55 : 0.96 + 1.55 * lift) * fit;
    const side = helicopter ? 4 : 0.11 * (1 - lift) * fit;
    const heading =
      this.aircraft.fixedCamera && Number.isFinite(this.fpvChaseHeading)
        ? this.fpvChaseHeading
        : s.heading;
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    return target.set(
      s.x - sin * distance + cos * side,
      s.y + (helicopter ? envelope.radius : 0.18 + 0.47 * lift),
      s.z + cos * distance + sin * side,
    );
  }
  private updateFollowPolarLimit(focus: THREE.Vector3): void {
    const distance = Math.max(0.5, this.observer.position.distanceTo(focus));
    const ground = Math.max(
      this.map.ground(focus.x, focus.z),
      this.map.ground(this.observer.position.x, this.observer.position.z),
    );
    const minCos = THREE.MathUtils.clamp((ground + 0.14 - focus.y) / distance, -0.995, 0.995);
    this.observerControls.maxPolarAngle = Math.acos(minCos);
  }
  private clearFollowCustom(snap: boolean): void {
    const wasCustom = this.followCustom;
    this.followCustom = false;
    this.followNeedsSnap = snap;
    if (wasCustom) this.onFollowCustomChange?.(false);
  }
  setObserverMode(mode: ObserverMode): void {
    this.observerMode = mode;
    this.layoutDirty = true;
    this.dirty = true;
    const closeup = mode === 'closeup';
    const follow = mode === 'follow';
    this.orbitNeedsReset = closeup;
    if (follow && !this.followCustom) this.followNeedsSnap = true;
    this.observerControls.enabled = mode === 'fixed' || follow || closeup;
    this.observerControls.enablePan = mode === 'fixed';
    const envelope = aircraftEnvelope(this.model);
    this.observerControls.minDistance = closeup
      ? envelope.radius * 0.55
      : follow
        ? Math.max(0.45, envelope.radius * 1.1)
        : 2;
    this.observerControls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.observer.near = closeup ? 0.006 : 0.1;
    this.observer.updateProjectionMatrix();
    this.observerView.style.touchAction = this.observerControls.enabled ? 'none' : 'auto';
    this.observerView.dataset.mode = mode;
    this.observerView.tabIndex = mode === 'fixed' ? 0 : -1;
    if (mode === 'fixed') {
      this.observer.position.copy(this.fixedPosition);
      this.observerControls.target.copy(this.fixedTarget);
      this.updateObserverControls();
    } else if (follow && this.lastState) {
      const focus = this.followFocus(this.lastState, envelope);
      if (this.followCustom) {
        this.observer.position.copy(focus).add(this.followOffset);
      } else {
        this.observer.position.copy(this.defaultFollowPosition(this.lastState, envelope));
        this.followNeedsSnap = false;
      }
      this.observerControls.target.copy(focus);
      this.updateFollowPolarLimit(focus);
      this.updateObserverControls();
    }
  }
  resetObserverView(): void {
    if (this.observerMode === 'follow') this.resetFollowView();
    else if (this.observerMode === 'fixed') this.resetFixedView();
  }
  resetFollowView(): void {
    this.clearFollowCustom(true);
    if (this.lastState && this.observerMode === 'follow') {
      const envelope = aircraftEnvelope(this.model);
      const focus = this.followFocus(this.lastState, envelope);
      this.observer.position.copy(this.defaultFollowPosition(this.lastState, envelope));
      this.observerControls.target.copy(focus);
      this.updateFollowPolarLimit(focus);
      this.updateObserverControls();
      this.followNeedsSnap = false;
    }
  }
  resetFixedView(): void {
    const { pad, target, courseId } = this.spot;
    if (this.map.id === 'ateneo') {
      this.fixedTarget.set(...(this.spot.observerTarget ?? target));
      if (this.spot.observerOffset) {
        this.fixedPosition.set(...this.spot.observerOffset).add(this.fixedTarget);
      } else {
        this.fixedPosition.set(pad.x + 80, this.map.ground(pad.x, pad.z) + 90, pad.z + 100);
      }
    } else if (this.map.id === 'rally') {
      this.fixedPosition.set(0, 290, 220);
      this.fixedTarget.set(0, 0, 0);
    } else if (this.map.id === 'silverstone') {
      this.fixedPosition.set(pad.x + 70, 85, pad.z + 105);
      this.fixedTarget.set(...target);
    } else if (courseId) {
      this.fixedPosition.set(pad.x + 18, 20, pad.z + 22);
      this.fixedTarget.set(...target);
    } else {
      this.fixedPosition.set(27, 24, 34);
      this.fixedTarget.set(0, 1, -5);
    }
    // Update the controls' internal spherical state even when another view is active.
    this.observer.position.copy(this.fixedPosition);
    this.observerControls.target.copy(this.fixedTarget);
    this.updateObserverControls();
  }
  setCameraFov(fov: number): void {
    this.camera.fov = this.aidCamera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.aidCamera.updateProjectionMatrix();
    this.aidPosition.set(NaN, NaN, NaN);
    this.hasFramingPose = false;
    this.dirty = true;
  }
  setCourseProgress(next: number): void {
    this.environment.setCourseProgress(next);
    this.dirty = true;
  }
  updateRally(distance: number): void {
    if (this.environment.updateRally(distance)) {
      this.hasFramingPose = false;
      this.aidPosition.set(NaN, NaN, NaN);
      this.dirty = true;
    }
  }
  private attachAircraft(aircraft: Aircraft) {
    this.fpvChaseHeading = NaN;
    this.aircraft = aircraft;
    this.drone.add(this.aircraft.body);
    this.scene.add(this.drone);
    this.drone.layers.set(1);
    this.renderer.domElement.dataset.aircraftType = this.aircraft.fixedCamera
      ? 'fpv'
      : isHelicopter(this.model)
        ? 'helicopter'
        : 'quadcopter';
    this.renderer.domElement.dataset.aircraftModel = this.model;
  }
  async setAircraft(model: AircraftModel): Promise<void> {
    if (model === this.model) return;
    let aircraft: Aircraft;
    if (isHelicopter(model)) {
      this.createHelicopter ??= (await import('./helicopter')).createHelicopter;
      aircraft = this.createHelicopter(model);
    } else {
      aircraft = createDrone(model);
    }
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.aircraft.body.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material])
        materials.add(material);
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => {
      this.districtShadows.release(material);
      material.dispose();
    });
    this.drone.remove(this.aircraft.body);
    this.model = model;
    this.clearFollowCustom(true);
    if (this.observerMode === 'closeup' || this.observerMode === 'follow')
      this.setObserverMode(this.observerMode);
    this.attachAircraft(aircraft);
    if (this.map.id === 'ateneo') this.districtShadows.receiveAircraft(this.drone);
    this.hasShadowPose = false;
    this.hasFramingPose = false;
    this.aidPosition.set(NaN, NaN, NaN);
    this.dirty = true;
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
  }
  setQuality(low: boolean): void {
    this.pixelRatio = low ? 1 : Math.min(devicePixelRatio, 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = !low;
    this.dirty = true;
    if (!low) this.renderer.shadowMap.needsUpdate = true;
  }
  setTreesVisible(visible: boolean): void {
    this.environment.setTreesVisible(visible);
    if (this.map.id === 'ateneo') {
      setCampusReflections(visible, () => {
        this.dirty = true;
      });
    }
    this.districtShadows.dirty = true;
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
    this.hasFramingPose = false;
    this.aidPosition.set(NaN, NaN, NaN);
    this.dirty = true;
  }
  resetTrail(): void {
    this.trailCount = 0;
    this.lastTrailPoint.set(NaN, NaN, NaN);
    this.trail.geometry.setDrawRange(0, 0);
    this.dirty = true;
  }
  private raycastObjectPruned(
    object: THREE.Object3D,
    skipObject: THREE.Object3D | null,
    stopOnFirst: boolean,
  ): boolean {
    if (!object.visible || object === skipObject) return false;
    const groupBox = object.userData.worldBox as THREE.Box3 | undefined;
    if (groupBox) {
      if (
        !groupBox.containsPoint(this.ray.ray.origin) &&
        (this.ray.ray.intersectBox(groupBox, this.rayBoxHit) === null ||
          this.ray.ray.origin.distanceToSquared(this.rayBoxHit) > this.ray.far * this.ray.far)
      ) {
        return false;
      }
    }
    if (object.layers.test(this.ray.layers)) {
      if (
        object instanceof THREE.Mesh &&
        !(object instanceof THREE.InstancedMesh) &&
        object.raycast === THREE.Mesh.prototype.raycast
      ) {
        const geometry = object.geometry;
        if (geometry.boundingBox === null) geometry.computeBoundingBox();
        const box = isIdentityMatrix(object.matrixWorld.elements)
          ? geometry.boundingBox!
          : this.rayBox.copy(geometry.boundingBox!).applyMatrix4(object.matrixWorld);
        if (
          box.containsPoint(this.ray.ray.origin) ||
          (this.ray.ray.intersectBox(box, this.rayBoxHit) !== null &&
            this.ray.ray.origin.distanceToSquared(this.rayBoxHit) <= this.ray.far * this.ray.far)
        ) {
          object.raycast(this.ray, this.rayHits);
        }
      } else {
        const result = object.raycast(this.ray, this.rayHits) as unknown;
        if (result === false) return false;
      }
      if (this.rayHits.length > 0) {
        if (stopOnFirst) {
          this.rayHits.length = 0;
          return true;
        }
        let best = this.ray.far;
        for (let i = 0; i < this.rayHits.length; i++) {
          const d = this.rayHits[i].distance;
          if (d < best) best = d;
        }
        this.ray.far = best;
        this.rayHits.length = 0;
      }
    }
    const children = object.children;
    for (let i = 0; i < children.length; i++) {
      if (this.raycastObjectPruned(children[i], skipObject, stopOnFirst)) return true;
    }
    return false;
  }
  private updateFpvChaseHeading(s: DroneState, frameDt: number): void {
    const forward = this.scratchDirection
      .set(0, 0, -1)
      .applyQuaternion(this.aircraft.body.quaternion);
    if (!Number.isFinite(this.fpvChaseHeading)) this.fpvChaseHeading = s.heading;
    // A loop can flip the projected nose by 180 degrees. Hold through vertical,
    // then ease around the aircraft along the shortest arc.
    if (Math.hypot(forward.x, forward.z) < 0.15) return;
    const heading = Math.atan2(forward.x, -forward.z);
    if (this.observerMode !== 'follow' || this.followNeedsSnap || s.mode === 'grounded') {
      this.fpvChaseHeading = heading;
      return;
    }
    const diff = heading - this.fpvChaseHeading;
    const arc = Math.atan2(Math.sin(diff), Math.cos(diff));
    const dt = Math.min(frameDt, 0.05);
    const maxTurn = Math.PI * dt;
    this.fpvChaseHeading += THREE.MathUtils.clamp(arc * (1 - Math.exp(-6 * dt)), -maxTurn, maxTurn);
  }
  update(s: DroneState, flightSeconds: number, frameDt = 1 / 60, trafficDt = flightSeconds): void {
    this.lastState = s;
    this.drone.position.set(s.x, s.y, s.z);
    const { fixedCamera, body } = this.aircraft;
    this.drone.rotation.set(0, fixedCamera ? 0 : -s.heading, 0);
    poseAircraft(this.aircraft, s, flightSeconds);
    if (fixedCamera) this.updateFpvChaseHeading(s, frameDt);
    const envelope = aircraftEnvelope(this.model);
    this.aircraft.gimbal.getWorldPosition(this.camera.position);
    if (this.aircraft.fixedCamera) this.aircraft.gimbal.getWorldQuaternion(this.camera.quaternion);
    else this.camera.rotation.set(THREE.MathUtils.degToRad(s.gimbal), -s.heading, 0, 'YXZ');
    this.camera.updateMatrixWorld();
    this.droneMarker.position.set(
      s.x,
      s.y + (isHelicopter(this.model) ? envelope.halfHeight + 0.4 : 0.8),
      s.z,
    );
    this.positionSun(s.x, s.y, s.z);
    if (this.renderer.shadowMap.enabled) {
      this.shadowThrottleElapsed += frameDt;
      const rallyDistance = this.environment.rallyDistance;
      const poseChanged =
        !this.hasShadowPose ||
        s.x !== this.lastShadowX ||
        s.y !== this.lastShadowY ||
        s.z !== this.lastShadowZ ||
        (fixedCamera
          ? 1 - Math.abs(body.quaternion.dot(this.lastShadowQuat)) > 1e-10
          : s.heading !== this.lastShadowHeading ||
            s.pitch !== this.lastShadowPitch ||
            s.bank !== this.lastShadowBank) ||
        rallyDistance !== this.lastShadowRally;
      const rotorsSpinning = flightSeconds > 0 && isHelicopter(this.model);
      const rotorRefresh = rotorsSpinning && this.shadowThrottleElapsed >= 1 / 30;
      if (poseChanged || rotorRefresh) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowThrottleElapsed = 0;
        this.hasShadowPose = true;
        this.lastShadowX = s.x;
        this.lastShadowY = s.y;
        this.lastShadowZ = s.z;
        if (fixedCamera) this.lastShadowQuat.copy(body.quaternion);
        this.lastShadowHeading = s.heading;
        this.lastShadowPitch = s.pitch;
        this.lastShadowBank = s.bank;
        this.lastShadowRally = rallyDistance;
      }
    }
    this.syncLayout();
    const showAids = this.aids && this.observerMode !== 'closeup';
    if (
      showAids &&
      this.cachedObsRect.width > 0 &&
      this.cachedObsRect.height > 0 &&
      (!this.aidPosition.equals(this.camera.position) ||
        !this.aidRotation.equals(this.camera.quaternion))
    ) {
      this.aidPosition.copy(this.camera.position);
      this.aidRotation.copy(this.camera.quaternion);
      this.aidCamera.position.copy(this.camera.position);
      this.aidCamera.quaternion.copy(this.camera.quaternion);
      this.aidCamera.updateMatrixWorld();
      this.frustum.update();
      const direction = this.camera.getWorldDirection(this.scratchDirection);
      this.ray.set(this.camera.position, direction);
      this.ray.far = 25;
      this.rayHits.length = 0;
      this.raycastObjectPruned(this.environment.group, null, false);
      const length = this.ray.far < 25 ? this.ray.far : 14;
      const p = this.directionPositions;
      p[0] = this.camera.position.x;
      p[1] = this.camera.position.y;
      p[2] = this.camera.position.z;
      p[3] = p[0] + direction.x * length;
      p[4] = p[1] + direction.y * length;
      p[5] = p[2] + direction.z * length;
      this.directionAttribute.needsUpdate = true;
    }
    if (
      s.mode !== 'grounded' &&
      (this.trailCount === 0 ||
        this.lastTrailPoint.distanceToSquared(this.drone.position) > MAX_TRAIL_STEP_SQ)
    ) {
      if (this.trailCount === MAX_TRAIL_POINTS) {
        this.trailPositions.copyWithin(0, 3);
        const offset = (MAX_TRAIL_POINTS - 1) * 3;
        this.trailPositions[offset] = s.x;
        this.trailPositions[offset + 1] = s.y;
        this.trailPositions[offset + 2] = s.z;
      } else {
        const offset = this.trailCount * 3;
        this.trailPositions[offset] = s.x;
        this.trailPositions[offset + 1] = s.y;
        this.trailPositions[offset + 2] = s.z;
        this.trailCount++;
        this.trail.geometry.setDrawRange(0, this.trailCount);
      }
      this.lastTrailPoint.set(s.x, s.y, s.z);
      this.trailAttribute.needsUpdate = true;
    }
    if (this.observerMode === 'closeup') {
      const controls = this.observerControls;
      const helicopter = isHelicopter(this.model);
      // Leave room for telemetry along the lower edge of the view.
      const focus = this.scratchCloseupFocus.copy(this.drone.position);
      focus.y -= envelope.radius * (helicopter ? 0.14 : 0.11);
      // Translate the orbit with the aircraft, preserving the user's zoom and azimuth.
      if (this.orbitNeedsReset) {
        const view = this.cachedObsRect;
        const aspect = Math.max(0.5, view.width / Math.max(1, view.height));
        const distance = ((helicopter ? 2.35 : 2.74) * envelope.radius) / Math.min(1.56, aspect);
        const offset = helicopter
          ? this.scratchCloseupOffset.set(-1, 0.26, -0.54)
          : this.scratchCloseupOffset.set(-0.52, 0.43, -1);
        this.observer.position
          .copy(
            offset
              .applyAxisAngle(WORLD_UP, fixedCamera ? -this.fpvChaseHeading : -s.heading)
              .setLength(distance),
          )
          .add(focus);
        this.orbitNeedsReset = false;
      } else this.observer.position.sub(controls.target).add(focus);
      controls.target.copy(focus);
      this.updateObserverControls();
    } else if (this.observerMode === 'follow') {
      const focus = this.followFocus(s, envelope);
      const focusMoved = this.observerControls.target.distanceToSquared(focus) > 1e-10;
      let posMoved = false;
      if (this.followCustom) {
        if (focusMoved) {
          this.observer.position.copy(focus).add(this.followOffset);
          posMoved = true;
        }
      } else {
        const desired = this.defaultFollowPosition(s, envelope);
        if (this.followNeedsSnap) {
          this.observer.position.copy(desired);
          this.followNeedsSnap = false;
          posMoved = true;
        } else {
          // Smooth changes in the chase angle, keeping translation locked to the
          // aircraft so reversing at speed never puts the camera in front of it.
          if (focusMoved) this.observer.position.sub(this.observerControls.target).add(focus);
          const distSq = this.observer.position.distanceToSquared(desired);
          if (distSq > 1e-8) {
            this.observer.position.lerp(desired, 1 - Math.exp(-3.71 * Math.min(frameDt, 0.05)));
            posMoved = true;
          } else if (distSq > 0) {
            this.observer.position.copy(desired);
          }
        }
      }
      if (focusMoved || posMoved) {
        this.observerControls.target.copy(focus);
        this.updateFollowPolarLimit(focus);
        this.updateObserverControls();
        if (this.followCustom) this.followOffset.copy(this.observer.position).sub(focus);
      }
    } else if (this.overview) {
      const b = this.map.bounds;
      // Fit the complete map above instruments that cover the bottom of this view.
      const view = this.cachedObsRect;
      const panel = this.cachedPanelRect ?? view;
      const height = Math.max(1, view.height);
      const width = Math.max(1, view.width);
      const covered =
        this.cachedPanelRect && panel.right > view.left && panel.left < view.right
          ? THREE.MathUtils.clamp(view.bottom - Math.max(view.top, panel.top), 0, height * 0.75)
          : 0;
      const available = height - covered;
      const tangent = Math.tan(THREE.MathUtils.degToRad(this.observer.fov / 2));
      const distance =
        ((Math.max(b.maxZ - b.minZ, (b.maxX - b.minX) / (width / available)) / (2 * tangent)) *
          1.12 *
          height) /
        available;
      const x = (b.minX + b.maxX) / 2;
      const z = (b.minZ + b.maxZ) / 2 + (distance * tangent * covered) / height;
      const ground = this.map.ground(0, 0);
      this.observer.position.set(x, distance + ground, z + 0.01);
      this.observer.lookAt(x, ground, z);
    }
    this.frustum.visible = this.direction.visible = this.trail.visible = showAids;
    this.droneMarker.visible = showAids && s.mode !== 'grounded';
    if (showAids) this.observer.layers.enable(2);
    else this.observer.layers.disable(2);
    const observerMoved =
      !Number.isFinite(this.lastObserverPos.x) ||
      this.observer.position.distanceToSquared(this.lastObserverPos) > 1e-10 ||
      1 - Math.abs(this.observer.quaternion.dot(this.lastObserverQuat)) > 1e-10;
    const traffic = this.environment.traffic;
    if (traffic) {
      const trafficCamMoved =
        !Number.isFinite(this.lastTrafficCam.x) ||
        this.camera.position.distanceToSquared(this.lastTrafficCam) > 4 ||
        this.observer.position.distanceToSquared(this.lastTrafficObs) > 4;
      if (trafficDt > 0 || trafficCamMoved) {
        this.environment.animationTime.value += trafficDt;
        const shadowsChanged = traffic.update(
          trafficDt,
          this.camera.position,
          this.observer.position,
          this.drone.position,
        );
        this.lastTrafficCam.copy(this.camera.position);
        this.lastTrafficObs.copy(this.observer.position);
        this.dirty = true;
        this.trafficShadowDirty ||= shadowsChanged;
      }
      if (this.trafficShadowDirty && this.renderer.shadowMap.enabled) {
        const shadow = this.renderer.shadowMap;
        if (shadow.needsUpdate || this.shadowThrottleElapsed >= 1 / 30) {
          shadow.needsUpdate = true;
          this.trafficShadowDirty = false;
          this.shadowThrottleElapsed = 0;
          this.dirty = true;
        }
      }
    }
    if (
      flightSeconds > 0 ||
      showAids !== this.lastShowAids ||
      s.x !== this.lastRenderX ||
      s.y !== this.lastRenderY ||
      s.z !== this.lastRenderZ ||
      (fixedCamera
        ? 1 - Math.abs(body.quaternion.dot(this.lastRenderQuat)) > 1e-10
        : s.heading !== this.lastRenderHeading ||
          s.pitch !== this.lastRenderPitch ||
          s.bank !== this.lastRenderBank) ||
      s.gimbal !== this.lastRenderGimbal ||
      s.mode !== this.lastRenderMode ||
      observerMoved
    ) {
      this.dirty = true;
      this.lastShowAids = showAids;
      this.lastRenderX = s.x;
      this.lastRenderY = s.y;
      this.lastRenderZ = s.z;
      if (fixedCamera) this.lastRenderQuat.copy(body.quaternion);
      this.lastRenderHeading = s.heading;
      this.lastRenderPitch = s.pitch;
      this.lastRenderBank = s.bank;
      this.lastRenderGimbal = s.gimbal;
      this.lastRenderMode = s.mode;
      this.lastObserverPos.copy(this.observer.position);
      this.lastObserverQuat.copy(this.observer.quaternion);
    }
  }
  render(): void {
    this.syncLayout();
    if (!this.dirty || this.preparing) return;
    this.dirty = false;
    if (this.cachedStageW <= 0 || this.cachedStageH <= 0) return;
    resizeRenderer(this.renderer, this.stage, this.cachedStageW, this.cachedStageH);
    this.renderer.setScissorTest(false);
    if (this.map.id === 'ateneo')
      this.districtShadows.bake(this.renderer, this.environment.group, this.sun);
    if (this.display) {
      const canvas = this.renderer.domElement;
      this.display.begin(this.renderer, canvas.width, canvas.height, this.clearColor);
    } else {
      this.renderer.setViewport(0, 0, this.cachedStageW, this.cachedStageH);
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(this.clearColor);
      this.renderer.clear();
    }
    this.renderer.setScissorTest(true);
    const stageBounds = this.cachedStageRect;
    const obsRect = this.cachedObsRect;
    const camRect = this.cachedCamRect;
    const fog = this.scene.fog;
    // Keep the same shader variants when switching to the campus overview.
    const density = fog instanceof THREE.FogExp2 ? fog.density : undefined;
    if (this.overview) {
      if (fog instanceof THREE.FogExp2) fog.density = 0;
      else this.scene.fog = null;
    }
    renderViewport(
      this.renderer,
      this.scene,
      this.observer,
      this.observerView,
      this.stage,
      stageBounds,
      obsRect,
    );
    this.scene.fog = fog;
    if (fog instanceof THREE.FogExp2 && density !== undefined) fog.density = density;
    renderViewport(
      this.renderer,
      this.scene,
      this.camera,
      this.cameraView,
      this.stage,
      stageBounds,
      camRect,
    );
    this.display?.present(this.renderer, this.cachedStageW, this.cachedStageH);
  }
  subjectInFrame(): boolean {
    if (
      this.hasFramingPose &&
      this.lastFramingPos.equals(this.camera.position) &&
      this.lastFramingQuat.equals(this.camera.quaternion) &&
      this.lastFramingAspect === this.camera.aspect
    )
      return this.framingResult;
    this.hasFramingPose = true;
    this.lastFramingPos.copy(this.camera.position);
    this.lastFramingQuat.copy(this.camera.quaternion);
    this.lastFramingAspect = this.camera.aspect;
    this.framingResult = this.checkSubjectInFrame();
    return this.framingResult;
  }
  private checkSubjectInFrame(): boolean {
    this.camera.updateMatrixWorld();
    const projected = this.scratchProjected.copy(this.environment.target).project(this.camera);
    if (
      Math.abs(projected.x) > 0.85 ||
      Math.abs(projected.y) > 0.8 ||
      projected.z < (this.display ? 0 : -1) ||
      projected.z > 1
    )
      return false;
    const delta = this.scratchDelta.copy(this.environment.target).sub(this.camera.position);
    const distance = delta.length();
    if (distance === 0) return false;
    this.ray.set(this.camera.position, this.scratchDirNorm.copy(delta).divideScalar(distance));
    this.ray.far = distance + 1;
    // Test the target subject first; if the ray hits it, check only for closer occluders.
    this.rayHits.length = 0;
    this.ray.intersectObject(this.environment.subject, true, this.rayHits);
    if (this.rayHits.length === 0) return false;
    const subjectDistance = this.rayHits[0].distance;
    this.rayHits.length = 0;
    this.ray.far = Math.max(0, subjectDistance - 1e-4);
    return !this.raycastObjectPruned(this.environment.group, this.environment.subject, true);
  }
  private photoBuffer(): THREE.WebGLRenderTarget {
    if (!this.photoTarget) {
      // Photos are final display output. In Three's WebGL renderer the
      // display-target flag selects the same tone mapping and sRGB programs
      // as the screen. RGBA8 avoids a second sRGB conversion by the GPU.
      this.photoTarget = flightBuffer(
        1280,
        720,
        this.display ? this.displaySamples : 4,
        !!this.display,
      );
    }
    return this.photoTarget;
  }
  async capture(): Promise<Blob> {
    const target = this.photoBuffer();
    const camera = this.camera.clone();
    if (this.display) setReverseProjection(camera);
    camera.aspect = 16 / 9;
    camera.updateProjectionMatrix();
    camera.layers.set(0);
    if (this.map.id === 'ateneo')
      this.districtShadows.bake(this.renderer, this.environment.group, this.sun);
    const pixels = new Uint8Array(1280 * 720 * 4);
    const previous = this.renderer.getRenderTarget();
    let readback;
    try {
      this.renderer.setRenderTarget(target);
      if (this.renderer.shadowMap.enabled && !this.hasShadowPose)
        this.renderer.shadowMap.needsUpdate = true;
      this.renderer.render(this.scene, camera);
      readback = this.renderer.readRenderTargetPixelsAsync(target, 0, 0, 1280, 720, pixels);
    } finally {
      // Release the target before yielding to the next animation frame.
      this.renderer.setRenderTarget(previous);
    }
    await readback;
    return encodePhoto(pixels, 1280, 720);
  }
}
