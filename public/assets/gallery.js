(() => {
  const rootEl = document.getElementById('gallery-root');
  const headerSiteName = document.getElementById('header-site-name');
  const headerSiteSub = document.getElementById('header-site-sub');
  const footerSiteName = document.getElementById('footer-site-name');
  const toastEl = document.getElementById('toast');

  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lb-img');
  const lbLoading = document.getElementById('lb-loading');
  const lbCounter = document.getElementById('lb-counter');
  const lbFilename = document.getElementById('lb-filename');
  const lbDownload = document.getElementById('lb-download');
  const lbOpenDrive = document.getElementById('lb-open-drive');
  const lbClose = document.getElementById('lb-close');
  const lbPrev = document.getElementById('lb-prev');
  const lbNext = document.getElementById('lb-next');
  const lbStage = document.getElementById('lb-stage');

  const state = {
    photos: [],
    lightboxIndex: -1,
    nextPageToken: '',
    currentApiUrl: '',
    loadingMore: false,
  };

  let toastTimer = null;

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
  }

  function applyBranding(siteName, siteSubtitle) {
    if (siteName) {
      headerSiteName.textContent = siteName;
      footerSiteName.textContent = siteName;
    }
    if (siteSubtitle !== undefined) {
      headerSiteSub.textContent = siteSubtitle;
    }
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  function fallbackThumb(imgEl, fileId, size) {
    if (!imgEl.dataset.fallbackTried) {
      imgEl.dataset.fallbackTried = '1';
      imgEl.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w${size}`;
    }
  }

  async function shareUrl(title, url) {
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // user cancelled or unavailable, fallback to copy
      }
    }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = url;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        tmp.remove();
      }
      showToast('Link copiado para compartilhar!');
    } catch {
      showToast('Copie o endereço na barra do navegador.');
    }
  }

  function renderStateCard({ title, message, actionText, actionHref }) {
    rootEl.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'state-card';

    const h2 = document.createElement('h2');
    h2.textContent = title;
    const p = document.createElement('p');
    p.textContent = message;
    card.append(h2, p);

    if (actionText && actionHref) {
      const a = document.createElement('a');
      a.className = 'btn btn-primary';
      a.href = actionHref;
      a.textContent = actionText;
      card.append(a);
    }

    rootEl.append(card);
  }

  function createCameraIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '28');
    svg.setAttribute('height', '28');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.innerHTML =
      '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>';
    return svg;
  }

  function createDownloadSvg(size = 16) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.innerHTML =
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>';
    return svg;
  }

  function createFolderSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.innerHTML =
      '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>';
    return svg;
  }

  /* ==================== HOME VIEW ==================== */
  async function loadHome() {
    try {
      const res = await fetch('/api/gallery/home');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao carregar a galeria.');
      }

      applyBranding(data.siteName, data.siteSubtitle);
      document.title = data.siteName || 'Fotos Santa Cruz';

      rootEl.innerHTML = '';

      if (data.driveError) {
        const warn = document.createElement('div');
        warn.className = 'banner-warning';
        warn.textContent = data.driveError;
        rootEl.append(warn);
      }

      if (!data.hasApiKey && data.albums.length === 0) {
        renderStateCard({
          title: 'Galeria quase pronta!',
          message:
            'Adicione a variável GOOGLE_DRIVE_API_KEY na Vercel e configure o link da pasta raiz da Pascom no painel administrativo para exibir os álbuns automaticamente.',
          actionText: 'Abrir painel administrativo',
          actionHref: '/admin',
        });
        return;
      }

      // Hero bar
      const hero = document.createElement('section');
      hero.className = 'hero-bar';

      const copy = document.createElement('div');
      copy.className = 'hero-copy';
      const h1 = document.createElement('h1');
      h1.textContent = 'Álbuns de Eventos';
      const sub = document.createElement('p');
      sub.textContent =
        data.albums.length === 1
          ? '1 álbum disponível para visualização e download'
          : `${data.albums.length} álbuns disponíveis para visualização e download`;
      copy.append(h1, sub);

      const searchBox = document.createElement('div');
      searchBox.className = 'hero-search';
      const searchSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      searchSvg.setAttribute('width', '16');
      searchSvg.setAttribute('height', '16');
      searchSvg.setAttribute('viewBox', '0 0 24 24');
      searchSvg.setAttribute('fill', 'none');
      searchSvg.setAttribute('stroke', 'currentColor');
      searchSvg.setAttribute('stroke-width', '2');
      searchSvg.innerHTML =
        '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>';
      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.placeholder = 'Buscar evento...';
      searchInput.setAttribute('aria-label', 'Buscar evento');
      searchBox.append(searchSvg, searchInput);

      hero.append(copy, searchBox);
      rootEl.append(hero);

      const grid = document.createElement('section');
      grid.className = 'albums-grid';
      rootEl.append(grid);

      const emptyBox = document.createElement('div');
      emptyBox.className = 'state-card hidden';
      rootEl.append(emptyBox);

      function renderAlbums(query) {
        const q = String(query || '').trim().toLowerCase();
        const items = data.albums.filter((a) => {
          if (!q) return true;
          return (
            a.title.toLowerCase().includes(q) ||
            a.slug.toLowerCase().includes(q) ||
            (a.description || '').toLowerCase().includes(q)
          );
        });

        grid.innerHTML = '';

        if (items.length === 0) {
          emptyBox.classList.remove('hidden');
          emptyBox.innerHTML = '';
          const eh2 = document.createElement('h2');
          const ep = document.createElement('p');
          if (data.albums.length === 0) {
            eh2.textContent = 'Nenhum álbum publicado ainda';
            ep.textContent = data.hasRootFolder
              ? 'Crie subpastas dentro da pasta da Pascom no Google Drive (compartilhada como "Qualquer pessoa com o link") e elas aparecerão aqui.'
              : 'Configure o link da pasta raiz da Pascom no painel administrativo para listar os eventos automaticamente.';
          } else {
            eh2.textContent = 'Nenhum evento encontrado';
            ep.textContent = 'Tente buscar por outro nome.';
          }
          emptyBox.append(eh2, ep);
          return;
        }

        emptyBox.classList.add('hidden');

        for (const album of items) {
          const card = document.createElement('a');
          card.className = 'album-card';
          card.href = album.path;

          const cover = document.createElement('div');
          cover.className = 'album-cover';

          if (album.coverUrl) {
            const img = document.createElement('img');
            img.src = album.coverUrl;
            img.alt = album.title;
            img.loading = 'lazy';
            img.addEventListener('error', () => {
              const fid = album.coverUrl.match(/id=([^&]+)/)?.[1];
              if (fid) fallbackThumb(img, decodeURIComponent(fid), 900);
            });
            cover.append(img);
          } else {
            const emptyCover = document.createElement('div');
            emptyCover.className = 'album-cover-empty';
            emptyCover.append(createCameraIconSvg());
            const span = document.createElement('span');
            span.textContent = 'Abrir álbum';
            emptyCover.append(span);
            cover.append(emptyCover);
          }

          const body = document.createElement('div');
          body.className = 'album-body';

          const title = document.createElement('h2');
          title.className = 'album-title';
          title.textContent = album.title;

          const meta = document.createElement('div');
          meta.className = 'album-meta';
          const dateSpan = document.createElement('span');
          dateSpan.textContent = formatDate(album.date) || 'Álbum de fotos';
          const cta = document.createElement('span');
          cta.className = 'album-cta';
          cta.textContent = 'Ver fotos →';
          meta.append(dateSpan, cta);

          body.append(title, meta);
          card.append(cover, body);
          grid.append(card);
        }
      }

      renderAlbums('');
      searchInput.addEventListener('input', () => renderAlbums(searchInput.value));
    } catch (err) {
      renderStateCard({
        title: 'Não foi possível carregar os álbuns',
        message: err.message,
        actionText: 'Tentar novamente',
        actionHref: '/',
      });
    }
  }

  /* ==================== ALBUM VIEW ==================== */
  function appendPhotosToGrid(gridEl, photos) {
    const startIndex = state.photos.length;
    state.photos.push(...photos);

    photos.forEach((photo, offset) => {
      const index = startIndex + offset;
      const tile = document.createElement('div');
      tile.className = 'photo-tile';
      tile.setAttribute('role', 'button');
      tile.setAttribute('tabindex', '0');
      tile.setAttribute('aria-label', `Ver foto ${photo.name}`);

      const img = document.createElement('img');
      img.src = photo.thumbUrl;
      img.alt = photo.name;
      img.loading = 'lazy';
      img.addEventListener('error', () => fallbackThumb(img, photo.id, 800));

      const overlay = document.createElement('div');
      overlay.className = 'photo-overlay';

      const dl = document.createElement('a');
      dl.className = 'tile-download';
      dl.href = photo.downloadUrl;
      dl.target = '_blank';
      dl.rel = 'noopener noreferrer';
      dl.setAttribute('download', photo.name);
      dl.title = 'Baixar foto original';
      dl.append(createDownloadSvg(16));
      dl.addEventListener('click', (e) => e.stopPropagation());

      overlay.append(dl);
      tile.append(img, overlay);

      tile.addEventListener('click', () => openLightbox(index));
      tile.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openLightbox(index);
        }
      });

      gridEl.append(tile);
    });
  }

  async function loadAlbum(apiEndpoint) {
    state.photos = [];
    state.nextPageToken = '';
    state.currentApiUrl = apiEndpoint;

    try {
      const res = await fetch(`${apiEndpoint}?count=1`);
      const data = await res.json();

      if (!res.ok) {
        renderStateCard({
          title: res.status === 404 ? 'Álbum não encontrado' : 'Erro ao abrir o álbum',
          message: data.error || 'Não foi possível carregar as fotos.',
          actionText: '← Ver todos os álbuns',
          actionHref: '/',
        });
        return;
      }

      applyBranding(data.siteName, data.siteSubtitle);
      document.title = `${data.title} — ${data.siteName || 'Fotos Santa Cruz'}`;

      rootEl.innerHTML = '';

      // Album header
      const header = document.createElement('section');
      header.className = 'album-header';

      const left = document.createElement('div');
      left.className = 'album-header-left';

      const back = document.createElement('a');
      back.className = 'back-link';
      back.href = '/';
      back.textContent = '← Todos os álbuns';

      const h1 = document.createElement('h1');
      h1.textContent = data.title;

      const submeta = document.createElement('div');
      submeta.className = 'album-submeta';

      const photoCountPill = document.createElement('span');
      photoCountPill.className = 'pill';
      photoCountPill.id = 'album-photo-count';
      const initialCount = (data.photos || []).length;
      photoCountPill.textContent = data.nextPageToken
        ? `${initialCount}+ fotos`
        : initialCount === 1
          ? '1 foto'
          : `${initialCount} fotos`;
      submeta.append(photoCountPill);

      if ((data.folders || []).length > 0) {
        const fPill = document.createElement('span');
        fPill.className = 'pill';
        fPill.textContent =
          data.folders.length === 1
            ? '1 subpasta'
            : `${data.folders.length} subpastas`;
        submeta.append(fPill);
      }

      left.append(back, h1, submeta);

      const actions = document.createElement('div');
      actions.className = 'album-header-actions';

      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'btn btn-primary';
      shareBtn.textContent = 'Compartilhar link';
      shareBtn.addEventListener('click', () =>
        shareUrl(data.title, window.location.href)
      );
      actions.append(shareBtn);

      if (data.driveUrl) {
        const driveBtn = document.createElement('a');
        driveBtn.className = 'btn btn-outline';
        driveBtn.href = data.driveUrl;
        driveBtn.target = '_blank';
        driveBtn.rel = 'noopener noreferrer';
        driveBtn.textContent = 'Abrir no Drive ↗';
        actions.append(driveBtn);
      }

      header.append(left, actions);
      rootEl.append(header);

      // Subfolders (if any)
      if ((data.folders || []).length > 0) {
        const subSec = document.createElement('section');
        subSec.className = 'section-block';
        const label = document.createElement('h2');
        label.className = 'section-label';
        label.textContent = 'Subpastas deste evento';

        const subGrid = document.createElement('div');
        subGrid.className = 'subfolders-grid';

        for (const sf of data.folders) {
          const card = document.createElement('a');
          card.className = 'subfolder-card';
          card.href = `/album/${encodeURIComponent(sf.folderId)}`;

          const thumb = document.createElement('div');
          thumb.className = 'subfolder-thumb';
          if (sf.coverUrl) {
            const img = document.createElement('img');
            img.src = sf.coverUrl;
            img.alt = sf.name;
            img.loading = 'lazy';
            thumb.append(img);
          } else {
            thumb.append(createFolderSvg());
          }

          const info = document.createElement('div');
          info.className = 'subfolder-info';
          const name = document.createElement('div');
          name.className = 'subfolder-name';
          name.textContent = sf.name;
          const hint = document.createElement('div');
          hint.className = 'subfolder-hint';
          hint.textContent = 'Abrir fotos →';
          info.append(name, hint);

          card.append(thumb, info);
          subGrid.append(card);
        }

        subSec.append(label, subGrid);
        rootEl.append(subSec);
      }

      // Photos grid
      const photos = data.photos || [];
      if (photos.length === 0 && (data.folders || []).length === 0) {
        const empty = document.createElement('div');
        empty.className = 'state-card';
        const eh2 = document.createElement('h2');
        eh2.textContent = 'Nenhuma foto nesta pasta ainda';
        const ep = document.createElement('p');
        ep.textContent =
          'Assim que as imagens forem enviadas para esta pasta no Google Drive, elas aparecerão aqui automaticamente.';
        empty.append(eh2, ep);
        rootEl.append(empty);
        return;
      }

      if (photos.length > 0) {
        const grid = document.createElement('section');
        grid.className = 'photos-grid';
        rootEl.append(grid);
        appendPhotosToGrid(grid, photos);

        state.nextPageToken = data.nextPageToken || '';

        if (state.nextPageToken) {
          const wrap = document.createElement('div');
          wrap.className = 'load-more-wrap';
          const moreBtn = document.createElement('button');
          moreBtn.type = 'button';
          moreBtn.className = 'btn btn-outline';
          moreBtn.textContent = 'Carregar mais fotos';

          moreBtn.addEventListener('click', async () => {
            if (state.loadingMore || !state.nextPageToken) return;
            state.loadingMore = true;
            moreBtn.disabled = true;
            moreBtn.textContent = 'Carregando...';
            try {
              const nextRes = await fetch(
                `${state.currentApiUrl}?pageToken=${encodeURIComponent(state.nextPageToken)}`
              );
              const nextData = await nextRes.json();
              if (nextRes.ok && Array.isArray(nextData.photos)) {
                appendPhotosToGrid(grid, nextData.photos);
                state.nextPageToken = nextData.nextPageToken || '';
                const total = state.photos.length;
                photoCountPill.textContent = state.nextPageToken
                  ? `${total}+ fotos`
                  : `${total} fotos`;
                if (!state.nextPageToken) {
                  wrap.remove();
                } else {
                  moreBtn.disabled = false;
                  moreBtn.textContent = 'Carregar mais fotos';
                }
              }
            } catch {
              showToast('Erro ao carregar mais fotos.');
              moreBtn.disabled = false;
              moreBtn.textContent = 'Carregar mais fotos';
            } finally {
              state.loadingMore = false;
            }
          });

          wrap.append(moreBtn);
          rootEl.append(wrap);
        }
      }
    } catch (err) {
      renderStateCard({
        title: 'Erro ao carregar o álbum',
        message: err.message,
        actionText: '← Voltar aos álbuns',
        actionHref: '/',
      });
    }
  }

  /* ==================== LIGHTBOX ==================== */
  function showLightboxPhoto(index) {
    if (state.photos.length === 0) return;
    const wrapped = (index + state.photos.length) % state.photos.length;
    state.lightboxIndex = wrapped;
    const photo = state.photos[wrapped];

    lbCounter.textContent = `${wrapped + 1} / ${state.photos.length}`;
    lbFilename.textContent = photo.name;
    lbDownload.href = photo.downloadUrl;
    lbDownload.setAttribute('download', photo.name);
    lbOpenDrive.href = photo.viewUrl;

    lbLoading.classList.remove('hidden');
    lbImg.style.opacity = '0.35';
    delete lbImg.dataset.fallbackTried;
    lbImg.alt = photo.name;
    lbImg.src = photo.fullUrl;

    lbImg.onload = () => {
      lbLoading.classList.add('hidden');
      lbImg.style.opacity = '1';
    };
    lbImg.onerror = () => {
      if (!lbImg.dataset.fallbackTried) {
        lbImg.dataset.fallbackTried = '1';
        lbImg.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(photo.id)}=w2000`;
      } else {
        lbLoading.classList.add('hidden');
        lbImg.style.opacity = '1';
      }
    };
  }

  function openLightbox(index) {
    lightbox.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    showLightboxPhoto(index);
  }

  function closeLightbox() {
    lightbox.classList.add('hidden');
    document.body.style.overflow = '';
    lbImg.src = '';
    state.lightboxIndex = -1;
  }

  lbClose.addEventListener('click', closeLightbox);
  lbPrev.addEventListener('click', () =>
    showLightboxPhoto(state.lightboxIndex - 1)
  );
  lbNext.addEventListener('click', () =>
    showLightboxPhoto(state.lightboxIndex + 1)
  );
  lbStage.addEventListener('click', (e) => {
    if (e.target === lbStage) closeLightbox();
  });

  document.addEventListener('keydown', (e) => {
    if (lightbox.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') showLightboxPhoto(state.lightboxIndex - 1);
    else if (e.key === 'ArrowRight') showLightboxPhoto(state.lightboxIndex + 1);
  });

  // Touch swipe in lightbox
  let touchStartX = 0;
  lbStage.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1) touchStartX = e.touches[0].clientX;
    },
    { passive: true }
  );
  lbStage.addEventListener(
    'touchend',
    (e) => {
      if (e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(dx) > 50) {
        if (dx < 0) showLightboxPhoto(state.lightboxIndex + 1);
        else showLightboxPhoto(state.lightboxIndex - 1);
      }
    },
    { passive: true }
  );

  /* ==================== ROUTER BOOT ==================== */
  function boot() {
    const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
    if (pathname === '/') {
      loadHome();
      return;
    }

    const albumMatch = pathname.match(/^\/album\/([a-zA-Z0-9_-]{10,})$/);
    if (albumMatch) {
      loadAlbum(`/api/gallery/folder/${encodeURIComponent(albumMatch[1])}`);
      return;
    }

    const slug = pathname.replace(/^\/+/, '');
    loadAlbum(`/api/gallery/slug/${encodeURIComponent(slug)}`);
  }

  boot();
})();
