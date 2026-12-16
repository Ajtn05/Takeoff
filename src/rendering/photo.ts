let encoderWorker: Worker | undefined;
let workerFailed = false;
let workerVerified = false;
let nextJobId = 1;
type EncodeResult = { id: number; blob: Blob } | { id: number; buffer: ArrayBuffer };
const pendingJobs = new Map<number, (result: EncodeResult | undefined) => void>();

function getEncoderWorker(): Worker | undefined {
  if (workerFailed || typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined')
    return undefined;
  if (encoderWorker) return encoderWorker;
  try {
    const worker = new Worker(new URL('./photo-encoder.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<EncodeResult>) => {
      const resolve = pendingJobs.get(event.data.id);
      if (!resolve) return;
      pendingJobs.delete(event.data.id);
      if ('blob' in event.data) workerVerified = true;
      resolve(event.data);
    };
    const failAll = () => {
      workerFailed = true;
      encoderWorker?.terminate();
      encoderWorker = undefined;
      for (const resolve of pendingJobs.values()) resolve(undefined);
      pendingJobs.clear();
    };
    worker.onerror = failAll;
    worker.onmessageerror = failAll;
    encoderWorker = worker;
    return worker;
  } catch {
    workerFailed = true;
    return undefined;
  }
}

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
  let buffer = pixels.buffer;
  const worker = getEncoderWorker();
  if (worker) {
    const id = nextJobId++;
    const canTransfer = workerVerified;
    const result = await new Promise<EncodeResult | undefined>((resolve) => {
      pendingJobs.set(id, resolve);
      try {
        const request = { id, width, height, buffer };
        if (canTransfer) {
          worker.postMessage(request, [buffer]);
        } else {
          // Keep our copy for the fallback on the first shot in case OffscreenCanvas fails.
          worker.postMessage(request);
        }
      } catch {
        pendingJobs.delete(id);
        resolve(undefined);
      }
    });
    if (result && 'blob' in result) return result.blob;
    if (result) buffer = result.buffer;
  }
  if (buffer.byteLength === 0)
    throw new Error('Photo encoding was interrupted. Take another photo.');
  const image = new ImageData(new Uint8ClampedArray(buffer), width, height);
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
