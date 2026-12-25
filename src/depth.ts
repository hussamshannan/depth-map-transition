/** Depth maps in the browser, for pictures you only get at run time, such as a visitor's upload. */

export interface DepthOptions {
  /** Where to get the model. Host the file yourself for production. */
  model?: string | ArrayBuffer;
  /** Folder with onnxruntime-web's .wasm and .mjs files. Default: the matching version on jsDelivr. */
  wasmPaths?: string;
  /** Bytes of the model received so far, and the total when the server says it. */
  onProgress?: (received: number, total: number | null) => void;
}

/** Depth Anything V2 Small, 8 bit, about 27 MB, Apache 2.0. */
export const MODEL_URL = 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx';

const PATCH = 14;
const LONG_SIDE = 672;

type Ort = typeof import('onnxruntime-web');
type Session = import('onnxruntime-web').InferenceSession;
let started: Promise<{ ort: Ort; session: Session }> | null = null;

async function start(options: DepthOptions) {
  const ort: Ort = await import('onnxruntime-web');
  ort.env.wasm.numThreads = 1; // more threads need cross-origin isolation headers
  ort.env.wasm.proxy = true; // work in a web worker, so the page stays responsive
  ort.env.wasm.wasmPaths = options.wasmPaths ?? `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions.web}/dist/`;
  let bytes: Uint8Array;
  if (options.model instanceof ArrayBuffer) bytes = new Uint8Array(options.model);
  else {
    const response = await fetch(options.model ?? MODEL_URL);
    if (!response.ok || !response.body) throw new Error(`depth-map-transition: the depth model answered ${response.status}`);
    const total = Number(response.headers.get('content-length')) || null;
    const parts: Uint8Array[] = [];
    let received = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      received += value.length;
      options.onProgress?.(received, total);
    }
    bytes = new Uint8Array(received);
    let at = 0;
    for (const part of parts) { bytes.set(part, at); at += part.length; }
  }
  return { ort, session: await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }) };
}

/**
 * Make a depth map for a picture: white is near, black is far. The picture never leaves the browser.
 * The first call downloads the model; later calls reuse it, and only the first call's options count.
 */
export async function estimateDepth(source: HTMLImageElement | HTMLCanvasElement | ImageBitmap, options: DepthOptions = {}): Promise<HTMLCanvasElement> {
  started ??= start(options).catch((error) => { started = null; throw error; });
  const { ort, session } = await started;
  const [sw, sh] = 'naturalWidth' in source ? [source.naturalWidth, source.naturalHeight] : [source.width, source.height];
  const z = LONG_SIDE / Math.max(sw, sh);
  const w = Math.max(PATCH, Math.round((sw * z) / PATCH) * PATCH);
  const h = Math.max(PATCH, Math.round((sh * z) / PATCH) * PATCH);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const x = canvas.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, w, h);
  x.imageSmoothingQuality = 'high';
  x.drawImage(source, 0, 0, w, h);
  const pixels = x.getImageData(0, 0, w, h);
  const n = w * h;
  const input = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    input[i] = (pixels.data[i * 4]! / 255 - 0.485) / 0.229;
    input[i + n] = (pixels.data[i * 4 + 1]! / 255 - 0.456) / 0.224;
    input[i + 2 * n] = (pixels.data[i * 4 + 2]! / 255 - 0.406) / 0.225;
  }
  const result = await session.run({ [session.inputNames[0]!]: new ort.Tensor('float32', input, [1, 3, h, w]) });
  const depth = result[session.outputNames[0]!]!.data as Float32Array;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of depth) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < n; i++) {
    const v = ((depth[i]! - lo) / (hi - lo || 1)) * 255;
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = v;
    pixels.data[i * 4 + 3] = 255;
  }
  x.putImageData(pixels, 0, 0);
  return canvas;
}
