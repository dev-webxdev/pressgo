// Rend trailer.html image par image avec Chrome (sans rien installer), puis assemble la vidéo avec ffmpeg.
// Usage : node render.mjs [fps=30] [secondes=60]   (option : --preview pour 1 image par seconde)
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const preview = process.argv.includes('--preview');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const opt = (k) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? +a.split('=')[1] : undefined; };
const FROM = opt('from'), TO = opt('to'), ONLY_ASSEMBLE = process.argv.includes('--assemble');
const PART = FROM !== undefined; // rendu d'un morceau (plusieurs Chrome en parallèle)
const FPS = preview ? 1 : +(args[0] || 30);
const DUR = +(args[1] || 60);
const frames = join(here, preview ? 'frames-preview' : 'frames');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const MUSIC = join(here, "musique-pressgo.wav"); // musique originale (compose_music.py)

if (!PART && !ONLY_ASSEMBLE) rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
if (!ONLY_ASSEMBLE) {
const profile = join(tmpdir(), 'pressgo-render-' + Date.now());
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1920,1080', '--hide-scrollbars', '--force-device-scale-factor=1', '--disable-gpu-vsync', 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { /* pas encore prêt */ }
}
if (!target) throw new Error('Chrome ne répond pas');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, (d) => (d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result))); ws.send(JSON.stringify({ id: i, method, params })); });

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: pathToFileURL(join(here, 'trailer.html')).href });
await sleep(1500);

const total = Math.round(FPS * DUR);
const t0 = Date.now();
for (let f = FROM ?? 0; f < (TO ?? total); f++) {
  const file = join(frames, String(f).padStart(5, '0') + '.jpg');
  if (PART && existsSync(file)) continue; // déjà fait
  const t = f / FPS;
  await send('Runtime.evaluate', { expression: `render(${t})` });
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 93, optimizeForSpeed: true, clip: { x: 0, y: 0, width: 1920, height: 1080, scale: 1 } });
  writeFileSync(file, Buffer.from(data, 'base64'));
  if (f % 150 === 0) console.log(`image ${f}/${total} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
ws.close(); chrome.kill();
}
if (PART) process.exit(0);

if (preview) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', join(frames, '%05d.jpg'), '-vf', 'scale=640:-1,tile=6x10', '-frames:v', '1', join(here, 'preview-sheet.jpg')]);
  console.log('Planche : preview-sheet.jpg');
} else {
  const out = join(here, 'PressGo.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(frames, '%05d.jpg'), '-i', MUSIC,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    '-c:a', 'aac', '-b:a', '160k', '-af', `afade=t=out:st=${DUR - 2}:d=2`, '-shortest', out]);
  console.log('Vidéo : ' + out);
}
