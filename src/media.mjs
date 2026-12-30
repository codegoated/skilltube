// Audio for videos without captions: fetched with yt-dlp, transcribed on this Mac.
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AppError, run } from './util.mjs';

const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
const WEEK = 7 * 864e5;

async function downloader(dir, onNote, signal) {
  const bin = path.join(dir, 'yt-dlp');
  const age = existsSync(bin) ? Date.now() - (await stat(bin)).mtimeMs : Infinity;
  if (age < 2 * WEEK) return bin;
  onNote?.('tool');
  try {
    const sums = await (await fetch(`${RELEASE}/SHA2-256SUMS`, { signal })).text();
    const want = sums.match(/^([a-f0-9]{64})\s+yt-dlp_macos$/m)?.[1];
    const data = Buffer.from(await (await fetch(`${RELEASE}/yt-dlp_macos`, { signal })).arrayBuffer());
    if (!want || createHash('sha256').update(data).digest('hex') !== want) throw new Error('checksum');
    await mkdir(dir, { recursive: true });
    await writeFile(`${bin}.new`, data); await chmod(`${bin}.new`, 0o755); await rename(`${bin}.new`, bin);
  } catch (e) {
    if (signal?.aborted) throw new AppError('cancelled', 'Cancelled');
    if (!existsSync(bin)) throw new AppError('tool', 'The video reader could not be downloaded. Check your connection and try again.');
  }
  return bin;
}

export async function fetchAudio(url, { toolsDir, signal, onNote }) {
  const bin = await downloader(toolsDir, onNote, signal);
  const dir = await mkdtemp(path.join(tmpdir(), 'skilltube-'));
  onNote?.('audio');
  const r = await run(bin, ['--ignore-config', '--no-playlist', '--no-progress', '--max-filesize', '900M', '--write-info-json',
    '-f', 'ba[ext=m4a]/b[ext=mp4]/ba/b', '-o', path.join(dir, 'media.%(ext)s'), '--', url], { signal });
  const files = await readdir(dir);
  const info = files.includes('media.info.json') ? JSON.parse(await readFile(path.join(dir, 'media.info.json'), 'utf8')) : {};
  const media = files.find((f) => !f.endsWith('.json') && !f.endsWith('.part'));
  if (r.code || !media) {
    await rm(dir, { recursive: true, force: true });
    if (/login|private|cookies|rate-limit/i.test(r.err)) throw new AppError('private', 'This post needs a login to be seen, so it cannot be read. Only public videos work.');
    throw new AppError('unavailable', 'The audio of this video could not be fetched. It may be private, removed or blocked.');
  }
  return { file: path.join(dir, media), dir, info };
}

export async function transcribe(file, { helper, language = 'auto', signal, onProgress, onNote }) {
  if (process.platform !== 'darwin' || !existsSync(helper)) throw new AppError('no_speech', 'This video has no captions, and on-device transcription is only available on Mac.');
  const dir = await mkdtemp(path.join(tmpdir(), 'skilltube-'));
  try {
    let input = file;
    if (!/\.(wav|aiff?|caf|mp3)$/i.test(file)) {
      input = path.join(dir, 'audio.wav');
      const r = await run('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', file, input], { signal });
      if (r.code) {
        const m4a = path.join(dir, 'audio.m4a');
        const v = await run('/usr/bin/avconvert', ['--preset', 'PresetAppleM4A', '--source', file, '--output', m4a], { signal });
        if (v.code && /invalid configuration/.test(v.err + v.out)) throw new AppError('silent', 'This video has no sound, so there is nothing to turn into steps.');
        if (v.code) throw new AppError('format', 'macOS cannot read the audio in this file. Try MP4, MOV, M4A, MP3 or WAV.');
        input = m4a;
      }
    }
    onNote?.('speech');
    const r = await run(helper, [input, language], {
      signal, timeout: 60 * 60e3,
      onStderr: (d) => {
        const p = String(d).match(/PROGRESS ([\d.]+)/g)?.at(-1);
        if (p) onProgress?.(Number(p.split(' ')[1]));
        if (/MODEL/.test(d)) onNote?.('model');
      },
    });
    if (r.code) {
      if (/needs-macos-26/.test(r.err)) throw new AppError('no_speech', 'This video has no captions. Transcribing it on this Mac needs macOS 26 or later.');
      if (/unsupported-language/.test(r.err)) throw new AppError('no_speech', 'On-device transcription does not support that language yet.');
      throw new AppError('no_speech', 'The speech in this video could not be transcribed.');
    }
    const data = JSON.parse(r.out);
    if (!data.cues.length) throw new AppError('no_speech', 'No speech was found in this video.');
    return { cues: data.cues, lang: data.locale };
  } finally { await rm(dir, { recursive: true, force: true }); }
}
