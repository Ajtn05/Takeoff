// PNG compression otherwise waits for idle time on the same thread that
// is driving both flight views. This worker only owns a single exposure.
self.onmessage = async ({ data }: MessageEvent<ImageData>) => {
  try {
    const canvas = new OffscreenCanvas(data.width, data.height);
    canvas.getContext('2d')!.putImageData(data, 0, 0);
    self.postMessage(await canvas.convertToBlob({ type: 'image/png' }));
  } catch {
    self.postMessage(null);
  }
};
