// PNG compression otherwise waits for idle time on the same thread that
// is driving both flight views.
interface EncodeRequest {
  id: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
}

let canvas: OffscreenCanvas | undefined;
let context: OffscreenCanvasRenderingContext2D | null = null;

self.onmessage = async ({ data }: MessageEvent<EncodeRequest>) => {
  try {
    if (!canvas || canvas.width !== data.width || canvas.height !== data.height) {
      canvas = new OffscreenCanvas(data.width, data.height);
      context = canvas.getContext('2d');
    }
    const image = new ImageData(new Uint8ClampedArray(data.buffer), data.width, data.height);
    context!.putImageData(image, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    self.postMessage({ id: data.id, blob });
  } catch {
    self.postMessage({ id: data.id, buffer: data.buffer }, { transfer: [data.buffer] });
  }
};
