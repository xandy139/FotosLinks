(() => {
  const DIMENSIONS = {
    '9:16': { 720: [720, 1280], 1080: [1080, 1920] },
    '4:5': { 720: [720, 900], 1080: [864, 1080] },
    '16:9': { 720: [1280, 720], 1080: [1920, 1080] },
  };

  let uidCounter = 1;

  const state = {
    albums: [],
    selectedRootFolderId: '',
    activeFolderId: '',
    activeFolderName: '',
    subfolders: [],
    videos: [],
    photos: [],
    localMedia: [],
    libraryTab: 'all', // 'all' | 'videos' | 'photos'

    timeline: [], // [{ uid, id, type, name, thumbUrl, isLocal, localBlobUrl, naturalDuration, trimStart, trimEnd, muted, reason }]
    mediaCache: new Map(), // id -> { blobUrl, imgEl, naturalDuration, width, height }

    music: {
      name: '',
      file: null,
      driveFileId: '',
      buffer: null,
      duration: 0,
      offset: 0,
      volume: 0.75,
    },
    origVolume: 0.35,

    playing: false,
    exporting: false,
    busy: false,
    cancelRequested: false,
    activePlayUid: '',
    dragSourceUid: '',

    lightboxList: [],
    lightboxIndex: -1,

    lastOutput: {
      blob: null,
      url: '',
      filename: 'video-pascom.mp4',
      mimeType: 'video/mp4',
    },
  };

  let callbacks = {
    showToast: () => {},
    onSessionExpired: () => {},
    onDriveChanged: () => {},
  };

  // DOM references
  const card = document.getElementById('video-studio-card');
  const googleStatus = document.getElementById('vs-google-status');
  const googleEmail = document.getElementById('vs-google-email');
  const googleConnectBtn = document.getElementById('vs-google-connect');

  const albumSelect = document.getElementById('vs-album');
  const subfolderWrap = document.getElementById('vs-subfolder-wrap');
  const subfolderSelect = document.getElementById('vs-subfolder');
  const aspectSelect = document.getElementById('vs-aspect');
  const qualitySelect = document.getElementById('vs-quality');
  const fitSelect = document.getElementById('vs-fit');
  const transitionSelect = document.getElementById('vs-transition');

  const aiMediaModeSelect = document.getElementById('vs-ai-media-mode');
  const targetDurSelect = document.getElementById('vs-target-duration');
  const aiPlanBtn = document.getElementById('vs-ai-plan-btn');
  const addAllVideosBtn = document.getElementById('vs-add-all-videos-btn');
  const reloadBtn = document.getElementById('vs-reload-btn');
  const localMediaInput = document.getElementById('vs-local-media-input');

  const aiRationaleEl = document.getElementById('vs-ai-rationale');
  const errorEl = document.getElementById('vs-error');
  const progressBox = document.getElementById('vs-progress');
  const progressTitle = document.getElementById('vs-progress-title');
  const progressDetail = document.getElementById('vs-progress-detail');
  const progressFill = document.getElementById('vs-progress-fill');
  const cancelBtn = document.getElementById('vs-cancel-btn');

  const mediaTabsWrap = document.querySelector('.vs-media-tabs');
  const allCountEl = document.getElementById('vs-all-count');
  const videosCountEl = document.getElementById('vs-videos-count');
  const photosCountEl = document.getElementById('vs-photos-count');
  const libraryEmpty = document.getElementById('vs-library-empty');
  const libraryEmptyTitle = document.getElementById('vs-library-empty-title');
  const libraryEmptySub = document.getElementById('vs-library-empty-sub');
  const libraryGrid = document.getElementById('vs-library-grid');

  const canvas = document.getElementById('vs-canvas');
  const ctx = canvas.getContext('2d');
  const prevCanvas = document.createElement('canvas');
  const prevCtx = prevCanvas.getContext('2d');
  // Tiny offscreen canvas makes background blur 50x faster than full-1080p blur
  const blurCanvas = document.createElement('canvas');
  blurCanvas.width = 160;
  blurCanvas.height = 160;
  const blurCtx = blurCanvas.getContext('2d');
  const stageOverlay = document.getElementById('vs-stage-overlay');
  const playBtn = document.getElementById('vs-play-btn');
  const stopBtn = document.getElementById('vs-stop-btn');
  const timecodeEl = document.getElementById('vs-timecode');

  const musicInput = document.getElementById('vs-music-input');
  const musicInfo = document.getElementById('vs-music-info');
  const musicNameEl = document.getElementById('vs-music-name');
  const musicRemoveBtn = document.getElementById('vs-music-remove');
  const musicVolInput = document.getElementById('vs-music-vol');
  const musicVolVal = document.getElementById('vs-music-vol-val');
  const origVolInput = document.getElementById('vs-orig-vol');
  const origVolVal = document.getElementById('vs-orig-vol-val');
  const musicOffsetWrap = document.getElementById('vs-music-offset-wrap');
  const musicOffsetInput = document.getElementById('vs-music-offset');
  const musicOffsetVal = document.getElementById('vs-music-offset-val');

  const showTitleInput = document.getElementById('vs-show-title');
  const titleTextInput = document.getElementById('vs-title-text');
  const subtitleTextInput = document.getElementById('vs-subtitle-text');
  const showWatermarkInput = document.getElementById('vs-show-watermark');

  const timelineSummary = document.getElementById('vs-timeline-summary');
  const clearTimelineBtn = document.getElementById('vs-clear-timeline-btn');
  const timelineEmpty = document.getElementById('vs-timeline-empty');
  const timelineList = document.getElementById('vs-timeline-list');

  const exportHeadline = document.getElementById('vs-export-headline');
  const exportSub = document.getElementById('vs-export-sub');
  const saveDriveProjectBtn = document.getElementById('vs-save-drive-project-btn');
  const downloadProjectBtn = document.getElementById('vs-download-project-btn');
  const exportBtn = document.getElementById('vs-export-btn');

  const outputCard = document.getElementById('vs-output-card');
  const outputMeta = document.getElementById('vs-output-meta');
  const downloadLink = document.getElementById('vs-download-link');
  const uploadDriveBtn = document.getElementById('vs-upload-drive-btn');
  const outputVideo = document.getElementById('vs-output-video');

  // Lightbox DOM
  const vsLbModal = document.getElementById('vs-lightbox');
  const vsLbName = document.getElementById('vs-lb-name');
  const vsLbSub = document.getElementById('vs-lb-sub');
  const vsLbDrive = document.getElementById('vs-lb-drive');
  const vsLbClose = document.getElementById('vs-lb-close');
  const vsLbPrev = document.getElementById('vs-lb-prev');
  const vsLbNext = document.getElementById('vs-lb-next');
  const vsLbImg = document.getElementById('vs-lb-img');
  const vsLbVideo = document.getElementById('vs-lb-video');
  const vsLbIframe = document.getElementById('vs-lb-iframe');
  const vsLbAdd = document.getElementById('vs-lb-add');

  const DRAFT_KEY_PREFIX = 'pascom_vs_draft_v1:';
  const RESCUE_KEY = 'pascom_vs_rescue_v1';

  // Double-buffered hidden playback videos + Web Audio graph (eliminates seek gaps during export!)
  function createHiddenVideo() {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.playsInline = true;
    v.preload = 'auto';
    return v;
  }

  const videoSlots = [createHiddenVideo(), createHiddenVideo()];
  let activeSlotIndex = 0;

  let audioCtx = null;
  let audioDest = null;
  let videoGainNodes = [null, null];
  let activeMusicSource = null;
  let activeMusicGain = null;
  let silentOsc = null;
  let silentGain = null;
  let activeRecorder = null;

  function ensureAudioGraph() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
      audioDest = audioCtx.createMediaStreamDestination();

      videoGainNodes = videoSlots.map((vEl) => {
        const src = audioCtx.createMediaElementSource(vEl);
        const gain = audioCtx.createGain();
        gain.gain.value = 0;
        src.connect(gain);
        gain.connect(audioCtx.destination);
        gain.connect(audioDest);
        return gain;
      });

      // Keep audio stream alive with inaudible floor so MediaRecorder muxer never stalls
      silentOsc = audioCtx.createOscillator();
      silentGain = audioCtx.createGain();
      silentGain.gain.value = 0.00001;
      silentOsc.connect(silentGain);
      silentGain.connect(audioDest);
      silentOsc.start();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  /* ==================== AUTO-SAVE & RESCUE DRAFT (localStorage) ==================== */
  function saveDraft() {
    if (!state.activeFolderId) return;
    try {
      const clips = state.timeline
        .filter((c) => !c.isLocal && c.id)
        .map((c) => ({
          id: c.id,
          type: c.type,
          name: c.name,
          trimStart: Number(c.trimStart) || 0,
          trimEnd: Number(c.trimEnd) || (c.type === 'photo' ? 3.5 : 5.0),
          muted: Boolean(c.muted),
          reason: c.reason || '',
        }));
      const draft = {
        savedAt: Date.now(),
        folderId: state.activeFolderId,
        aspect: aspectSelect.value,
        quality: qualitySelect.value,
        fit: fitSelect.value,
        transition: transitionSelect.value,
        targetDuration: targetDurSelect.value,
        aiMediaMode: aiMediaModeSelect?.value || 'mixed',
        showTitle: showTitleInput.checked,
        titleText: titleTextInput.value,
        subtitleText: subtitleTextInput.value,
        showWatermark: showWatermarkInput.checked,
        origVolume: state.origVolume,
        musicVolume: state.music.volume,
        clips,
      };
      localStorage.setItem(
        DRAFT_KEY_PREFIX + state.activeFolderId,
        JSON.stringify(draft)
      );
    } catch {
      // ignore storage quota errors
    }
  }

  function applyDraftSettings(draft) {
    if (!draft || typeof draft !== 'object') return;
    if (draft.aspect && DIMENSIONS[draft.aspect]) aspectSelect.value = draft.aspect;
    if (draft.quality === '720' || draft.quality === '1080') qualitySelect.value = draft.quality;
    if (draft.fit === 'cover' || draft.fit === 'blur') fitSelect.value = draft.fit;
    if (['fade', 'cut', 'black'].includes(draft.transition)) transitionSelect.value = draft.transition;
    if (draft.targetDuration) targetDurSelect.value = String(draft.targetDuration);
    if (draft.aiMediaMode && aiMediaModeSelect) aiMediaModeSelect.value = draft.aiMediaMode;
    if (typeof draft.showTitle === 'boolean') showTitleInput.checked = draft.showTitle;
    if (typeof draft.titleText === 'string' && draft.titleText.trim()) titleTextInput.value = draft.titleText;
    if (typeof draft.subtitleText === 'string') subtitleTextInput.value = draft.subtitleText;
    if (typeof draft.showWatermark === 'boolean') showWatermarkInput.checked = draft.showWatermark;
    if (Number.isFinite(Number(draft.origVolume))) {
      const ov = Math.max(0, Math.min(1, Number(draft.origVolume)));
      state.origVolume = ov;
      origVolInput.value = String(Math.round(ov * 100));
      origVolVal.textContent = `${Math.round(ov * 100)}%`;
    }
    if (Number.isFinite(Number(draft.musicVolume))) {
      const mv = Math.max(0, Math.min(1, Number(draft.musicVolume)));
      state.music.volume = mv;
      musicVolInput.value = String(Math.round(mv * 100));
      musicVolVal.textContent = `${Math.round(mv * 100)}%`;
    }
    updateCanvasDimensions();
  }

  function restoreDraftForCurrentAlbum() {
    if (!state.activeFolderId) return false;
    const allMedia = [...state.videos, ...state.photos];
    const byId = new Map(allMedia.map((m) => [m.id, m]));
    const byName = new Map();
    for (const m of allMedia) {
      const k = String(m.name || '').trim().toLowerCase();
      if (k && !byName.has(k)) byName.set(k, m);
    }

    let draft = null;
    let fromRescue = false;

    try {
      const rescueRaw = localStorage.getItem(RESCUE_KEY);
      if (rescueRaw) {
        const rescue = JSON.parse(rescueRaw);
        if (
          rescue &&
          Array.isArray(rescue.clips) &&
          rescue.clips.length > 0 &&
          (!rescue.folderId || rescue.folderId === state.activeFolderId)
        ) {
          draft = rescue;
          fromRescue = true;
        }
      }
    } catch {
      // ignore
    }

    if (!draft) {
      try {
        const raw = localStorage.getItem(DRAFT_KEY_PREFIX + state.activeFolderId);
        if (raw) draft = JSON.parse(raw);
      } catch {
        // ignore
      }
    }

    if (!draft || !Array.isArray(draft.clips) || draft.clips.length === 0) {
      return false;
    }

    const restored = [];
    for (const c of draft.clips) {
      const src =
        (c.id && byId.get(c.id)) ||
        (c.name && byName.get(String(c.name).trim().toLowerCase()));
      if (!src) continue;
      const natDur = src.durationMs
        ? Math.round((src.durationMs / 1000) * 10) / 10
        : 0;
      restored.push({
        uid: `clip-${uidCounter++}`,
        id: src.id,
        type: src.type,
        name: src.name,
        apiThumbUrl: src.apiThumbUrl || '',
        thumbUrl: src.thumbUrl,
        isLocal: false,
        localBlobUrl: '',
        naturalDuration: natDur,
        trimStart: Math.max(0, Number(c.trimStart) || 0),
        trimEnd: Math.max(
          0.5,
          Number(c.trimEnd) || (src.type === 'photo' ? 3.5 : natDur || 5.0)
        ),
        muted: Boolean(c.muted),
        reason: String(c.reason || ''),
      });
    }

    if (restored.length === 0) return false;

    state.timeline = restored;
    applyDraftSettings(draft);

    if (fromRescue) {
      try {
        localStorage.removeItem(RESCUE_KEY);
      } catch {
        // ignore
      }
      saveDraft();
      callbacks.showToast(
        `Linha do tempo resgatada com sucesso (${restored.length} clipes)!`
      );
    } else {
      callbacks.showToast(
        `Rascunho salvo restaurado (${restored.length} clipes).`
      );
    }
    return true;
  }

  function showError(msg) {
    if (!msg) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
      return;
    }
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  }

  function showProgress(title, detail = '', pct = 0) {
    progressBox.classList.remove('hidden');
    progressTitle.textContent = title;
    progressDetail.textContent = detail;
    progressFill.style.width = `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
  }

  function hideProgress() {
    progressBox.classList.add('hidden');
    progressFill.style.width = '0%';
  }

  function getGoogleToken() {
    return window.PhotoCurator?.getGoogleToken?.() || '';
  }

  async function ensureGoogleConnected() {
    if (getGoogleToken()) return true;
    const ok = await window.PhotoCurator?.connectGoogleDrive?.();
    renderAuthUi();
    return Boolean(ok && getGoogleToken());
  }

  function renderAuthUi() {
    const token = getGoogleToken();
    const email = window.PhotoCurator?.getGoogleEmail?.() || '';
    if (token) {
      googleStatus.classList.remove('hidden');
      googleEmail.textContent = email ? `Drive: ${email}` : 'Google Drive conectado';
      googleConnectBtn.classList.add('hidden');
    } else {
      googleStatus.classList.add('hidden');
      googleConnectBtn.classList.remove('hidden');
    }
  }

  function formatSec(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    return `${String(m).padStart(2, '0')}:${r < 10 ? '0' : ''}${r.toFixed(1)}`;
  }

  function formatShortDur(ms) {
    const s = Math.round((Number(ms) || 0) / 1000);
    if (s <= 0) return '';
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  function getClipDuration(clip) {
    if (clip.type === 'photo') {
      return Math.max(1, Math.min(15, Number(clip.trimEnd) || 3.5));
    }
    const start = Math.max(0, Number(clip.trimStart) || 0);
    const end = Math.max(start + 0.5, Number(clip.trimEnd) || start + 5.5);
    return Math.round((end - start) * 10) / 10;
  }

  function getTotalDuration() {
    return (
      Math.round(
        state.timeline.reduce((sum, c) => sum + getClipDuration(c), 0) * 10
      ) / 10
    );
  }

  function updateCanvasDimensions() {
    const aspect = aspectSelect.value || '9:16';
    const quality = Number(qualitySelect.value) === 1080 ? 1080 : 720;
    const [w, h] = DIMENSIONS[aspect]?.[quality] || [720, 1280];
    canvas.width = w;
    canvas.height = h;
    prevCanvas.width = w;
    prevCanvas.height = h;

    canvas.classList.remove('ratio-9-16', 'ratio-4-5', 'ratio-16-9');
    canvas.classList.add(`ratio-${aspect.replace(':', '-')}`);
    if (!state.playing && !state.exporting) {
      renderStillPreview();
    }
  }

  async function vsApi(path, options = {}) {
    const token = getGoogleToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (token) headers['X-Google-Token'] = token;

    const res = await fetch(path, {
      credentials: 'same-origin',
      ...options,
      headers,
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (res.status === 401) {
      if (data.code === 'GOOGLE_AUTH_EXPIRED') {
        renderAuthUi();
        throw new Error(
          data.error ||
            'Conexão do Google Drive expirada. Clique em "Conectar Google Drive" novamente.'
        );
      }
      callbacks.onSessionExpired();
      throw new Error(data.error || 'Sessão expirada.');
    }
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao processar a solicitação.');
    }
    return data;
  }

  function setBusy(isBusy) {
    state.busy = isBusy;
    albumSelect.disabled = isBusy || state.exporting;
    subfolderSelect.disabled = isBusy || state.exporting;
    aiPlanBtn.disabled = isBusy || state.exporting || (state.videos.length === 0 && state.photos.length === 0);
    addAllVideosBtn.disabled = isBusy || state.exporting || state.videos.length === 0;
    reloadBtn.disabled = isBusy || state.exporting;
    updateTransportAndExport();
  }

  /* ==================== MEDIA LOADING (DIRECT DRIVE CORS) ==================== */
  function loadImageEl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (!String(url || '').startsWith('blob:') && !String(url || '').startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = async () => {
        try {
          if (typeof img.decode === 'function') await img.decode();
        } catch {
          // ignore decode warning
        }
        resolve(img);
      };
      img.onerror = () => reject(new Error('Falha ao carregar imagem.'));
      img.src = url;
    });
  }

  function probeVideoMetadata(blobUrl) {
    return new Promise((resolve, reject) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      v.onloadedmetadata = () => {
        const res = {
          duration: Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 4,
          width: v.videoWidth || 0,
          height: v.videoHeight || 0,
        };
        v.src = '';
        resolve(res);
      };
      v.onerror = () => reject(new Error('Formato de vídeo não suportado pelo navegador.'));
      v.src = blobUrl;
    });
  }

  function prepareSharpPhotoSurface(imgEl) {
    const nw = imgEl.naturalWidth || 0;
    const nh = imgEl.naturalHeight || 0;
    if (!nw || !nh) return { imgEl, width: nw, height: nh };

    // Keep up to 2800px on the longest side so even 9:16 vertical crops of landscape DSLR photos stay razor-sharp
    const maxLongSide = 2800;
    if (Math.max(nw, nh) <= maxLongSide) {
      return { imgEl, width: nw, height: nh };
    }

    const scale = maxLongSide / Math.max(nw, nh);
    const tw = Math.round(nw * scale);
    const th = Math.round(nh * scale);
    const off = document.createElement('canvas');
    off.width = tw;
    off.height = th;
    const octx = off.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(imgEl, 0, 0, tw, th);
    return { imgEl: off, width: tw, height: th };
  }

  async function ensureClipLoaded(clip) {
    const cached = state.mediaCache.get(clip.id);
    if (cached) {
      if (clip.type === 'video' && cached.naturalDuration > 0 && !clip.naturalDuration) {
        clip.naturalDuration = cached.naturalDuration;
        if (clip.trimEnd > cached.naturalDuration) {
          clip.trimEnd = Math.round(cached.naturalDuration * 10) / 10;
        }
      }
      return cached;
    }

    if (clip.type === 'photo') {
      if (clip.isLocal && clip.localBlobUrl) {
        const rawImg = await loadImageEl(clip.localBlobUrl);
        const sharp = prepareSharpPhotoSurface(rawImg);
        const entry = {
          blobUrl: clip.localBlobUrl,
          imgEl: sharp.imgEl,
          width: sharp.width,
          height: sharp.height,
        };
        state.mediaCache.set(clip.id, entry);
        return entry;
      }

      const token = getGoogleToken();
      const headers = {};
      if (token) headers['X-Google-Token'] = token;

      let blob = null;
      // 1. Prioritize ORIGINAL full-resolution photo directly from Google Drive API (zero thumbnail compression!)
      if (token) {
        try {
          const directRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
              clip.id
            )}?alt=media&supportsAllDrives=true`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (directRes.ok) {
            const ct = (directRes.headers.get('content-type') || '').toLowerCase();
            if (!ct || ct.startsWith('image/')) {
              blob = await directRes.blob();
            }
          }
        } catch {
          // fallback to high-res thumbnail proxy below
        }
      }

      // 2. Fallback: high-resolution proxy (2600px wide)
      if (!blob || blob.size === 0) {
        const thumbRes = await fetch(
          `/api/curation/thumb/${encodeURIComponent(clip.id)}?sz=2600`,
          { credentials: 'same-origin', headers }
        );
        if (thumbRes.ok) {
          blob = await thumbRes.blob();
        }
      }

      if (!blob || blob.size === 0) {
        throw new Error(`Não foi possível carregar a foto "${clip.name}".`);
      }

      const blobUrl = URL.createObjectURL(blob);
      const rawImg = await loadImageEl(blobUrl);
      const sharp = prepareSharpPhotoSurface(rawImg);
      if (sharp.imgEl !== rawImg) {
        URL.revokeObjectURL(blobUrl);
      }
      const entry = {
        blobUrl: sharp.imgEl === rawImg ? blobUrl : '',
        imgEl: sharp.imgEl,
        width: sharp.width,
        height: sharp.height,
      };
      state.mediaCache.set(clip.id, entry);
      return entry;
    }

    // Video clip
    if (clip.isLocal && clip.localBlobUrl) {
      const meta = await probeVideoMetadata(clip.localBlobUrl);
      clip.naturalDuration = Math.round(meta.duration * 10) / 10;
      if (!clip.trimEnd || clip.trimEnd > clip.naturalDuration) {
        clip.trimEnd = Math.min(clip.naturalDuration, 4.0);
      }
      const entry = {
        blobUrl: clip.localBlobUrl,
        naturalDuration: clip.naturalDuration,
        width: meta.width,
        height: meta.height,
      };
      state.mediaCache.set(clip.id, entry);
      return entry;
    }

    // Download directly from Google Drive API via browser OAuth CORS (bypasses Vercel 4.5MB limit!)
    const ok = await ensureGoogleConnected();
    if (!ok) {
      throw new Error(
        'Conecte sua conta do Google Drive para baixar e montar os takes de vídeo.'
      );
    }

    const token = getGoogleToken();
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      clip.id
    )}?alt=media&supportsAllDrives=true`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      throw new Error(
        'Conexão com o Google Drive expirou. Clique em "Conectar Google Drive" novamente.'
      );
    }
    if (!res.ok) {
      throw new Error(`Erro ao baixar o take "${clip.name}" do Google Drive (HTTP ${res.status}).`);
    }

    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const meta = await probeVideoMetadata(blobUrl);
    clip.naturalDuration = Math.round(meta.duration * 10) / 10;
    if (!clip.trimEnd || clip.trimEnd > clip.naturalDuration) {
      clip.trimEnd = Math.min(clip.naturalDuration, Math.max(1.5, clip.trimEnd || 4.0));
    }

    const entry = {
      blobUrl,
      naturalDuration: clip.naturalDuration,
      width: meta.width,
      height: meta.height,
    };
    state.mediaCache.set(clip.id, entry);
    return entry;
  }

  async function ensureAllTimelineLoaded() {
    const need = state.timeline.filter((c) => !state.mediaCache.has(c.id));
    if (need.length === 0) return true;

    const hasDriveVideos = need.some((c) => c.type === 'video' && !c.isLocal);
    if (hasDriveVideos) {
      const ok = await ensureGoogleConnected();
      if (!ok) return false;
    }

    for (let i = 0; i < need.length; i += 1) {
      if (state.cancelRequested) return false;
      const clip = need[i];
      showProgress(
        'Baixando takes e fotos do Google Drive...',
        `${i + 1} de ${need.length}: ${clip.name}`,
        ((i + 0.2) / need.length) * 100
      );
      await ensureClipLoaded(clip);
    }
    renderTimeline();
    return true;
  }

  /* ==================== CANVAS DRAWING ENGINE ==================== */
  function drawMediaFrame(source, sw, sh, { fitMode, scale = 1, panX = 0, panY = 0, alpha = 1 } = {}) {
    if (!source || !sw || !sh) return;
    const cw = canvas.width;
    const ch = canvas.height;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    if (fitMode === 'blur') {
      // Fast 50x blur: blur onto tiny 160px offscreen canvas, then upscale smoothly
      const bw = Math.max(96, Math.round(cw / 8));
      const bh = Math.max(96, Math.round(ch / 8));
      if (blurCanvas.width !== bw || blurCanvas.height !== bh) {
        blurCanvas.width = bw;
        blurCanvas.height = bh;
      }
      const bgScale = Math.max(bw / sw, bh / sh) * 1.12;
      const bdw = sw * bgScale;
      const bdh = sh * bgScale;
      blurCtx.save();
      blurCtx.filter = 'blur(5px) brightness(0.45)';
      blurCtx.drawImage(source, (bw - bdw) / 2, (bh - bdh) / 2, bdw, bdh);
      blurCtx.restore();
      ctx.drawImage(blurCanvas, 0, 0, cw, ch);

      // Foreground contain with optional gentle Ken Burns scale
      const fgScale = Math.min(cw / sw, ch / sh) * scale;
      const fw = sw * fgScale;
      const fh = sh * fgScale;
      const dx = (cw - fw) / 2 + panX;
      const dy = (ch - fh) / 2 + panY;
      ctx.drawImage(source, dx, dy, fw, fh);
    } else {
      // Cover crop (fills entire Reels / 4:5 / 16:9 frame cleanly)
      const baseScale = Math.max(cw / sw, ch / sh) * scale;
      const dw = sw * baseScale;
      const dh = sh * baseScale;
      const dx = (cw - dw) / 2 + panX;
      const dy = (ch - dh) / 2 + panY;
      ctx.drawImage(source, dx, dy, dw, dh);
    }

    ctx.restore();
  }

  function drawOverlays(globalTimeSec) {
    const cw = canvas.width;
    const ch = canvas.height;
    const unit = Math.min(cw, ch);

    // 1. Opening Event Title (first 3.2 seconds)
    if (showTitleInput.checked && globalTimeSec <= 3.35) {
      const title = (titleTextInput.value || state.activeFolderName || '').trim();
      const subtitle = (subtitleTextInput.value || '').trim();
      if (title) {
        let alpha = 1;
        if (globalTimeSec < 0.55) alpha = globalTimeSec / 0.55;
        else if (globalTimeSec > 2.65) alpha = Math.max(0, (3.35 - globalTimeSec) / 0.7);

        ctx.save();
        ctx.globalAlpha = alpha;

        // Subtle cinematic gradient scrim
        const grad = ctx.createLinearGradient(0, ch * 0.52, 0, ch * 0.92);
        grad.addColorStop(0, 'rgba(9, 13, 22, 0)');
        grad.addColorStop(0.55, 'rgba(9, 13, 22, 0.58)');
        grad.addColorStop(1, 'rgba(9, 13, 22, 0.78)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, ch * 0.52, cw, ch * 0.48);

        const yBase = ch * 0.76;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Accent bar
        ctx.fillStyle = '#f59e0b';
        const barW = Math.round(unit * 0.11);
        ctx.fillRect((cw - barW) / 2, yBase - unit * 0.085, barW, Math.max(3, Math.round(unit * 0.005)));

        // Main title (auto-wrap if long)
        const titleFontSize = Math.round(unit * 0.068);
        ctx.font = `700 ${titleFontSize}px Georgia, "Times New Roman", serif`;
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 12;

        const maxTextW = cw * 0.84;
        const words = title.split(/\s+/);
        const lines = [];
        let line = '';
        for (const w of words) {
          const test = line ? `${line} ${w}` : w;
          if (ctx.measureText(test).width > maxTextW && line) {
            lines.push(line);
            line = w;
          } else {
            line = test;
          }
        }
        if (line) lines.push(line);

        const lineHeight = titleFontSize * 1.18;
        lines.slice(0, 2).forEach((ln, idx) => {
          ctx.fillText(ln, cw / 2, yBase + idx * lineHeight);
        });

        if (subtitle) {
          const subSize = Math.round(unit * 0.031);
          ctx.font = `600 ${subSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
          ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
          ctx.fillText(
            subtitle.toUpperCase(),
            cw / 2,
            yBase + lines.slice(0, 2).length * lineHeight + unit * 0.025
          );
        }

        ctx.restore();
      }
    }

    // 2. Discreet Paróquia / PASCOM Watermark (inside safe zone)
    if (showWatermarkInput.checked) {
      ctx.save();
      const fontSize = Math.max(14, Math.round(unit * 0.022));
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
      const text = 'PASCOM • PARÓQUIA SANTA CRUZ';
      const padX = Math.round(fontSize * 0.9);
      const padY = Math.round(fontSize * 0.45);
      const textW = ctx.measureText(text).width;
      const boxW = textW + padX * 2;
      const boxH = fontSize + padY * 2;
      const x = (cw - boxW) / 2;
      const y = Math.round(ch * 0.055);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.46)';
      ctx.beginPath();
      const r = boxH / 2;
      ctx.roundRect(x, y, boxW, boxH, r);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, cw / 2, y + boxH / 2 + 0.5);
      ctx.restore();
    }
  }

  function renderStillPreview() {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (state.timeline.length === 0) {
      stageOverlay.classList.remove('hidden');
      timecodeEl.textContent = '00:00.0 / 00:00.0';
      return;
    }

    stageOverlay.classList.add('hidden');
    const first = state.timeline[0];
    const cached = state.mediaCache.get(first.id);
    if (cached?.imgEl) {
      drawMediaFrame(cached.imgEl, cached.width, cached.height, {
        fitMode: fitSelect.value,
      });
    } else if (first.isLocal && first.type === 'photo' && first.localBlobUrl) {
      loadImageEl(first.localBlobUrl)
        .then((img) => {
          if (!state.playing && !state.exporting && state.timeline[0]?.id === first.id) {
            ctx.fillStyle = '#090d16';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            drawMediaFrame(img, img.naturalWidth, img.naturalHeight, {
              fitMode: fitSelect.value,
            });
            drawOverlays(0.8);
          }
        })
        .catch(() => {});
    } else if (!first.isLocal && first.id) {
      // IMPORTANT: always load via same-origin proxy so canvas is NEVER tainted!
      const token = getGoogleToken();
      const headers = {};
      if (token) headers['X-Google-Token'] = token;
      fetch(`/api/curation/thumb/${encodeURIComponent(first.id)}?sz=720`, {
        credentials: 'same-origin',
        headers,
      })
        .then((r) => (r.ok ? r.blob() : null))
        .then((blob) => (blob ? URL.createObjectURL(blob) : null))
        .then(async (objUrl) => {
          if (!objUrl) return;
          try {
            const thumbImg = await loadImageEl(objUrl);
            if (!state.playing && !state.exporting && state.timeline[0]?.id === first.id) {
              ctx.fillStyle = '#090d16';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              drawMediaFrame(thumbImg, thumbImg.naturalWidth, thumbImg.naturalHeight, {
                fitMode: fitSelect.value,
              });
              drawOverlays(0.8);
            }
          } finally {
            URL.revokeObjectURL(objUrl);
          }
        })
        .catch(() => {});
    }
    drawOverlays(0.8);
    timecodeEl.textContent = `00:00.0 / ${formatSec(getTotalDuration())}`;
  }

  /* ==================== PLAYBACK & REAL-TIME EXPORT ==================== */
  function stopMusicPlayback() {
    if (activeMusicSource) {
      try {
        activeMusicSource.stop();
        activeMusicSource.disconnect();
      } catch {
        // ignore
      }
      activeMusicSource = null;
    }
    if (activeMusicGain) {
      try {
        activeMusicGain.disconnect();
      } catch {
        // ignore
      }
      activeMusicGain = null;
    }
  }

  function startMusicPlayback(totalDurationSec) {
    stopMusicPlayback();
    if (!state.music.buffer || state.music.volume <= 0) return;

    const ac = ensureAudioGraph();
    const src = ac.createBufferSource();
    src.buffer = state.music.buffer;
    src.loop = true;

    const gain = ac.createGain();
    const now = ac.currentTime;
    const targetVol = state.music.volume;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(targetVol, now + Math.min(0.8, totalDurationSec * 0.2));
    if (totalDurationSec > 2.2) {
      gain.gain.setValueAtTime(targetVol, now + totalDurationSec - 1.6);
      gain.gain.linearRampToValueAtTime(0.0001, now + totalDurationSec);
    }

    src.connect(gain);
    gain.connect(ac.destination);
    gain.connect(audioDest);

    const startOffset =
      state.music.duration > 0
        ? Math.min(state.music.offset, Math.max(0, state.music.duration - 1))
        : 0;
    src.start(now, startOffset);
    activeMusicSource = src;
    activeMusicGain = gain;
  }

  function seekVideoTo(videoEl, timeSec) {
    return new Promise((resolve) => {
      const target = Math.max(0, Number(timeSec) || 0);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        videoEl.removeEventListener('seeked', finish);
        resolve();
      };
      videoEl.addEventListener('seeked', finish);
      setTimeout(finish, 1200);
      try {
        videoEl.currentTime = target;
      } catch {
        finish();
      }
    });
  }

  function loadVideoIntoSlot(videoEl, blobUrl, startSec) {
    return new Promise((resolve, reject) => {
      const targetStart = Math.max(0, Number(startSec) || 0);
      let settled = false;
      const cleanup = () => {
        videoEl.removeEventListener('loadeddata', onReady);
        videoEl.removeEventListener('error', onErr);
      };
      const onReady = async () => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          videoEl.pause();
        } catch {
          // ignore
        }
        // ALWAYS seek to targetStart (even when 0!) so replaying never stays at ended!
        if (
          videoEl.ended ||
          Math.abs((videoEl.currentTime || 0) - targetStart) > 0.05
        ) {
          await seekVideoTo(videoEl, targetStart);
        }
        resolve();
      };
      const onErr = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Falha ao preparar take de vídeo no player.'));
      };
      videoEl.addEventListener('loadeddata', onReady);
      videoEl.addEventListener('error', onErr);
      if (videoEl.src === blobUrl && videoEl.readyState >= 2) {
        onReady();
      } else {
        videoEl.src = blobUrl;
        videoEl.load();
      }
    });
  }

  function stopPlayback() {
    state.cancelRequested = true;
    state.playing = false;
    state.activePlayUid = '';
    for (const v of videoSlots) {
      try {
        v.pause();
      } catch {
        // ignore
      }
    }
    for (const g of videoGainNodes) {
      if (g) g.gain.value = 0;
    }
    stopMusicPlayback();
    if (activeRecorder && activeRecorder.state === 'recording') {
      try {
        activeRecorder.stop();
      } catch {
        // ignore
      }
    }
    updateTransportAndExport();
    highlightActiveClipRow();
  }

  function pickBestRecorderMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return '';
  }

  async function runTimelinePlayback({ record = false, startIndex = 0 } = {}) {
    if (state.timeline.length === 0) return;
    showError('');
    state.cancelRequested = false;

    const clipsToRun = state.timeline.slice(startIndex);
    updateCanvasDimensions();
    ensureAudioGraph();

    setBusy(true);
    try {
      const loaded = await ensureAllTimelineLoaded();
      if (!loaded || state.cancelRequested) {
        hideProgress();
        setBusy(false);
        return;
      }
    } catch (err) {
      hideProgress();
      showError(err.message);
      setBusy(false);
      return;
    }

    // Recompute exact total duration AFTER probing real video lengths!
    const totalDur = clipsToRun.reduce((sum, c) => sum + getClipDuration(c), 0);
    if (totalDur <= 0) {
      hideProgress();
      setBusy(false);
      return;
    }

    // Pre-prepare first video clip BEFORE starting MediaRecorder so zero dead seek time is recorded!
    activeSlotIndex = 0;
    if (clipsToRun[0]?.type === 'video') {
      const firstCached = state.mediaCache.get(clipsToRun[0].id);
      if (firstCached) {
        showProgress('Preparando primeiro take...', clipsToRun[0].name, 95);
        await loadVideoIntoSlot(
          videoSlots[0],
          firstCached.blobUrl,
          clipsToRun[0].trimStart
        );
      }
    }

    if (state.cancelRequested) {
      hideProgress();
      setBusy(false);
      return;
    }

    state.playing = true;
    state.exporting = record;
    stageOverlay.classList.add('hidden');
    updateTransportAndExport();

    let recordedChunks = [];
    let recorderStoppedPromise = null;
    let chosenMime = '';

    if (record) {
      chosenMime = pickBestRecorderMimeType();
      const videoStream = canvas.captureStream(30);
      const combined = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks(),
      ]);

      const bitrate = Number(qualitySelect.value) === 1080 ? 14_000_000 : 8_000_000;
      const recOptions = chosenMime
        ? { mimeType: chosenMime, videoBitsPerSecond: bitrate, audioBitsPerSecond: 192_000 }
        : { videoBitsPerSecond: bitrate };

      activeRecorder = new MediaRecorder(combined, recOptions);
      recordedChunks = [];
      activeRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunks.push(ev.data);
      };
      recorderStoppedPromise = new Promise((resolve) => {
        activeRecorder.onstop = () => resolve();
      });
      activeRecorder.start(250);
      showProgress(
        'Renderizando vídeo final... (mantenha esta aba aberta)',
        `0,0s de ${totalDur.toFixed(1)}s`,
        2
      );
    } else {
      hideProgress();
    }

    startMusicPlayback(totalDur);

    const transitionMode = transitionSelect.value || 'fade';
    const transDur = transitionMode === 'cut' ? 0 : 0.55;
    const fitMode = fitSelect.value || 'cover';
    let globalElapsed = 0;
    let hasPrevSnapshot = false;
    let preloadedPromise = null;
    let preloadedSlot = -1;
    let preloadedClipUid = '';

    try {
      for (let i = 0; i < clipsToRun.length; i += 1) {
        if (state.cancelRequested) break;

        const clip = clipsToRun[i];
        const clipDur = getClipDuration(clip);
        const cached = state.mediaCache.get(clip.id);
        if (!cached) continue;

        state.activePlayUid = clip.uid;
        highlightActiveClipRow();

        let curVideoEl = null;

        if (clip.type === 'video') {
          const startSec = Math.max(0, Number(clip.trimStart) || 0);
          let slotIdx = activeSlotIndex;

          // If we already preloaded this clip onto the standby slot, switch instantaneously!
          if (preloadedClipUid === clip.uid && preloadedSlot !== -1) {
            slotIdx = preloadedSlot;
            if (preloadedPromise) {
              // Pause recorder during any remaining ms of preload so zero dead frames are recorded
              const pausedRec =
                record && activeRecorder && activeRecorder.state === 'recording';
              if (pausedRec) {
                try { activeRecorder.pause(); } catch { /* ignore */ }
              }
              await preloadedPromise.catch(() => {});
              if (pausedRec) {
                try { activeRecorder.resume(); } catch { /* ignore */ }
              }
            }
          } else if (i > 0) {
            const pausedRec =
              record && activeRecorder && activeRecorder.state === 'recording';
            if (pausedRec) {
              try { activeRecorder.pause(); } catch { /* ignore */ }
            }
            await loadVideoIntoSlot(videoSlots[slotIdx], cached.blobUrl, startSec);
            if (pausedRec) {
              try { activeRecorder.resume(); } catch { /* ignore */ }
            }
          }

          activeSlotIndex = slotIdx;
          curVideoEl = videoSlots[slotIdx];
          const otherSlot = 1 - slotIdx;
          try {
            videoSlots[otherSlot].pause();
          } catch {
            // ignore
          }
          if (videoGainNodes[otherSlot]) videoGainNodes[otherSlot].gain.value = 0;
          if (videoGainNodes[slotIdx]) {
            videoGainNodes[slotIdx].gain.value = clip.muted ? 0 : state.origVolume;
          }
          curVideoEl.muted = false;
          try {
            await curVideoEl.play();
          } catch {
            // fallback if autoplay policy complains
          }
        } else {
          for (let s = 0; s < 2; s += 1) {
            try {
              videoSlots[s].pause();
            } catch {
              // ignore
            }
            if (videoGainNodes[s]) videoGainNodes[s].gain.value = 0;
          }
        }

        // Background-preload the NEXT video clip into the standby video slot while this clip plays!
        preloadedPromise = null;
        preloadedSlot = -1;
        preloadedClipUid = '';
        const nextClip = clipsToRun[i + 1];
        if (nextClip && nextClip.type === 'video') {
          const nextCached = state.mediaCache.get(nextClip.id);
          if (nextCached) {
            const standby = 1 - activeSlotIndex;
            preloadedSlot = standby;
            preloadedClipUid = nextClip.uid;
            preloadedPromise = loadVideoIntoSlot(
              videoSlots[standby],
              nextCached.blobUrl,
              nextClip.trimStart
            );
          }
        }

        // Ken Burns motion direction alternates per photo clip
        const kbZoomIn = i % 2 === 0;
        const kbPanDir = i % 3 === 0 ? 1 : i % 3 === 1 ? -1 : 0;

        const clipStartPerf = performance.now();
        await new Promise((resolve) => {
          let finished = false;
          let fallbackTimer = null;
          let lastPaintPerf = 0;

          const finishClip = () => {
            if (finished) return;
            finished = true;
            if (fallbackTimer) clearInterval(fallbackTimer);
            prevCtx.drawImage(canvas, 0, 0, prevCanvas.width, prevCanvas.height);
            hasPrevSnapshot = true;
            resolve();
          };

          function paintFrame(now) {
            if (finished) return;
            if (state.cancelRequested) {
              finishClip();
              return;
            }
            const localSec = (now - clipStartPerf) / 1000;
            const isEnding =
              localSec >= clipDur ||
              (clip.type === 'video' && curVideoEl && curVideoEl.ended && localSec > 0.25);

            // Cap canvas redraws cleanly at ~30 FPS (saves ~50% GPU/CPU so video decode stays silky smooth)
            if (!isEnding && lastPaintPerf && now - lastPaintPerf < 31) {
              return;
            }
            lastPaintPerf = now;

            const tGlobal = globalElapsed + Math.min(localSec, clipDur);
            const progress = Math.min(1, localSec / Math.max(0.01, clipDur));

            ctx.fillStyle = '#090d16';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            let curAlpha = 1;
            let showPrevFade = false;
            if (transDur > 0 && localSec < transDur && i > 0) {
              const p = localSec / transDur;
              if (transitionMode === 'fade' && hasPrevSnapshot) {
                showPrevFade = true;
                curAlpha = p;
              } else if (transitionMode === 'black') {
                curAlpha = p;
              }
            }
            if (
              transitionMode === 'black' &&
              transDur > 0 &&
              clipDur - localSec < transDur * 0.7
            ) {
              curAlpha = Math.min(
                curAlpha,
                Math.max(0, (clipDur - localSec) / (transDur * 0.7))
              );
            }

            if (showPrevFade) {
              ctx.drawImage(prevCanvas, 0, 0, canvas.width, canvas.height);
            }

            if (clip.type === 'video' && curVideoEl) {
              drawMediaFrame(
                curVideoEl,
                curVideoEl.videoWidth || cached.width || canvas.width,
                curVideoEl.videoHeight || cached.height || canvas.height,
                { fitMode, alpha: curAlpha }
              );
            } else {
              const scale = kbZoomIn
                ? 1.0 + 0.08 * progress
                : 1.08 - 0.08 * progress;
              const panX = kbPanDir * canvas.width * 0.02 * (progress - 0.5);
              drawMediaFrame(cached.imgEl, cached.width, cached.height, {
                fitMode,
                scale,
                panX,
                alpha: curAlpha,
              });
            }

            drawOverlays(tGlobal);

            timecodeEl.textContent = `${formatSec(tGlobal)} / ${formatSec(totalDur)}`;
            if (record) {
              showProgress(
                'Renderizando vídeo final... (mantenha esta aba aberta)',
                `${tGlobal.toFixed(1)}s de ${totalDur.toFixed(1)}s • Take ${i + 1}/${clipsToRun.length}`,
                (tGlobal / Math.max(0.1, totalDur)) * 100
              );
            }

            if (isEnding) {
              finishClip();
              return;
            }
          }

          function rafLoop(now) {
            if (finished) return;
            paintFrame(now);
            if (!finished) requestAnimationFrame(rafLoop);
          }

          // Backup timer ONLY triggers if rAF gets throttled (> 120ms without paint)
          fallbackTimer = setInterval(() => {
            const now = performance.now();
            if (!finished && now - lastPaintPerf > 120) paintFrame(now);
          }, 120);

          requestAnimationFrame(rafLoop);
        });

        globalElapsed += clipDur;
      }
    } finally {
      for (const v of videoSlots) {
        try {
          v.pause();
        } catch {
          // ignore
        }
      }
      for (const g of videoGainNodes) {
        if (g) g.gain.value = 0;
      }
      stopMusicPlayback();
    }

    if (record && activeRecorder) {
      if (activeRecorder.state === 'recording') {
        activeRecorder.stop();
      }
      await recorderStoppedPromise;
      activeRecorder = null;

      if (!state.cancelRequested && recordedChunks.length > 0) {
        const mimeType = chosenMime || recordedChunks[0].type || 'video/webm';
        const isMp4 = mimeType.includes('mp4');
        const ext = isMp4 ? 'mp4' : 'webm';
        const slug = String(state.activeFolderName || 'evento-pascom')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const filename = `${slug || 'pascom'}-${aspectSelect.value.replace(':', 'x')}.${ext}`;

        if (state.lastOutput.url) URL.revokeObjectURL(state.lastOutput.url);
        const blob = new Blob(recordedChunks, { type: mimeType });
        const url = URL.createObjectURL(blob);

        state.lastOutput = { blob, url, filename, mimeType };
        outputVideo.src = url;
        downloadLink.href = url;
        downloadLink.download = filename;
        downloadLink.textContent = `Baixar vídeo (.${ext})`;
        const mb = (blob.size / (1024 * 1024)).toFixed(1);
        outputMeta.textContent = `${filename} • ${mb} MB • ${totalDur.toFixed(1)}s • ${canvas.width}×${canvas.height}`;
        outputCard.classList.remove('hidden');
        outputCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        callbacks.showToast('Vídeo renderizado com sucesso! Pronto para baixar ou salvar no Drive.');
      } else if (state.cancelRequested) {
        callbacks.showToast('Renderização cancelada.');
      }
    }

    state.playing = false;
    state.exporting = false;
    state.activePlayUid = '';
    hideProgress();
    highlightActiveClipRow();
    setBusy(false);
  }

  /* ==================== SAVE PROJECT JSON FOR LOCAL GPU RENDERER ==================== */
  function buildProjectJson(musicFileId = '') {
    const aspect = aspectSelect.value || '9:16';
    const quality = Number(qualitySelect.value) === 1080 ? 1080 : 720;
    const [width, height] = DIMENSIONS[aspect]?.[quality] || [1080, 1920];
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      albumFolderId: state.activeFolderId,
      albumName: state.activeFolderName || 'Evento da Paróquia',
      settings: {
        aspect,
        quality,
        width,
        height,
        fps: 30,
        fit: fitSelect.value || 'cover',
        transition: transitionSelect.value || 'fade',
        transitionDurationSec: transitionSelect.value === 'cut' ? 0 : 0.55,
        showTitle: showTitleInput.checked,
        titleText: (titleTextInput.value || state.activeFolderName || '').trim(),
        subtitleText: (subtitleTextInput.value || '').trim(),
        showWatermark: showWatermarkInput.checked,
        watermarkText: 'PASCOM • PARÓQUIA SANTA CRUZ',
        origVolume: state.origVolume,
      },
      music: state.music.name
        ? {
            name: state.music.name,
            driveFileId: musicFileId || state.music.driveFileId || '',
            offsetSec: Number(state.music.offset) || 0,
            volume: state.music.volume,
          }
        : null,
      totalDurationSec: getTotalDuration(),
      clips: state.timeline
        .filter((c) => !c.isLocal && c.id)
        .map((c) => ({
          id: c.id,
          type: c.type,
          name: c.name,
          trimStart: Math.max(0, Number(c.trimStart) || 0),
          trimEnd: Math.max(0.5, Number(c.trimEnd) || (c.type === 'photo' ? 3.5 : 5.0)),
          durationSec: getClipDuration(c),
          muted: Boolean(c.muted),
          reason: c.reason || '',
        })),
    };
  }

  async function findOrCreateHiddenSubfolderClient(parentFolderId, albumName, token) {
    const q = encodeURIComponent(
      `'${parentFolderId.replace(/'/g, "\\'")}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const data = await res.json();
      const hidden = (data.files || []).find((f) =>
        /(?:^|[\s\-–—_])ocultas?$/i.test(
          String(f.name || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim()
        )
      );
      if (hidden?.id) return hidden.id;
    }

    const createRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({
          name: `${String(albumName || 'Evento').trim()} - Ocultas`,
          mimeType: 'application/vnd.google-apps.folder',
          parents: [parentFolderId],
        }),
      }
    );
    if (!createRes.ok) throw new Error('Não foi possível criar pasta para salvar a música.');
    const created = await createRes.json();
    return created.id;
  }

  async function uploadOrUpdateDriveFile({ parentId, fileName, mimeType, blob, token }) {
    const q = encodeURIComponent(
      `'${parentId.replace(/'/g, "\\'")}' in parents and name = '${fileName.replace(/'/g, "\\'")}' and trashed = false`
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    let existingId = '';
    if (listRes.ok) {
      const listData = await listRes.json();
      existingId = listData.files?.[0]?.id || '';
    }

    if (existingId) {
      const updRes = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
          existingId
        )}?uploadType=media&supportsAllDrives=true&fields=id,name`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': mimeType,
          },
          body: blob,
        }
      );
      if (!updRes.ok) {
        throw new Error(`Erro ao atualizar "${fileName}" no Google Drive (HTTP ${updRes.status}).`);
      }
      const d = await updRes.json();
      return d.id;
    }

    const initRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=utf-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(blob.size),
        },
        body: JSON.stringify({
          name: fileName,
          parents: [parentId],
          mimeType,
        }),
      }
    );
    if (!initRes.ok) {
      throw new Error(`Erro ao criar "${fileName}" no Google Drive (HTTP ${initRes.status}).`);
    }
    const loc = initRes.headers.get('location');
    const putRes = await fetch(loc, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      body: blob,
    });
    if (!putRes.ok) {
      throw new Error(`Erro ao enviar conteúdo de "${fileName}" (HTTP ${putRes.status}).`);
    }
    const created = await putRes.json();
    return created.id;
  }

  async function saveProjectToDriveForGpu() {
    if (state.timeline.length === 0 || !state.activeFolderId) return;
    showError('');

    const ok = await ensureGoogleConnected();
    if (!ok) return;

    const token = getGoogleToken();
    setBusy(true);
    showProgress('Salvando projeto na pasta do evento no Drive...', 'Preparando linha do tempo...', 20);

    try {
      let musicFileId = state.music.driveFileId || '';
      if (state.music.file && !musicFileId) {
        showProgress(
          'Enviando música de fundo para a pasta oculta do evento...',
          state.music.name,
          45
        );
        const hiddenId = await findOrCreateHiddenSubfolderClient(
          state.activeFolderId,
          state.activeFolderName,
          token
        );
        musicFileId = await uploadOrUpdateDriveFile({
          parentId: hiddenId,
          fileName: state.music.name,
          mimeType: state.music.file.type || 'audio/mpeg',
          blob: state.music.file,
          token,
        });
        state.music.driveFileId = musicFileId;
      }

      const project = buildProjectJson(musicFileId);
      if (project.clips.length === 0) {
        throw new Error('Adicione pelo menos 1 foto ou take do Google Drive à linha do tempo.');
      }

      showProgress(
        'Salvando pascom-projeto-video.json no Google Drive...',
        `Pasta: ${state.activeFolderName}`,
        80
      );

      const jsonBlob = new Blob([JSON.stringify(project, null, 2)], {
        type: 'application/json',
      });
      await uploadOrUpdateDriveFile({
        parentId: state.activeFolderId,
        fileName: 'pascom-projeto-video.json',
        mimeType: 'application/json',
        blob: jsonBlob,
        token,
      });

      callbacks.showToast(
        `Projeto salvo em "${state.activeFolderName}/pascom-projeto-video.json"! Agora rode renderizar-video.bat no PC.`
      );
    } catch (err) {
      showError(err.message);
    } finally {
      hideProgress();
      setBusy(false);
    }
  }

  function downloadProjectJson() {
    if (state.timeline.length === 0) return;
    const project = buildProjectJson();
    const blob = new Blob([JSON.stringify(project, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pascom-projeto-video.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    callbacks.showToast('Arquivo pascom-projeto-video.json baixado! Arraste-o sobre renderizar-video.bat.');
  }

  /* ==================== DIRECT RESUMABLE UPLOAD TO GOOGLE DRIVE ==================== */
  async function uploadFinishedVideoToDrive() {
    if (!state.lastOutput.blob || !state.activeFolderId) return;
    showError('');

    const ok = await ensureGoogleConnected();
    if (!ok) return;

    const token = getGoogleToken();
    const { blob, filename, mimeType } = state.lastOutput;
    const cleanMime = mimeType.split(';')[0] || 'video/mp4';

    uploadDriveBtn.disabled = true;
    showProgress(`Enviando "${filename}" para o Google Drive...`, 'Iniciando upload...', 5);

    try {
      // Step 1: Initiate resumable upload session
      const initRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json; charset=utf-8',
            'X-Upload-Content-Type': cleanMime,
            'X-Upload-Content-Length': String(blob.size),
          },
          body: JSON.stringify({
            name: filename,
            parents: [state.activeFolderId],
            mimeType: cleanMime,
          }),
        }
      );

      if (!initRes.ok) {
        throw new Error(
          initRes.status === 401
            ? 'Conexão do Google Drive expirou. Clique em "Conectar Google Drive" novamente.'
            : `Não foi possível iniciar o upload para o Google Drive (HTTP ${initRes.status}).`
        );
      }

      const uploadUrl = initRes.headers.get('location');
      if (!uploadUrl) {
        throw new Error('URL de upload não retornada pelo Google Drive.');
      }

      // Step 2: Upload binary with XHR progress tracking
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', uploadUrl, true);
        xhr.setRequestHeader('Content-Type', cleanMime);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = (ev.loaded / ev.total) * 100;
            const sentMb = (ev.loaded / (1024 * 1024)).toFixed(1);
            const totalMb = (ev.total / (1024 * 1024)).toFixed(1);
            showProgress(
              `Enviando "${filename}" para o Google Drive...`,
              `${sentMb} MB de ${totalMb} MB (${Math.round(pct)}%)`,
              pct
            );
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(new Error(`Falha ao enviar vídeo (HTTP ${xhr.status}).`));
          }
        };
        xhr.onerror = () => reject(new Error('Erro de rede ao enviar vídeo para o Drive.'));
        xhr.send(blob);
      });

      callbacks.showToast(`Vídeo "${filename}" salvo na pasta "${state.activeFolderName}" no Google Drive!`);
      callbacks.onDriveChanged();
    } catch (err) {
      showError(err.message);
    } finally {
      hideProgress();
      uploadDriveBtn.disabled = false;
    }
  }

  /* ==================== GEMINI AI STORYBOARD ==================== */
  const thumbCanvas = document.createElement('canvas');
  const thumbCtx = thumbCanvas.getContext('2d');

  async function fetchCompressedThumbBase64(fileId) {
    const token = getGoogleToken();
    const headers = {};
    if (token) headers['X-Google-Token'] = token;
    const res = await fetch(
      `/api/curation/thumb/${encodeURIComponent(fileId)}?sz=320`,
      { credentials: 'same-origin', headers }
    );
    if (!res.ok) return '';
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    try {
      const img = await loadImageEl(url);
      const scale = Math.min(1, 300 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(32, Math.round((img.naturalWidth || 1) * scale));
      const h = Math.max(32, Math.round((img.naturalHeight || 1) * scale));
      thumbCanvas.width = w;
      thumbCanvas.height = h;
      thumbCtx.drawImage(img, 0, 0, w, h);
      return thumbCanvas.toDataURL('image/jpeg', 0.65);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function generateAiStoryboard() {
    showError('');
    if (!window.PhotoCurator?.hasGeminiApiKey?.()) {
      showError(
        'Para usar o roteiro automático com Gemini IA, verifique se GEMINI_API_KEY está ativa na Vercel.'
      );
      return;
    }

    const mediaMode = aiMediaModeSelect?.value || 'mixed';
    let videoCandidates = [];
    let photoCandidates = [];

    if (mediaMode === 'videos') {
      videoCandidates = state.videos.slice(0, 24);
    } else if (mediaMode === 'photos') {
      const maxPhotos = 24;
      const step = Math.max(1, Math.floor(state.photos.length / maxPhotos));
      for (let i = 0; i < state.photos.length && photoCandidates.length < maxPhotos; i += step) {
        photoCandidates.push(state.photos[i]);
      }
    } else {
      // Mixed mode: balanced pool (up to 12 videos + up to 12 evenly spaced photos = 24 items)
      videoCandidates = state.videos.slice(0, 12);
      const maxPhotos = Math.min(12, 24 - videoCandidates.length);
      if (state.photos.length > 0 && maxPhotos > 0) {
        const step = Math.max(1, Math.floor(state.photos.length / maxPhotos));
        for (let i = 0; i < state.photos.length && photoCandidates.length < maxPhotos; i += step) {
          photoCandidates.push(state.photos[i]);
        }
      }
    }

    const candidates = [...videoCandidates, ...photoCandidates];
    if (candidates.length === 0) {
      showError('Não há takes de vídeo nem fotos nesta pasta para gerar um roteiro.');
      return;
    }

    state.cancelRequested = false;
    setBusy(true);
    showProgress(
      'Preparando miniaturas para o Gemini IA...',
      `0 de ${candidates.length} mídias`,
      5
    );

    try {
      const mediaItems = [];
      for (let i = 0; i < candidates.length; i += 1) {
        if (state.cancelRequested) return;
        const item = candidates[i];
        const b64 = await fetchCompressedThumbBase64(item.id).catch(() => '');
        if (b64) {
          mediaItems.push({
            id: item.id,
            type: item.type,
            name: item.name,
            durationSec: item.durationMs ? Math.round((item.durationMs / 1000) * 10) / 10 : 0,
            width: item.width || 0,
            height: item.height || 0,
            createdTime: item.createdTime || '',
            imageBase64: b64,
          });
        }
        showProgress(
          'Preparando miniaturas para o Gemini IA...',
          `${i + 1} de ${candidates.length} mídias`,
          ((i + 1) / candidates.length) * 60
        );
      }

      if (mediaItems.length === 0) {
        throw new Error('Não foi possível ler as miniaturas deste evento.');
      }

      showProgress(
        'Gemini IA montando o melhor roteiro e ordem dos takes...',
        'Avaliando abertura, ritmo, liturgia e encerramento...',
        80
      );

      const rawTarget = targetDurSelect.value || 'auto';
      const targetDurationSec =
        rawTarget === 'auto' ? 'auto' : Number(rawTarget) || 'auto';

      const plan = await vsApi('/api/video/ai-storyboard', {
        method: 'POST',
        body: JSON.stringify({
          albumName: state.activeFolderName,
          targetDurationSec,
          aspectRatio: aspectSelect.value || '9:16',
          mediaMode,
          mediaItems,
        }),
      });

      const byId = new Map(candidates.map((c) => [c.id, c]));
      const nextTimeline = [];
      const maxDur = targetDurationSec === 'auto' ? 20 : 12;
      for (const planned of plan.clips || []) {
        const src = byId.get(planned.id);
        if (!src) continue;
        const natDur = src.durationMs ? Math.round((src.durationMs / 1000) * 10) / 10 : 0;
        const fallbackDur = src.type === 'photo' ? 3.6 : 5.5;
        const clipDur = Math.max(
          1.5,
          Math.min(maxDur, Number(planned.clipDurationSec) || fallbackDur)
        );
        nextTimeline.push({
          uid: `clip-${uidCounter++}`,
          id: src.id,
          type: src.type,
          name: src.name,
          apiThumbUrl: src.apiThumbUrl || '',
          thumbUrl: src.thumbUrl,
          isLocal: false,
          localBlobUrl: '',
          naturalDuration: natDur,
          trimStart: 0,
          trimEnd:
            src.type === 'photo'
              ? clipDur
              : natDur > 0
                ? Math.min(natDur, clipDur)
                : clipDur,
          muted: Boolean(state.music.buffer),
          reason: planned.reason || '',
        });
      }

      if (nextTimeline.length === 0) {
        throw new Error('O Gemini não conseguiu selecionar clipes válidos.');
      }

      state.timeline = nextTimeline;
      if (plan.suggestedTitle) titleTextInput.value = plan.suggestedTitle;
      if (plan.suggestedSubtitle) subtitleTextInput.value = plan.suggestedSubtitle;

      if (plan.rationale) {
        aiRationaleEl.textContent = `Roteiro Gemini IA: ${plan.rationale}`;
        aiRationaleEl.classList.remove('hidden');
      }

      renderAll();
      renderStillPreview();
      callbacks.showToast(`Roteiro criado com ${nextTimeline.length} clipes (~${getTotalDuration()}s)!`);
    } catch (err) {
      showError(err.message);
    } finally {
      hideProgress();
      setBusy(false);
    }
  }

  /* ==================== TIMELINE MUTATIONS ==================== */
  function addMediaToTimeline(item) {
    const isDynamic = (targetDurSelect.value || 'auto') === 'auto';
    const natDur = item.durationMs
      ? Math.round((item.durationMs / 1000) * 10) / 10
      : item.naturalDuration || 0;
    let defaultDur;
    if (item.type === 'photo') {
      defaultDur = isDynamic ? 3.5 : 2.8;
    } else if (natDur > 0) {
      // No modo dinâmico, mantém takes curtos inteiros (até 10s) para não cortar no meio
      defaultDur = isDynamic
        ? natDur <= 10
          ? natDur
          : 7.5
        : Math.min(natDur, 5.0);
    } else {
      defaultDur = isDynamic ? 6.0 : 4.5;
    }

    state.timeline.push({
      uid: `clip-${uidCounter++}`,
      id: item.id,
      type: item.type,
      name: item.name,
      apiThumbUrl: item.apiThumbUrl || '',
      thumbUrl: item.thumbUrl,
      isLocal: Boolean(item.isLocal),
      localBlobUrl: item.localBlobUrl || '',
      naturalDuration: natDur,
      trimStart: 0,
      trimEnd: defaultDur,
      muted: Boolean(state.music.buffer),
      reason: '',
    });

    renderAll();
    if (state.timeline.length === 1) renderStillPreview();
  }

  /* ==================== RENDERING ==================== */
  function highlightActiveClipRow() {
    for (const row of timelineList.querySelectorAll('.vs-clip-row')) {
      row.classList.toggle('is-active-play', row.dataset.uid === state.activePlayUid);
    }
  }

  function updateTransportAndExport() {
    const hasClips = state.timeline.length > 0;
    const total = getTotalDuration();

    playBtn.disabled = state.busy || state.exporting || !hasClips;
    playBtn.textContent = state.playing && !state.exporting ? '▶ Reproduzindo...' : '▶ Pré-visualizar';
    stopBtn.disabled = !(state.playing || state.exporting);
    clearTimelineBtn.disabled = state.busy || state.exporting || !hasClips;
    exportBtn.disabled = state.busy || state.exporting || !hasClips;
    if (saveDriveProjectBtn) {
      saveDriveProjectBtn.disabled = state.busy || state.exporting || !hasClips;
    }
    if (downloadProjectBtn) {
      downloadProjectBtn.disabled = state.busy || state.exporting || !hasClips;
    }

    timelineSummary.textContent = `${state.timeline.length} ${state.timeline.length === 1 ? 'clipe' : 'clipes'} • ${total.toFixed(1).replace('.', ',')}s`;

    if (hasClips) {
      exportHeadline.textContent = `Pronto para exportar: ${state.timeline.length} clipe(s) • ${total.toFixed(1).replace('.', ',')}s (${aspectSelect.value})`;
      exportSub.textContent = state.music.buffer
        ? `Com música "${state.music.name}" • Renderizado direto no navegador.`
        : 'Dica: você pode adicionar um MP3 de música de fundo no painel à direita antes de exportar.';
    } else {
      exportHeadline.textContent = 'Adicione takes à linha do tempo para exportar o vídeo';
      exportSub.textContent =
        'A renderização acontece no seu navegador sem custo de servidor e gera vídeo pronto para Instagram e WhatsApp.';
    }
  }

  function applyThumbWithFallback(img, item) {
    img.alt = item.name || 'Mídia';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';

    if (item.isLocal) {
      img.src = item.thumbUrl || item.localBlobUrl || '';
      return;
    }

    const encodedId = encodeURIComponent(item.id);
    const candidates = [
      item.apiThumbUrl || '',
      `/api/curation/thumb/${encodedId}?sz=420`,
      `https://lh3.googleusercontent.com/d/${encodedId}=w480`,
      `https://drive.google.com/thumbnail?id=${encodedId}&sz=w480`,
    ].filter(Boolean);

    let idx = 0;
    const fallbackSvg =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        item.type === 'video'
          ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#0f172a"/><polygon points="66,40 106,60 66,80" fill="#94a3b8"/></svg>'
          : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#1e293b"/><circle cx="62" cy="46" r="10" fill="#64748b"/><polygon points="32,96 70,58 96,82 114,66 136,96" fill="#475569"/></svg>'
      );

    img.addEventListener('error', () => {
      idx += 1;
      if (idx < candidates.length) {
        img.src = candidates[idx];
      } else if (img.src !== fallbackSvg) {
        img.src = fallbackSvg;
      }
    });

    img.src = candidates[0] || fallbackSvg;
  }

  function renderLibrary() {
    const allVideos = [
      ...state.localMedia.filter((m) => m.type === 'video'),
      ...state.videos,
    ];
    const allPhotos = [
      ...state.localMedia.filter((m) => m.type === 'photo'),
      ...state.photos,
    ];
    const allItems = [...allVideos, ...allPhotos];

    if (allCountEl) allCountEl.textContent = String(allItems.length);
    videosCountEl.textContent = String(allVideos.length);
    photosCountEl.textContent = String(allPhotos.length);

    for (const tab of mediaTabsWrap.querySelectorAll('.curation-tab')) {
      tab.classList.toggle('is-active', tab.dataset.vsTab === state.libraryTab);
    }

    const list =
      state.libraryTab === 'videos'
        ? allVideos
        : state.libraryTab === 'photos'
          ? allPhotos
          : allItems;
    const inTimelineIds = new Set(state.timeline.map((c) => c.id));
    libraryGrid.innerHTML = '';

    if (list.length === 0) {
      libraryEmpty.classList.remove('hidden');
      libraryEmptyTitle.textContent =
        state.libraryTab === 'videos'
          ? 'Nenhum take de vídeo (.mp4) nesta pasta'
          : state.libraryTab === 'photos'
            ? 'Nenhuma foto nesta pasta'
            : 'Nenhuma foto ou vídeo encontrado nesta pasta';
      libraryEmptySub.textContent =
        state.libraryTab === 'videos'
          ? 'Você pode montar um Reels incrível usando a aba "Fotos do Álbum" ou subir takes pelo botão "+ Subir mídia do PC".'
          : 'Selecione outro evento ou suba arquivos do computador.';
      return;
    }

    libraryEmpty.classList.add('hidden');
    const frag = document.createDocumentFragment();

    for (const item of list) {
      const added = inTimelineIds.has(item.id);
      const cardEl = document.createElement('article');
      cardEl.className = `vs-media-card${added ? ' in-timeline' : ''}`;

      const thumb = document.createElement('div');
      thumb.className = 'vs-media-thumb';
      thumb.title = 'Clique para ampliar';

      const img = document.createElement('img');
      applyThumbWithFallback(img, item);
      thumb.append(img);

      thumb.addEventListener('click', (e) => {
        e.stopPropagation();
        openMediaLightbox(item.id, list);
      });

      const badge = document.createElement('span');
      badge.className = 'vs-media-badge';
      badge.textContent = item.type === 'video' ? '▶ Vídeo' : 'Foto';
      thumb.append(badge);

      const durStr = formatShortDur(item.durationMs || (item.naturalDuration || 0) * 1000);
      if (durStr) {
        const dur = document.createElement('span');
        dur.className = 'vs-media-dur';
        dur.textContent = durStr;
        thumb.append(dur);
      }

      const body = document.createElement('div');
      body.className = 'vs-media-body';

      const nameEl = document.createElement('div');
      nameEl.className = 'vs-media-name';
      nameEl.textContent = item.name;
      nameEl.title = item.name;

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = `btn vs-media-add-btn ${added ? 'btn-secondary' : 'btn-ghost'}`;
      addBtn.textContent = added ? '✓ Adicionar de novo' : '+ Adicionar';
      addBtn.addEventListener('click', () => addMediaToTimeline(item));

      body.append(nameEl, addBtn);
      cardEl.append(thumb, body);
      frag.append(cardEl);
    }

    libraryGrid.append(frag);
  }

  function renderTimeline() {
    timelineList.innerHTML = '';
    if (state.timeline.length === 0) {
      timelineEmpty.classList.remove('hidden');
      updateTransportAndExport();
      return;
    }

    timelineEmpty.classList.add('hidden');
    const frag = document.createDocumentFragment();

    state.timeline.forEach((clip, idx) => {
      const row = document.createElement('article');
      row.className = `vs-clip-row${clip.uid === state.activePlayUid ? ' is-active-play' : ''}`;
      row.dataset.uid = clip.uid;
      row.draggable = true;

      row.addEventListener('dragstart', () => {
        state.dragSourceUid = clip.uid;
        row.classList.add('is-dragging');
      });
      row.addEventListener('dragend', () => {
        state.dragSourceUid = '';
        row.classList.remove('is-dragging');
      });
      row.addEventListener('dragover', (e) => e.preventDefault());
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!state.dragSourceUid || state.dragSourceUid === clip.uid) return;
        const fromIdx = state.timeline.findIndex((c) => c.uid === state.dragSourceUid);
        const toIdx = state.timeline.findIndex((c) => c.uid === clip.uid);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = state.timeline.splice(fromIdx, 1);
        state.timeline.splice(toIdx, 0, moved);
        renderAll();
        if (fromIdx === 0 || toIdx === 0) renderStillPreview();
      });

      const thumb = document.createElement('div');
      thumb.className = 'vs-clip-thumb';
      thumb.title = 'Clique para ampliar';
      const img = document.createElement('img');
      applyThumbWithFallback(img, clip);
      const idxBadge = document.createElement('span');
      idxBadge.className = 'vs-clip-index';
      idxBadge.textContent = `#${idx + 1}`;
      thumb.append(img, idxBadge);
      thumb.addEventListener('click', (e) => {
        e.stopPropagation();
        openMediaLightbox(clip.id, state.timeline);
      });

      const main = document.createElement('div');
      main.className = 'vs-clip-main';

      const head = document.createElement('div');
      head.className = 'vs-clip-head';
      const nameEl = document.createElement('span');
      nameEl.className = 'vs-clip-name';
      nameEl.textContent = clip.name;
      nameEl.title = clip.name;

      const typeBadge = document.createElement('span');
      typeBadge.className = 'status-badge status-auto';
      typeBadge.textContent =
        clip.type === 'video'
          ? `Vídeo • ${getClipDuration(clip).toFixed(1)}s`
          : `Foto • ${getClipDuration(clip).toFixed(1)}s`;
      head.append(nameEl, typeBadge);

      if (clip.reason) {
        const reasonSpan = document.createElement('span');
        reasonSpan.className = 'vs-clip-reason';
        reasonSpan.textContent = `IA: ${clip.reason}`;
        head.append(reasonSpan);
      }

      const controls = document.createElement('div');
      controls.className = 'vs-clip-controls';

      if (clip.type === 'video') {
        const startWrap = document.createElement('label');
        startWrap.className = 'vs-trim-field';
        startWrap.append(document.createTextNode('Início (s):'));
        const startIn = document.createElement('input');
        startIn.type = 'number';
        startIn.min = '0';
        startIn.step = '0.5';
        startIn.value = String(clip.trimStart);
        startIn.addEventListener('change', () => {
          const v = Math.max(0, Number(startIn.value) || 0);
          clip.trimStart = v;
          if (clip.trimEnd <= v + 0.5) clip.trimEnd = Math.round((v + 2) * 10) / 10;
          renderTimeline();
        });
        startWrap.append(startIn);

        const endWrap = document.createElement('label');
        endWrap.className = 'vs-trim-field';
        endWrap.append(document.createTextNode('Fim (s):'));
        const endIn = document.createElement('input');
        endIn.type = 'number';
        endIn.min = '0.5';
        endIn.step = '0.5';
        if (clip.naturalDuration > 0) endIn.max = String(clip.naturalDuration);
        endIn.value = String(clip.trimEnd);
        endIn.addEventListener('change', () => {
          let v = Math.max(clip.trimStart + 0.5, Number(endIn.value) || clip.trimStart + 3);
          if (clip.naturalDuration > 0) v = Math.min(clip.naturalDuration, v);
          clip.trimEnd = Math.round(v * 10) / 10;
          renderTimeline();
        });
        endWrap.append(endIn);

        const muteBtn = document.createElement('button');
        muteBtn.type = 'button';
        muteBtn.className = `btn btn-sm ${clip.muted ? 'btn-secondary' : 'btn-ghost'}`;
        muteBtn.textContent = clip.muted ? '🔇 Mudo' : '🔊 Som';
        muteBtn.addEventListener('click', () => {
          clip.muted = !clip.muted;
          renderTimeline();
        });

        controls.append(startWrap, endWrap);
        if (clip.naturalDuration > 0) {
          const fullBtn = document.createElement('button');
          fullBtn.type = 'button';
          fullBtn.className = 'btn btn-ghost btn-sm';
          fullBtn.textContent = `Inteiro (${clip.naturalDuration.toFixed(1)}s)`;
          fullBtn.title = 'Usar o take inteiro sem cortes';
          fullBtn.addEventListener('click', () => {
            clip.trimStart = 0;
            clip.trimEnd = clip.naturalDuration;
            renderTimeline();
          });
          controls.append(fullBtn);
        }
        controls.append(muteBtn);
      } else {
        const durWrap = document.createElement('label');
        durWrap.className = 'vs-trim-field';
        durWrap.append(document.createTextNode('Duração na tela (s):'));
        const durIn = document.createElement('input');
        durIn.type = 'number';
        durIn.min = '1';
        durIn.max = '15';
        durIn.step = '0.5';
        durIn.value = String(clip.trimEnd);
        durIn.addEventListener('change', () => {
          clip.trimEnd = Math.max(1, Math.min(15, Number(durIn.value) || 3.5));
          renderTimeline();
        });
        durWrap.append(durIn);
        controls.append(durWrap);
      }

      main.append(head, controls);

      const actions = document.createElement('div');
      actions.className = 'vs-clip-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'btn btn-ghost btn-sm';
      upBtn.textContent = '↑';
      upBtn.title = 'Mover para cima';
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => {
        [state.timeline[idx - 1], state.timeline[idx]] = [
          state.timeline[idx],
          state.timeline[idx - 1],
        ];
        renderAll();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'btn btn-ghost btn-sm';
      downBtn.textContent = '↓';
      downBtn.title = 'Mover para baixo';
      downBtn.disabled = idx === state.timeline.length - 1;
      downBtn.addEventListener('click', () => {
        [state.timeline[idx + 1], state.timeline[idx]] = [
          state.timeline[idx],
          state.timeline[idx + 1],
        ];
        renderAll();
      });

      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'btn btn-ghost btn-sm';
      testBtn.textContent = '▶';
      testBtn.title = 'Pré-visualizar a partir deste take';
      testBtn.addEventListener('click', () => {
        if (state.playing) stopPlayback();
        runTimelinePlayback({ record: false, startIndex: idx });
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger-ghost btn-sm';
      delBtn.textContent = '✕';
      delBtn.title = 'Remover da linha do tempo';
      delBtn.addEventListener('click', () => {
        state.timeline.splice(idx, 1);
        renderAll();
        if (idx === 0) renderStillPreview();
      });

      actions.append(upBtn, downBtn, testBtn, delBtn);
      row.append(thumb, main, actions);
      frag.append(row);
    });

    timelineList.append(frag);
    updateTransportAndExport();
    saveDraft();
  }

  function renderAll() {
    renderLibrary();
    renderTimeline();
    updateTransportAndExport();
  }

  /* ==================== LOAD ALBUM ==================== */
  async function loadAlbum(folderId, { keepSubfolderMenu = false } = {}) {
    if (!folderId) return;
    stopPlayback();
    showError('');
    aiRationaleEl.classList.add('hidden');
    outputCard.classList.add('hidden');

    state.activeFolderId = folderId;
    state.videos = [];
    state.photos = [];
    state.timeline = [];

    setBusy(true);
    showProgress('Carregando takes e fotos do evento...', 'Consultando Google Drive...', 30);

    try {
      const data = await vsApi(`/api/video/album/${encodeURIComponent(folderId)}`);
      state.activeFolderName = data.folder?.name || 'Evento da Paróquia';
      state.videos = data.videos || [];
      state.photos = data.photos || [];
      titleTextInput.value = state.activeFolderName;

      if (!keepSubfolderMenu) {
        state.subfolders = data.subfolders || [];
        if (state.subfolders.length > 0) {
          subfolderSelect.innerHTML = '';
          const rootOpt = document.createElement('option');
          rootOpt.value = folderId;
          rootOpt.textContent = `Pasta principal (${state.activeFolderName})`;
          subfolderSelect.append(rootOpt);
          for (const sf of state.subfolders) {
            const opt = document.createElement('option');
            opt.value = sf.id;
            opt.textContent = sf.name;
            subfolderSelect.append(opt);
          }
          subfolderSelect.value = folderId;
          subfolderWrap.classList.remove('hidden');
        } else {
          subfolderWrap.classList.add('hidden');
        }
      }

      // Mostra todas as mídias (vídeos + fotos) juntas por padrão
      state.libraryTab = 'all';
      restoreDraftForCurrentAlbum();
      renderAll();
      renderStillPreview();
    } catch (err) {
      showError(err.message);
    } finally {
      hideProgress();
      setBusy(false);
    }
  }

  /* ==================== MEDIA LIGHTBOX POPUP ==================== */
  function openMediaLightbox(itemId, list) {
    if (!vsLbModal || !Array.isArray(list) || list.length === 0) return;
    const idx = list.findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    state.lightboxList = list;
    state.lightboxIndex = idx;
    renderMediaLightbox();
    vsLbModal.classList.remove('hidden');
  }

  function closeMediaLightbox() {
    if (!vsLbModal) return;
    vsLbModal.classList.add('hidden');
    state.lightboxIndex = -1;
    try {
      vsLbVideo.pause();
      vsLbVideo.src = '';
    } catch {
      // ignore
    }
    vsLbIframe.src = 'about:blank';
  }

  function renderMediaLightbox() {
    const item = state.lightboxList[state.lightboxIndex];
    if (!item) return;

    vsLbName.textContent = item.name || 'Mídia';
    const dims =
      item.width && item.height ? `${item.width}×${item.height}` : '';
    const dur =
      item.type === 'video'
        ? formatShortDur(item.durationMs || (item.naturalDuration || 0) * 1000)
        : '';
    const pos = `${state.lightboxIndex + 1} de ${state.lightboxList.length}`;
    vsLbSub.textContent = [
      item.type === 'video' ? 'Vídeo' : 'Foto',
      pos,
      dims,
      dur,
    ]
      .filter(Boolean)
      .join(' • ');

    if (item.viewUrl && !item.isLocal) {
      vsLbDrive.href = item.viewUrl;
      vsLbDrive.classList.remove('hidden');
    } else {
      vsLbDrive.classList.add('hidden');
    }

    // Reset media viewers
    vsLbImg.classList.add('hidden');
    vsLbVideo.classList.add('hidden');
    vsLbIframe.classList.add('hidden');
    try {
      vsLbVideo.pause();
      vsLbVideo.src = '';
    } catch {
      // ignore
    }
    vsLbIframe.src = 'about:blank';

    if (item.type === 'video') {
      if (item.isLocal && item.localBlobUrl) {
        vsLbVideo.src = item.localBlobUrl;
        vsLbVideo.classList.remove('hidden');
      } else {
        vsLbIframe.src =
          item.previewUrl ||
          `https://drive.google.com/file/d/${encodeURIComponent(item.id)}/preview`;
        vsLbIframe.classList.remove('hidden');
      }
    } else {
      // Photo in high resolution
      vsLbImg.classList.remove('hidden');
      vsLbImg.alt = item.name || 'Foto';
      vsLbImg.referrerPolicy = 'no-referrer';
      if (item.isLocal && item.localBlobUrl) {
        vsLbImg.src = item.localBlobUrl;
      } else {
        const encodedId = encodeURIComponent(item.id);
        const hiResList = [
          `/api/curation/thumb/${encodedId}?sz=1600`,
          `https://lh3.googleusercontent.com/d/${encodedId}=w1600`,
          item.fullUrl || `https://drive.google.com/thumbnail?id=${encodedId}&sz=w1600`,
        ].filter(Boolean);
        let hiIdx = 0;
        vsLbImg.onerror = () => {
          hiIdx += 1;
          if (hiIdx < hiResList.length) {
            vsLbImg.src = hiResList[hiIdx];
          }
        };
        vsLbImg.src = hiResList[0];
      }
    }

    const alreadyInTimeline = state.timeline.some((c) => c.id === item.id);
    vsLbAdd.textContent = alreadyInTimeline
      ? '✓ Na linha do tempo (Adicionar de novo)'
      : '+ Adicionar à linha do tempo';
    vsLbAdd.className = alreadyInTimeline ? 'btn btn-secondary' : 'btn btn-primary';

    vsLbPrev.disabled = state.lightboxIndex <= 0;
    vsLbNext.disabled = state.lightboxIndex >= state.lightboxList.length - 1;
  }

  if (vsLbModal) {
    vsLbClose.addEventListener('click', closeMediaLightbox);
    vsLbModal.addEventListener('click', (e) => {
      if (e.target === vsLbModal) closeMediaLightbox();
    });
    vsLbPrev.addEventListener('click', () => {
      if (state.lightboxIndex > 0) {
        state.lightboxIndex -= 1;
        renderMediaLightbox();
      }
    });
    vsLbNext.addEventListener('click', () => {
      if (state.lightboxIndex < state.lightboxList.length - 1) {
        state.lightboxIndex += 1;
        renderMediaLightbox();
      }
    });
    vsLbAdd.addEventListener('click', () => {
      const item = state.lightboxList[state.lightboxIndex];
      if (!item) return;
      addMediaToTimeline(item);
      renderMediaLightbox();
      callbacks.showToast(`"${item.name}" adicionado à linha do tempo!`);
    });
    document.addEventListener('keydown', (e) => {
      if (vsLbModal.classList.contains('hidden')) return;
      if (e.key === 'Escape') {
        closeMediaLightbox();
      } else if (e.key === 'ArrowLeft' && state.lightboxIndex > 0) {
        state.lightboxIndex -= 1;
        renderMediaLightbox();
      } else if (
        e.key === 'ArrowRight' &&
        state.lightboxIndex < state.lightboxList.length - 1
      ) {
        state.lightboxIndex += 1;
        renderMediaLightbox();
      }
    });
  }

  /* ==================== EVENTS ==================== */
  googleConnectBtn.addEventListener('click', () => {
    ensureGoogleConnected();
  });

  albumSelect.addEventListener('change', () => {
    state.selectedRootFolderId = albumSelect.value;
    if (albumSelect.value) {
      loadAlbum(albumSelect.value, { keepSubfolderMenu: false });
    }
  });

  subfolderSelect.addEventListener('change', () => {
    if (subfolderSelect.value) {
      loadAlbum(subfolderSelect.value, { keepSubfolderMenu: true });
    }
  });

  reloadBtn.addEventListener('click', () => {
    if (state.activeFolderId) {
      loadAlbum(state.activeFolderId, {
        keepSubfolderMenu: state.activeFolderId !== state.selectedRootFolderId,
      });
    }
  });

  aspectSelect.addEventListener('change', () => {
    updateCanvasDimensions();
    updateTransportAndExport();
    saveDraft();
  });
  qualitySelect.addEventListener('change', () => {
    updateCanvasDimensions();
    saveDraft();
  });
  fitSelect.addEventListener('change', () => {
    if (!state.playing) renderStillPreview();
    saveDraft();
  });
  transitionSelect.addEventListener('change', saveDraft);

  showTitleInput.addEventListener('change', () => {
    if (!state.playing) renderStillPreview();
    saveDraft();
  });
  titleTextInput.addEventListener('input', () => {
    if (!state.playing) renderStillPreview();
    saveDraft();
  });
  subtitleTextInput.addEventListener('input', () => {
    if (!state.playing) renderStillPreview();
    saveDraft();
  });
  showWatermarkInput.addEventListener('change', () => {
    if (!state.playing) renderStillPreview();
    saveDraft();
  });

  mediaTabsWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('.curation-tab');
    if (!btn) return;
    state.libraryTab = btn.dataset.vsTab || 'videos';
    renderLibrary();
  });

  addAllVideosBtn.addEventListener('click', () => {
    for (const v of state.videos) addMediaToTimeline(v);
    callbacks.showToast(`${state.videos.length} take(s) adicionado(s) à linha do tempo!`);
  });

  aiPlanBtn.addEventListener('click', () => {
    generateAiStoryboard();
  });

  localMediaInput.addEventListener('change', async () => {
    const files = Array.from(localMediaInput.files || []);
    localMediaInput.value = '';
    if (files.length === 0) return;

    for (const file of files) {
      const isVid = file.type.startsWith('video/');
      const isImg = file.type.startsWith('image/');
      if (!isVid && !isImg) continue;
      const blobUrl = URL.createObjectURL(file);
      const id = `local-${uidCounter++}`;
      let naturalDuration = 0;
      let thumbUrl = blobUrl;

      if (isVid) {
        try {
          const meta = await probeVideoMetadata(blobUrl);
          naturalDuration = Math.round(meta.duration * 10) / 10;
        } catch {
          naturalDuration = 4;
        }
        // Generate simple SVG placeholder thumb for local video
        thumbUrl =
          'data:image/svg+xml;utf8,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#0f172a"/><polygon points="66,42 104,60 66,78" fill="#ffffff"/></svg>'
          );
      }

      const item = {
        id,
        type: isVid ? 'video' : 'photo',
        name: file.name,
        thumbUrl,
        isLocal: true,
        localBlobUrl: blobUrl,
        naturalDuration,
        durationMs: naturalDuration * 1000,
      };
      state.localMedia.unshift(item);
      addMediaToTimeline(item);
    }
    renderAll();
    callbacks.showToast(`${files.length} arquivo(s) adicionado(s) à linha do tempo!`);
  });

  musicInput.addEventListener('change', async () => {
    const file = musicInput.files?.[0];
    musicInput.value = '';
    if (!file) return;

    showError('');
    try {
      const ac = ensureAudioGraph();
      const arr = await file.arrayBuffer();
      const buffer = await ac.decodeAudioData(arr);
      state.music.name = file.name;
      state.music.file = file;
      state.music.driveFileId = '';
      state.music.buffer = buffer;
      state.music.duration = Math.floor(buffer.duration);
      state.music.offset = 0;

      musicNameEl.textContent = `${file.name} (${formatShortDur(buffer.duration * 1000)})`;
      musicInfo.classList.remove('hidden');
      musicOffsetInput.max = String(Math.max(0, state.music.duration - 5));
      musicOffsetInput.value = '0';
      musicOffsetVal.textContent = '0s';
      musicOffsetWrap.classList.remove('hidden');

      // Gently lower original audio by default when music is added
      state.origVolume = 0.15;
      origVolInput.value = '15';
      origVolVal.textContent = '15%';
      if (videoGainNodes[activeSlotIndex]) {
        videoGainNodes[activeSlotIndex].gain.value = 0.15;
      }
      saveDraft();

      updateTransportAndExport();
      callbacks.showToast(`Música "${file.name}" carregada!`);
    } catch {
      showError('Não foi possível decodificar este arquivo de áudio. Use MP3, WAV ou M4A.');
    }
  });

  musicRemoveBtn.addEventListener('click', () => {
    stopMusicPlayback();
    state.music = {
      name: '',
      file: null,
      driveFileId: '',
      buffer: null,
      duration: 0,
      offset: 0,
      volume: Number(musicVolInput.value) / 100,
    };
    musicInfo.classList.add('hidden');
    musicOffsetWrap.classList.add('hidden');
    updateTransportAndExport();
  });

  musicVolInput.addEventListener('input', () => {
    const v = Number(musicVolInput.value) || 0;
    state.music.volume = v / 100;
    musicVolVal.textContent = `${v}%`;
    if (activeMusicGain) activeMusicGain.gain.value = state.music.volume;
  });

  origVolInput.addEventListener('input', () => {
    const v = Number(origVolInput.value) || 0;
    state.origVolume = v / 100;
    origVolVal.textContent = `${v}%`;
    if (videoGainNodes[activeSlotIndex]) {
      videoGainNodes[activeSlotIndex].gain.value = state.origVolume;
    }
    saveDraft();
  });

  musicOffsetInput.addEventListener('input', () => {
    const v = Number(musicOffsetInput.value) || 0;
    state.music.offset = v;
    musicOffsetVal.textContent = `${v}s`;
  });

  playBtn.addEventListener('click', () => {
    if (state.playing) return;
    runTimelinePlayback({ record: false, startIndex: 0 });
  });

  stopBtn.addEventListener('click', () => {
    stopPlayback();
  });

  cancelBtn.addEventListener('click', () => {
    stopPlayback();
  });

  clearTimelineBtn.addEventListener('click', () => {
    stopPlayback();
    state.timeline = [];
    aiRationaleEl.classList.add('hidden');
    if (state.activeFolderId) {
      try {
        localStorage.removeItem(DRAFT_KEY_PREFIX + state.activeFolderId);
      } catch {
        // ignore
      }
    }
    renderAll();
    renderStillPreview();
  });

  exportBtn.addEventListener('click', () => {
    if (state.playing || state.exporting) return;
    runTimelinePlayback({ record: true, startIndex: 0 });
  });

  if (saveDriveProjectBtn) {
    saveDriveProjectBtn.addEventListener('click', () => {
      saveProjectToDriveForGpu();
    });
  }

  if (downloadProjectBtn) {
    downloadProjectBtn.addEventListener('click', () => {
      downloadProjectJson();
    });
  }

  uploadDriveBtn.addEventListener('click', () => {
    uploadFinishedVideoToDrive();
  });

  /* ==================== PUBLIC BRIDGE FOR APP.JS ==================== */
  window.VideoStudio = {
    init(opts = {}) {
      callbacks = { ...callbacks, ...opts };
      updateCanvasDimensions();
      renderAuthUi();
      window.PhotoCurator?.onAuthChange?.(() => renderAuthUi());
    },

    onLogout() {
      stopPlayback();
      card.classList.add('hidden');
      state.videos = [];
      state.photos = [];
      state.timeline = [];
    },

    setAlbums(albums, hasDriveApiKey) {
      state.albums = Array.isArray(albums) ? albums : [];
      if (!hasDriveApiKey || state.albums.length === 0) {
        card.classList.add('hidden');
        return;
      }

      card.classList.remove('hidden');
      const prevVal = albumSelect.value;
      albumSelect.innerHTML = '';

      for (const alb of state.albums) {
        const opt = document.createElement('option');
        opt.value = alb.folderId;
        opt.textContent = alb.label;
        albumSelect.append(opt);
      }

      const nextId =
        prevVal && state.albums.some((a) => a.folderId === prevVal)
          ? prevVal
          : state.albums[0].folderId;
      albumSelect.value = nextId;

      if (nextId && nextId !== state.selectedRootFolderId) {
        state.selectedRootFolderId = nextId;
        loadAlbum(nextId, { keepSubfolderMenu: false });
      }
    },

    openAlbum(folderId) {
      if (!folderId) return;
      card.classList.remove('hidden');
      if (albumSelect.querySelector(`option[value="${CSS.escape(folderId)}"]`)) {
        albumSelect.value = folderId;
      }
      state.selectedRootFolderId = folderId;
      window.switchAdminTab?.('video');
      loadAlbum(folderId, { keepSubfolderMenu: false });
    },
  };
})();
