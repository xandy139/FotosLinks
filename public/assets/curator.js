(() => {
  const OAUTH_STORAGE_KEY = 'pascom_gdrive_oauth_v1';
  const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

  const REASON_LABELS = {
    otima: 'Ótima',
    boa: 'Boa',
    repetida: 'Repetida',
    borrada: 'Borrada',
    escura: 'Muito escura',
    estourada: 'Estourada',
    olhos_fechados: 'Olhos fechados',
    obstruida: 'Obstruída',
    enquadramento: 'Enquadramento',
  };

  const SENSITIVITY_PRESETS = {
    conservative: {
      blurCutoff: 24,
      darkMeanCutoff: 24,
      darkRatioCutoff: 0.72,
      darkSpanCutoff: 78,
      brightMeanCutoff: 236,
      brightRatioCutoff: 0.56,
      dupHashMax: 13,
      dupColorMin: 0.965,
      dupWindow: 8,
    },
    balanced: {
      blurCutoff: 36,
      darkMeanCutoff: 30,
      darkRatioCutoff: 0.62,
      darkSpanCutoff: 92,
      brightMeanCutoff: 228,
      brightRatioCutoff: 0.45,
      dupHashMax: 19,
      dupColorMin: 0.94,
      dupWindow: 12,
    },
    strict: {
      blurCutoff: 50,
      darkMeanCutoff: 36,
      darkRatioCutoff: 0.52,
      darkSpanCutoff: 108,
      brightMeanCutoff: 220,
      brightRatioCutoff: 0.36,
      dupHashMax: 25,
      dupColorMin: 0.91,
      dupWindow: 16,
    },
  };

  const state = {
    initialized: false,
    albums: [],
    hasGeminiApiKey: false,
    geminiModel: 'gemini-3.5-flash-lite',
    googleOAuthClientId: '',
    oauthClientIdFromEnv: false,
    oauth: {
      accessToken: '',
      expiresAt: 0,
      email: '',
      displayName: '',
    },
    tokenClient: null,
    pendingConnectResolve: null,
    pendingConnectReject: null,

    selectedRootFolderId: '',
    activeFolderId: '',
    activeFolderName: '',
    hiddenFolderName: '',
    hiddenFolder: null,
    subfolders: [],

    photos: [],
    hiddenPhotos: [],
    groups: [],
    activeTab: 'all',
    selectedToRestore: new Set(),

    busy: false,
    cancelRequested: false,
    abortController: null,
    hasLocalAnalysis: false,
    hasAiAnalysis: false,

    lightboxList: [],
    lightboxIndex: -1,
    lightboxMode: 'main', // 'main' | 'archived'
    pendingMoveDirection: 'hide',
  };

  let callbacks = {
    showToast: () => {},
    onSessionExpired: () => {},
    onDriveChanged: () => {},
  };

  const authListeners = new Set();
  function notifyAuthListeners() {
    const info = {
      connected: Boolean(getValidGoogleToken()),
      email: state.oauth.email || '',
    };
    for (const fn of authListeners) {
      try {
        fn(info);
      } catch {
        // ignore
      }
    }
  }

  // DOM references
  const card = document.getElementById('curation-card');
  const geminiPill = document.getElementById('curation-gemini-pill');
  const googleStatus = document.getElementById('curation-google-status');
  const googleEmail = document.getElementById('curation-google-email');
  const googleDisconnectBtn = document.getElementById('curation-google-disconnect');
  const googleConnectBtn = document.getElementById('curation-google-connect');
  const oauthSetupToggle = document.getElementById('curation-oauth-setup-toggle');
  const oauthPanel = document.getElementById('curation-oauth-panel');
  const originCode = document.getElementById('curation-origin-code');
  const oauthForm = document.getElementById('curation-oauth-form');
  const oauthClientIdInput = document.getElementById('curation-oauth-client-id');
  const oauthEnvNote = document.getElementById('curation-oauth-env-note');
  const oauthSaveBtn = document.getElementById('curation-oauth-save');

  const albumSelect = document.getElementById('curation-album');
  const subfolderWrap = document.getElementById('curation-subfolder-wrap');
  const subfolderSelect = document.getElementById('curation-subfolder');
  const engineSelect = document.getElementById('curation-engine');
  const sensitivitySelect = document.getElementById('curation-sensitivity');
  const analyzeBtn = document.getElementById('curation-analyze-btn');
  const refineAiBtn = document.getElementById('curation-refine-ai-btn');
  const reloadBtn = document.getElementById('curation-reload-btn');
  const destBadge = document.getElementById('curation-dest-badge');
  const destNameEl = document.getElementById('curation-dest-name');

  const geminiHintEl = document.getElementById('curation-gemini-hint');
  const errorEl = document.getElementById('curation-error');
  const progressBox = document.getElementById('curation-progress');
  const progressTitle = document.getElementById('curation-progress-title');
  const progressDetail = document.getElementById('curation-progress-detail');
  const progressFill = document.getElementById('curation-progress-fill');
  const cancelBtn = document.getElementById('curation-cancel-btn');

  const statsBox = document.getElementById('curation-stats');
  const statTotal = document.getElementById('stat-total');
  const statKeep = document.getElementById('stat-keep');
  const statHide = document.getElementById('stat-hide');
  const statGroups = document.getElementById('stat-groups');
  const statHiddenFolder = document.getElementById('stat-hidden-folder');

  const workspace = document.getElementById('curation-workspace');
  const tabsContainer = document.querySelector('.curation-tabs');
  const tabCountAll = document.getElementById('tab-count-all');
  const tabCountHide = document.getElementById('tab-count-hide');
  const tabCountKeep = document.getElementById('tab-count-keep');
  const tabCountGroups = document.getElementById('tab-count-groups');
  const tabCountArchived = document.getElementById('tab-count-archived');

  const bulkMain = document.getElementById('curation-bulk-main');
  const bulkArchived = document.getElementById('curation-bulk-archived');
  const applySuggestionsBtn = document.getElementById('curation-apply-suggestions');
  const markBadBtn = document.getElementById('curation-mark-bad');
  const markDupsBtn = document.getElementById('curation-mark-dups');
  const clearMarksBtn = document.getElementById('curation-clear-marks');
  const archivedSelectAllBtn = document.getElementById('curation-archived-select-all');
  const archivedClearBtn = document.getElementById('curation-archived-clear');

  const emptyEl = document.getElementById('curation-empty');
  const emptyTitle = document.getElementById('curation-empty-title');
  const emptySub = document.getElementById('curation-empty-sub');
  const gridEl = document.getElementById('curation-grid');
  const groupsViewEl = document.getElementById('curation-groups-view');

  const actionHeadline = document.getElementById('curation-action-headline');
  const actionSub = document.getElementById('curation-action-sub');
  const moveBtn = document.getElementById('curation-move-btn');
  const restoreBtn = document.getElementById('curation-restore-btn');

  // Lightbox DOM
  const lbModal = document.getElementById('curator-lightbox');
  const lbName = document.getElementById('curator-lb-name');
  const lbSub = document.getElementById('curator-lb-sub');
  const lbScore = document.getElementById('curator-lb-score');
  const lbDrive = document.getElementById('curator-lb-drive');
  const lbClose = document.getElementById('curator-lb-close');
  const lbPrev = document.getElementById('curator-lb-prev');
  const lbNext = document.getElementById('curator-lb-next');
  const lbImg = document.getElementById('curator-lb-img');
  const lbBadges = document.getElementById('curator-lb-badges');
  const lbReason = document.getElementById('curator-lb-reason');
  const lbToggle = document.getElementById('curator-lb-toggle');

  // Confirm Modal DOM
  const confirmModal = document.getElementById('curator-confirm-modal');
  const confirmTitle = document.getElementById('curator-confirm-title');
  const confirmText = document.getElementById('curator-confirm-text');
  const confirmThumbs = document.getElementById('curator-confirm-thumbs');
  const confirmNote = document.getElementById('curator-confirm-note');
  const confirmClose = document.getElementById('curator-confirm-close');
  const confirmCancel = document.getElementById('curator-confirm-cancel');
  const confirmSubmit = document.getElementById('curator-confirm-submit');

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

  function setBusy(isBusy) {
    state.busy = isBusy;
    analyzeBtn.disabled = isBusy || state.photos.length === 0;
    refineAiBtn.disabled = isBusy || !state.hasGeminiApiKey || state.photos.length === 0;
    reloadBtn.disabled = isBusy;
    albumSelect.disabled = isBusy;
    subfolderSelect.disabled = isBusy;
    engineSelect.disabled = isBusy;
    sensitivitySelect.disabled = isBusy;
    updateActionBar();
  }

  function getValidGoogleToken() {
    if (!state.oauth.accessToken) return '';
    if (Date.now() >= state.oauth.expiresAt - 60_000) {
      clearGoogleAuth(false);
      return '';
    }
    return state.oauth.accessToken;
  }

  function saveGoogleAuth() {
    try {
      sessionStorage.setItem(OAUTH_STORAGE_KEY, JSON.stringify(state.oauth));
    } catch {
      // ignore
    }
  }

  function restoreGoogleAuth() {
    try {
      const raw = sessionStorage.getItem(OAUTH_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.accessToken && Number(parsed.expiresAt) > Date.now() + 60_000) {
        state.oauth = {
          accessToken: String(parsed.accessToken),
          expiresAt: Number(parsed.expiresAt),
          email: String(parsed.email || ''),
          displayName: String(parsed.displayName || ''),
        };
      } else {
        sessionStorage.removeItem(OAUTH_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }

  function clearGoogleAuth(notify = false) {
    state.oauth = { accessToken: '', expiresAt: 0, email: '', displayName: '' };
    try {
      sessionStorage.removeItem(OAUTH_STORAGE_KEY);
    } catch {
      // ignore
    }
    renderGoogleAuthUi();
    if (notify) {
      callbacks.showToast('Conta do Google Drive desconectada.');
    }
  }

  function renderGoogleAuthUi() {
    const token = getValidGoogleToken();
    if (token) {
      googleStatus.classList.remove('hidden');
      googleEmail.textContent = state.oauth.email
        ? `Drive: ${state.oauth.email}`
        : 'Google Drive conectado';
      googleConnectBtn.classList.add('hidden');
    } else {
      googleStatus.classList.add('hidden');
      googleConnectBtn.classList.remove('hidden');
    }
    notifyAuthListeners();
  }

  function renderEngineConfigUi() {
    if (state.hasGeminiApiKey) {
      geminiPill.textContent = `Gemini IA ativo (${state.geminiModel})`;
      geminiPill.classList.add('is-ai');
      geminiHintEl.classList.add('hidden');
      const hybridOpt = engineSelect.querySelector('option[value="hybrid"]');
      if (hybridOpt) {
        hybridOpt.textContent = 'Visual + Gemini IA (Recomendado — mais preciso)';
        hybridOpt.disabled = false;
      }
    } else {
      geminiPill.textContent = 'Análise Visual • Gemini IA opcional';
      geminiPill.classList.remove('is-ai');
      const hybridOpt = engineSelect.querySelector('option[value="hybrid"]');
      if (hybridOpt) {
        hybridOpt.textContent = 'Visual + Gemini IA (adicione GEMINI_API_KEY na Vercel)';
      }
      if (engineSelect.value === 'hybrid') {
        engineSelect.value = 'local';
      }
      geminiHintEl.innerHTML =
        'A análise visual local já está pronta para detectar fotos borradas, escuras/estouradas e repetidas. Para ativar também a <strong>Curadoria com Gemini IA</strong> (olhos fechados, expressões e composição), adicione a variável <code>GEMINI_API_KEY</code> na Vercel e faça Redeploy.';
      geminiHintEl.classList.remove('hidden');
    }

    originCode.textContent = window.location.origin;
    oauthClientIdInput.value = state.googleOAuthClientId || '';
    oauthClientIdInput.disabled = state.oauthClientIdFromEnv;
    oauthSaveBtn.classList.toggle('hidden', state.oauthClientIdFromEnv);
    oauthEnvNote.classList.toggle('hidden', !state.oauthClientIdFromEnv);

    refineAiBtn.classList.toggle(
      'hidden',
      !(state.hasGeminiApiKey && state.hasLocalAnalysis && !state.hasAiAnalysis)
    );
  }

  async function curationApi(path, options = {}) {
    const token = getValidGoogleToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (token) {
      headers['X-Google-Token'] = token;
    }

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
        clearGoogleAuth(false);
        throw new Error(
          data.error ||
            'A conexão com o Google Drive expirou. Clique em "Conectar Google Drive" novamente.'
        );
      }
      callbacks.onSessionExpired();
      throw new Error(data.error || 'Sessão expirada. Faça login novamente.');
    }

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao processar a solicitação.');
    }

    return data;
  }

  /* ==================== GOOGLE OAUTH 2.0 (GIS) ==================== */
  function waitForGoogleGis(timeoutMs = 6000) {
    return new Promise((resolve, reject) => {
      if (window.google?.accounts?.oauth2) {
        resolve(window.google.accounts.oauth2);
        return;
      }
      const start = Date.now();
      const timer = setInterval(() => {
        if (window.google?.accounts?.oauth2) {
          clearInterval(timer);
          resolve(window.google.accounts.oauth2);
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              'Não foi possível carregar o script do Google Sign-In. Verifique sua conexão e tente novamente.'
            )
          );
        }
      }, 150);
    });
  }

  async function connectGoogleDrive() {
    showError('');
    if (!state.googleOAuthClientId) {
      oauthPanel.classList.remove('hidden');
      oauthClientIdInput.focus();
      showError(
        'Configure o Google OAuth Client ID abaixo (leva 2 minutos) para ativar o botão "Conectar Google Drive".'
      );
      return false;
    }

    try {
      const oauth2 = await waitForGoogleGis();
      return await new Promise((resolve, reject) => {
        state.pendingConnectResolve = resolve;
        state.pendingConnectReject = reject;

        state.tokenClient = oauth2.initTokenClient({
          client_id: state.googleOAuthClientId,
          scope: GOOGLE_DRIVE_SCOPE,
          callback: async (tokenResp) => {
            if (tokenResp.error || !tokenResp.access_token) {
              const msg =
                tokenResp.error === 'access_denied'
                  ? 'Permissão do Google Drive não autorizada.'
                  : `Não foi possível conectar ao Google Drive (${tokenResp.error || 'cancelado'}).`;
              showError(msg);
              if (state.pendingConnectResolve) state.pendingConnectResolve(false);
              return;
            }

            const expiresInSec = Number(tokenResp.expires_in) || 3500;
            state.oauth = {
              accessToken: tokenResp.access_token,
              expiresAt: Date.now() + expiresInSec * 1000,
              email: '',
              displayName: '',
            };
            saveGoogleAuth();

            try {
              const info = await curationApi('/api/curation/oauth-verify', {
                method: 'POST',
                body: '{}',
              });
              state.oauth.email = info.emailAddress || '';
              state.oauth.displayName = info.displayName || '';
              saveGoogleAuth();
            } catch {
              // token still valid even if about lookup fails
            }

            renderGoogleAuthUi();
            oauthPanel.classList.add('hidden');
            callbacks.showToast(
              state.oauth.email
                ? `Google Drive conectado (${state.oauth.email})!`
                : 'Google Drive conectado com sucesso!'
            );
            if (state.pendingConnectResolve) state.pendingConnectResolve(true);
          },
          error_callback: () => {
            showError('Janela de login do Google fechada ou bloqueada pelo navegador.');
            if (state.pendingConnectResolve) state.pendingConnectResolve(false);
          },
        });

        state.tokenClient.requestAccessToken({ prompt: 'consent' });
      });
    } catch (err) {
      showError(err.message);
      return false;
    }
  }

  /* ==================== LOCAL VISUAL ANALYZER (CANVAS) ==================== */
  const workCanvas = document.createElement('canvas');
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  const hashCanvas = document.createElement('canvas');
  const hashCtx = hashCanvas.getContext('2d', { willReadFrequently: true });
  const aiCanvas = document.createElement('canvas');
  const aiCtx = aiCanvas.getContext('2d');

  function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Falha ao decodificar imagem'));
      };
      img.src = objUrl;
    });
  }

  function computeVisualFeatures(img) {
    // 1. Scale for sharpness & exposure analysis (max 240px)
    const maxDim = 240;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(24, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(24, Math.round((img.naturalHeight || 1) * scale));

    workCanvas.width = w;
    workCanvas.height = h;
    workCtx.drawImage(img, 0, 0, w, h);
    const { data } = workCtx.getImageData(0, 0, w, h);

    const gray = new Float32Array(w * h);
    const hist = new Uint32Array(256);
    let sumLum = 0;
    let darkCount = 0;
    let brightCount = 0;
    const totalPixels = w * h;

    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const y = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      gray[p] = y;
      const yi = Math.max(0, Math.min(255, Math.round(y)));
      hist[yi] += 1;
      sumLum += y;
      if (y < 14) darkCount += 1;
      if (y > 244) brightCount += 1;
    }

    const meanBrightness = sumLum / totalPixels;
    const darkRatio = darkCount / totalPixels;
    const brightRatio = brightCount / totalPixels;

    // 5th and 95th percentile luminance for dynamic range (protects dark candlelight photos with bright highlights)
    let acc = 0;
    let p5 = 0;
    let p95 = 255;
    const t5 = totalPixels * 0.05;
    const t95 = totalPixels * 0.95;
    for (let b = 0; b < 256; b += 1) {
      acc += hist[b];
      if (acc >= t5 && p5 === 0) p5 = b;
      if (acc >= t95) {
        p95 = b;
        break;
      }
    }
    const dynamicSpan = p95 - p5;

    // 2. Bokeh-safe sharpness: 4x4 tile Laplacian variance, averaging top 4 sharpest tiles
    // Portraits with sharp subject + blurred background still score very sharp!
    const cols = 4;
    const rows = 4;
    const tileScores = [];
    const tileW = Math.floor(w / cols);
    const tileH = Math.floor(h / rows);

    for (let ry = 0; ry < rows; ry += 1) {
      for (let rx = 0; rx < cols; rx += 1) {
        const x0 = Math.max(1, rx * tileW);
        const y0 = Math.max(1, ry * tileH);
        const x1 = Math.min(w - 2, (rx + 1) * tileW);
        const y1 = Math.min(h - 2, (ry + 1) * tileH);
        let sum = 0;
        let sumSq = 0;
        let count = 0;
        for (let y = y0; y < y1; y += 1) {
          const rowOff = y * w;
          for (let x = x0; x < x1; x += 1) {
            const idx = rowOff + x;
            const lap =
              -4 * gray[idx] +
              gray[idx - 1] +
              gray[idx + 1] +
              gray[idx - w] +
              gray[idx + w];
            sum += lap;
            sumSq += lap * lap;
            count += 1;
          }
        }
        if (count > 0) {
          const mean = sum / count;
          const variance = Math.max(0, sumSq / count - mean * mean);
          // Slight boost for center 2x2 tiles where the main subject usually is
          const isCenter = rx >= 1 && rx <= 2 && ry >= 1 && ry <= 2;
          tileScores.push(variance * (isCenter ? 1.15 : 1.0));
        }
      }
    }

    tileScores.sort((a, b) => b - a);
    const topK = tileScores.slice(0, 4);
    const topVariance =
      topK.length > 0 ? topK.reduce((s, v) => s + v, 0) / topK.length : 0;
    // Normalize into intuitive 0..100 sharpness score
    const sharpness = Math.min(100, Math.round(Math.sqrt(topVariance) * 4.2));

    // 3. Perceptual dHash (horizontal 9x8 = 64 bits) + vHash (vertical 8x9 = 64 bits)
    hashCanvas.width = 9;
    hashCanvas.height = 8;
    hashCtx.drawImage(img, 0, 0, 9, 8);
    const hImg = hashCtx.getImageData(0, 0, 9, 8).data;
    const dHash = new Uint8Array(64);
    let bit = 0;
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const i1 = (y * 9 + x) * 4;
        const i2 = (y * 9 + x + 1) * 4;
        const l1 = 0.299 * hImg[i1] + 0.587 * hImg[i1 + 1] + 0.114 * hImg[i1 + 2];
        const l2 = 0.299 * hImg[i2] + 0.587 * hImg[i2 + 1] + 0.114 * hImg[i2 + 2];
        dHash[bit++] = l1 > l2 ? 1 : 0;
      }
    }

    hashCanvas.width = 8;
    hashCanvas.height = 9;
    hashCtx.drawImage(img, 0, 0, 8, 9);
    const vImg = hashCtx.getImageData(0, 0, 8, 9).data;
    const vHash = new Uint8Array(64);
    bit = 0;
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const i1 = (y * 8 + x) * 4;
        const i2 = ((y + 1) * 8 + x) * 4;
        const l1 = 0.299 * vImg[i1] + 0.587 * vImg[i1 + 1] + 0.114 * vImg[i1 + 2];
        const l2 = 0.299 * vImg[i2] + 0.587 * vImg[i2 + 1] + 0.114 * vImg[i2 + 2];
        vHash[bit++] = l1 > l2 ? 1 : 0;
      }
    }

    // 4. 4x4 RGB spatial color vector (48 floats, L2 normalized)
    hashCanvas.width = 4;
    hashCanvas.height = 4;
    hashCtx.drawImage(img, 0, 0, 4, 4);
    const cImg = hashCtx.getImageData(0, 0, 4, 4).data;
    const colorVec = new Float32Array(48);
    let normSq = 0;
    for (let i = 0, j = 0; i < 64; i += 4) {
      colorVec[j] = cImg[i];
      colorVec[j + 1] = cImg[i + 1];
      colorVec[j + 2] = cImg[i + 2];
      normSq +=
        cImg[i] * cImg[i] +
        cImg[i + 1] * cImg[i + 1] +
        cImg[i + 2] * cImg[i + 2];
      j += 3;
    }
    const norm = Math.sqrt(normSq) || 1;
    for (let j = 0; j < 48; j += 1) colorVec[j] /= norm;

    // 5. Compact JPEG base64 for Gemini Vision (max 320px, quality 0.68 -> ~12-18KB)
    const aiMax = 320;
    const aiScale = Math.min(1, aiMax / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const aw = Math.max(32, Math.round((img.naturalWidth || 1) * aiScale));
    const ah = Math.max(32, Math.round((img.naturalHeight || 1) * aiScale));
    aiCanvas.width = aw;
    aiCanvas.height = ah;
    aiCtx.drawImage(img, 0, 0, aw, ah);
    const aiBase64 = aiCanvas.toDataURL('image/jpeg', 0.68);

    return {
      sharpness,
      brightness: Math.round(meanBrightness),
      darkRatio,
      brightRatio,
      dynamicSpan,
      dHash,
      vHash,
      colorVec,
      aiBase64,
    };
  }

  function hashDistance(a, b) {
    if (!a || !b) return 128;
    let dist = 0;
    for (let i = 0; i < a.dHash.length; i += 1) {
      if (a.dHash[i] !== b.dHash[i]) dist += 1;
      if (a.vHash[i] !== b.vHash[i]) dist += 1;
    }
    return dist; // 0..128
  }

  function colorSimilarity(a, b) {
    if (!a || !b) return 0;
    let dot = 0;
    for (let i = 0; i < a.colorVec.length; i += 1) {
      dot += a.colorVec[i] * b.colorVec[i];
    }
    return dot; // 0..1
  }

  function computeLocalQualityScore(photo) {
    const f = photo.features;
    if (!f) return 60;
    let score = 0;
    // Sharpness dominates (up to 65 pts)
    score += Math.min(100, f.sharpness) * 0.65;

    // Balanced exposure (up to 25 pts)
    const brightDist = Math.abs(f.brightness - 122);
    const expScore = Math.max(0, 100 - brightDist * 0.85);
    score += expScore * 0.25;

    // Dynamic range & resolution bonus (up to 10 pts)
    const spanBonus = Math.min(1, f.dynamicSpan / 160) * 6;
    const mp = ((photo.width || 0) * (photo.height || 0)) / 1_000_000;
    const resBonus = Math.min(4, mp * 0.4);
    score += spanBonus + resBonus;

    return Math.max(1, Math.min(99, Math.round(score)));
  }

  function applyLocalClassification() {
    const preset =
      SENSITIVITY_PRESETS[sensitivitySelect.value] ||
      SENSITIVITY_PRESETS.conservative;

    // Reset local classifications & grouping
    for (const p of state.photos) {
      p.groupId = '';
      p.isGroupWinner = false;
      p.betterPhotoId = '';
      p.localScore = computeLocalQualityScore(p);

      const f = p.features;
      if (!f) {
        p.localDecision = 'keep';
        p.localReason = 'boa';
        p.localSummary = 'Não foi possível inspecionar os pixels — mantida por segurança.';
        continue;
      }

      if (f.sharpness < preset.blurCutoff) {
        p.localDecision = 'hide';
        p.localReason = 'borrada';
        p.localSummary = `Baixa nitidez detectada (foco ${f.sharpness}/100).`;
      } else if (
        f.brightness < preset.darkMeanCutoff &&
        f.darkRatio > preset.darkRatioCutoff &&
        f.dynamicSpan < preset.darkSpanCutoff
      ) {
        p.localDecision = 'hide';
        p.localReason = 'escura';
        p.localSummary = `Foto muito subexposta/escura (brilho ${f.brightness}/255).`;
      } else if (
        f.brightness > preset.brightMeanCutoff &&
        f.brightRatio > preset.brightRatioCutoff
      ) {
        p.localDecision = 'hide';
        p.localReason = 'estourada';
        p.localSummary = `Excesso de luz / imagem estourada (brilho ${f.brightness}/255).`;
      } else {
        p.localDecision = 'keep';
        p.localReason = p.localScore >= 72 ? 'otima' : 'boa';
        p.localSummary =
          p.localScore >= 72
            ? `Boa nitidez (${f.sharpness}/100) e exposição equilibrada.`
            : `Foto aproveitável (nitidez ${f.sharpness}/100).`;
      }
    }

    // Union-Find for visual duplicate/burst grouping
    const n = state.photos.length;
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = (x) => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const union = (a, b) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    for (let i = 0; i < n; i += 1) {
      const fi = state.photos[i].features;
      if (!fi) continue;
      const maxJ = Math.min(n - 1, i + preset.dupWindow);
      for (let j = i + 1; j <= maxJ; j += 1) {
        const fj = state.photos[j].features;
        if (!fj) continue;
        const hDist = hashDistance(fi, fj);
        if (hDist <= preset.dupHashMax) {
          const cSim = colorSimilarity(fi, fj);
          if (cSim >= preset.dupColorMin) {
            union(i, j);
          }
        }
      }
    }

    const clusters = new Map();
    for (let i = 0; i < n; i += 1) {
      const root = find(i);
      if (!clusters.has(root)) clusters.set(root, []);
      clusters.get(root).push(state.photos[i]);
    }

    state.groups = [];
    let groupSeq = 1;
    for (const members of clusters.values()) {
      if (members.length < 2) continue;
      const gid = `seq-${groupSeq}`;
      groupSeq += 1;

      // Pick sharpest/best exposed photo in sequence
      let winner = members[0];
      for (const m of members) {
        m.groupId = gid;
        if (m.localScore > winner.localScore) {
          winner = m;
        }
      }

      winner.isGroupWinner = true;
      if (winner.localDecision === 'keep') {
        winner.localReason = 'otima';
        winner.localSummary = `Melhor da sequência (${members.length} fotos parecidas • nitidez ${winner.features?.sharpness || 0}/100).`;
      }

      for (const m of members) {
        if (m.id === winner.id) continue;
        if (m.localDecision === 'keep') {
          m.localDecision = 'hide';
          m.localReason = 'repetida';
          m.betterPhotoId = winner.id;
          m.localSummary = `Repetida — "${winner.name}" tem melhor nitidez nesta sequência.`;
        } else {
          m.betterPhotoId = winner.id;
        }
      }

      state.groups.push({
        id: gid,
        label: `Sequência #${groupSeq - 1}`,
        photoIds: members.map((m) => m.id),
      });
    }

    // Apply local results to active decisions (unless AI already analyzed)
    for (const p of state.photos) {
      p.source = 'local';
      p.score = p.localScore;
      p.reason = p.localReason;
      p.summary = p.localSummary;
      p.suggestedDecision = p.localDecision;
      p.decision = p.localDecision;
    }
  }

  async function runLocalVisualScan() {
    const total = state.photos.length;
    let completed = 0;
    const concurrency = 6;
    let cursor = 0;

    showProgress(
      'Analisando nitidez, luz e fotos repetidas...',
      `0 de ${total} fotos processadas`,
      2
    );

    const token = getValidGoogleToken();
    const signal = state.abortController?.signal;

    async function worker() {
      while (cursor < total && !state.cancelRequested) {
        const idx = cursor;
        cursor += 1;
        const photo = state.photos[idx];

        if (!photo.features) {
          try {
            const headers = {};
            if (token) headers['X-Google-Token'] = token;
            const res = await fetch(
              `/api/curation/thumb/${encodeURIComponent(photo.id)}?sz=320`,
              { credentials: 'same-origin', headers, signal }
            );
            if (res.ok) {
              const blob = await res.blob();
              const img = await loadImageFromBlob(blob);
              photo.features = computeVisualFeatures(img);
            }
          } catch {
            // Skip pixel failure gracefully (keeps photo safe)
          }
        }

        completed += 1;
        if (completed % 3 === 0 || completed === total) {
          const pct = (completed / total) * 100;
          showProgress(
            'Analisando nitidez, luz e fotos repetidas...',
            `${completed} de ${total} fotos processadas`,
            pct
          );
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(concurrency, total) }, () => worker())
    );

    if (state.cancelRequested) return false;
    applyLocalClassification();
    state.hasLocalAnalysis = true;
    state.hasAiAnalysis = false;
    return true;
  }

  /* ==================== GEMINI AI BATCH ORCHESTRATOR ==================== */
  function buildGeminiBatches(batchSize = 8) {
    // Keep visual duplicate groups intact in the same batch so Gemini compares them side-by-side!
    const batches = [];
    const visited = new Set();
    let current = [];

    const flush = () => {
      if (current.length > 0) {
        batches.push(current);
        current = [];
      }
    };

    const byId = new Map(state.photos.map((p) => [p.id, p]));
    const groupByPhotoId = new Map();
    for (const g of state.groups) {
      for (const pid of g.photoIds) groupByPhotoId.set(pid, g);
    }

    for (const photo of state.photos) {
      if (visited.has(photo.id)) continue;
      if (!photo.features?.aiBase64) continue;

      const group = groupByPhotoId.get(photo.id);
      if (group) {
        const members = group.photoIds
          .map((pid) => byId.get(pid))
          .filter((p) => p && !visited.has(p.id) && p.features?.aiBase64);
        for (const m of members) visited.add(m.id);

        if (members.length > batchSize) {
          flush();
          for (let i = 0; i < members.length; i += batchSize) {
            batches.push(members.slice(i, i + batchSize));
          }
        } else {
          if (current.length + members.length > batchSize) {
            flush();
          }
          current.push(...members);
        }
      } else {
        visited.add(photo.id);
        if (current.length >= batchSize) flush();
        current.push(photo);
      }
    }
    flush();
    return batches;
  }

  async function runGeminiRefinement() {
    const batches = buildGeminiBatches(8);
    if (batches.length === 0) return false;

    const sensitivity = sensitivitySelect.value || 'conservative';
    const byId = new Map(state.photos.map((p) => [p.id, p]));
    let failedBatches = 0;

    for (let i = 0; i < batches.length; i += 1) {
      if (state.cancelRequested) return false;

      const batch = batches[i];
      showProgress(
        `Gemini IA analisando foco, expressões e repetidas...`,
        `Lote ${i + 1} de ${batches.length} (${batch.length} fotos neste lote)`,
        ((i + 0.15) / batches.length) * 100
      );

      const payload = {
        albumName: state.activeFolderName,
        sensitivity,
        photos: batch.map((p) => ({
          id: p.id,
          name: p.name,
          captureTime: p.captureTime,
          groupId: p.groupId || '',
          localMetrics: p.features
            ? {
                sharpness: p.features.sharpness,
                brightness: p.features.brightness,
              }
            : null,
          imageBase64: p.features.aiBase64,
        })),
      };

      let data = null;
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          data = await curationApi('/api/curation/analyze-gemini', {
            method: 'POST',
            body: JSON.stringify(payload),
            signal: state.abortController?.signal,
          });
          break;
        } catch (err) {
          lastErr = err;
          if (state.cancelRequested) return false;
          if (
            attempt === 0 &&
            /Limite temporário|pico temporário|high demand|429|503/i.test(err.message)
          ) {
            showProgress(
              'Gemini com pico temporário de acesso...',
              `Retentando lote ${i + 1} de ${batches.length} em 4 segundos...`,
              (i / batches.length) * 100
            );
            await new Promise((r) => setTimeout(r, 4000));
            continue;
          }
          break;
        }
      }

      if (!data) {
        failedBatches += 1;
        // Stop early on invalid API key (400/403/503)
        if (/GEMINI_API_KEY|inválida|não configurada/i.test(lastErr?.message || '')) {
          throw lastErr;
        }
        continue;
      }

      for (const item of data.results || []) {
        const photo = byId.get(item.id);
        if (!photo) continue;
        photo.source = 'gemini';
        photo.score = item.score;
        photo.reason = item.reason;
        photo.summary = item.summary || photo.localSummary;
        photo.betterPhotoId = item.betterPhotoId || photo.betterPhotoId;
        photo.suggestedDecision = item.decision;
        photo.decision = item.decision;
      }

      // Refresh winner badge inside groups touched by this batch
      for (const g of state.groups) {
        const members = g.photoIds.map((pid) => byId.get(pid)).filter(Boolean);
        const kept = members.filter((m) => m.decision === 'keep');
        if (kept.length > 0) {
          let best = kept[0];
          for (const m of kept) {
            if ((m.score || 0) > (best.score || 0)) best = m;
          }
          for (const m of members) m.isGroupWinner = m.id === best.id;
        }
      }

      showProgress(
        `Gemini IA analisando foco, expressões e repetidas...`,
        `Lote ${i + 1} de ${batches.length} concluído`,
        ((i + 1) / batches.length) * 100
      );
      renderAll();
    }

    state.hasAiAnalysis = true;
    if (failedBatches > 0) {
      callbacks.showToast(
        `Curadoria concluída (${failedBatches} lote(s) mantiveram a análise visual local).`
      );
    }
    return true;
  }

  /* ==================== LOAD ALBUM & MOVE / RESTORE ==================== */
  async function loadAlbum(folderId, { keepSubfolderMenu = false } = {}) {
    if (!folderId) return;
    showError('');
    state.activeFolderId = folderId;
    state.photos = [];
    state.hiddenPhotos = [];
    state.groups = [];
    state.selectedToRestore.clear();
    state.hasLocalAnalysis = false;
    state.hasAiAnalysis = false;
    state.activeTab = 'all';

    setBusy(true);
    showProgress('Carregando fotos do Google Drive...', 'Buscando lista completa do álbum...', 30);

    try {
      const data = await curationApi(
        `/api/curation/album/${encodeURIComponent(folderId)}`
      );

      state.activeFolderName = data.folder?.name || 'Álbum';
      state.hiddenFolderName =
        data.hiddenFolderName || `${state.activeFolderName} - Ocultas`;
      state.hiddenFolder = data.hiddenFolder || null;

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

      state.photos = (data.photos || []).map((p) => ({
        ...p,
        decision: 'keep',
        suggestedDecision: 'keep',
        score: null,
        reason: '',
        summary: 'Clique em "Analisar fotos" ou clique na foto para marcar manualmente.',
        source: 'none',
        groupId: '',
        isGroupWinner: false,
        betterPhotoId: '',
        features: null,
      }));

      state.hiddenPhotos = data.hiddenPhotos || [];

      destNameEl.textContent = state.hiddenFolderName;
      destBadge.classList.remove('hidden');
      statsBox.classList.remove('hidden');
      workspace.classList.remove('hidden');

      renderAll();
    } catch (err) {
      showError(err.message);
    } finally {
      hideProgress();
      renderEngineConfigUi();
      setBusy(false);
    }
  }

  async function executeMove(direction) {
    const isHide = direction === 'hide';
    const targetIds = isHide
      ? state.photos.filter((p) => p.decision === 'hide').map((p) => p.id)
      : Array.from(state.selectedToRestore);

    if (targetIds.length === 0) return;

    // Ensure Google Drive OAuth token
    if (!getValidGoogleToken()) {
      const ok = await connectGoogleDrive();
      if (!ok) return;
    }

    closeConfirmModal();
    showError('');
    state.cancelRequested = false;
    setBusy(true);

    const chunkSize = 20;
    let movedTotal = 0;
    let failedTotal = 0;
    let resolvedHiddenFolder = state.hiddenFolder;
    const movedSet = new Set();

    try {
      for (let i = 0; i < targetIds.length; i += chunkSize) {
        if (state.cancelRequested) break;
        const chunk = targetIds.slice(i, i + chunkSize);
        const pct = ((i + chunk.length * 0.3) / targetIds.length) * 100;
        showProgress(
          isHide
            ? `Movendo fotos para "${state.hiddenFolderName}"...`
            : `Restaurando fotos para "${state.activeFolderName}"...`,
          `${movedTotal} de ${targetIds.length} movidas`,
          pct
        );

        const data = await curationApi('/api/curation/move', {
          method: 'POST',
          body: JSON.stringify({
            albumFolderId: state.activeFolderId,
            albumName: state.activeFolderName,
            hiddenFolderId: resolvedHiddenFolder?.id || '',
            direction,
            fileIds: chunk,
          }),
        });

        if (data.hiddenFolder?.id) {
          resolvedHiddenFolder = data.hiddenFolder;
          state.hiddenFolder = data.hiddenFolder;
          state.hiddenFolderName = data.hiddenFolder.name || state.hiddenFolderName;
        }

        for (const id of data.movedIds || []) {
          movedSet.add(id);
          movedTotal += 1;
        }
        failedTotal += (data.failed || []).length;

        showProgress(
          isHide
            ? `Movendo fotos para "${state.hiddenFolderName}"...`
            : `Restaurando fotos para "${state.activeFolderName}"...`,
          `${movedTotal} de ${targetIds.length} movidas`,
          ((i + chunk.length) / targetIds.length) * 100
        );
      }

      if (movedTotal > 0) {
        if (isHide) {
          const movedPhotos = state.photos.filter((p) => movedSet.has(p.id));
          state.photos = state.photos.filter((p) => !movedSet.has(p.id));
          state.hiddenPhotos = [...movedPhotos, ...state.hiddenPhotos];
          // Update sequence groups
          state.groups = state.groups
            .map((g) => ({
              ...g,
              photoIds: g.photoIds.filter((pid) => !movedSet.has(pid)),
            }))
            .filter((g) => g.photoIds.length >= 2);
          callbacks.showToast(
            `${movedTotal} foto(s) movida(s) para "${state.hiddenFolderName}"!`
          );
        } else {
          const restored = state.hiddenPhotos
            .filter((p) => movedSet.has(p.id))
            .map((p) => ({
              ...p,
              decision: 'keep',
              suggestedDecision: 'keep',
              score: null,
              reason: 'boa',
              summary: 'Restaurada da pasta de ocultas.',
              source: 'none',
              groupId: '',
              isGroupWinner: false,
              betterPhotoId: '',
              features: null,
            }));
          state.hiddenPhotos = state.hiddenPhotos.filter(
            (p) => !movedSet.has(p.id)
          );
          state.photos = [...restored, ...state.photos];
          state.selectedToRestore.clear();
          callbacks.showToast(
            `${movedTotal} foto(s) restaurada(s) para o álbum!`
          );
        }
        callbacks.onDriveChanged();
      }

      if (failedTotal > 0) {
        showError(
          `${movedTotal} foto(s) movida(s), mas ${failedTotal} não puderam ser movidas. Verifique sua permissão de edição no Google Drive.`
        );
      }

      renderAll();
    } catch (err) {
      showError(err.message);
    } finally {
      hideProgress();
      setBusy(false);
    }
  }

  /* ==================== RENDERING ==================== */
  function getScoreClass(score) {
    if (score === null || score === undefined) return '';
    if (score >= 70) return 'score-high';
    if (score >= 45) return 'score-mid';
    return 'score-low';
  }

  function createZoomIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.innerHTML =
      '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>';
    return svg;
  }

  function buildPhotoCard(photo, { archived = false, listForLightbox = [] } = {}) {
    const isHide = photo.decision === 'hide';
    const isRestoreSel = archived && state.selectedToRestore.has(photo.id);

    const cardEl = document.createElement('article');
    cardEl.className = archived
      ? `curator-card${isRestoreSel ? ' is-restore-selected' : ''}`
      : `curator-card ${isHide ? 'is-hide' : 'is-keep'}`;

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'curator-thumb';

    const img = document.createElement('img');
    img.src = photo.thumbUrl;
    img.alt = photo.name;
    img.loading = 'lazy';
    img.addEventListener('error', () => {
      if (!img.dataset.fallback) {
        img.dataset.fallback = '1';
        img.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(photo.id)}=w480`;
      }
    });
    thumbWrap.append(img);

    const chip = document.createElement('span');
    if (archived) {
      chip.className = `curator-status-chip ${isRestoreSel ? 'chip-restore' : 'chip-archived'}`;
      chip.textContent = isRestoreSel ? 'Restaurar' : 'Oculta';
    } else {
      chip.className = `curator-status-chip ${isHide ? 'chip-hide' : 'chip-keep'}`;
      chip.textContent = isHide ? 'Ocultar' : 'Manter';
    }
    thumbWrap.append(chip);

    if (!archived && photo.score !== null && photo.score !== undefined) {
      const scorePill = document.createElement('span');
      scorePill.className = `curator-score-pill ${getScoreClass(photo.score)}`;
      scorePill.textContent = `${photo.score}`;
      scorePill.title = `Nota de qualidade: ${photo.score}/100`;
      thumbWrap.append(scorePill);
    }

    if (!archived && photo.isGroupWinner) {
      const ribbon = document.createElement('span');
      ribbon.className = 'curator-winner-ribbon';
      ribbon.textContent = 'Melhor da sequência';
      thumbWrap.append(ribbon);
    }

    const zoomBtn = document.createElement('button');
    zoomBtn.type = 'button';
    zoomBtn.className = 'curator-zoom-btn';
    zoomBtn.title = 'Ampliar foto e ver detalhes';
    zoomBtn.append(createZoomIconSvg());
    zoomBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openLightbox(photo.id, listForLightbox, archived ? 'archived' : 'main');
    });
    thumbWrap.append(zoomBtn);

    const body = document.createElement('div');
    body.className = 'curator-card-body';

    const top = document.createElement('div');
    top.className = 'curator-card-top';

    const fname = document.createElement('span');
    fname.className = 'curator-filename';
    fname.textContent = photo.name;
    fname.title = photo.name;
    top.append(fname);

    if (!archived && photo.reason && REASON_LABELS[photo.reason]) {
      const tag = document.createElement('span');
      tag.className = `curator-reason-tag tag-${photo.reason}`;
      tag.textContent = REASON_LABELS[photo.reason];
      top.append(tag);
    }
    body.append(top);

    const summaryP = document.createElement('p');
    summaryP.className = 'curator-summary';
    if (archived) {
      summaryP.textContent = isRestoreSel
        ? 'Marcada para voltar ao álbum visível.'
        : 'Clique para selecionar e restaurar ao site.';
    } else {
      if (photo.source === 'gemini') {
        const aiMark = document.createElement('span');
        aiMark.className = 'curator-ai-mark';
        aiMark.textContent = 'IA';
        summaryP.append(aiMark);
      }
      summaryP.append(document.createTextNode(photo.summary || ''));
    }
    body.append(summaryP);

    cardEl.append(thumbWrap, body);

    cardEl.addEventListener('click', () => {
      if (state.busy) return;
      if (archived) {
        if (state.selectedToRestore.has(photo.id)) {
          state.selectedToRestore.delete(photo.id);
        } else {
          state.selectedToRestore.add(photo.id);
        }
      } else {
        photo.decision = photo.decision === 'hide' ? 'keep' : 'hide';
      }
      renderAll();
    });

    return cardEl;
  }

  function updateStatsAndTabs() {
    const total = state.photos.length;
    const toHide = state.photos.filter((p) => p.decision === 'hide').length;
    const toKeep = total - toHide;
    const groupCount = state.groups.length;
    const archivedCount = state.hiddenPhotos.length;

    statTotal.textContent = String(total);
    statKeep.textContent = String(toKeep);
    statHide.textContent = String(toHide);
    statGroups.textContent = String(groupCount);
    statHiddenFolder.textContent = String(archivedCount);

    tabCountAll.textContent = String(total);
    tabCountHide.textContent = String(toHide);
    tabCountKeep.textContent = String(toKeep);
    tabCountGroups.textContent = String(groupCount);
    tabCountArchived.textContent = String(archivedCount);

    for (const btn of tabsContainer.querySelectorAll('.curation-tab')) {
      btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab);
    }

    const isArchivedTab = state.activeTab === 'archived';
    bulkMain.classList.toggle('hidden', isArchivedTab);
    bulkArchived.classList.toggle('hidden', !isArchivedTab);
  }

  function updateActionBar() {
    const isArchivedTab = state.activeTab === 'archived';
    moveBtn.classList.toggle('hidden', isArchivedTab);
    restoreBtn.classList.toggle('hidden', !isArchivedTab);

    if (isArchivedTab) {
      const selCount = state.selectedToRestore.size;
      restoreBtn.disabled = state.busy || selCount === 0;
      restoreBtn.textContent =
        selCount > 0
          ? `Restaurar ${selCount} foto(s) para o álbum`
          : 'Restaurar selecionadas para o álbum';
      actionHeadline.textContent =
        selCount > 0
          ? `${selCount} foto(s) selecionada(s) para voltar ao álbum "${state.activeFolderName}"`
          : `Fotos atualmente em "${state.hiddenFolderName}" (ocultas no site)`;
      actionSub.textContent =
        'Clique nas fotos ocultas que deseja mover de volta para a pasta principal do evento.';
      return;
    }

    const toHide = state.photos.filter((p) => p.decision === 'hide').length;
    const toKeep = state.photos.length - toHide;
    moveBtn.disabled = state.busy || toHide === 0;
    moveBtn.textContent =
      toHide > 0
        ? `Mover ${toHide} foto(s) para "${state.hiddenFolderName}"`
        : `Mover fotos para "${state.hiddenFolderName}"`;

    if (toHide > 0) {
      actionHeadline.textContent = `${toHide} foto(s) marcada(s) para ocultar • ${toKeep} permanecerão visíveis no site`;
      actionSub.textContent = getValidGoogleToken()
        ? `Destino: pasta "${state.hiddenFolderName}" dentro do evento. Nada é excluído.`
        : `Ao clicar em mover, será pedido para conectar sua conta do Google Drive.`;
    } else {
      actionHeadline.textContent = 'Nenhuma foto marcada para ocultar no momento';
      actionSub.textContent =
        'Clique em "Analisar fotos" ou marque manualmente as fotos que deseja enviar para a pasta de ocultas.';
    }
  }

  function renderMainContent() {
    gridEl.innerHTML = '';
    groupsViewEl.innerHTML = '';
    emptyEl.classList.add('hidden');

    if (state.activeTab === 'groups') {
      gridEl.classList.add('hidden');
      groupsViewEl.classList.remove('hidden');

      if (state.groups.length === 0) {
        emptyEl.classList.remove('hidden');
        emptyTitle.textContent = state.hasLocalAnalysis
          ? 'Nenhuma sequência de fotos repetidas encontrada'
          : 'Execute "Analisar fotos" para detectar sequências repetidas';
        emptySub.textContent = state.hasLocalAnalysis
          ? 'Se quiser agrupar cenas um pouco mais parecidas, mude o critério para Equilibrado ou Rigoroso.'
          : 'O sistema agrupa fotos tiradas em sequência e destaca automaticamente a melhor de cada cena.';
        return;
      }

      const byId = new Map(state.photos.map((p) => [p.id, p]));
      for (const group of state.groups) {
        const members = group.photoIds.map((id) => byId.get(id)).filter(Boolean);
        if (members.length < 2) continue;

        const keptCount = members.filter((m) => m.decision === 'keep').length;
        const hideCount = members.length - keptCount;

        const gCard = document.createElement('section');
        gCard.className = 'sequence-group-card';

        const header = document.createElement('div');
        header.className = 'sequence-group-header';

        const left = document.createElement('div');
        const title = document.createElement('div');
        title.className = 'sequence-group-title';
        title.textContent = `${group.label} — ${members.length} fotos parecidas`;
        const meta = document.createElement('div');
        meta.className = 'sequence-group-meta';
        meta.textContent = `${keptCount} mantida(s) • ${hideCount} marcada(s) para ocultar`;
        left.append(title, meta);

        const keepAllBtn = document.createElement('button');
        keepAllBtn.type = 'button';
        keepAllBtn.className = 'btn btn-ghost btn-sm';
        keepAllBtn.textContent = 'Manter todas desta sequência';
        keepAllBtn.addEventListener('click', () => {
          for (const m of members) m.decision = 'keep';
          renderAll();
        });

        header.append(left, keepAllBtn);

        const strip = document.createElement('div');
        strip.className = 'sequence-group-strip';
        for (const m of members) {
          strip.append(buildPhotoCard(m, { archived: false, listForLightbox: members }));
        }

        gCard.append(header, strip);
        groupsViewEl.append(gCard);
      }
      return;
    }

    groupsViewEl.classList.add('hidden');
    gridEl.classList.remove('hidden');

    if (state.activeTab === 'archived') {
      if (state.hiddenPhotos.length === 0) {
        emptyEl.classList.remove('hidden');
        emptyTitle.textContent = `Nenhuma foto em "${state.hiddenFolderName}" ainda`;
        emptySub.textContent =
          'Quando você mover fotos ruins ou repetidas, elas ficarão guardadas com segurança aqui (invisíveis no site) e poderão ser restauradas a qualquer momento.';
        return;
      }

      const frag = document.createDocumentFragment();
      for (const photo of state.hiddenPhotos) {
        frag.append(
          buildPhotoCard(photo, {
            archived: true,
            listForLightbox: state.hiddenPhotos,
          })
        );
      }
      gridEl.append(frag);
      return;
    }

    let list = state.photos;
    if (state.activeTab === 'hide') {
      list = state.photos.filter((p) => p.decision === 'hide');
    } else if (state.activeTab === 'keep') {
      list = state.photos.filter((p) => p.decision === 'keep');
    }

    if (list.length === 0) {
      emptyEl.classList.remove('hidden');
      if (state.photos.length === 0) {
        emptyTitle.textContent = 'Nenhuma foto encontrada diretamente nesta pasta';
        emptySub.textContent =
          state.subfolders.length > 0
            ? 'Este evento possui subpastas — selecione uma subpasta no campo acima para analisar.'
            : 'Envie fotos para esta pasta no Google Drive e clique em Recarregar pasta.';
      } else if (state.activeTab === 'hide') {
        emptyTitle.textContent = 'Nenhuma foto marcada para ocultar';
        emptySub.textContent =
          'Clique em "Analisar fotos" ou clique em qualquer foto na aba Todas para marcá-la.';
      } else {
        emptyTitle.textContent = 'Nenhuma foto nesta aba';
        emptySub.textContent = '';
      }
      return;
    }

    const frag = document.createDocumentFragment();
    for (const photo of list) {
      frag.append(
        buildPhotoCard(photo, { archived: false, listForLightbox: list })
      );
    }
    gridEl.append(frag);
  }

  function renderAll() {
    updateStatsAndTabs();
    renderMainContent();
    updateActionBar();
    renderEngineConfigUi();
  }

  /* ==================== LIGHTBOX ==================== */
  function openLightbox(photoId, list, mode) {
    const idx = list.findIndex((p) => p.id === photoId);
    if (idx === -1) return;
    state.lightboxList = list;
    state.lightboxIndex = idx;
    state.lightboxMode = mode;
    renderLightbox();
    lbModal.classList.remove('hidden');
  }

  function closeLightbox() {
    lbModal.classList.add('hidden');
    state.lightboxIndex = -1;
  }

  function renderLightbox() {
    const photo = state.lightboxList[state.lightboxIndex];
    if (!photo) return;

    lbName.textContent = photo.name;
    const dims =
      photo.width && photo.height ? `${photo.width}×${photo.height}` : '';
    const pos = `${state.lightboxIndex + 1} de ${state.lightboxList.length}`;
    lbSub.textContent = [pos, dims, photo.captureTime ? photo.captureTime.slice(0, 19).replace('T', ' ') : '']
      .filter(Boolean)
      .join(' • ');

    lbDrive.href = photo.viewUrl || '#';
    lbImg.src = photo.fullUrl || photo.thumbUrl;
    lbImg.alt = photo.name;

    if (
      state.lightboxMode === 'main' &&
      photo.score !== null &&
      photo.score !== undefined
    ) {
      lbScore.textContent = `Nota ${photo.score}/100`;
      lbScore.className = `curator-score-pill ${getScoreClass(photo.score)}`;
      lbScore.classList.remove('hidden');
    } else {
      lbScore.classList.add('hidden');
    }

    lbBadges.innerHTML = '';
    if (state.lightboxMode === 'archived') {
      const isSel = state.selectedToRestore.has(photo.id);
      const b = document.createElement('span');
      b.className = `status-badge ${isSel ? 'status-auto' : 'status-inactive'}`;
      b.textContent = isSel ? 'Marcada para restaurar' : 'Na pasta de ocultas';
      lbBadges.append(b);
      lbReason.textContent = `Guardada na pasta "${state.hiddenFolderName}".`;
      lbToggle.className = isSel ? 'btn btn-ghost' : 'btn btn-primary';
      lbToggle.textContent = isSel ? 'Cancelar restauração' : 'Marcar para restaurar';
    } else {
      const isHide = photo.decision === 'hide';
      const st = document.createElement('span');
      st.className = `status-badge ${isHide ? 'status-inactive' : 'status-active'}`;
      st.textContent = isHide ? 'Marcada para Ocultar' : 'Manter no site';
      lbBadges.append(st);

      if (photo.reason && REASON_LABELS[photo.reason]) {
        const rt = document.createElement('span');
        rt.className = `curator-reason-tag tag-${photo.reason}`;
        rt.textContent = REASON_LABELS[photo.reason];
        lbBadges.append(rt);
      }

      if (photo.source === 'gemini') {
        const ai = document.createElement('span');
        ai.className = 'status-badge status-auto';
        ai.textContent = 'Avaliada por Gemini IA';
        lbBadges.append(ai);
      }

      if (photo.features) {
        const met = document.createElement('span');
        met.className = 'clicks-pill';
        met.textContent = `Nitidez: ${photo.features.sharpness}/100 • Brilho: ${photo.features.brightness}/255`;
        lbBadges.append(met);
      }

      lbReason.textContent = photo.summary || '';
      lbToggle.className = isHide ? 'btn btn-primary' : 'btn btn-danger';
      lbToggle.textContent = isHide ? 'Manter no site (H)' : 'Marcar para ocultar (H)';
    }

    lbPrev.disabled = state.lightboxIndex <= 0;
    lbNext.disabled = state.lightboxIndex >= state.lightboxList.length - 1;
  }

  /* ==================== CONFIRM MODAL ==================== */
  function openConfirmModal(direction) {
    state.pendingMoveDirection = direction;
    const isHide = direction === 'hide';
    const items = isHide
      ? state.photos.filter((p) => p.decision === 'hide')
      : state.hiddenPhotos.filter((p) => state.selectedToRestore.has(p.id));

    if (items.length === 0) return;

    confirmTitle.textContent = isHide
      ? `Mover ${items.length} foto(s) para "${state.hiddenFolderName}"?`
      : `Restaurar ${items.length} foto(s) para "${state.activeFolderName}"?`;

    confirmText.textContent = isHide
      ? `As ${items.length} foto(s) selecionadas serão movidas para a subpasta "${state.hiddenFolderName}" dentro do Google Drive. ${state.photos.length - items.length} foto(s) continuarão visíveis no site.`
      : `As ${items.length} foto(s) selecionadas serão movidas de volta para a pasta principal "${state.activeFolderName}" e voltarão a aparecer na galeria pública.`;

    confirmNote.textContent = isHide
      ? 'Segurança: nenhuma foto é excluída. A pasta "- Ocultas" não aparece na galeria pública e você pode restaurar qualquer foto depois pela aba "Pasta Ocultas".'
      : 'As fotos voltarão imediatamente para a galeria do evento assim que a movimentação terminar.';

    confirmSubmit.className = isHide ? 'btn btn-danger' : 'btn btn-primary';
    confirmSubmit.textContent = isHide
      ? `Mover ${items.length} foto(s)`
      : `Restaurar ${items.length} foto(s)`;

    confirmThumbs.innerHTML = '';
    const previewCount = items.length > 8 ? 7 : items.length;
    for (let i = 0; i < previewCount; i += 1) {
      const img = document.createElement('img');
      img.src = items[i].thumbUrl;
      img.alt = items[i].name;
      confirmThumbs.append(img);
    }
    if (items.length > 8) {
      const more = document.createElement('div');
      more.className = 'curator-confirm-more';
      more.textContent = `+${items.length - 7} fotos`;
      confirmThumbs.append(more);
    }

    confirmModal.classList.remove('hidden');
  }

  function closeConfirmModal() {
    confirmModal.classList.add('hidden');
  }

  /* ==================== EVENTS ==================== */
  googleConnectBtn.addEventListener('click', () => {
    connectGoogleDrive();
  });

  googleDisconnectBtn.addEventListener('click', () => {
    clearGoogleAuth(true);
    updateActionBar();
  });

  oauthSetupToggle.addEventListener('click', () => {
    oauthPanel.classList.toggle('hidden');
    if (!oauthPanel.classList.contains('hidden')) {
      oauthClientIdInput.focus();
    }
  });

  oauthForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    const val = oauthClientIdInput.value.trim();
    if (val && !val.includes('.apps.googleusercontent.com')) {
      showError(
        'O Google OAuth Client ID normalmente termina com ".apps.googleusercontent.com". Verifique o valor copiado.'
      );
      return;
    }
    oauthSaveBtn.disabled = true;
    try {
      await curationApi('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ googleOAuthClientId: val }),
      });
      state.googleOAuthClientId = val;
      callbacks.showToast(
        val
          ? 'Client ID OAuth salvo! Agora clique em "Conectar Google Drive".'
          : 'Client ID OAuth removido.'
      );
      oauthPanel.classList.add('hidden');
    } catch (err) {
      showError(err.message);
    } finally {
      oauthSaveBtn.disabled = false;
    }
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

  sensitivitySelect.addEventListener('change', () => {
    if (state.hasLocalAnalysis && !state.hasAiAnalysis && !state.busy) {
      applyLocalClassification();
      renderAll();
      callbacks.showToast('Critério atualizado na análise visual.');
    }
  });

  analyzeBtn.addEventListener('click', async () => {
    if (state.busy || state.photos.length === 0) return;
    showError('');

    const wantGemini = engineSelect.value === 'hybrid';
    if (wantGemini && !state.hasGeminiApiKey) {
      showError(
        'Para usar o Gemini IA, adicione GEMINI_API_KEY nas variáveis de ambiente da Vercel (ou troque o motor para "Somente Análise Visual").'
      );
      return;
    }

    state.cancelRequested = false;
    state.abortController = new AbortController();
    setBusy(true);

    try {
      const localOk = await runLocalVisualScan();
      if (!localOk || state.cancelRequested) {
        callbacks.showToast('Análise cancelada.');
        return;
      }
      renderAll();

      if (wantGemini && state.hasGeminiApiKey) {
        const aiOk = await runGeminiRefinement();
        if (!aiOk && state.cancelRequested) {
          callbacks.showToast(
            'Análise do Gemini cancelada (resultados já processados foram mantidos).'
          );
          return;
        }
      }

      const hideCount = state.photos.filter((p) => p.decision === 'hide').length;
      callbacks.showToast(
        hideCount > 0
          ? `Análise concluída! ${hideCount} foto(s) sugerida(s) para ocultar.`
          : 'Análise concluída! Todas as fotos passaram no critério atual.'
      );
      if (hideCount > 0 && state.activeTab === 'all') {
        state.activeTab = 'hide';
      }
      renderAll();
    } catch (err) {
      showError(err.message);
    } finally {
      hideProgress();
      state.abortController = null;
      setBusy(false);
    }
  });

  refineAiBtn.addEventListener('click', async () => {
    if (state.busy || !state.hasGeminiApiKey || state.photos.length === 0) return;
    showError('');
    state.cancelRequested = false;
    state.abortController = new AbortController();
    setBusy(true);
    try {
      await runGeminiRefinement();
      const hideCount = state.photos.filter((p) => p.decision === 'hide').length;
      callbacks.showToast(
        `Refinamento com Gemini IA concluído! ${hideCount} foto(s) sugerida(s) para ocultar.`
      );
      renderAll();
    } catch (err) {
      showError(err.message);
    } finally {
      hideProgress();
      state.abortController = null;
      setBusy(false);
    }
  });

  cancelBtn.addEventListener('click', () => {
    state.cancelRequested = true;
    if (state.abortController) {
      state.abortController.abort();
    }
  });

  tabsContainer.addEventListener('click', (e) => {
    const btn = e.target.closest('.curation-tab');
    if (!btn) return;
    state.activeTab = btn.dataset.tab || 'all';
    renderAll();
  });

  applySuggestionsBtn.addEventListener('click', () => {
    for (const p of state.photos) {
      p.decision = p.suggestedDecision || 'keep';
    }
    renderAll();
    callbacks.showToast('Sugestões da análise reaplicadas.');
  });

  markBadBtn.addEventListener('click', () => {
    const badReasons = new Set([
      'borrada',
      'escura',
      'estourada',
      'olhos_fechados',
      'obstruida',
      'enquadramento',
    ]);
    for (const p of state.photos) {
      p.decision =
        p.suggestedDecision === 'hide' && badReasons.has(p.reason)
          ? 'hide'
          : 'keep';
    }
    renderAll();
    callbacks.showToast('Marcadas apenas fotos com problemas técnicos/visuais.');
  });

  markDupsBtn.addEventListener('click', () => {
    for (const p of state.photos) {
      p.decision =
        p.suggestedDecision === 'hide' && p.reason === 'repetida'
          ? 'hide'
          : 'keep';
    }
    renderAll();
    callbacks.showToast('Marcadas apenas fotos repetidas.');
  });

  clearMarksBtn.addEventListener('click', () => {
    for (const p of state.photos) p.decision = 'keep';
    renderAll();
    callbacks.showToast('Todas as fotos marcadas para manter.');
  });

  archivedSelectAllBtn.addEventListener('click', () => {
    for (const p of state.hiddenPhotos) state.selectedToRestore.add(p.id);
    renderAll();
  });

  archivedClearBtn.addEventListener('click', () => {
    state.selectedToRestore.clear();
    renderAll();
  });

  moveBtn.addEventListener('click', async () => {
    if (!getValidGoogleToken()) {
      const ok = await connectGoogleDrive();
      if (!ok) return;
    }
    openConfirmModal('hide');
  });

  restoreBtn.addEventListener('click', async () => {
    if (!getValidGoogleToken()) {
      const ok = await connectGoogleDrive();
      if (!ok) return;
    }
    openConfirmModal('restore');
  });

  confirmClose.addEventListener('click', closeConfirmModal);
  confirmCancel.addEventListener('click', closeConfirmModal);
  confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) closeConfirmModal();
  });
  confirmSubmit.addEventListener('click', () => {
    executeMove(state.pendingMoveDirection);
  });

  // Lightbox events
  lbClose.addEventListener('click', closeLightbox);
  lbModal.addEventListener('click', (e) => {
    if (e.target === lbModal) closeLightbox();
  });
  lbPrev.addEventListener('click', () => {
    if (state.lightboxIndex > 0) {
      state.lightboxIndex -= 1;
      renderLightbox();
    }
  });
  lbNext.addEventListener('click', () => {
    if (state.lightboxIndex < state.lightboxList.length - 1) {
      state.lightboxIndex += 1;
      renderLightbox();
    }
  });
  lbToggle.addEventListener('click', () => {
    const photo = state.lightboxList[state.lightboxIndex];
    if (!photo) return;
    if (state.lightboxMode === 'archived') {
      if (state.selectedToRestore.has(photo.id)) {
        state.selectedToRestore.delete(photo.id);
      } else {
        state.selectedToRestore.add(photo.id);
      }
    } else {
      photo.decision = photo.decision === 'hide' ? 'keep' : 'hide';
    }
    renderLightbox();
    renderAll();
  });

  document.addEventListener('keydown', (e) => {
    if (!confirmModal.classList.contains('hidden') && e.key === 'Escape') {
      closeConfirmModal();
      return;
    }
    if (lbModal.classList.contains('hidden')) return;
    if (e.key === 'Escape') {
      closeLightbox();
    } else if (e.key === 'ArrowLeft' && state.lightboxIndex > 0) {
      state.lightboxIndex -= 1;
      renderLightbox();
    } else if (
      e.key === 'ArrowRight' &&
      state.lightboxIndex < state.lightboxList.length - 1
    ) {
      state.lightboxIndex += 1;
      renderLightbox();
    } else if (e.key === 'h' || e.key === 'H' || e.key === ' ') {
      e.preventDefault();
      lbToggle.click();
    }
  });

  /* ==================== PUBLIC BRIDGE FOR APP.JS ==================== */
  async function loadConfig() {
    try {
      const cfg = await curationApi('/api/curation/config');
      state.hasGeminiApiKey = Boolean(cfg.hasGeminiApiKey);
      state.geminiModel = cfg.geminiModel || 'gemini-3.5-flash-lite';
      state.googleOAuthClientId = cfg.googleOAuthClientId || '';
      state.oauthClientIdFromEnv = Boolean(cfg.oauthClientIdFromEnv);
      if (state.hasGeminiApiKey) {
        engineSelect.value = 'hybrid';
      } else {
        engineSelect.value = 'local';
      }
      renderEngineConfigUi();
    } catch {
      // ignore
    }
  }

  window.PhotoCurator = {
    getGoogleToken() {
      return getValidGoogleToken();
    },

    getGoogleEmail() {
      return getValidGoogleToken() ? state.oauth.email || '' : '';
    },

    hasGeminiApiKey() {
      return Boolean(state.hasGeminiApiKey);
    },

    connectGoogleDrive() {
      return connectGoogleDrive();
    },

    onAuthChange(fn) {
      if (typeof fn === 'function') authListeners.add(fn);
    },

    async init(opts = {}) {
      callbacks = { ...callbacks, ...opts };
      restoreGoogleAuth();
      renderGoogleAuthUi();
      await loadConfig();
      state.initialized = true;
    },

    onLogout() {
      clearGoogleAuth(false);
      card.classList.add('hidden');
      state.photos = [];
      state.hiddenPhotos = [];
      state.groups = [];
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
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      loadAlbum(folderId, { keepSubfolderMenu: false });
    },
  };
})();
