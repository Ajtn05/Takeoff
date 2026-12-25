import * as THREE from 'three';

export function createFlightRenderer() {
  const canvas = document.createElement('canvas');
  const attributes = {
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  } as const;
  const context = canvas.getContext('webgl2', attributes) as WebGL2RenderingContext | null;
  if (!context) throw new Error('WebGL 2 is unavailable');
  const clipControl = context.getExtension('EXT_clip_control');
  // Reverse depth needs a floating-point attachment to preserve road markings
  // and other closely spaced surfaces across the long camera range.
  const supportedSamples = (format: number): Int32Array =>
    context.getInternalformatParameter(context.RENDERBUFFER, format, context.SAMPLES);
  const colorSamples = clipControl ? supportedSamples(context.RGBA8) : new Int32Array();
  const depthSamples = clipControl
    ? supportedSamples(context.DEPTH_COMPONENT32F)
    : new Int32Array();
  const samples = depthSamples.find((count) => count <= 4 && colorSamples.includes(count)) ?? 0;
  const reversedDepthBuffer = samples > 0;
  const renderer = new THREE.WebGLRenderer({
    ...attributes,
    canvas,
    context,
    reversedDepthBuffer,
    logarithmicDepthBuffer: !reversedDepthBuffer,
  });
  return { renderer, samples };
}

export function setReverseProjection(camera: THREE.PerspectiveCamera | THREE.OrthographicCamera) {
  if (camera.reversedDepth) return;
  // Three sets this flag upon its first draw. Set it before culling or using
  // the camera's projection for the CPU-side shadow matrix.
  Object.assign(camera, { _reversedDepth: true });
  camera.updateProjectionMatrix();
}

export function flightBuffer(width: number, height: number, samples: number, reverse: boolean) {
  return Object.assign(
    new THREE.WebGLRenderTarget(width, height, {
      internalFormat: 'RGBA8',
      colorSpace: THREE.SRGBColorSpace,
      samples,
      depthTexture: reverse ? new THREE.DepthTexture(width, height, THREE.FloatType) : null,
      resolveDepthBuffer: false,
    }),
    { isXRRenderTarget: true },
  );
}

export class FlightDisplay {
  readonly target: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private clearScene = new THREE.Scene();
  private clearColor = new THREE.Color();
  private camera = new THREE.OrthographicCamera();
  private needsClear = true;

  constructor(samples: number) {
    this.target = flightBuffer(1, 1, samples, true);
    this.clearScene.background = this.clearColor;
    // The viewport shaders already write display sRGB to the RGBA8 target.
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { view: { value: this.target.texture } },
        depthTest: false,
        depthWrite: false,
        vertexShader: `
          varying vec2 screenUv;
          void main() {
            screenUv = uv;
            gl_Position = vec4(position.xy, 0.5, 1.0);
          }`,
        fragmentShader: `
          uniform sampler2D view;
          varying vec2 screenUv;
          void main() { gl_FragColor = texture2D(view, screenUv); }`,
      }),
    );
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  invalidate() {
    this.needsClear = true;
  }

  begin(
    renderer: THREE.WebGLRenderer,
    width: number,
    height: number,
    clearColor: THREE.ColorRepresentation = '#0d2631',
  ) {
    if (this.target.width !== width || this.target.height !== height) {
      this.target.setSize(width, height);
      this.needsClear = true;
    }
    this.target.viewport.set(0, 0, width, height);
    this.target.scissor.set(0, 0, width, height);
    this.target.scissorTest = false;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(clearColor, 1);
    if (this.needsClear) {
      this.needsClear = false;
      this.clearColor.set(clearColor);
      // Clearing a multisampled target only clears its MSAA renderbuffer;
      // subsequent scissored viewport renders resolve only their subrects into
      // target.texture because gl.blitFramebuffer clips to GL_SCISSOR_TEST.
      // Render an empty un-scissored pass so unused margins get the clear color.
      renderer.render(this.clearScene, this.camera);
    } else {
      renderer.clear();
    }
  }

  present(renderer: THREE.WebGLRenderer, width: number, height: number) {
    renderer.setViewport(0, 0, width, height);
    renderer.setScissorTest(false);
    // setRenderTarget(null) floors viewport*dpr to match setSize's buffer dimensions.
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }
}
