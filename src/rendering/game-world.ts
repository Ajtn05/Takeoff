import { renderViewport, resizeRenderer } from './viewport';
import * as THREE from 'three';
import { poseAircraft } from './airframe';
import { createDrone } from './drone';
import { gateZ, nextRushGate, type RushGate, type RushRun } from '../game/engine';

export class RushWorld {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.1, 320);
  private fpv = new THREE.PerspectiveCamera(64, 16 / 9, 0.01, 320);
  private renderer: THREE.WebGLRenderer;
  private drone = new THREE.Group();
  private aircraft = createDrone();
  private previousTime = 0;
  private gates = new Map<number, THREE.Group>();
  private sceneryData: { side: number; x: number; h: number; z: number }[] = [];
  private sceneryBuildings: THREE.InstancedMesh;
  private sceneryAccents: THREE.InstancedMesh;
  private stripes: THREE.InstancedMesh;
  private unitBox = new THREE.BoxGeometry(1, 1, 1);
  private beaconGeometry = new THREE.OctahedronGeometry(0.32);
  private instanceDummy = new THREE.Object3D();
  private targetPosition = new THREE.Vector3();
  private flightLine: THREE.Line;
  private wall = new THREE.MeshLambertMaterial({
    color: '#193942',
    transparent: true,
    opacity: 0.7,
  });
  private architecture = new THREE.MeshLambertMaterial({
    color: '#254b57',
  });
  private accent = new THREE.MeshBasicMaterial({ color: '#5aafa0' });
  private initializedCamera = false;
  private dirty = true;
  private lastDistance = NaN;
  private lastPoseX = NaN;
  private lastPoseY = NaN;
  private lastPoseZ = NaN;
  private lastPoseHeading = NaN;
  private lastPosePitch = NaN;
  private lastPoseBank = NaN;
  private lastPoseGimbal = NaN;
  private lastPhase = '';
  private layoutDirty = true;
  private cachedStageW = 0;
  private cachedStageH = 0;
  private cachedStageRect?: DOMRect;
  private cachedInsetRect?: DOMRect;

  constructor(
    private stage: HTMLElement,
    private inset: HTMLElement,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.domElement.setAttribute(
      'aria-label',
      'Flight Rush endless course · third-person follow drone view',
    );
    stage.prepend(this.renderer.domElement);
    const invalidateLayout = () => {
      this.layoutDirty = true;
      this.dirty = true;
    };
    this.renderer.domElement.addEventListener('webglcontextrestored', invalidateLayout);
    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(invalidateLayout);
      resizeObserver.observe(stage);
      resizeObserver.observe(inset);
    }
    window.addEventListener('resize', invalidateLayout, { passive: true });
    this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('rush-context-lost'));
    });
    this.scene.background = new THREE.Color('#122b39');
    this.scene.fog = new THREE.Fog('#122b39', 55, 225);
    this.scene.add(new THREE.HemisphereLight('#b9eee5', '#203f53', 2.4));
    const sun = new THREE.DirectionalLight('#ffe2b5', 2.8);
    sun.position.set(-20, 45, 15);
    this.scene.add(sun);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 340),
      new THREE.MeshLambertMaterial({ color: '#183c49' }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.03, -125);
    this.scene.add(ground);
    const horizon = new THREE.Mesh(
      new THREE.PlaneGeometry(1000, 1000),
      new THREE.MeshLambertMaterial({ color: '#102733' }),
    );
    horizon.rotation.x = -Math.PI / 2;
    horizon.position.y = -0.12;
    this.scene.add(horizon);
    this.stripes = new THREE.InstancedMesh(this.unitBox, this.accent, 42);
    this.stripes.frustumCulled = false;
    this.scene.add(this.stripes);
    for (const x of [-14, 14]) this.box([0.12, 0.12, 330], this.accent, [x, 0.06, -125]);
    this.sceneryBuildings = new THREE.InstancedMesh(this.unitBox, this.architecture, 32);
    this.sceneryAccents = new THREE.InstancedMesh(this.unitBox, this.accent, 32);
    this.sceneryBuildings.frustumCulled = false;
    this.sceneryAccents.frustumCulled = false;
    for (let i = 0; i < 32; i++) {
      const side = i % 2 ? 1 : -1;
      const h = 9 + ((i * 17) % 24);
      const x = side * (19 + (i % 3) * 5);
      const z = -i * 11;
      this.sceneryData.push({ side, x, h, z });
    }
    this.scene.add(this.sceneryBuildings, this.sceneryAccents);
    this.drone.add(this.aircraft.body);
    this.scene.add(this.drone);
    this.camera.layers.enable(1);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    lineGeometry.setAttribute('lineDistance', new THREE.BufferAttribute(new Float32Array(2), 1));
    this.flightLine = new THREE.Line(
      lineGeometry,
      new THREE.LineDashedMaterial({
        color: '#bcecaa',
        dashSize: 0.7,
        gapSize: 0.6,
        transparent: true,
        opacity: 0.4,
      }),
    );
    this.flightLine.frustumCulled = false;
    this.scene.add(this.flightLine);
  }
  private box(
    size: [number, number, number],
    material: THREE.Material,
    at: [number, number, number],
    parent: THREE.Object3D = this.scene,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.unitBox, material);
    mesh.scale.set(...size);
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }
  private makeGate(gate: RushGate): THREE.Group {
    const group = new THREE.Group();
    const move = gate.maneuver;
    const w = gate.width;
    const h = gate.height;
    const edge = new THREE.MeshBasicMaterial({ color: '#c3f0a6' });
    group.userData.edge = edge;
    const left = move.x - w / 2;
    const right = move.x + w / 2;
    const bottom = move.y - h / 2;
    const top = move.y + h / 2;
    this.box([left + 14, 18, 0.24], this.wall, [(-14 + left) / 2, 9, 0], group);
    this.box([14 - right, 18, 0.24], this.wall, [(14 + right) / 2, 9, 0], group);
    this.box([w, bottom, 0.24], this.wall, [move.x, bottom / 2, 0], group);
    this.box([w, 18 - top, 0.24], this.wall, [move.x, (18 + top) / 2, 0], group);
    for (const y of [bottom, top]) this.box([w + 0.2, 0.12, 0.32], edge, [move.x, y, 0], group);
    for (const x of [left, right]) this.box([0.12, h, 0.32], edge, [x, move.y, 0], group);
    const beacon = new THREE.Mesh(this.beaconGeometry, edge);
    beacon.position.set(move.x, move.y, 0);
    group.add(beacon);
    group.userData.beacon = beacon;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#102934ee';
    ctx.beginPath();
    ctx.roundRect(0, 0, 512, 128, 16);
    ctx.fill();
    ctx.fillStyle = '#d7f1df';
    ctx.font = '600 32px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(`${String(gate.id + 1).padStart(2, '0')}  ${move.label.toUpperCase()}`, 256, 54);
    ctx.font = '24px system-ui';
    ctx.fillStyle = '#a8cbc8';
    ctx.fillText(move.key, 256, 98);
    const label = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false }),
    );
    label.position.set(move.x, top + 1.0, 0.5);
    label.scale.set(7, 1.75, 1);
    group.add(label);
    this.scene.add(group);
    return group;
  }
  resetCamera(): void {
    this.initializedCamera = false;
    this.dirty = true;
  }
  update(run: RushRun, dt: number, time: number): void {
    const s = run.drone;
    this.targetPosition.set(s.x * 0.65 + 0.6, Math.max(4.5, s.y + 1.8), s.z + 3.6);
    const cameraConverged =
      this.initializedCamera && this.camera.position.distanceToSquared(this.targetPosition) < 1e-6;
    // Gate results advance with simulation time. Restarting resets the camera.
    if (
      cameraConverged &&
      run.distance === this.lastDistance &&
      time === this.previousTime &&
      s.x === this.lastPoseX &&
      s.y === this.lastPoseY &&
      s.z === this.lastPoseZ &&
      s.heading === this.lastPoseHeading &&
      s.pitch === this.lastPosePitch &&
      s.bank === this.lastPoseBank &&
      s.gimbal === this.lastPoseGimbal &&
      run.phase === this.lastPhase
    ) {
      return;
    }
    this.dirty = true;
    this.lastPoseX = s.x;
    this.lastPoseY = s.y;
    this.lastPoseZ = s.z;
    this.lastPoseHeading = s.heading;
    this.lastPosePitch = s.pitch;
    this.lastPoseBank = s.bank;
    this.lastPoseGimbal = s.gimbal;
    this.lastPhase = run.phase;

    this.drone.position.set(s.x, s.y, s.z);
    this.drone.rotation.y = -s.heading;
    poseAircraft(this.aircraft, s, (time - this.previousTime) / 1000);
    this.previousTime = time;
    // Chase position follows the aircraft; the forward view stays on the approaching course during yaw exercises.
    if (!this.initializedCamera) {
      this.camera.position.copy(this.targetPosition);
      this.initializedCamera = true;
    } else this.camera.position.lerp(this.targetPosition, 1 - Math.exp(-6 * dt));
    this.camera.lookAt(s.x * 0.7, s.y + 0.4, s.z - 14);
    this.aircraft.gimbal.getWorldPosition(this.fpv.position);
    this.fpv.rotation.set(THREE.MathUtils.degToRad(s.gimbal), -s.heading, 0, 'YXZ');
    if (run.distance !== this.lastDistance) {
      this.lastDistance = run.distance;
      const dummy = this.instanceDummy;
      dummy.rotation.set(0, 0, 0);
      for (let i = 0; i < this.sceneryData.length; i++) {
        const { side, x, h, z } = this.sceneryData[i];
        const gz = ((((run.distance + z + 300) % 352) + 352) % 352) - 300;
        dummy.position.set(x, h / 2, gz);
        dummy.scale.set(6, h, 7);
        dummy.updateMatrix();
        this.sceneryBuildings.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x - side * 3.02, h / 2, gz + 3.55);
        dummy.scale.set(0.07, h * 0.8, 0.1);
        dummy.updateMatrix();
        this.sceneryAccents.setMatrixAt(i, dummy.matrix);
      }
      this.sceneryBuildings.instanceMatrix.needsUpdate = true;
      this.sceneryAccents.instanceMatrix.needsUpdate = true;
      dummy.scale.set(0.1, 0.03, 2.6);
      for (let i = 0; i < 42; i++) {
        dummy.position.set(0, 0, ((run.distance + i * 8) % 336) - 300);
        dummy.updateMatrix();
        this.stripes.setMatrixAt(i, dummy.matrix);
      }
      this.stripes.instanceMatrix.needsUpdate = true;
    }
    const next = nextRushGate(run);
    for (const [id, group] of this.gates) {
      if (run.gates.some((gate) => gate.id === id)) continue;
      group.traverse((object) => {
        if (object instanceof THREE.Sprite) {
          object.material.map?.dispose();
          object.material.dispose();
        }
      });
      (group.userData.edge as THREE.Material).dispose();
      this.scene.remove(group);
      this.gates.delete(id);
    }
    for (const gate of run.gates) {
      let group = this.gates.get(gate.id);
      if (!group) {
        group = this.makeGate(gate);
        this.gates.set(gate.id, group);
      }
      group.position.z = gateZ(run, gate);
      const color =
        gate.result === 'clear'
          ? '#92ebaf'
          : gate.result === 'miss'
            ? '#ef8c70'
            : next?.id === gate.id
              ? '#c3f0a6'
              : '#498d8b';
      (group.userData.edge as THREE.MeshBasicMaterial).color.set(color);
      const beacon = group.userData.beacon as THREE.Mesh;
      beacon.rotation.y = time * 0.001;
      beacon.rotation.z = Math.PI / 4;
      beacon.visible = !gate.result && (gate.maneuver.photo || next?.id === gate.id);
    }
    this.flightLine.visible = !!next && run.phase !== 'over';
    if (next) {
      const points = this.flightLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      points.setXYZ(0, s.x, s.y, s.z - 0.4);
      points.setXYZ(1, next.maneuver.x, next.maneuver.y, gateZ(run, next));
      points.needsUpdate = true;
      const distances = this.flightLine.geometry.getAttribute(
        'lineDistance',
      ) as THREE.BufferAttribute;
      distances.setX(0, 0);
      distances.setX(
        1,
        Math.hypot(next.maneuver.x - s.x, next.maneuver.y - s.y, gateZ(run, next) - s.z + 0.4),
      );
      distances.needsUpdate = true;
    }
  }
  render(): void {
    if (!this.dirty && !this.layoutDirty && this.cachedStageRect) return;
    this.dirty = false;
    if (this.layoutDirty || !this.cachedStageRect) {
      this.layoutDirty = false;
      this.cachedStageW = this.stage.clientWidth;
      this.cachedStageH = this.stage.clientHeight;
      this.cachedStageRect = this.stage.getBoundingClientRect();
      this.cachedInsetRect = this.inset.hidden ? undefined : this.inset.getBoundingClientRect();
    }
    if (this.cachedStageW <= 0 || this.cachedStageH <= 0) return;
    resizeRenderer(this.renderer, this.stage, this.cachedStageW, this.cachedStageH);
    const stageBounds = this.cachedStageRect;
    this.renderer.setScissorTest(false);
    renderViewport(
      this.renderer,
      this.scene,
      this.camera,
      this.stage,
      this.stage,
      stageBounds,
      stageBounds,
    );
    if (!this.inset.hidden) {
      const insetBounds =
        this.cachedInsetRect ?? (this.cachedInsetRect = this.inset.getBoundingClientRect());
      this.renderer.setScissorTest(true);
      renderViewport(
        this.renderer,
        this.scene,
        this.fpv,
        this.inset,
        this.stage,
        stageBounds,
        insetBounds,
      );
    }
  }
}
