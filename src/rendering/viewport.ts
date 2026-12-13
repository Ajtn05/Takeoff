import * as THREE from 'three';

const rendererSize = new THREE.Vector2();

export function resizeRenderer(
  renderer: THREE.WebGLRenderer,
  stage: HTMLElement,
  width = stage.clientWidth,
  height = stage.clientHeight,
): void {
  const size = renderer.getSize(rendererSize);
  if (size.x !== width || size.y !== height) {
    renderer.setSize(width, height, false);
  }
}

export function renderViewport(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  view: HTMLElement,
  stage: HTMLElement,
  stageBounds?: DOMRect,
  viewBounds?: DOMRect,
): void {
  const bounds = viewBounds ?? view.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const stageRect = stageBounds ?? stage.getBoundingClientRect();
  const x = bounds.left - stageRect.left;
  const y = stageRect.bottom - bounds.bottom;
  renderer.setViewport(x, y, bounds.width, bounds.height);
  renderer.setScissor(x, y, bounds.width, bounds.height);
  const aspect = bounds.width / bounds.height;
  if (camera.aspect !== aspect) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  renderer.render(scene, camera);
}
