/* ModuHome room tool — segmentation worker.
   Runs SlimSAM-77 (Apache-2.0, huggingface.co/Xenova/slimsam-77-uniform) with ONNX Runtime Web (MIT), both stored in
   this folder. Everything happens on the visitor's device: the photo is never uploaded.
   Messages in:  {type:"init"} | {type:"embed", id, bitmap(ImageBitmap)} | {type:"mask", id, points:[[x,y,label]...]}
   Messages out: {type:"ready", ms} | {type:"embedded", id, ms} | {type:"mask", id, masks:[Float32Array(256*256)x3],
                  scores:[3], w:resizedW, h:resizedH, ms} | {type:"error", id, message} | {type:"progress", text} */
"use strict";
const BASE = self.location.href.replace(/js\/sam-worker\.js.*$/, "");
importScripts(BASE + "vendor/ort.wasm.min.js");
ort.env.wasm.wasmPaths = BASE + "vendor/";
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
ort.env.logLevel = "error";

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], S = 1024;
let enc = null, dec = null, emb = null, scale = 1, rw = 0, rh = 0;

const post = (m, t) => self.postMessage(m, t || []);

async function init() {
  const t0 = performance.now();
  post({ type: "progress", text: "model" });
  const opt = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  [enc, dec] = await Promise.all([
    ort.InferenceSession.create(BASE + "models/slimsam/vision_encoder_quantized.onnx", opt),
    ort.InferenceSession.create(BASE + "models/slimsam/prompt_encoder_mask_decoder_quantized.onnx", opt),
  ]);
  post({ type: "ready", ms: Math.round(performance.now() - t0), encIn: enc.inputNames, decIn: dec.inputNames,
         decOut: dec.outputNames, threads: ort.env.wasm.numThreads });
}

async function embed(id, bitmap) {
  const t0 = performance.now();
  scale = S / Math.max(bitmap.width, bitmap.height);
  rw = Math.round(bitmap.width * scale); rh = Math.round(bitmap.height * scale);
  const c = new OffscreenCanvas(S, S), g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(bitmap, 0, 0, rw, rh);
  bitmap.close && bitmap.close();
  const px = g.getImageData(0, 0, S, S).data, n = S * S, data = new Float32Array(3 * n);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    if (x >= rw || y >= rh) continue; // padding stays 0 (after normalisation), as in SamImageProcessor
    for (let ch = 0; ch < 3; ch++) data[ch * n + i] = (px[i * 4 + ch] / 255 - MEAN[ch]) / STD[ch];
  }
  const out = await enc.run({ [enc.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, S, S]) });
  emb = out;
  post({ type: "embedded", id, ms: Math.round(performance.now() - t0), w: rw, h: rh });
}

async function mask(id, points) {
  const t0 = performance.now();
  if (!emb) throw new Error("no image");
  const n = points.length, pts = new Float32Array(n * 2), lab = new BigInt64Array(n);
  points.forEach(([x, y, l], i) => { pts[i * 2] = x * scale; pts[i * 2 + 1] = y * scale; lab[i] = BigInt(l); });
  const feeds = {};
  for (const name of dec.inputNames) {
    if (name === "input_points") feeds[name] = new ort.Tensor("float32", pts, [1, 1, n, 2]);
    else if (name === "input_labels") feeds[name] = new ort.Tensor("int64", lab, [1, 1, n]);
    else if (emb[name]) feeds[name] = emb[name];
    else throw new Error("unexpected decoder input " + name);
  }
  const out = await dec.run(feeds);
  const pm = out.pred_masks, sc = out.iou_scores.data, side = pm.dims[pm.dims.length - 1], per = side * side;
  const masks = [0, 1, 2].map(k => pm.data.slice(k * per, (k + 1) * per));
  post({ type: "mask", id, masks, side, scores: Array.from(sc), w: rw, h: rh, ms: Math.round(performance.now() - t0) },
       masks.map(m => m.buffer));
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "init") await init();
    else if (m.type === "embed") await embed(m.id, m.bitmap);
    else if (m.type === "mask") await mask(m.id, m.points);
  } catch (err) {
    post({ type: "error", id: m.id, message: String(err && err.message || err) });
  }
};
