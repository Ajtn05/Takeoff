import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { FlightDisplay } from '../src/rendering/flight-renderer';
import { renderViewport } from '../src/rendering/viewport';

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON() {
      return this;
    },
  } as DOMRect;
}

test('renderViewport syncs offscreen render target viewport, scissor and scissorTest before rendering', () => {
  const target = new THREE.WebGLRenderTarget(1200, 900);
  const boundTargets: (THREE.WebGLRenderTarget | null)[] = [];
  let renderedViewport: THREE.Vector4 | undefined;
  let renderedScissor: THREE.Vector4 | undefined;
  let renderedScissorTest: boolean | undefined;

  const renderer = {
    getRenderTarget: () => target,
    getPixelRatio: () => 1.5,
    getScissorTest: () => true,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      boundTargets.push(next);
    },
    render: () => {
      renderedViewport = target.viewport.clone();
      renderedScissor = target.scissor.clone();
      renderedScissorTest = target.scissorTest;
    },
  } as unknown as THREE.WebGLRenderer;

  const camera = new THREE.PerspectiveCamera(64, 1, 0.01, 1000);
  const scene = new THREE.Scene();
  const stageBounds = rect(0, 0, 800, 600);
  const viewBounds = rect(0, 75, 800, 450);

  renderViewport(
    renderer,
    scene,
    camera,
    {} as HTMLElement,
    {} as HTMLElement,
    stageBounds,
    viewBounds,
  );

  assert.deepEqual(boundTargets, [target]);
  assert.deepEqual(renderedViewport?.toArray(), [0, 112, 1200, 675]);
  assert.deepEqual(renderedScissor?.toArray(), [0, 112, 1200, 675]);
  assert.equal(renderedScissorTest, true);
  assert.equal(camera.aspect, 800 / 450);
  target.dispose();
});

test('renderViewport reapplies default framebuffer target so floored viewport matches shadow restore', () => {
  const calls: string[] = [];
  const renderer = {
    getRenderTarget: () => null,
    setViewport: (x: number, y: number, w: number, h: number) => {
      calls.push(`viewport:${x},${y},${w},${h}`);
    },
    setScissor: (x: number, y: number, w: number, h: number) => {
      calls.push(`scissor:${x},${y},${w},${h}`);
    },
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      calls.push(`target:${next === null ? 'null' : 'fbo'}`);
    },
    render: () => {
      calls.push('render');
    },
  } as unknown as THREE.WebGLRenderer;

  const camera = new THREE.PerspectiveCamera(64, 1, 0.01, 1000);
  renderViewport(
    renderer,
    new THREE.Scene(),
    camera,
    {} as HTMLElement,
    {} as HTMLElement,
    rect(0, 0, 800, 600),
    rect(0, 75, 800, 450),
  );

  assert.deepEqual(calls, [
    'viewport:0,75,800,450',
    'scissor:0,75,800,450',
    'target:null',
    'render',
  ]);
});

test('FlightDisplay resolves full clear pass on startup, resize, and layout invalidation', () => {
  const display = new FlightDisplay(4);
  const events: string[] = [];
  const renderer = {
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      assert.equal(next, display.target);
      events.push(
        `target:${display.target.viewport.toArray().join(',')}:${display.target.scissorTest}`,
      );
    },
    setClearColor: (color: THREE.ColorRepresentation, alpha?: number) => {
      events.push(`color:${String(color)}:${alpha}`);
    },
    render: (scene: THREE.Scene) => {
      assert.equal(display.target.scissorTest, false);
      assert.equal(scene.children.length, 0);
      assert.ok(scene.background instanceof THREE.Color);
      events.push(`resolve:#${scene.background.getHexString()}`);
    },
    clear: () => {
      events.push('clear');
    },
  } as unknown as THREE.WebGLRenderer;

  display.begin(renderer, 1440, 1050, '#0d2631');
  display.target.scissorTest = true;
  display.begin(renderer, 1440, 1050, '#0d2631');
  display.invalidate();
  display.begin(renderer, 1440, 1050, '#0d2631');
  display.begin(renderer, 1280, 720, '#0d2631');

  assert.deepEqual(events, [
    'target:0,0,1440,1050:false',
    'color:#0d2631:1',
    'resolve:#0d2631',
    'target:0,0,1440,1050:false',
    'color:#0d2631:1',
    'clear',
    'target:0,0,1440,1050:false',
    'color:#0d2631:1',
    'resolve:#0d2631',
    'target:0,0,1280,720:false',
    'color:#0d2631:1',
    'resolve:#0d2631',
  ]);
  display.target.dispose();
});
