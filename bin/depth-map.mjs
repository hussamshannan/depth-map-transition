#!/usr/bin/env node
// Makes depth maps for photos and packed depth videos for clips.
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

const MODEL = 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx';
const HELP = `depth-map: make depth maps for depth-map-transition

  npx depth-map photo.jpg other.png      photo.depth.jpg and other.depth.jpg
  npx depth-map clip.mp4                 clip.depth.mp4, picture and depth in one file (needs ffmpeg)

  -o, --out <folder>     where to write (default: next to the source)
  -f, --force            make the file again even if it exists
      --model <file>     use this .onnx model instead of downloading one
      --seconds <n>      length of the clip to use (default 5)
      --start <n>        where in the clip to start (default 0)
      --fps <n>          frame rate of the result (default 24)
  -h, --help`;
const VIDEO = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);
const fail = (message) => { console.error(message); process.exit(1); };

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { out: { type: 'string', short: 'o' }, force: { type: 'boolean', short: 'f' }, model: { type: 'string' }, seconds: { type: 'string', default: '5' }, start: { type: 'string', default: '0' }, fps: { type: 'string', default: '24' }, help: { type: 'boolean', short: 'h' } } });
} catch (error) { fail(`${error.message}\n\n${HELP}`); }
const { values: opt, positionals: files } = args;
if (opt.help || !files.length) { console.log(HELP); process.exit(opt.help ? 0 : 1); }
const seconds = Number(opt.seconds), begin = Number(opt.start), fps = Number(opt.fps);
if (!(seconds > 0) || !(begin >= 0) || !(fps > 0)) fail('--seconds, --start and --fps need to be numbers.');

const need = async (name) => { try { return await import(name); } catch { return fail(`This command needs ${name}. Install both helpers with:\n\n  npm install --save-dev onnxruntime-node sharp`); } };
const ort = await need('onnxruntime-node');
const sharp = (await need('sharp')).default;
const exists = (path) => stat(path).then(() => true, () => false);

async function model() {
  if (opt.model) return opt.model;
  const path = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'depth-map-transition', 'depth-anything-v2-small-int8.onnx');
  if (await exists(path)) return path;
  console.log('Downloading the depth model, about 27 MB, this time only');
  const response = await fetch(MODEL).catch((error) => fail(`Could not download the model: ${error.cause?.message ?? error.message}\nDownload it yourself and pass it with --model:\n${MODEL}`));
  if (!response.ok) fail(`The model server answered ${response.status}.`);
  await mkdir(dirname(path), { recursive: true });
  await pipeline(Readable.fromWeb(response.body), createWriteStream(path + '.part'));
  await rename(path + '.part', path);
  return path;
}
const session = await ort.InferenceSession.create(await model());

/** rgb: raw 8 bit RGB, w x h, both multiples of 14. Returns raw model depth. */
async function infer(rgb, w, h) {
  const n = w * h, x = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    x[i] = (rgb[i * 3] / 255 - 0.485) / 0.229;
    x[i + n] = (rgb[i * 3 + 1] / 255 - 0.456) / 0.224;
    x[i + 2 * n] = (rgb[i * 3 + 2] / 255 - 0.406) / 0.225;
  }
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, h, w]) });
  return Float32Array.from(out[session.outputNames[0]].data);
}
const fit = (w, h, long) => { const z = long / Math.max(w, h); return [w, h].map((v) => Math.max(14, Math.round((v * z) / 14) * 14)); };

async function photo(file, target) {
  const upright = await sharp(file).rotate().flatten({ background: '#fff' }).toColourspace('srgb').toBuffer({ resolveWithObject: true });
  const [w, h] = fit(upright.info.width, upright.info.height, 924);
  const rgb = await sharp(upright.data).removeAlpha().resize(w, h, { fit: 'fill' }).raw().toBuffer();
  const depth = await infer(rgb, w, h);
  let lo = Infinity, hi = -Infinity;
  for (const v of depth) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const grey = Uint8Array.from(depth, (v) => ((v - lo) / (hi - lo || 1)) * 255 + 0.5);
  await sharp(grey, { raw: { width: w, height: h, channels: 1 } }).jpeg({ quality: 88 }).toFile(target);
}

function ffmpeg(list, input) {
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...list], { stdio: [input ? 'pipe' : 'ignore', input ? 'inherit' : 'pipe', 'inherit'] });
  const done = new Promise((ok, no) => {
    child.on('error', (e) => no(e.code === 'ENOENT' ? new Error('Videos need ffmpeg. Install it from https://ffmpeg.org and try again.') : e));
    child.on('close', (code) => (code ? no(new Error(`ffmpeg stopped with code ${code}`)) : ok()));
  });
  done.catch(() => {});
  return { child, done };
}
async function* frames(stream, size) {
  let parts = [], have = 0;
  for await (const chunk of stream) {
    parts.push(chunk); have += chunk.length;
    if (have < size) continue;
    let all = Buffer.concat(parts, have);
    while (all.length >= size) { yield all.subarray(0, size); all = all.subarray(size); }
    parts = [all]; have = all.length;
  }
}

async function video(file, target) {
  // Result: 1920x1080 picture on top, 1920x540 depth below. Same file, so the two can never drift apart.
  const W = 1920, H = 1080, w = 672, h = 378, blend = Math.min(Math.round(fps / 2), Math.floor((seconds * fps) / 4));
  const total = Math.round(seconds * fps) + blend;
  const from = ['-ss', String(begin), '-i', file, '-an'];
  const cover = (a, b) => `fps=${fps},scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}${a ? `,scale=${a}:${b}:flags=area` : ''}`;

  const small = ffmpeg([...from, '-vf', cover(w, h), '-frames:v', String(total), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const depths = [];
  for await (const rgb of frames(small.child.stdout, w * h * 3)) {
    depths.push(await infer(rgb, w, h));
    if (process.stdout.isTTY) process.stdout.write(`\r  depth ${depths.length} of ${total}`);
  }
  await small.done;
  if (process.stdout.isTTY) process.stdout.write('\r\x1b[K');
  if (depths.length < 4) throw new Error('that part of the clip is empty');

  // one scale for the whole clip, and a light blur over time, so the depth does not flicker
  const sample = [];
  for (const d of depths) for (let i = 0; i < d.length; i += 97) sample.push(d[i]);
  sample.sort((a, b) => a - b);
  const lo = sample[Math.floor(sample.length * 0.002)], hi = sample[Math.floor(sample.length * 0.998)];
  const grey = depths.map((d, i) => {
    const a = depths[Math.max(0, i - 1)], b = depths[Math.min(depths.length - 1, i + 1)], out = Buffer.allocUnsafe(d.length);
    for (let j = 0; j < d.length; j++) out[j] = Math.min(1, Math.max(0, (0.25 * a[j] + 0.5 * d[j] + 0.25 * b[j] - lo) / (hi - lo || 1))) * 255;
    return out;
  });

  // Join picture and depth, then fade the extra frames at the end into the start, so the loop has no jump.
  const count = depths.length, fade = count > blend * 3 ? blend : 0, keep = count - fade;
  const clock = `setpts=N/${fps}/TB`;
  const stacked = [
    `[0:v]${cover()},trim=end_frame=${count},${clock},format=yuv444p[picture]`,
    `[1:v]scale=${W}:${H / 2}:flags=bicubic:out_color_matrix=bt709:out_range=tv,${clock},format=yuv444p[depth]`,
    `[picture][depth]vstack=shortest=1${fade ? '[all]' : '[v]'}`,
  ];
  const looped = fade ? [
    '[all]split=3[a][b][c]',
    `[a]trim=end_frame=${fade},${clock}[head]`,
    `[b]trim=start_frame=${fade}:end_frame=${keep},${clock}[rest]`,
    `[c]trim=start_frame=${keep},${clock}[tail]`,
    `[tail][head]blend=all_expr='A*(1-(N+0.5)/${fade})+B*(N+0.5)/${fade}'[mixed]`,
    '[mixed][rest]concat=n=2:v=1[v]',
  ] : [];
  const pack = ffmpeg(['-y', ...from, '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-r', String(fps), '-i', '-', '-filter_complex', [...stacked, ...looped].join(';'), '-map', '[v]', '-r', String(fps), '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-f', 'mp4', target], true);
  pack.child.stdin.on('error', () => {});
  for (const g of grey) if (!pack.child.stdin.write(g)) await Promise.race([new Promise((r) => pack.child.stdin.once('drain', r)), pack.done]);
  pack.child.stdin.end();
  await pack.done;
}

let bad = 0;
for (const file of files) {
  const ext = extname(file).toLowerCase(), clip = VIDEO.has(ext);
  const target = join(opt.out ?? dirname(file), basename(file, extname(file)) + (clip ? '.depth.mp4' : '.depth.jpg'));
  if (/\.depth\.\w+$/.test(file)) continue; // a result of an earlier run, picked up by a wildcard
  if (!opt.force && (await exists(target))) { console.log(`${target} exists, skipped`); continue; }
  const part = target + '.part', time = performance.now();
  try {
    await mkdir(dirname(target), { recursive: true });
    await (clip ? video(file, part) : photo(file, part));
    await rename(part, target);
    console.log(`${target}  ${((performance.now() - time) / 1000).toFixed(1)} s`);
  } catch (error) { bad++; await rm(part, { force: true }); console.error(`${file}: ${error.message}`); }
}
process.exitCode = bad ? 1 : 0;
