(() => {
  const state = {
    user: null,
    baseUrl: '',
    storage: '',
    hasDriveApiKey: false,
    settings: {
      siteName: 'Fotos Paróquia Santa Cruz Londrina',
      siteSubtitle: 'Pascom • Galeria Oficial de Eventos',
      rootFolderUrl: '',
      carousel: {
        mode: 'auto',
        albumFolderId: '',
        photoIds: [],
      },
    },
    subfolders: [],
    links: [],
    search: '',
    picker: {
      folderId: '',
      photos: [],
      nextPageToken: '',
      selectedIds: [],
    },
  };

  const loginView = document.getElementById('login-view');
  const appView = document.getElementById('app-view');
  const loginForm = document.getElementById('login-form');
  const loginUsername = document.getElementById('login-username');
  const loginPassword = document.getElementById('login-password');
  const loginError = document.getElementById('login-error');
  const loginSubmit = document.getElementById('login-submit');

  const adminBrandTitle = document.getElementById('admin-brand-title');
  const topbarInner = document.getElementById('topbar-inner');
  const adminNavInner = document.getElementById('admin-nav-inner');
  const adminMain = document.getElementById('admin-main');
  const currentUserEl = document.getElementById('current-user');
  const storagePill = document.getElementById('storage-pill');
  const storageWarning = document.getElementById('storage-warning');
  const apikeyWarning = document.getElementById('apikey-warning');
  const logoutBtn = document.getElementById('logout-btn');

  // Settings
  const settingsForm = document.getElementById('settings-form');
  const settingSiteName = document.getElementById('setting-site-name');
  const settingSiteSubtitle = document.getElementById('setting-site-subtitle');
  const settingRootUrl = document.getElementById('setting-root-url');
  const settingsError = document.getElementById('settings-error');
  const settingsSubmit = document.getElementById('settings-submit');

  // Subfolders
  const subfoldersCard = document.getElementById('subfolders-card');
  const subfoldersCount = document.getElementById('subfolders-count');
  const subfoldersList = document.getElementById('subfolders-list');
  const subfoldersError = document.getElementById('subfolders-error');
  const refreshSubfoldersBtn = document.getElementById('refresh-subfolders-btn');

  // Carousel config
  const carouselCard = document.getElementById('carousel-card');
  const carouselForm = document.getElementById('carousel-form');
  const carouselMode = document.getElementById('carousel-mode');
  const carouselAlbum = document.getElementById('carousel-album');
  const carouselAutoHint = document.getElementById('carousel-auto-hint');
  const carouselManualPanel = document.getElementById('carousel-manual-panel');
  const carouselError = document.getElementById('carousel-error');
  const carouselSubmit = document.getElementById('carousel-submit');
  const pickerSelectedCount = document.getElementById('picker-selected-count');
  const pickerSubfolder = document.getElementById('picker-subfolder');
  const pickerClearBtn = document.getElementById('picker-clear-btn');
  const pickerLoading = document.getElementById('picker-loading');
  const pickerError = document.getElementById('picker-error');
  const pickerGrid = document.getElementById('picker-grid');
  const pickerMoreWrap = document.getElementById('picker-more-wrap');
  const pickerMoreBtn = document.getElementById('picker-more-btn');

  // Create link
  const createLinkSection = document.getElementById('create-link-section');
  const createForm = document.getElementById('create-form');
  const createSlug = document.getElementById('create-slug');
  const createTitle = document.getElementById('create-title');
  const createEventDate = document.getElementById('create-event-date');
  const createUrl = document.getElementById('create-url');
  const createMode = document.getElementById('create-mode');
  const createShowHome = document.getElementById('create-show-home');
  const createError = document.getElementById('create-error');
  const createSubmit = document.getElementById('create-submit');
  const slugPreview = document.getElementById('slug-preview');

  // Links list
  const searchInput = document.getElementById('search-input');
  const refreshBtn = document.getElementById('refresh-btn');
  const linksCount = document.getElementById('links-count');
  const totalClicksEl = document.getElementById('total-clicks');
  const linksEmpty = document.getElementById('links-empty');
  const linksList = document.getElementById('links-list');

  // Edit link modal
  const editModal = document.getElementById('edit-modal');
  const editForm = document.getElementById('edit-form');
  const editId = document.getElementById('edit-id');
  const editSlug = document.getElementById('edit-slug');
  const editSlugPreview = document.getElementById('edit-slug-preview');
  const editTitle = document.getElementById('edit-title');
  const editEventDate = document.getElementById('edit-event-date');
  const editUrl = document.getElementById('edit-url');
  const editMode = document.getElementById('edit-mode');
  const editShowHome = document.getElementById('edit-show-home');
  const editActive = document.getElementById('edit-active');
  const editError = document.getElementById('edit-error');
  const editSubmit = document.getElementById('edit-submit');
  const editClose = document.getElementById('edit-close');
  const editCancel = document.getElementById('edit-cancel');

  // Edit folder metadata modal
  const folderModal = document.getElementById('folder-modal');
  const folderForm = document.getElementById('folder-form');
  const folderIdInput = document.getElementById('folder-id');
  const folderRawNameEl = document.getElementById('folder-raw-name');
  const folderTitleInput = document.getElementById('folder-title');
  const folderDateInput = document.getElementById('folder-event-date');
  const folderDescInput = document.getElementById('folder-desc');
  const folderError = document.getElementById('folder-error');
  const folderSubmit = document.getElementById('folder-submit');
  const folderClose = document.getElementById('folder-close');
  const folderCancel = document.getElementById('folder-cancel');

  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function getBaseUrl() {
    return (state.baseUrl || window.location.origin).replace(/\/+$/, '');
  }

  function normalizeSlug(raw) {
    return String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '');
  }

  function buildFullLink(slug) {
    return `${getBaseUrl()}/${slug}`;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2800);
  }

  function showError(el, message) {
    if (!message) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden');
  }

  function formatDate(rawDate) {
    if (!rawDate) return '';
    const str = String(rawDate).trim();
    const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const date = ymd
      ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 12, 0, 0)
      : new Date(str);
    if (Number.isNaN(date.getTime())) return str;
    return date.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });

    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (res.status === 401 && path !== '/api/login' && path !== '/api/me') {
      showLogin();
      throw new Error(data.error || 'Sessão expirada. Faça login novamente.');
    }

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao processar a solicitação.');
    }

    return data;
  }

  function updateCreatePreview() {
    const normalized = normalizeSlug(createSlug.value) || 'seu-nome';
    slugPreview.textContent = buildFullLink(normalized);
  }

  function updateEditPreview() {
    const normalized = normalizeSlug(editSlug.value) || 'seu-nome';
    editSlugPreview.textContent = buildFullLink(normalized);
  }

  function updateStatusBanners() {
    if (state.storage === 'vercel-blob') {
      storagePill.textContent = 'JSON • Vercel Blob';
      storagePill.classList.remove('hidden');
      showError(storageWarning, '');
    } else if (state.storage === 'local-json') {
      storagePill.textContent = 'JSON • Local';
      storagePill.classList.remove('hidden');
      showError(storageWarning, '');
    } else if (state.storage === 'unconfigured-vercel') {
      storagePill.classList.add('hidden');
      showError(
        storageWarning,
        'Vercel Blob ainda não conectado. No painel do projeto na Vercel, vá em Storage -> Create -> Blob e faça um redeploy.'
      );
    }

    if (!state.hasDriveApiKey) {
      showError(
        apikeyWarning,
        'Para exibir a galeria de fotos do Google Drive, adicione a variável GOOGLE_DRIVE_API_KEY nas Environment Variables da Vercel e faça Redeploy. Enquanto isso, links personalizados continuam funcionando em modo redirecionamento.'
      );
    } else {
      showError(apikeyWarning, '');
    }
  }

  function showLogin() {
    state.user = null;
    appView.classList.add('hidden');
    loginView.classList.remove('hidden');
    loginPassword.value = '';
    showError(loginError, '');
    loginUsername.focus();
  }

  function showApp() {
    loginView.classList.add('hidden');
    appView.classList.remove('hidden');
    currentUserEl.textContent = `Olá, ${state.user}`;
    updateStatusBanners();
    updateCreatePreview();
    const hashTab = String(window.location.hash || '').replace(/^#/, '');
    switchAdminTab(
      ['galeria', 'curadoria', 'video'].includes(hashTab) ? hashTab : 'galeria',
      { updateHash: false }
    );
  }

  function switchAdminTab(tabName, { updateHash = true } = {}) {
    const valid = ['galeria', 'curadoria', 'video'].includes(tabName)
      ? tabName
      : 'galeria';
    const isFull = valid === 'curadoria' || valid === 'video';

    if (adminMain) {
      adminMain.dataset.activeTab = valid;
      adminMain.classList.toggle('is-fullwidth', isFull);
    }
    if (topbarInner) topbarInner.classList.toggle('is-fullwidth', isFull);
    if (adminNavInner) adminNavInner.classList.toggle('is-fullwidth', isFull);

    if (adminNavInner) {
      for (const btn of adminNavInner.querySelectorAll('.admin-nav-tab')) {
        btn.classList.toggle('is-active', btn.dataset.adminTab === valid);
      }
    }

    if (updateHash && window.location.hash !== `#${valid}`) {
      try {
        history.replaceState(null, '', `#${valid}`);
      } catch {
        window.location.hash = valid;
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  window.switchAdminTab = switchAdminTab;

  if (adminNavInner) {
    adminNavInner.addEventListener('click', (e) => {
      const btn = e.target.closest('.admin-nav-tab');
      if (!btn) return;
      switchAdminTab(btn.dataset.adminTab);
    });
  }

  async function copyToClipboard(text, buttonEl) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const temp = document.createElement('textarea');
        temp.value = text;
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        temp.remove();
      }
      showToast('Link copiado para a área de transferência!');
      if (buttonEl) {
        const original = buttonEl.textContent;
        buttonEl.textContent = 'Copiado!';
        buttonEl.classList.add('btn-copied');
        setTimeout(() => {
          buttonEl.textContent = original;
          buttonEl.classList.remove('btn-copied');
        }, 1600);
      }
    } catch {
      showToast('Não foi possível copiar automaticamente.');
    }
  }

  /* ==================== SETTINGS ==================== */
  function applySettingsToForm() {
    settingSiteName.value =
      state.settings.siteName || 'Fotos Paróquia Santa Cruz Londrina';
    settingSiteSubtitle.value = state.settings.siteSubtitle || '';
    settingRootUrl.value = state.settings.rootFolderUrl || '';
    adminBrandTitle.textContent =
      state.settings.siteName || 'Fotos Paróquia Santa Cruz Londrina';

    const c = state.settings.carousel || {
      mode: 'auto',
      albumFolderId: '',
      photoIds: [],
    };
    carouselMode.value = c.mode === 'manual' ? 'manual' : 'auto';
    state.picker.selectedIds = Array.isArray(c.photoIds) ? [...c.photoIds] : [];
    syncCarouselModeUi();
  }

  /* ==================== CAROUSEL PICKER ==================== */
  function getAvailableAlbumsForCarousel() {
    const items = [];
    const seen = new Set();

    // Subfolders sorted newest first by effectiveDate
    const sortedSubs = [...state.subfolders].sort((a, b) =>
      String(b.effectiveDate || '').localeCompare(String(a.effectiveDate || ''))
    );
    for (const sf of sortedSubs) {
      if (!sf.folderId || seen.has(sf.folderId)) continue;
      seen.add(sf.folderId);
      items.push({
        folderId: sf.folderId,
        label: sf.effectiveTitle || sf.name,
      });
    }

    for (const link of state.links) {
      if (!link.active) continue;
      const m = String(link.target_url || '').match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
      const fid = m?.[1];
      if (!fid || seen.has(fid)) continue;
      seen.add(fid);
      items.push({
        folderId: fid,
        label: link.title || link.slug,
      });
    }

    return items;
  }

  function populateCarouselAlbumSelect() {
    if (!state.hasDriveApiKey) {
      carouselCard.classList.add('hidden');
      window.PhotoCurator?.setAlbums([], false);
      window.VideoStudio?.setAlbums([], false);
      return;
    }

    const albums = getAvailableAlbumsForCarousel();
    window.PhotoCurator?.setAlbums(albums, state.hasDriveApiKey);
    window.VideoStudio?.setAlbums(albums, state.hasDriveApiKey);
    if (albums.length === 0) {
      carouselCard.classList.add('hidden');
      return;
    }

    carouselCard.classList.remove('hidden');
    const savedAlbumId = state.settings.carousel?.albumFolderId || '';

    carouselAlbum.innerHTML = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = `Sempre o evento mais recente (${albums[0].label})`;
    carouselAlbum.append(autoOpt);

    for (const alb of albums) {
      const opt = document.createElement('option');
      opt.value = alb.folderId;
      opt.textContent = alb.label;
      carouselAlbum.append(opt);
    }

    carouselAlbum.value =
      savedAlbumId && albums.some((a) => a.folderId === savedAlbumId)
        ? savedAlbumId
        : '';

    syncCarouselModeUi();
  }

  function getTargetCarouselFolderId() {
    if (carouselAlbum.value) return carouselAlbum.value;
    const albums = getAvailableAlbumsForCarousel();
    return albums[0]?.folderId || '';
  }

  function updatePickerCountLabel() {
    const n = state.picker.selectedIds.length;
    pickerSelectedCount.textContent =
      n === 1 ? '1 foto selecionada' : `${n} fotos selecionadas`;
  }

  function renderPickerGrid() {
    updatePickerCountLabel();
    pickerGrid.innerHTML = '';

    for (const photo of state.picker.photos) {
      const selIdx = state.picker.selectedIds.indexOf(photo.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `picker-item${selIdx !== -1 ? ' is-selected' : ''}`;
      btn.title = photo.name;

      const img = document.createElement('img');
      img.src = photo.thumbUrl;
      img.alt = photo.name;
      img.loading = 'lazy';
      btn.append(img);

      if (selIdx !== -1) {
        const badge = document.createElement('span');
        badge.className = 'picker-badge';
        badge.textContent = String(selIdx + 1);
        btn.append(badge);
      }

      btn.addEventListener('click', () => {
        const idx = state.picker.selectedIds.indexOf(photo.id);
        if (idx !== -1) {
          state.picker.selectedIds.splice(idx, 1);
        } else {
          if (state.picker.selectedIds.length >= 12) {
            showToast('Máximo de 12 fotos no carrossel.');
            return;
          }
          state.picker.selectedIds.push(photo.id);
        }
        renderPickerGrid();
      });

      pickerGrid.append(btn);
    }

    if (state.picker.nextPageToken) {
      pickerMoreWrap.classList.remove('hidden');
    } else {
      pickerMoreWrap.classList.add('hidden');
    }
  }

  async function loadPickerPhotos(folderId, { append = false } = {}) {
    if (!folderId) return;
    showError(pickerError, '');

    if (!append) {
      state.picker.folderId = folderId;
      state.picker.photos = [];
      state.picker.nextPageToken = '';
      pickerGrid.innerHTML = '';
      pickerLoading.classList.remove('hidden');
      pickerMoreWrap.classList.add('hidden');
    }

    try {
      const qs =
        append && state.picker.nextPageToken
          ? `?pageToken=${encodeURIComponent(state.picker.nextPageToken)}`
          : '';
      const data = await api(
        `/api/drive/folder-photos/${encodeURIComponent(folderId)}${qs}`
      );

      if (!append) {
        if (Array.isArray(data.subfolders) && data.subfolders.length > 0) {
          pickerSubfolder.innerHTML = '';
          const rootOpt = document.createElement('option');
          rootOpt.value = folderId;
          rootOpt.textContent = 'Pasta principal';
          pickerSubfolder.append(rootOpt);
          for (const sf of data.subfolders) {
            const opt = document.createElement('option');
            opt.value = sf.folderId;
            opt.textContent = sf.name;
            pickerSubfolder.append(opt);
          }
          pickerSubfolder.value = data.sourceFolderId || folderId;
          pickerSubfolder.classList.remove('hidden');
        } else if (!pickerSubfolder.dataset.locked) {
          pickerSubfolder.classList.add('hidden');
        }
      }

      state.picker.photos.push(...(data.photos || []));
      state.picker.nextPageToken = data.nextPageToken || '';
      renderPickerGrid();
    } catch (err) {
      showError(pickerError, err.message);
    } finally {
      pickerLoading.classList.add('hidden');
    }
  }

  function syncCarouselModeUi() {
    const isManual = carouselMode.value === 'manual';
    carouselAutoHint.classList.toggle('hidden', isManual);
    carouselManualPanel.classList.toggle('hidden', !isManual);
    updatePickerCountLabel();

    if (isManual) {
      const targetId = getTargetCarouselFolderId();
      if (targetId && targetId !== state.picker.folderId) {
        delete pickerSubfolder.dataset.locked;
        loadPickerPhotos(targetId);
      }
    }
  }

  async function loadSettings() {
    try {
      const data = await api('/api/settings');
      state.settings = data.settings || state.settings;
      state.hasDriveApiKey = Boolean(data.hasDriveApiKey);
      applySettingsToForm();
      updateStatusBanners();
    } catch (err) {
      showError(settingsError, err.message);
    }
  }

  /* ==================== SUBFOLDERS ==================== */
  function renderSubfolders() {
    subfoldersCount.textContent = String(state.subfolders.length);
    subfoldersList.innerHTML = '';

    if (state.subfolders.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML =
        '<p class="empty-title">Nenhuma subpasta encontrada</p><p class="empty-sub">Crie subpastas de eventos dentro da pasta principal da Pascom no Google Drive.</p>';
      subfoldersList.append(empty);
      return;
    }

    for (const sf of state.subfolders) {
      const activeSlug = sf.customSlug || sf.autoSlug;
      const fullUrl = buildFullLink(activeSlug);

      const card = document.createElement('article');
      card.className = 'link-item';

      const info = document.createElement('div');
      info.className = 'link-info';

      const top = document.createElement('div');
      top.className = 'link-top';

      const shortLink = document.createElement('a');
      shortLink.className = 'short-url';
      shortLink.href = fullUrl;
      shortLink.target = '_blank';
      shortLink.rel = 'noopener noreferrer';
      shortLink.textContent = fullUrl;

      const badge = document.createElement('span');
      badge.className = sf.customSlug
        ? 'status-badge status-active'
        : 'status-badge status-auto';
      badge.textContent = sf.customSlug ? 'Link personalizado' : 'Automático';

      top.append(shortLink, badge);
      info.append(top);

      const titleEl = document.createElement('div');
      titleEl.className = 'link-title';
      titleEl.textContent = sf.effectiveTitle || sf.name;
      info.append(titleEl);

      const meta = document.createElement('div');
      meta.className = 'link-meta';
      const clicksBadge = document.createElement('span');
      clicksBadge.className = 'clicks-pill';
      const c = Number(sf.clicks) || 0;
      clicksBadge.textContent = c === 1 ? '1 clique' : `${c} cliques`;
      meta.append(clicksBadge);
      if (sf.effectiveDate) {
        const d = document.createElement('span');
        d.textContent = `Evento: ${formatDate(sf.effectiveDate)}`;
        meta.append(d);
      }
      if (sf.rawName && sf.rawName !== (sf.effectiveTitle || sf.name)) {
        const rawSpan = document.createElement('span');
        rawSpan.textContent = `Pasta: ${sf.rawName}`;
        meta.append(rawSpan);
      }
      info.append(meta);

      const actions = document.createElement('div');
      actions.className = 'link-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-secondary btn-sm';
      copyBtn.textContent = 'Copiar link';
      copyBtn.addEventListener('click', () => copyToClipboard(fullUrl, copyBtn));
      actions.append(copyBtn);

      const editMetaBtn = document.createElement('button');
      editMetaBtn.type = 'button';
      editMetaBtn.className = 'btn btn-ghost btn-sm';
      editMetaBtn.textContent = 'Editar nome/data';
      editMetaBtn.addEventListener('click', () => openFolderModal(sf));
      actions.append(editMetaBtn);

      if (c > 0) {
        const resetClicksBtn = document.createElement('button');
        resetClicksBtn.type = 'button';
        resetClicksBtn.className = 'btn btn-ghost btn-sm';
        resetClicksBtn.textContent = 'Zerar cliques';
        resetClicksBtn.addEventListener('click', async () => {
          const ok = window.confirm(
            `Zerar o contador de cliques de "${sf.effectiveTitle || sf.name}"?`
          );
          if (!ok) return;
          resetClicksBtn.disabled = true;
          try {
            await api(
              `/api/drive/folder-clicks-reset/${encodeURIComponent(sf.folderId)}`,
              { method: 'POST', body: '{}' }
            );
            await Promise.all([loadSubfolders(false), loadLinks()]);
            showToast(`Cliques de "${sf.effectiveTitle || sf.name}" zerados!`);
          } catch (err) {
            showToast(err.message);
            resetClicksBtn.disabled = false;
          }
        });
        actions.append(resetClicksBtn);
      }

      const curateBtn = document.createElement('button');
      curateBtn.type = 'button';
      curateBtn.className = 'btn btn-secondary btn-sm';
      curateBtn.textContent = 'Curadoria';
      curateBtn.addEventListener('click', () => {
        window.PhotoCurator?.openAlbum(sf.folderId);
      });
      actions.append(curateBtn);

      const videoBtn = document.createElement('button');
      videoBtn.type = 'button';
      videoBtn.className = 'btn btn-secondary btn-sm';
      videoBtn.textContent = 'Montar Vídeo';
      videoBtn.addEventListener('click', () => {
        window.VideoStudio?.openAlbum(sf.folderId);
      });
      actions.append(videoBtn);

      if (!sf.customSlug) {
        const customBtn = document.createElement('button');
        customBtn.type = 'button';
        customBtn.className = 'btn btn-ghost btn-sm';
        customBtn.textContent = 'Link curto';
        customBtn.addEventListener('click', () => {
          createSlug.value = sf.autoSlug;
          createTitle.value = sf.effectiveTitle || sf.name;
          createEventDate.value = sf.effectiveDate || '';
          createUrl.value = sf.driveUrl;
          createMode.value = 'gallery';
          createShowHome.checked = true;
          updateCreatePreview();
          createLinkSection.scrollIntoView({ behavior: 'smooth' });
          createSlug.focus();
          createSlug.select();
        });
        actions.append(customBtn);
      }

      card.append(info, actions);
      subfoldersList.append(card);
    }
  }

  async function loadSubfolders(forceRefresh = false) {
    showError(subfoldersError, '');
    if (!state.settings.rootFolderUrl || !state.hasDriveApiKey) {
      subfoldersCard.classList.add('hidden');
      return;
    }

    subfoldersCard.classList.remove('hidden');
    try {
      const data = await api(
        `/api/drive/subfolders${forceRefresh ? '?refresh=1' : ''}`
      );
      state.subfolders = data.subfolders || [];
      renderSubfolders();
      populateCarouselAlbumSelect();
    } catch (err) {
      showError(subfoldersError, err.message);
    }
  }

  /* ==================== CUSTOM LINKS ==================== */
  function renderLinks() {
    const q = state.search.trim().toLowerCase();
    const filtered = state.links.filter((item) => {
      if (!q) return true;
      return (
        item.slug.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.target_url.toLowerCase().includes(q)
      );
    });

    linksCount.textContent = String(state.links.length);
    const totalClicks = state.links.reduce(
      (sum, item) => sum + (Number(item.clicks) || 0),
      0
    );
    totalClicksEl.textContent =
      totalClicks === 1 ? '1 clique' : `${totalClicks} cliques`;
    linksList.innerHTML = '';

    if (filtered.length === 0) {
      linksEmpty.classList.remove('hidden');
      const titleEl = linksEmpty.querySelector('.empty-title');
      const subEl = linksEmpty.querySelector('.empty-sub');
      if (state.links.length === 0) {
        titleEl.textContent = 'Nenhum link personalizado cadastrado ainda';
        subEl.textContent =
          'Você pode usar os links automáticos da pasta da Pascom ou criar um apelido curto acima.';
      } else {
        titleEl.textContent = 'Nenhum resultado encontrado';
        subEl.textContent = 'Tente buscar por outro nome ou título.';
      }
      return;
    }

    linksEmpty.classList.add('hidden');

    for (const item of filtered) {
      const fullUrl = buildFullLink(item.slug);

      const card = document.createElement('article');
      card.className = `link-item${item.active ? '' : ' is-inactive'}`;

      const info = document.createElement('div');
      info.className = 'link-info';

      const top = document.createElement('div');
      top.className = 'link-top';

      const shortLink = document.createElement('a');
      shortLink.className = 'short-url';
      shortLink.href = fullUrl;
      shortLink.target = '_blank';
      shortLink.rel = 'noopener noreferrer';
      shortLink.textContent = fullUrl;

      const status = document.createElement('span');
      status.className = `status-badge ${item.active ? 'status-active' : 'status-inactive'}`;
      status.textContent = item.active ? 'Ativo' : 'Inativo';

      const modeBadge = document.createElement('span');
      modeBadge.className = 'status-badge status-auto';
      modeBadge.textContent =
        item.mode === 'redirect' ? 'Redireciona' : 'Galeria';

      top.append(shortLink, status, modeBadge);

      if (!item.showInHome) {
        const hiddenBadge = document.createElement('span');
        hiddenBadge.className = 'status-badge status-inactive';
        hiddenBadge.textContent = 'Oculto na Home';
        top.append(hiddenBadge);
      }

      info.append(top);

      if (item.title) {
        const titleEl = document.createElement('div');
        titleEl.className = 'link-title';
        titleEl.textContent = item.title;
        info.append(titleEl);
      }

      const targetLink = document.createElement('a');
      targetLink.className = 'target-url';
      targetLink.href = item.target_url;
      targetLink.target = '_blank';
      targetLink.rel = 'noopener noreferrer';
      targetLink.title = item.target_url;
      targetLink.textContent = item.target_url;
      info.append(targetLink);

      const meta = document.createElement('div');
      meta.className = 'link-meta';

      const clicksCount = Number(item.clicks) || 0;
      const clicksBadge = document.createElement('span');
      clicksBadge.className = 'clicks-pill';
      clicksBadge.textContent =
        clicksCount === 1 ? '1 clique' : `${clicksCount} cliques`;

      const dateSpan = document.createElement('span');
      dateSpan.textContent = `Criado em ${formatDate(item.created_at)}`;

      meta.append(clicksBadge, dateSpan);
      info.append(meta);

      const actions = document.createElement('div');
      actions.className = 'link-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-secondary btn-sm';
      copyBtn.textContent = 'Copiar link';
      copyBtn.addEventListener('click', () => copyToClipboard(fullUrl, copyBtn));

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-ghost btn-sm';
      editBtn.textContent = 'Editar';
      editBtn.addEventListener('click', () => openEditModal(item));

      let resetBtn = null;
      if (clicksCount > 0) {
        resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'btn btn-ghost btn-sm';
        resetBtn.textContent = 'Zerar cliques';
        resetBtn.addEventListener('click', async () => {
          const ok = window.confirm(
            `Zerar o contador de cliques do link "/${item.slug}"?`
          );
          if (!ok) return;
          resetBtn.disabled = true;
          try {
            const data = await api(`/api/links/${item.id}/reset-clicks`, {
              method: 'POST',
              body: '{}',
            });
            state.links = state.links.map((l) => (l.id === item.id ? data.link : l));
            renderLinks();
            loadSubfolders();
            showToast(`Cliques de "/${item.slug}" zerados!`);
          } catch (err) {
            showToast(err.message);
            resetBtn.disabled = false;
          }
        });
      }

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-ghost btn-sm';
      toggleBtn.textContent = item.active ? 'Desativar' : 'Ativar';
      toggleBtn.addEventListener('click', () => toggleActive(item));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger-ghost btn-sm';
      deleteBtn.textContent = 'Excluir';
      deleteBtn.addEventListener('click', () => removeLink(item));

      actions.append(copyBtn, editBtn);
      if (resetBtn) actions.append(resetBtn);
      actions.append(toggleBtn, deleteBtn);
      card.append(info, actions);
      linksList.append(card);
    }
  }

  async function loadLinks() {
    try {
      const data = await api('/api/links');
      state.links = data.links || [];
      renderLinks();
      populateCarouselAlbumSelect();
    } catch (err) {
      showError(storageWarning, err.message);
    }
  }

  async function toggleActive(item) {
    try {
      const data = await api(`/api/links/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !item.active }),
      });
      state.links = state.links.map((l) => (l.id === item.id ? data.link : l));
      renderLinks();
      showToast(data.link.active ? 'Link ativado.' : 'Link desativado.');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function removeLink(item) {
    const ok = window.confirm(
      `Excluir o link personalizado "/${item.slug}"?`
    );
    if (!ok) return;

    try {
      await api(`/api/links/${item.id}`, { method: 'DELETE' });
      state.links = state.links.filter((l) => l.id !== item.id);
      renderLinks();
      loadSubfolders();
      showToast('Link excluído.');
    } catch (err) {
      showToast(err.message);
    }
  }

  function openFolderModal(sf) {
    folderIdInput.value = sf.folderId;
    folderRawNameEl.textContent = sf.rawName || sf.name;
    folderTitleInput.value = sf.customTitle || sf.effectiveTitle || sf.name;
    folderDateInput.value = sf.customEventDate || sf.effectiveDate || '';
    folderDescInput.value = sf.customDescription || sf.description || '';
    showError(folderError, '');
    folderModal.classList.remove('hidden');
    folderTitleInput.focus();
  }

  function closeFolderModal() {
    folderModal.classList.add('hidden');
    showError(folderError, '');
  }

  function openEditModal(item) {
    editId.value = String(item.id);
    editSlug.value = item.slug;
    editTitle.value = item.title;
    editEventDate.value = item.eventDate || '';
    editUrl.value = item.target_url;
    editMode.value = item.mode === 'redirect' ? 'redirect' : 'gallery';
    editShowHome.checked = item.showInHome !== false;
    editActive.checked = Boolean(item.active);
    showError(editError, '');
    updateEditPreview();
    editModal.classList.remove('hidden');
    editSlug.focus();
  }

  function closeEditModal() {
    editModal.classList.add('hidden');
    showError(editError, '');
  }

  /* ==================== EVENTS ==================== */
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(loginError, '');
    loginSubmit.disabled = true;

    try {
      const data = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({
          username: loginUsername.value,
          password: loginPassword.value,
        }),
      });
      state.user = data.user;
      state.baseUrl = data.baseUrl || '';
      state.storage = data.storage || '';
      state.hasDriveApiKey = Boolean(data.hasDriveApiKey);
      showApp();
      await window.PhotoCurator?.init({
        showToast,
        onSessionExpired: showLogin,
        onDriveChanged: () => loadSubfolders(true),
      });
      window.VideoStudio?.init({
        showToast,
        onSessionExpired: showLogin,
        onDriveChanged: () => loadSubfolders(true),
      });
      await Promise.all([loadSettings(), loadLinks()]);
      await loadSubfolders();
    } catch (err) {
      showError(loginError, err.message);
    } finally {
      loginSubmit.disabled = false;
    }
  });

  logoutBtn.addEventListener('click', async () => {
    try {
      await api('/api/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    window.PhotoCurator?.onLogout();
    window.VideoStudio?.onLogout();
    showLogin();
  });

  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(settingsError, '');
    settingsSubmit.disabled = true;

    try {
      const data = await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          siteName: settingSiteName.value,
          siteSubtitle: settingSiteSubtitle.value,
          rootFolderUrl: settingRootUrl.value,
        }),
      });
      state.settings = data.settings;
      applySettingsToForm();
      showToast('Configurações da galeria salvas!');
      await loadSubfolders(true);
    } catch (err) {
      showError(settingsError, err.message);
    } finally {
      settingsSubmit.disabled = false;
    }
  });

  carouselMode.addEventListener('change', syncCarouselModeUi);

  carouselAlbum.addEventListener('change', () => {
    delete pickerSubfolder.dataset.locked;
    if (carouselMode.value === 'manual') {
      state.picker.selectedIds = [];
      loadPickerPhotos(getTargetCarouselFolderId());
    }
  });

  pickerSubfolder.addEventListener('change', () => {
    pickerSubfolder.dataset.locked = '1';
    loadPickerPhotos(pickerSubfolder.value);
  });

  pickerClearBtn.addEventListener('click', () => {
    state.picker.selectedIds = [];
    renderPickerGrid();
  });

  pickerMoreBtn.addEventListener('click', async () => {
    pickerMoreBtn.disabled = true;
    try {
      await loadPickerPhotos(state.picker.folderId, { append: true });
    } finally {
      pickerMoreBtn.disabled = false;
    }
  });

  carouselForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(carouselError, '');

    if (
      carouselMode.value === 'manual' &&
      state.picker.selectedIds.length === 0
    ) {
      showError(
        carouselError,
        'Selecione pelo menos 1 foto na grade acima ou troque para o modo Automático inteligente.'
      );
      return;
    }

    carouselSubmit.disabled = true;
    try {
      const data = await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          carousel: {
            mode: carouselMode.value,
            albumFolderId: carouselAlbum.value,
            photoIds:
              carouselMode.value === 'manual' ? state.picker.selectedIds : [],
          },
        }),
      });
      state.settings = data.settings;
      showToast('Configuração do carrossel salva!');
    } catch (err) {
      showError(carouselError, err.message);
    } finally {
      carouselSubmit.disabled = false;
    }
  });

  refreshSubfoldersBtn.addEventListener('click', async () => {
    refreshSubfoldersBtn.disabled = true;
    try {
      await loadSubfolders(true);
      showToast('Subpastas sincronizadas com o Google Drive.');
    } finally {
      refreshSubfoldersBtn.disabled = false;
    }
  });

  createSlug.addEventListener('input', updateCreatePreview);
  editSlug.addEventListener('input', updateEditPreview);

  createForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(createError, '');
    createSubmit.disabled = true;

    try {
      const data = await api('/api/links', {
        method: 'POST',
        body: JSON.stringify({
          slug: createSlug.value,
          title: createTitle.value,
          eventDate: createEventDate.value,
          target_url: createUrl.value,
          mode: createMode.value,
          showInHome: createShowHome.checked,
        }),
      });
      state.links.unshift(data.link);
      createForm.reset();
      createMode.value = 'gallery';
      createShowHome.checked = true;
      updateCreatePreview();
      renderLinks();
      loadSubfolders();
      showToast(`Link /${data.link.slug} criado com sucesso!`);
    } catch (err) {
      showError(createError, err.message);
    } finally {
      createSubmit.disabled = false;
    }
  });

  searchInput.addEventListener('input', () => {
    state.search = searchInput.value;
    renderLinks();
  });

  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    try {
      await Promise.all([loadLinks(), loadSubfolders(true)]);
      showToast('Contadores atualizados.');
    } finally {
      refreshBtn.disabled = false;
    }
  });

  editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(editError, '');
    editSubmit.disabled = true;

    const id = Number(editId.value);
    try {
      const data = await api(`/api/links/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          slug: editSlug.value,
          title: editTitle.value,
          eventDate: editEventDate.value,
          target_url: editUrl.value,
          mode: editMode.value,
          showInHome: editShowHome.checked,
          active: editActive.checked,
        }),
      });
      state.links = state.links.map((l) => (l.id === id ? data.link : l));
      renderLinks();
      closeEditModal();
      loadSubfolders();
      showToast('Link atualizado com sucesso!');
    } catch (err) {
      showError(editError, err.message);
    } finally {
      editSubmit.disabled = false;
    }
  });

  folderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(folderError, '');
    folderSubmit.disabled = true;

    const fid = folderIdInput.value;
    try {
      await api(`/api/drive/folder-meta/${encodeURIComponent(fid)}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: folderTitleInput.value,
          eventDate: folderDateInput.value,
          description: folderDescInput.value,
        }),
      });
      closeFolderModal();
      await loadSubfolders(true);
      showToast('Nome e data do evento salvos!');
    } catch (err) {
      showError(folderError, err.message);
    } finally {
      folderSubmit.disabled = false;
    }
  });

  folderClose.addEventListener('click', closeFolderModal);
  folderCancel.addEventListener('click', closeFolderModal);
  folderModal.addEventListener('click', (e) => {
    if (e.target === folderModal) closeFolderModal();
  });

  editClose.addEventListener('click', closeEditModal);
  editCancel.addEventListener('click', closeEditModal);
  editModal.addEventListener('click', (e) => {
    if (e.target === editModal) closeEditModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!editModal.classList.contains('hidden')) closeEditModal();
      if (!folderModal.classList.contains('hidden')) closeFolderModal();
    }
  });

  async function init() {
    try {
      const me = await api('/api/me');
      state.user = me.user;
      state.baseUrl = me.baseUrl || '';
      state.storage = me.storage || '';
      state.hasDriveApiKey = Boolean(me.hasDriveApiKey);
      showApp();
      await window.PhotoCurator?.init({
        showToast,
        onSessionExpired: showLogin,
        onDriveChanged: () => loadSubfolders(true),
      });
      window.VideoStudio?.init({
        showToast,
        onSessionExpired: showLogin,
        onDriveChanged: () => loadSubfolders(true),
      });
      await Promise.all([loadSettings(), loadLinks()]);
      await loadSubfolders();
    } catch {
      showLogin();
    }
  }

  init();
})();
