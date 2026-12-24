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
  const target = renderer.getRenderTarget();
  if (target) {
    // Keep the render target's own viewport/scissor in sync so Three's
    // shadowMap.render() restores this subrect instead of the full canvas.
    const pixelRatio = renderer.getPixelRatio();
    const px = Math.floor(x * pixelRatio);
    const py = Math.floor(y * pixelRatio);
    const pw = Math.floor(bounds.width * pixelRatio);
    const ph = Math.floor(bounds.height * pixelRatio);
    if (pw <= 0 || ph <= 0) return;
    target.viewport.set(px, py, pw, ph);
    target.scissor.set(px, py, pw, ph);
    target.scissorTest = renderer.getScissorTest();
    renderer.setRenderTarget(target);
  } else {
    renderer.setViewport(x, y, bounds.width, bounds.height);
    renderer.setScissor(x, y, bounds.width, bounds.height);
    // setViewport/setScissor round while setRenderTarget(null) (called by
    // shadowMap.render()) floors; apply the floored rect on every frame so
    // shadow updates cannot shift subrects by 1 physical pixel.
    renderer.setRenderTarget(null);
  }
  const aspect = bounds.width / bounds.height;
  if (camera.aspect !== aspect) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  renderer.render(scene, camera);
}
