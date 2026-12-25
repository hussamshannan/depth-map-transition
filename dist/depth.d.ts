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
export declare const MODEL_URL = "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx";
/**
 * Make a depth map for a picture: white is near, black is far. The picture never leaves the browser.
 * The first call downloads the model; later calls reuse it, and only the first call's options count.
 */
export declare function estimateDepth(source: HTMLImageElement | HTMLCanvasElement | ImageBitmap, options?: DepthOptions): Promise<HTMLCanvasElement>;
