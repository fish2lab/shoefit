// Preflight the whole selection. Publish only when all encoders and probes succeeded.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile), docs = fileURLToPath(new URL('../docs', import.meta.url));
const [dir, ...args] = process.argv.slice(2);
if (!dir) throw Error('expected a frame directory');
const names = readdirSync(dir), files = new Set(names);
const clips = { walk: ['w', 1638, '7M'], compare: ['c', 136, '9M'], fit: ['f', 609, '6M'], wet: ['r', 714, '9M'], scenes: ['n', 1302, '9M'] };
const present = (p) => names.some((s) => s.startsWith(p) && /^\d+\.jpg$/.test(s.slice(p.length)));
const groups = [['walk', 'compare'], ['fit', 'wet'], ['scenes']];
const film = args[0] === 'film', selection = film ? ['film'] : args.length ? args : groups.filter((g) => g.some((id) => present(clips[id][0]))).flat();
if (!selection.length || new Set(selection).size !== selection.length) throw Error('empty or duplicate selection');
if (film) {
  if (args.length !== 3) throw Error('expected film <audio> <output.mp4>');
  const { shots, fps } = JSON.parse(readFileSync(join(dir, 'manifest.json')));
  let total = 0;
  for (const s of shots) {
    if (s.start * 21 !== total || !Number.isInteger(s.frames) || s.frames <= 0) throw Error('invalid shot sequence');
    total += s.frames;
  }
  if (fps !== 30 || !total) throw Error('invalid film manifest');
  clips.film = ['', total, '60M'];
}
const jobs = selection.map((id) => {
  if (!Object.hasOwn(clips, id)) throw Error('unknown clip ' + id);
  const [prefix, count, rate] = clips[id], fps = film ? 30 : 60;
  const expected = new Set(Array.from({ length: count }, (_, i) => prefix + String(i).padStart(5, '0') + '.jpg'));
  for (const file of expected) if (!files.has(file)) throw Error('missing frame ' + file);
  for (const file of names) if (file.startsWith(prefix) && /^\d+\.jpg$/.test(file.slice(prefix.length)) && !expected.has(file)) throw Error('unexpected frame ' + file);
  const dest = film ? args[2] : join(docs, id + '.mp4');
  return { id, prefix, count, fps, rate, dest, temp: dest + '.' + process.pid + '.part.mp4' };
});
async function encode({ id, prefix, count, fps, rate, temp }) {
  const input = ['-framerate', String(fps), '-start_number', '0', '-i', join(dir, prefix + '%05d.jpg')];
  const cmd = ['-v', 'error', '-nostdin', '-xerror', '-n'];
  if (id === 'compare') cmd.push('-ss', '5.6667', '-i', join(docs, 'ref/heel.mp4'), ...input, '-filter_complex',
    '[0:v]scale=960:540,setpts=PTS-STARTPTS[a];[1:v]scale=960:540[b];[a][b]hstack=shortest=1');
  else cmd.push(...input);
  const seconds = count / fps;
  // The score has a one-second tail. Trim to the board, never shorten the video to match audio.
  if (film) cmd.push('-i', args[1], '-map', '0:v', '-map', '1:a', '-t', String(seconds), '-c:a', 'aac', '-b:a', '256k', '-c:v', 'hevc_videotoolbox', '-tag:v', 'hvc1');
  else cmd.push('-an', '-frames:v', String(count), '-c:v', 'h264_videotoolbox');
  await exec('ffmpeg', [...cmd, '-b:v', rate, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', temp]);
  const { stdout } = await exec('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', temp]);
  const { streams } = JSON.parse(stdout), video = streams.find((s) => s.codec_type === 'video'), audio = streams.find((s) => s.codec_type === 'audio');
  const [a, b] = video.avg_frame_rate.split('/').map(Number);
  const valid = (s) => Math.abs(Number(s?.duration) - seconds) <= 1 / fps;
  if (+video.nb_read_frames !== count || a / b !== fps || !valid(video) || (film && !valid(audio))) throw Error('invalid streams for ' + id);
}
try {
  for (let i = 0; i < jobs.length; i += 3) {
    const done = await Promise.allSettled(jobs.slice(i, i + 3).map(encode));
    for (const r of done) if (r.status === 'rejected') throw r.reason;
  }
  for (const { temp, dest } of jobs) renameSync(temp, dest);
} finally { for (const { temp } of jobs) rmSync(temp, { force: true }); }
