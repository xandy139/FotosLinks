import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const LOCAL_DIR = __dirname;
const CACHE_DIR = path.join(LOCAL_DIR, 'cache');
const TEMP_DIR = path.join(LOCAL_DIR, 'temp');
const OUTPUT_DIR = path.join(LOCAL_DIR, 'videos-prontos');
const LOCAL_CONFIG_PATH = path.join(LOCAL_DIR, 'config.json');
const DEFAULT_PASCOM_ROOT_ID = '1JoUrtdvqw7EKeJfYebP3-5anuMgSw_4A';
const PROJECT_FILENAME = 'pascom-projeto-video.json';

function loadEnvVars() {
  const env = { ...process.env };
  const envPath = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envPath)) {
    const text = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && !env[key]) env[key] = val;
    }
  }
  return env;
}

function loadLocalConfig() {
  try {
    if (fs.existsSync(LOCAL_CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(LOCAL_CONFIG_PATH, 'utf8'));
    }
  } catch {
    // ignore
  }
  return {};
}

function saveLocalConfig(cfg) {
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  fs.writeFileSync(LOCAL_CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
}

function runCmd(bin, args, { inherit = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    if (!inherit) {
      child.stdout.on('data', (d) => {
        stdout += d.toString('utf8');
      });
      child.stderr.on('data', (d) => {
        stderr += d.toString('utf8');
      });
    }
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ code, stdout, stderr });
      } else {
        const tail = stderr.trim().split(/\r?\n/).slice(-12).join('\n');
        reject(new Error(`${bin} falhou (código ${code}):\n${tail}`));
      }
    });
  });
}

function detectGpuEncoder() {
  const candidates = [
    {
      name: 'h264_nvenc',
      label: 'NVIDIA GPU (NVENC)',
      interArgs: ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '16', '-pix_fmt', 'yuv420p'],
      finalArgs: (is1080) => [
        '-c:v', 'h264_nvenc',
        '-preset', 'p6',
        '-rc', 'vbr',
        '-cq', '19',
        '-b:v', is1080 ? '14M' : '8M',
        '-maxrate', is1080 ? '20M' : '12M',
        '-bufsize', is1080 ? '28M' : '16M',
        '-pix_fmt', 'yuv420p',
      ],
    },
    {
      name: 'h264_amf',
      label: 'AMD GPU (AMF)',
      interArgs: ['-c:v', 'h264_amf', '-quality', 'speed', '-pix_fmt', 'yuv420p'],
      finalArgs: (is1080) => [
        '-c:v', 'h264_amf',
        '-quality', 'quality',
        '-b:v', is1080 ? '14M' : '8M',
        '-pix_fmt', 'yuv420p',
      ],
    },
    {
      name: 'h264_qsv',
      label: 'Intel GPU (QuickSync)',
      interArgs: ['-c:v', 'h264_qsv', '-global_quality', '18', '-pix_fmt', 'yuv420p'],
      finalArgs: (is1080) => [
        '-c:v', 'h264_qsv',
        '-global_quality', '20',
        '-b:v', is1080 ? '14M' : '8M',
        '-pix_fmt', 'yuv420p',
      ],
    },
    {
      name: 'h264_mf',
      label: 'Windows MediaFoundation GPU',
      interArgs: ['-c:v', 'h264_mf', '-b:v', '18M', '-pix_fmt', 'yuv420p'],
      finalArgs: (is1080) => [
        '-c:v', 'h264_mf',
        '-b:v', is1080 ? '14M' : '8M',
        '-pix_fmt', 'yuv420p',
      ],
    },
  ];

  for (const cand of candidates) {
    const res = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel', 'error',
        '-f', 'lavfi',
        '-i', 'color=black:s=640x360:d=0.1',
        '-c:v', cand.name,
        '-f', 'null',
        '-',
      ],
      { stdio: 'ignore', windowsHide: true }
    );
    if (res.status === 0) return cand;
  }

  return {
    name: 'libx264',
    label: 'CPU (libx264)',
    interArgs: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p'],
    finalArgs: () => ['-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p'],
  };
}

function escapeDrawtext(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/\r?\n/g, ' ');
}

function resolveWindowsFont(preferredList) {
  for (const p of preferredList) {
    if (fs.existsSync(p)) {
      return p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '');
    }
  }
  return '';
}

function sanitizeFilename(name) {
  return (
    String(name || 'video-pascom')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'video-pascom'
  );
}

async function driveJsonFetch(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Erro Google Drive API (HTTP ${res.status}): ${txt.slice(0, 200)}`);
  }
  return res.json();
}

async function discoverDriveProjects(apiKey, rootFolderId) {
  const qSubs = encodeURIComponent(
    `'${rootFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const subsData = await driveJsonFetch(
    `https://www.googleapis.com/drive/v3/files?q=${qSubs}&pageSize=100&orderBy=createdTime desc&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true&key=${encodeURIComponent(apiKey)}`
  );
  const folders = (subsData.files || []).filter(
    (f) => !/(?:^|[\s\-–—_])ocultas?$/i.test(String(f.name || '').trim())
  );

  const projects = [];
  for (const folder of folders) {
    const qProj = encodeURIComponent(
      `'${folder.id}' in parents and name = '${PROJECT_FILENAME}' and trashed = false`
    );
    const projData = await driveJsonFetch(
      `https://www.googleapis.com/drive/v3/files?q=${qProj}&fields=files(id,name,modifiedTime)&supportsAllDrives=true&includeItemsFromAllDrives=true&key=${encodeURIComponent(apiKey)}`
    );
    const file = projData.files?.[0];
    if (file?.id) {
      projects.push({
        folderId: folder.id,
        folderName: folder.name,
        fileId: file.id,
        modifiedTime: file.modifiedTime || '',
      });
    }
  }
  return projects;
}

async function downloadDriveFile(fileId, destPath, apiKey = '') {
  if (fs.existsSync(destPath)) {
    const st = fs.statSync(destPath);
    if (st.size > 512) return destPath;
  }

  const urls = [];
  if (apiKey) {
    urls.push(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId
      )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`
    );
  }
  urls.push(
    `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
      fileId
    )}&export=download&confirm=t`
  );
  urls.push(
    `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(
      fileId
    )}`
  );

  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        lastErr = new Error('Google Drive retornou página HTML em vez do arquivo (verifique compartilhamento público).');
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 64) {
        lastErr = new Error('Arquivo vazio retornado.');
        continue;
      }
      await fsp.mkdir(path.dirname(destPath), { recursive: true });
      const tmp = `${destPath}.part`;
      await fsp.writeFile(tmp, buf);
      await fsp.rename(tmp, destPath);
      return destPath;
    } catch (err) {
      lastErr = err;
    }
  }

  throw new Error(
    `Não foi possível baixar o arquivo ${fileId} do Google Drive: ${lastErr?.message || 'erro desconhecido'}`
  );
}

async function downloadDriveJson(fileId, apiKey = '') {
  const tmpPath = path.join(TEMP_DIR, `proj_${fileId}.json`);
  if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
  await downloadDriveFile(fileId, tmpPath, apiKey);
  return JSON.parse(await fsp.readFile(tmpPath, 'utf8'));
}

async function probeHasAudio(filePath) {
  try {
    const { stdout } = await runCmd('ffprobe', [
      '-v', 'error',
      '-select_streams', 'a',
      '-show_entries', 'stream=codec_type',
      '-of', 'csv=p=0',
      filePath,
    ]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

async function probeMediaDuration(filePath) {
  try {
    const { stdout } = await runCmd('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const n = Number.parseFloat(stdout.trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

async function runWithConcurrency(items, limit, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const i = idx++;
      await worker(items[i], i);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => next())
  );
}

async function renderNormalizedClip({
  clip,
  index,
  total,
  inputPath,
  outPath,
  width,
  height,
  fps,
  fit,
  transition,
  transDur,
  origVolume,
  gpu,
}) {
  const dur = Math.max(
    0.5,
    Number(clip.durationSec) ||
    (clip.type === 'photo'
      ? Number(clip.trimEnd) || 3.5
      : Math.max(0.5, (Number(clip.trimEnd) || 5) - (Number(clip.trimStart) || 0)))
  );

  const blackFadeDur =
    transition === 'black' ? Math.min(0.4, transDur * 0.65, dur * 0.35) : 0;

  if (clip.type === 'photo') {
    const frames = Math.max(15, Math.round(dur * fps));
    const zoomIn = index % 2 === 0;
    const zoomExpr = zoomIn
      ? `1+0.08*(on/${frames})`
      : `1.08-0.08*(on/${frames})`;

    const fadeSuffix =
      blackFadeDur > 0
        ? `${index > 0 ? `,fade=t=in:st=0:d=${blackFadeDur.toFixed(3)}` : ''}${index < total - 1
          ? `,fade=t=out:st=${Math.max(0, dur - blackFadeDur).toFixed(
            3
          )}:d=${blackFadeDur.toFixed(3)}`
          : ''
        }`
        : '';

    // 4x supersampled input + 2x zoompan + Lanczos downscale = 100% sub-pixel silky-smooth Ken Burns (zero shaking!)
    const superFactor = Math.max(width, height) >= 1600 ? 3 : 4;
    const sw = width * superFactor;
    const sh = height * superFactor;
    const midW = width * 2;
    const midH = height * 2;
    let vf;
    if (fit === 'blur') {
      vf =
        `[0:v]split=2[bg][fg];` +
        `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},gblur=sigma=24,eq=brightness=-0.22[bgb];` +
        `[fg]scale=${sw}:${sh}:force_original_aspect_ratio=decrease:flags=lanczos,` +
        `pad=${sw}:${sh}:(ow-iw)/2:(oh-ih)/2:color=black@0,` +
        `zoompan=z='${zoomExpr}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${frames}:s=${midW}x${midH}:fps=${fps},` +
        `scale=${width}:${height}:flags=lanczos[fgz];` +
        `[bgb][fgz]overlay=0:0:shortest=1${fadeSuffix},format=yuv420p,setsar=1[vout]`;
    } else {
      vf =
        `[0:v]scale=${sw}:${sh}:force_original_aspect_ratio=increase:flags=lanczos,` +
        `crop=${sw}:${sh},` +
        `zoompan=z='${zoomExpr}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${frames}:s=${midW}x${midH}:fps=${fps},` +
        `scale=${width}:${height}:flags=lanczos${fadeSuffix},` +
        `format=yuv420p,setsar=1[vout]`;
    }

    const args = [
      '-y',
      '-hide_banner',
      '-loglevel', 'error',
      '-i', inputPath,
      '-f', 'lavfi',
      '-t', dur.toFixed(3),
      '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
      '-filter_complex', vf,
      '-map', '[vout]',
      '-map', '1:a',
      '-t', dur.toFixed(3),
      '-r', String(fps),
      ...gpu.interArgs,
      '-c:a', 'aac',
      '-ar', '48000',
      '-ac', '2',
      '-b:a', '192k',
      outPath,
    ];

    process.stdout.write(
      `  [${index + 1}/${total}] Renderizando FOTO: ${clip.name} (${dur.toFixed(1)}s)...\r`
    );
    await runCmd('ffmpeg', args);
    return dur;
  }

  // Video clip
  const startSec = Math.max(0, Number(clip.trimStart) || 0);
  const srcDur = await probeMediaDuration(inputPath);
  const safeDur =
    srcDur > 0 ? Math.max(0.5, Math.min(dur, Math.max(0.5, srcDur - startSec))) : dur;
  const hasAudio = !clip.muted && origVolume > 0 && (await probeHasAudio(inputPath));
  const vBlackFade =
    transition === 'black' ? Math.min(0.4, transDur * 0.65, safeDur * 0.35) : 0;
  const fadeSuffix =
    vBlackFade > 0
      ? `${index > 0 ? `,fade=t=in:st=0:d=${vBlackFade.toFixed(3)}` : ''}${index < total - 1
        ? `,fade=t=out:st=${Math.max(0, safeDur - vBlackFade).toFixed(
          3
        )}:d=${vBlackFade.toFixed(3)}`
        : ''
      }`
      : '';

  let vf;
  if (fit === 'blur') {
    vf =
      `[0:v]split=2[bg][fg];` +
      `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},gblur=sigma=24,eq=brightness=-0.22[bgb];` +
      `[fg]scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos[fgc];` +
      `[bgb][fgc]overlay=(W-w)/2:(H-h)/2,fps=${fps}${fadeSuffix},format=yuv420p,setsar=1[vout]`;
  } else {
    vf =
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,` +
      `crop=${width}:${height},fps=${fps}${fadeSuffix},format=yuv420p,setsar=1[vout]`;
  }

  const args = [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    '-ss', startSec.toFixed(3),
    '-t', safeDur.toFixed(3),
    '-i', inputPath,
  ];

  if (hasAudio) {
    const fadeOutStart = Math.max(0, safeDur - 0.04);
    const af = `[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=${origVolume.toFixed(
      3
    )},afade=t=in:st=0:d=0.03,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.04[aout]`;
    args.push(
      '-filter_complex', `${vf};${af}`,
      '-map', '[vout]',
      '-map', '[aout]'
    );
  } else {
    args.push(
      '-f', 'lavfi',
      '-t', safeDur.toFixed(3),
      '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
      '-filter_complex', vf,
      '-map', '[vout]',
      '-map', '1:a'
    );
  }

  args.push(
    '-t', safeDur.toFixed(3),
    '-r', String(fps),
    ...gpu.interArgs,
    '-c:a', 'aac',
    '-ar', '48000',
    '-ac', '2',
    '-b:a', '192k',
    outPath
  );

  process.stdout.write(
    `  [${index + 1}/${total}] Renderizando VÍDEO: ${clip.name} (${startSec.toFixed(1)}s → ${(startSec + safeDur).toFixed(1)}s)...\r`
  );
  await runCmd('ffmpeg', args);
  return safeDur;
}

async function xfadeChunk({ files, durations, transDur, fps, outPath, gpu }) {
  if (files.length === 1) {
    await fsp.copyFile(files[0], outPath);
    return durations[0];
  }

  const inputs = [];
  for (const f of files) inputs.push('-i', f);

  const lines = [];
  let curV = '[0:v]';
  let curA = '[0:a]';
  let accDur = durations[0];

  for (let i = 1; i < files.length; i += 1) {
    const d = Math.min(transDur, Math.min(accDur, durations[i]) * 0.42);
    const offset = Math.max(0, accDur - d);
    const outV = i === files.length - 1 ? '[vout]' : `[xv${i}]`;
    const outA = i === files.length - 1 ? '[aout]' : `[xa${i}]`;
    lines.push(
      `${curV}[${i}:v]xfade=transition=fade:duration=${d.toFixed(3)}:offset=${offset.toFixed(3)}${outV}`
    );
    lines.push(
      `${curA}[${i}:a]acrossfade=d=${d.toFixed(3)}:c1=tri:c2=tri${outA}`
    );
    curV = outV;
    curA = outA;
    accDur = offset + durations[i];
  }

  const fScript = `${outPath}.filter.txt`;
  await fsp.writeFile(fScript, lines.join(';\n'), 'utf8');

  await runCmd('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    ...inputs,
    '-/filter_complex', fScript,
    '-map', '[vout]',
    '-map', '[aout]',
    '-r', String(fps),
    ...gpu.interArgs,
    '-c:a', 'aac',
    '-ar', '48000',
    '-ac', '2',
    '-b:a', '192k',
    outPath,
  ]);
  return accDur;
}

async function mergeSegmentsSafely({ segmentFiles, segmentDurations, transMode, transDur, fps, gpu }) {
  const mergedPath = path.join(TEMP_DIR, 'merged_timeline.mp4');

  // For 'cut' or 'black' (fade already baked cleanly per clip!), concat demuxer is instant & zero-deadlock!
  if (transMode !== 'fade' || transDur <= 0 || segmentFiles.length === 1) {
    const listPath = path.join(TEMP_DIR, 'concat_list.txt');
    const lines = segmentFiles.map(
      (f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`
    );
    await fsp.writeFile(listPath, lines.join('\n'), 'utf8');
    await runCmd('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel', 'error',
      '-f', 'concat',
      '-safe', '0',
      '-i', listPath,
      '-c', 'copy',
      mergedPath,
    ]);
    const dur = (await probeMediaDuration(mergedPath)) || segmentDurations.reduce((a, b) => a + b, 0);
    return { mergedPath, totalTimelineDur: dur };
  }

  // For 'fade' (crossfade): hierarchical tree merge (max 5 inputs at a time -> NEVER deadlocks!)
  let curFiles = [...segmentFiles];
  let curDurs = [...segmentDurations];
  let round = 0;

  while (curFiles.length > 1) {
    const nextFiles = [];
    const nextDurs = [];
    const chunkSize = 5;
    for (let i = 0; i < curFiles.length; i += chunkSize) {
      const sliceF = curFiles.slice(i, i + chunkSize);
      const sliceD = curDurs.slice(i, i + chunkSize);
      const outChunk =
        curFiles.length <= chunkSize
          ? mergedPath
          : path.join(TEMP_DIR, `merge_r${round}_c${i}.mp4`);
      const d = await xfadeChunk({
        files: sliceF,
        durations: sliceD,
        transDur,
        fps,
        outPath: outChunk,
        gpu,
      });
      nextFiles.push(outChunk);
      nextDurs.push(d);
    }
    curFiles = nextFiles;
    curDurs = nextDurs;
    round += 1;
  }

  const dur = (await probeMediaDuration(mergedPath)) || curDurs[0];
  return { mergedPath, totalTimelineDur: dur };
}

async function assembleFinalVideo({
  segmentFiles,
  segmentDurations,
  project,
  musicPath,
  outputPath,
  gpu,
}) {
  const s = project.settings || {};
  const width = Number(s.width) || 1080;
  const height = Number(s.height) || 1920;
  const fps = Number(s.fps) || 30;
  const is1080 = Math.max(width, height) >= 1080;
  const transMode = s.transition || 'fade';
  const transDur = transMode === 'cut' ? 0 : Math.min(0.8, Number(s.transitionDurationSec) || 0.55);

  console.log(`Unindo ${segmentFiles.length} clipes...`);
  const { mergedPath, totalTimelineDur } = await mergeSegmentsSafely({
    segmentFiles,
    segmentDurations,
    transMode,
    transDur,
    fps,
    gpu,
  });

  const inputs = ['-i', mergedPath];
  const hasMusic = Boolean(musicPath && fs.existsSync(musicPath));
  let cleanMusicWav = '';
  if (hasMusic) {
    const musicOffset = Math.max(0, Number(project.music?.offsetSec) || 0);
    const musicVol = Math.max(0, Math.min(1, Number(project.music?.volume ?? 0.75)));
    const fadeOutStart = Math.max(0, totalTimelineDur - 1.8);
    const musicDur = await probeMediaDuration(musicPath);
    const loopFilter =
      musicDur > 0 && musicDur - musicOffset < totalTimelineDur + 1
        ? 'aloop=loop=-1:size=2e+09,'
        : '';

    // Pre-decode MP3/M4A into clean linear PCM WAV so VBR/ID3 timestamps NEVER glitch or duck audio!
    cleanMusicWav = path.join(TEMP_DIR, 'clean_music.wav');
    await runCmd('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel', 'error',
      '-vn',
      '-ss', musicOffset.toFixed(2),
      '-i', musicPath,
      '-af',
      `aresample=48000,aformat=channel_layouts=stereo,${loopFilter}atrim=0:${totalTimelineDur.toFixed(
        3
      )},asetpts=PTS-STARTPTS,volume=${musicVol.toFixed(
        3
      )},afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=1.8`,
      '-t', totalTimelineDur.toFixed(3),
      '-ar', '48000',
      '-ac', '2',
      cleanMusicWav,
    ]);
    inputs.push('-i', cleanMusicWav);
  }

  const filterLines = [];
  // Overlays (Opening title + discreet Paróquia watermark)
  const unit = Math.min(width, height);
  const titleFont = resolveWindowsFont([
    'C:\\Windows\\Fonts\\georgiab.ttf',
    'C:\\Windows\\Fonts\\georgia.ttf',
    'C:\\Windows\\Fonts\\segoeuib.ttf',
    'C:\\Windows\\Fonts\\arialbd.ttf',
  ]);
  const uiFont = resolveWindowsFont([
    'C:\\Windows\\Fonts\\segoeuib.ttf',
    'C:\\Windows\\Fonts\\segoeui.ttf',
    'C:\\Windows\\Fonts\\arialbd.ttf',
  ]);

  let curVLabel = '[0:v]';
  const overlayFilters = [];

  if (s.showTitle && (s.titleText || project.albumName)) {
    const title = escapeDrawtext(s.titleText || project.albumName);
    const subtitle = escapeDrawtext(s.subtitleText || '');
    const titleSize = Math.round(unit * 0.064);
    const subSize = Math.round(unit * 0.029);
    const yTitle = Math.round(height * 0.76);
    const ySub = yTitle + Math.round(titleSize * 1.25);
    const alphaExpr =
      "if(lt(t,0.55),t/0.55,if(lt(t,2.65),1,if(lt(t,3.4),(3.4-t)/0.75,0)))";

    overlayFilters.push(
      `drawbox=x=0:y=${Math.round(height * 0.68)}:w=iw:h=${Math.round(
        height * 0.24
      )}:color=black@0.42:t=fill:enable='between(t,0,3.4)'`
    );

    const fontPart = titleFont ? `fontfile='${titleFont}':` : '';
    overlayFilters.push(
      `drawtext=${fontPart}text='${title}':fontsize=${titleSize}:fontcolor=white:shadowcolor=black@0.6:shadowx=0:shadowy=3:x=(w-text_w)/2:y=${yTitle}:alpha='${alphaExpr}'`
    );

    if (subtitle) {
      const subFontPart = uiFont ? `fontfile='${uiFont}':` : '';
      overlayFilters.push(
        `drawtext=${subFontPart}text='${subtitle.toUpperCase()}':fontsize=${subSize}:fontcolor=0xF1F5F9:shadowcolor=black@0.5:shadowx=0:shadowy=2:x=(w-text_w)/2:y=${ySub}:alpha='${alphaExpr}'`
      );
    }
  }

  if (s.showWatermark) {
    const wmText = escapeDrawtext(s.watermarkText || 'PASCOM • PARÓQUIA SANTA CRUZ');
    const wmSize = Math.max(16, Math.round(unit * 0.022));
    const wmFontPart = uiFont ? `fontfile='${uiFont}':` : '';
    const wmY = Math.round(height * 0.055);
    overlayFilters.push(
      `drawtext=${wmFontPart}text='${wmText}':fontsize=${wmSize}:fontcolor=white@0.88:box=1:boxcolor=0x0F172A@0.48:boxborderw=10:x=(w-text_w)/2:y=${wmY}`
    );
  }

  if (overlayFilters.length > 0) {
    filterLines.push(
      `[0:v]${overlayFilters.join(',')},format=yuv420p[vfinal]`
    );
    curVLabel = '[vfinal]';
  }

  // Audio mix with background music (never duck music when original clips are silent!)
  const origVol = Number.isFinite(Number(s.origVolume)) ? Number(s.origVolume) : 0.35;
  const hasAnyOrigAudio =
    origVol > 0 &&
    Array.isArray(project.clips) &&
    project.clips.some((c) => c.type === 'video' && !c.muted);

  let curALabel = '[0:a]';
  if (hasMusic && cleanMusicWav) {
    if (hasAnyOrigAudio) {
      filterLines.push(
        `[0:a]aresample=48000,aformat=channel_layouts=stereo,apad,asetpts=PTS-STARTPTS[aorig];[aorig][1:a]amix=inputs=2:duration=shortest:dropout_transition=0:normalize=0[afinal]`
      );
      curALabel = '[afinal]';
    } else {
      // Pure clean WAV music track — bypass amix completely so volume stays 100% rock-steady!
      curALabel = '1:a';
    }
  }

  const args = [
    '-y',
    '-hide_banner',
    '-loglevel', 'warning',
    '-stats',
    ...inputs,
  ];

  if (filterLines.length > 0) {
    const filterScriptPath = path.join(TEMP_DIR, 'final_filter.txt');
    await fsp.writeFile(filterScriptPath, filterLines.join(';\n'), 'utf8');
    args.push('-/filter_complex', filterScriptPath);
  }

  args.push(
    '-map', curVLabel,
    '-map', curALabel,
    '-r', String(fps),
    ...gpu.finalArgs(is1080),
    '-c:a', 'aac',
    '-ar', '48000',
    '-ac', '2',
    '-b:a', '192k',
    '-movflags', '+faststart',
    outputPath
  );

  console.log(`Finalizando vídeo (${totalTimelineDur.toFixed(1)}s) com ${gpu.label}...`);
  await runCmd('ffmpeg', args, { inherit: true });
  return totalTimelineDur;
}

async function main() {
  console.log('==============================================================');
  console.log('   PASCOM — Renderizador Local de Vídeos com Placa de Vídeo   ');
  console.log('==============================================================\n');

  // Check ffmpeg
  const ffCheck = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true });
  if (ffCheck.status !== 0) {
    console.error('Erro: FFmpeg não encontrado no PATH. Instale com: winget install Gyan.FFmpeg');
    process.exit(1);
  }

  const gpu = detectGpuEncoder();
  console.log(`Aceleração detectada: ${gpu.label} (${gpu.name})`);

  await fsp.mkdir(CACHE_DIR, { recursive: true });
  await fsp.mkdir(TEMP_DIR, { recursive: true });
  await fsp.mkdir(OUTPUT_DIR, { recursive: true });

  const env = loadEnvVars();
  const localCfg = loadLocalConfig();
  let apiKey = (env.GOOGLE_DRIVE_API_KEY || localCfg.googleDriveApiKey || '').trim();
  const rootFolderId = (
    localCfg.rootFolderId ||
    DEFAULT_PASCOM_ROOT_ID
  ).trim();

  const rl = readline.createInterface({ input, output });
  let project = null;
  let customMusicPath = '';

  try {
    // Parse CLI arguments (supports dragging pascom-projeto-video.json onto renderizar-video.bat)
    const cliArgs = process.argv.slice(2);
    let jsonArgPath = '';
    for (let i = 0; i < cliArgs.length; i += 1) {
      if (cliArgs[i] === '--musica' && cliArgs[i + 1]) {
        customMusicPath = cliArgs[i + 1].replace(/^"|"$/g, '');
        i += 1;
      } else if (cliArgs[i].toLowerCase().endsWith('.json')) {
        jsonArgPath = cliArgs[i].replace(/^"|"$/g, '');
      }
    }

    if (jsonArgPath && fs.existsSync(jsonArgPath)) {
      console.log(`Carregando projeto local: ${jsonArgPath}`);
      project = JSON.parse(await fsp.readFile(jsonArgPath, 'utf8'));
    } else {
      if (!apiKey) {
        console.log('\nPara buscar os projetos direto da pasta PASCOM no Google Drive:');
        const answer = (
          await rl.question(
            'Cole sua GOOGLE_DRIVE_API_KEY (a mesma da Vercel) OU arraste um arquivo pascom-projeto-video.json aqui e dê Enter:\n> '
          )
        )
          .trim()
          .replace(/^"|"$/g, '');

        if (answer.toLowerCase().endsWith('.json') && fs.existsSync(answer)) {
          project = JSON.parse(await fsp.readFile(answer, 'utf8'));
        } else if (answer) {
          apiKey = answer;
          localCfg.googleDriveApiKey = apiKey;
          saveLocalConfig(localCfg);
          console.log('GOOGLE_DRIVE_API_KEY salva em render-local/config.json!\n');
        }
      }

      if (!project && apiKey) {
        console.log('\nBuscando projetos salvos na pasta PASCOM do Google Drive...');
        const found = await discoverDriveProjects(apiKey, rootFolderId);
        if (found.length === 0) {
          console.log(
            `\nNenhum "${PROJECT_FILENAME}" encontrado nas subpastas da PASCOM ainda.`
          );
          console.log(
            'No site /admin (Estúdio de Vídeo & Reels), clique em "Salvar Projeto no Drive (GPU)" primeiro!'
          );
          const fallback = (
            await rl.question(
              '\nOu arraste um arquivo pascom-projeto-video.json baixado aqui (Enter para sair): '
            )
          )
            .trim()
            .replace(/^"|"$/g, '');
          if (fallback && fs.existsSync(fallback)) {
            project = JSON.parse(await fsp.readFile(fallback, 'utf8'));
          } else {
            return;
          }
        } else {
          console.log('\nProjetos encontrados no Google Drive:');
          found.forEach((p, idx) => {
            const dt = p.modifiedTime
              ? new Date(p.modifiedTime).toLocaleString('pt-BR')
              : '';
            console.log(`  [${idx + 1}] ${p.folderName}  (${dt})`);
          });
          let chosen = found[0];
          if (found.length > 1) {
            const pick = (
              await rl.question(`\nEscolha o número do projeto [1-${found.length}] (padrão 1): `)
            ).trim();
            const num = Number.parseInt(pick, 10);
            if (num >= 1 && num <= found.length) chosen = found[num - 1];
          }
          console.log(`\nBaixando projeto de "${chosen.folderName}"...`);
          project = await downloadDriveJson(chosen.fileId, apiKey);
        }
      }
    }

    if (!project || !Array.isArray(project.clips) || project.clips.length === 0) {
      console.error('Projeto inválido ou sem clipes.');
      return;
    }

    const s = project.settings || {};
    const width = Number(s.width) || 1080;
    const height = Number(s.height) || 1920;
    const fps = Number(s.fps) || 30;
    const fit = s.fit || 'cover';
    const origVolume = Number.isFinite(Number(s.origVolume)) ? Number(s.origVolume) : 0.35;

    console.log(
      `\nProjeto: ${project.albumName} | ${project.clips.length} clipes | ${width}x${height} (${s.aspect || '9:16'}) | Transição: ${s.transition || 'fade'}`
    );

    // Optional local music prompt if no Drive music file attached
    let musicPath = '';
    if (customMusicPath && fs.existsSync(customMusicPath)) {
      musicPath = customMusicPath;
    } else if (project.music?.driveFileId) {
      const mExt = path.extname(project.music.name || '.mp3') || '.mp3';
      musicPath = path.join(CACHE_DIR, `${project.music.driveFileId}${mExt}`);
      console.log(`Baixando música de fundo: ${project.music.name}...`);
      await downloadDriveFile(project.music.driveFileId, musicPath, apiKey);
    } else {
      const mAns = (
        await rl.question(
          '\nOpcional: arraste um arquivo MP3 de música de fundo aqui (ou aperte Enter para continuar sem música): '
        )
      )
        .trim()
        .replace(/^"|"$/g, '');
      if (mAns && fs.existsSync(mAns)) {
        musicPath = mAns;
        project.music = {
          name: path.basename(mAns),
          offsetSec: 0,
          volume: 0.75,
        };
      }
    }

    rl.close();

    // 1. Download all unique media files in parallel into render-local/cache/
    const uniqueById = new Map();
    for (const c of project.clips) {
      if (!uniqueById.has(c.id)) uniqueById.set(c.id, c);
    }
    const uniqueList = Array.from(uniqueById.values());
    let doneDownloads = 0;
    console.log(`\n1/3 Baixando/verificando cache de ${uniqueList.length} arquivos originais...`);

    const localFileById = new Map();
    await runWithConcurrency(uniqueList, 4, async (clip) => {
      const ext =
        path.extname(clip.name || '') ||
        (clip.type === 'video' ? '.mp4' : '.jpg');
      const dest = path.join(CACHE_DIR, `${clip.id}${ext}`);
      await downloadDriveFile(clip.id, dest, apiKey);
      localFileById.set(clip.id, dest);
      doneDownloads += 1;
      process.stdout.write(
        `  Baixados/em cache: ${doneDownloads}/${uniqueList.length}\r`
      );
    });
    console.log(`\n  Todos os ${uniqueList.length} arquivos prontos em cache!\n`);

    // Clean previous temp segments
    for (const f of fs.readdirSync(TEMP_DIR)) {
      if (
        f.startsWith('seg_') ||
        f.startsWith('merge_') ||
        f === 'merged_timeline.mp4' ||
        f === 'concat_list.txt' ||
        f === 'final_filter.txt'
      ) {
        fs.unlinkSync(path.join(TEMP_DIR, f));
      }
    }

    // 2. Render each normalized segment with GPU hardware encoding
    const t0 = Date.now();
    const transMode = s.transition || 'fade';
    const transDur = transMode === 'cut' ? 0 : Math.min(0.8, Number(s.transitionDurationSec) || 0.55);
    console.log(`2/3 Normalizando ${project.clips.length} clipes com ${gpu.label}...`);
    const segmentFiles = [];
    const segmentDurations = [];

    for (let i = 0; i < project.clips.length; i += 1) {
      const clip = project.clips[i];
      const inputPath = localFileById.get(clip.id);
      const outPath = path.join(TEMP_DIR, `seg_${String(i).padStart(3, '0')}.mp4`);
      const actualDur = await renderNormalizedClip({
        clip,
        index: i,
        total: project.clips.length,
        inputPath,
        outPath,
        width,
        height,
        fps,
        fit,
        transition: transMode,
        transDur,
        origVolume,
        gpu,
      });
      segmentFiles.push(outPath);
      segmentDurations.push(actualDur);
    }
    console.log(`\n  Todos os ${project.clips.length} clipes normalizados com sucesso!\n`);

    // 3. Final assembly with transitions, overlays & music on GPU
    console.log('3/3 Finalizando vídeo com transições, título e áudio...');
    const slug = sanitizeFilename(project.albumName);
    const aspectTag = String(s.aspect || '9:16').replace(':', 'x');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const outputPath = path.join(
      OUTPUT_DIR,
      `${slug}-${aspectTag}-${s.quality || 1080}p-${stamp}.mp4`
    );

    const finalDur = await assembleFinalVideo({
      segmentFiles,
      segmentDurations,
      project,
      musicPath,
      outputPath,
      gpu,
    });

    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
    const sizeMb = (fs.statSync(outputPath).size / (1024 * 1024)).toFixed(1);

    console.log('\n==============================================================');
    console.log(`SUCESSO! Vídeo renderizado em ${elapsedSec}s usando ${gpu.label}!`);
    console.log(`Duração: ${finalDur.toFixed(1)}s | Tamanho: ${sizeMb} MB`);
    console.log(`Arquivo: ${outputPath}`);
    console.log('==============================================================');

    // Open output folder with file selected in Windows Explorer
    spawn('explorer.exe', ['/select,', outputPath], {
      detached: true,
      stdio: 'ignore',
    }).unref();
  } finally {
    try {
      rl.close();
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error('\nErro na renderização:', err?.message || err);
  process.exit(1);
});
