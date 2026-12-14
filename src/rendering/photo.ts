// Every exposure owns its readback buffer. Two quick captures can finish
// independently, even when the map or the live camera changes in between.
export async function encodePhoto(pixels: Uint8Array<ArrayBuffer>, width: number, height: number) {
  // WebGL starts at the lower left. Flip in place with one row of scratch.
  const stride = width * 4;
  const row = new Uint8Array(stride);
  for (
    let top = 0, bottom = pixels.length - stride;
    top < bottom;
    top += stride, bottom -= stride
  ) {
    row.set(pixels.subarray(top, top + stride));
    pixels.copyWithin(top, bottom, bottom + stride);
    pixels.set(row, bottom);
  }
  const image = new ImageData(new Uint8ClampedArray(pixels.buffer), width, height);
  if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
    let worker: Worker | undefined;
    try {
      worker = new Worker(new URL('./photo-encoder.worker.ts', import.meta.url), {
        type: 'module',
      });
      const job = worker;
      const png = await new Promise<Blob | null>((resolve) => {
        job.onmessage = (event: MessageEvent<Blob | null>) => resolve(event.data);
        job.onerror = job.onmessageerror = () => resolve(null);
        // Keep our copy for the fallback in case the worker cannot create a canvas.
        job.postMessage(image);
      });
      if (png) return png;
    } catch {
      // Some browsers restrict background workers even when the API exists.
    } finally {
      worker?.terminate();
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Photo could not be saved'))),
      'image/png',
    ),
  );
}
