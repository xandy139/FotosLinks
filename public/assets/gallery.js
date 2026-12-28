(() => {
  const rootEl = document.getElementById('gallery-root');
  const headerSiteName = document.getElementById('header-site-name');
  const headerSiteSub = document.getElementById('header-site-sub');
  const footerSiteName = document.getElementById('footer-site-name');
  const footerSiteSub = document.getElementById('footer-site-sub');
  const toastEl = document.getElementById('toast');

  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lb-img');
  const lbVideo = document.getElementById('lb-video');
  const lbLoading = document.getElementById('lb-loading');
  const lbCounter = document.getElementById('lb-counter');
  const lbFilename = document.getElementById('lb-filename');
  const lbDownload = document.getElementById('lb-download');
  const lbDownloadLabel = lbDownload.querySelector('span');
  const lbOpenDrive = document.getElementById('lb-open-drive');
  const lbClose = document.getElementById('lb-close');
  const lbPrev = document.getElementById('lb-prev');
  const lbNext = document.getElementById('lb-next');
  const lbStage = document.getElementById('lb-stage');

  const state = {
    photos: [],
    videos: [],
    lightboxItems: [],
    lightboxIndex: -1,
    nextPageToken: '',
    currentApiUrl: '',
    loadingMore: false,
    loadNextPage: null,
    infiniteCleanup: null,
    carouselTimer: null,
    carouselPaused: false,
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
      if (footerSiteSub) footerSiteSub.textContent = siteSubtitle;
    }
  }

  function formatDate(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = ymd
      ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 12, 0, 0)
      : new Date(str);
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
        // fallback to clipboard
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

  function createSvg(width, height, pathHtml, strokeWidth = '2') {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', strokeWidth);
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.innerHTML = pathHtml;
    return svg;
  }

  const createCameraIconSvg = () =>
    createSvg(
      28,
      28,
      '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
      '1.7'
    );

  const createDownloadSvg = (size = 16) =>
    createSvg(
      size,
      size,
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'
    );

  const createShareSvg = (size = 15) =>
    createSvg(
      size,
      size,
      '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>'
    );

  const createFolderSvg = () =>
    createSvg(
      22,
      22,
      '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'
    );

  const createPlaySvg = () => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'currentColor');
    svg.innerHTML = '<polygon points="6 4 20 12 6 20 6 4"/>';
    return svg;
  };

  function formatDuration(ms) {
    const totalSec = Math.floor((Number(ms) || 0) / 1000);
    if (totalSec <= 0) return '';
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }

  /* ==================== LATEST EVENT CAROUSEL ==================== */
  function buildFeaturedCarousel(featured) {
    const { album, photos } = featured;
    if (!album || !Array.isArray(photos) || photos.length === 0) return null;

    let currentIndex = 0;
    let suppressNextClick = false;

    const section = document.createElement('section');
    section.className = 'featured-hero';
    section.setAttribute('role', 'link');
    section.setAttribute('tabindex', '0');
    section.setAttribute(
      'aria-label',
      `Abrir álbum ${album.title} na foto em destaque`
    );

    function openCurrentSlideAlbum() {
      const activePhoto = photos[currentIndex];
      const base = album.path;
      const target = activePhoto?.id
        ? `${base}?foto=${encodeURIComponent(activePhoto.id)}`
        : base;
      window.location.href = target;
    }

    section.addEventListener('click', () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      openCurrentSlideAlbum();
    });

    section.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCurrentSlideAlbum();
      }
    });

    // Slides layer
    const slidesWrap = document.createElement('div');
    slidesWrap.className = 'carousel-slides';

    const slideEls = photos.map((photo, idx) => {
      const slide = document.createElement('div');
      slide.className = `carousel-slide${idx === 0 ? ' is-active' : ''}`;
      const img = document.createElement('img');
      img.src = photo.heroUrl || photo.fullUrl;
      img.alt = `${album.title} — foto ${idx + 1}`;
      img.loading = idx === 0 ? 'eager' : 'lazy';
      img.addEventListener('error', () => fallbackThumb(img, photo.id, 1600));
      slide.append(img);
      slidesWrap.append(slide);
      return slide;
    });

    const scrim = document.createElement('div');
    scrim.className = 'featured-scrim';

    // Content overlay
    const content = document.createElement('div');
    content.className = 'featured-content';

    const copy = document.createElement('div');
    copy.className = 'featured-copy';

    const eyebrow = document.createElement('span');
    eyebrow.className = 'featured-eyebrow';
    const dateStr = formatDate(album.date);
    eyebrow.textContent = dateStr
      ? `✦ Último Evento • ${dateStr}`
      : '✦ Último Evento';

    const title = document.createElement('h1');
    title.className = 'featured-title';
    title.textContent = album.title;

    copy.append(eyebrow, title);

    if (album.description) {
      const desc = document.createElement('p');
      desc.className = 'featured-desc';
      desc.textContent = album.description;
      copy.append(desc);
    }

    content.append(copy);

    // Centered position dots
    const dotsWrap = document.createElement('div');
    dotsWrap.className = 'carousel-dots';
    dotsWrap.setAttribute('aria-label', 'Posição da foto no carrossel');

    const dotBtns = photos.map((_, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `carousel-dot${idx === 0 ? ' is-active' : ''}`;
      btn.setAttribute('aria-label', `Ir para foto ${idx + 1}`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        goTo(idx);
      });
      dotsWrap.append(btn);
      return btn;
    });

    if (photos.length > 1) {
      content.append(dotsWrap);
    }

    section.append(slidesWrap, scrim, content);

    function goTo(nextIdx) {
      const wrapped = (nextIdx + photos.length) % photos.length;
      slideEls[currentIndex].classList.remove('is-active');
      dotBtns[currentIndex].classList.remove('is-active');
      currentIndex = wrapped;
      slideEls[currentIndex].classList.add('is-active');
      dotBtns[currentIndex].classList.add('is-active');
    }

    if (photos.length > 1) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'carousel-arrow carousel-prev';
      prevBtn.setAttribute('aria-label', 'Foto anterior');
      prevBtn.innerHTML = '&#8249;';
      prevBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        goTo(currentIndex - 1);
      });

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'carousel-arrow carousel-next';
      nextBtn.setAttribute('aria-label', 'Próxima foto');
      nextBtn.innerHTML = '&#8250;';
      nextBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        goTo(currentIndex + 1);
      });

      section.append(prevBtn, nextBtn);

      // Auto-play with pause on hover or lightbox open
      clearInterval(state.carouselTimer);
      state.carouselTimer = setInterval(() => {
        if (!state.carouselPaused && lightbox.classList.contains('hidden')) {
          goTo(currentIndex + 1);
        }
      }, 5200);

      section.addEventListener('mouseenter', () => {
        state.carouselPaused = true;
      });
      section.addEventListener('mouseleave', () => {
        state.carouselPaused = false;
      });

      // Touch swipe support on carousel (only horizontal swipes, never blocks vertical scroll)
      let startX = 0;
      let startY = 0;
      section.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length === 1) {
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            state.carouselPaused = true;
          }
        },
        { passive: true }
      );
      section.addEventListener(
        'touchend',
        (e) => {
          state.carouselPaused = false;
          if (e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - startX;
          const dy = e.changedTouches[0].clientY - startY;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            suppressNextClick = true;
            if (dx < 0) goTo(currentIndex + 1);
            else goTo(currentIndex - 1);
          }
        },
        { passive: true }
      );
    }

    return section;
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
      document.title = data.siteName || 'Fotos Paróquia Santa Cruz Londrina';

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

      // Featured latest-event carousel
      if (data.featured && data.featured.photos?.length > 0) {
        const carouselEl = buildFeaturedCarousel(data.featured);
        if (carouselEl) rootEl.append(carouselEl);
      }

      // Section header + search
      const bar = document.createElement('section');
      bar.className = 'section-bar';
      bar.id = 'todos-eventos';

      const heading = document.createElement('div');
      heading.className = 'section-heading';
      const h2 = document.createElement('h2');
      h2.textContent = 'Todos os Eventos';
      const sub = document.createElement('p');
      sub.textContent =
        data.albums.length === 1
          ? '1 álbum disponível para visualização e download'
          : `${data.albums.length} álbuns disponíveis para visualização e download`;
      heading.append(h2, sub);

      const searchBox = document.createElement('div');
      searchBox.className = 'hero-search';
      searchBox.append(
        createSvg(
          16,
          16,
          '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'
        )
      );
      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.placeholder = 'Buscar evento...';
      searchInput.setAttribute('aria-label', 'Buscar evento');
      searchBox.append(searchInput);

      bar.append(heading, searchBox);
      rootEl.append(bar);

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

          const dateLabel = formatDate(album.date);
          if (dateLabel) {
            const datePill = document.createElement('span');
            datePill.className = 'album-date-pill';
            datePill.textContent = dateLabel;
            cover.append(datePill);
          }

          const shareBtn = document.createElement('button');
          shareBtn.type = 'button';
          shareBtn.className = 'album-share-btn';
          shareBtn.title = 'Compartilhar álbum';
          shareBtn.setAttribute('aria-label', `Compartilhar ${album.title}`);
          shareBtn.append(createShareSvg(15));
          shareBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const fullUrl = new URL(album.path, window.location.origin).toString();
            shareUrl(album.title, fullUrl);
          });
          cover.append(shareBtn);

          const body = document.createElement('div');
          body.className = 'album-body';

          const title = document.createElement('h3');
          title.className = 'album-title';
          title.textContent = album.title;

          const meta = document.createElement('div');
          meta.className = 'album-meta';
          const cta = document.createElement('span');
          cta.className = 'album-cta';
          cta.textContent = 'Explorar fotos →';
          meta.append(cta);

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

      tile.addEventListener('click', () => openLightbox(state.photos, index));
      tile.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openLightbox(state.photos, index);
        }
      });

      gridEl.append(tile);
    });
  }

  function renderVideosGrid(gridEl, videos) {
    gridEl.innerHTML = '';
    videos.forEach((video, index) => {
      const card = document.createElement('div');
      card.className = 'video-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', `Reproduzir vídeo ${video.name}`);

      const thumb = document.createElement('div');
      thumb.className = 'video-thumb';

      const img = document.createElement('img');
      img.src = video.thumbUrl;
      img.alt = video.name;
      img.loading = 'lazy';
      img.addEventListener('error', () => fallbackThumb(img, video.id, 800));

      const playBadge = document.createElement('span');
      playBadge.className = 'video-play-circle';
      playBadge.append(createPlaySvg());

      thumb.append(img, playBadge);

      const durText = formatDuration(video.durationMs);
      if (durText) {
        const durPill = document.createElement('span');
        durPill.className = 'video-duration';
        durPill.textContent = durText;
        thumb.append(durPill);
      }

      const bar = document.createElement('div');
      bar.className = 'video-card-bar';

      const nameEl = document.createElement('span');
      nameEl.className = 'video-name';
      nameEl.textContent = video.name.replace(/\.[^.]+$/, '');
      nameEl.title = video.name;

      const dl = document.createElement('a');
      dl.className = 'video-dl-btn';
      dl.href = video.downloadUrl;
      dl.target = '_blank';
      dl.rel = 'noopener noreferrer';
      dl.setAttribute('download', video.name);
      dl.title = 'Baixar vídeo';
      dl.append(createDownloadSvg(15));
      dl.addEventListener('click', (e) => e.stopPropagation());

      bar.append(nameEl, dl);
      card.append(thumb, bar);

      card.addEventListener('click', () => openLightbox(state.videos, index));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openLightbox(state.videos, index);
        }
      });

      gridEl.append(card);
    });
  }

  async function loadAlbum(apiEndpoint) {
    clearInterval(state.carouselTimer);
    if (typeof state.infiniteCleanup === 'function') {
      state.infiniteCleanup();
      state.infiniteCleanup = null;
    }
    state.loadNextPage = null;
    state.photos = [];
    state.videos = [];
    state.lightboxItems = [];
    state.nextPageToken = '';
    state.currentApiUrl = apiEndpoint;

    try {
      const res = await fetch(`${apiEndpoint}?count=1`);
      const data = await res.json();

      if (!res.ok) {
        renderStateCard({
          title:
            res.status === 404 ? 'Álbum não encontrado' : 'Erro ao abrir o álbum',
          message: data.error || 'Não foi possível carregar as fotos.',
          actionText: '← Ver todos os álbuns',
          actionHref: '/',
        });
        return;
      }

      applyBranding(data.siteName, data.siteSubtitle);
      document.title = `${data.title} — ${data.siteName || 'Fotos Paróquia Santa Cruz Londrina'}`;

      rootEl.innerHTML = '';

      // Styled ambient album banner
      const banner = document.createElement('section');
      banner.className = 'album-banner';

      const firstPhotoUrl =
        data.photos?.[0]?.thumbUrl || data.folders?.[0]?.coverUrl || '';
      if (firstPhotoUrl) {
        const bg = document.createElement('div');
        bg.className = 'album-banner-bg';
        bg.style.backgroundImage = `url("${firstPhotoUrl}")`;
        banner.append(bg);
      }

      const inner = document.createElement('div');
      inner.className = 'album-banner-inner';

      const left = document.createElement('div');
      left.className = 'album-header-left';

      const back = document.createElement('a');
      back.className = 'back-link';
      back.href = '/';
      back.textContent = '← Voltar para todos os álbuns';

      const h1 = document.createElement('h1');
      h1.textContent = data.title;

      const submeta = document.createElement('div');
      submeta.className = 'album-submeta';

      const dateText = formatDate(data.date);
      if (dateText) {
        const datePill = document.createElement('span');
        datePill.className = 'pill';
        datePill.textContent = dateText;
        submeta.append(datePill);
      }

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

      const videos = data.videos || [];
      if (videos.length > 0) {
        const vidCountPill = document.createElement('span');
        vidCountPill.className = 'pill';
        vidCountPill.textContent =
          videos.length === 1 ? '1 vídeo' : `${videos.length} vídeos`;
        submeta.append(vidCountPill);
      }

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
      shareBtn.className = 'btn-hero-primary';
      shareBtn.append(createShareSvg(15));
      const shareTxt = document.createElement('span');
      shareTxt.textContent = 'Compartilhar';
      shareBtn.append(shareTxt);
      shareBtn.addEventListener('click', () =>
        shareUrl(data.title, window.location.href)
      );
      actions.append(shareBtn);

      if (data.driveUrl) {
        const driveBtn = document.createElement('a');
        driveBtn.className = 'btn-hero-ghost';
        driveBtn.href = data.driveUrl;
        driveBtn.target = '_blank';
        driveBtn.rel = 'noopener noreferrer';
        driveBtn.textContent = 'Abrir no Drive ↗';
        actions.append(driveBtn);
      }

      inner.append(left, actions);
      banner.append(inner);
      rootEl.append(banner);

      // Subfolders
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

      // Media tabs: Fotos | Vídeos
      const photos = data.photos || [];
      state.videos = videos;

      if (
        photos.length === 0 &&
        videos.length === 0 &&
        (data.folders || []).length === 0
      ) {
        const empty = document.createElement('div');
        empty.className = 'state-card';
        const eh2 = document.createElement('h2');
        eh2.textContent = 'Nenhum arquivo nesta pasta ainda';
        const ep = document.createElement('p');
        ep.textContent =
          'Assim que as fotos ou vídeos forem enviados para esta pasta no Google Drive, eles aparecerão aqui automaticamente.';
        empty.append(eh2, ep);
        rootEl.append(empty);
        return;
      }

      if (photos.length > 0 || videos.length > 0) {
        const tabsNav = document.createElement('div');
        tabsNav.className = 'media-tabs';
        tabsNav.setAttribute('role', 'tablist');

        const photosTabBtn = document.createElement('button');
        photosTabBtn.type = 'button';
        photosTabBtn.className = 'media-tab';
        photosTabBtn.setAttribute('role', 'tab');
        const photosTabCount = document.createElement('span');
        photosTabCount.className = 'media-tab-count';
        photosTabCount.textContent = data.nextPageToken
          ? `${photos.length}+`
          : String(photos.length);
        photosTabBtn.append('Fotos', photosTabCount);

        const divider = document.createElement('span');
        divider.className = 'media-tab-sep';
        divider.setAttribute('aria-hidden', 'true');
        divider.textContent = '|';

        const videosTabBtn = document.createElement('button');
        videosTabBtn.type = 'button';
        videosTabBtn.className = 'media-tab';
        videosTabBtn.setAttribute('role', 'tab');
        const videosTabCount = document.createElement('span');
        videosTabCount.className = 'media-tab-count';
        videosTabCount.textContent = String(videos.length);
        videosTabBtn.append('Vídeos', videosTabCount);

        tabsNav.append(photosTabBtn, divider, videosTabBtn);
        rootEl.append(tabsNav);

        // Photos panel
        const photosPanel = document.createElement('div');
        photosPanel.className = 'media-panel';

        if (photos.length > 0) {
          const grid = document.createElement('section');
          grid.className = 'photos-grid';
          photosPanel.append(grid);
          appendPhotosToGrid(grid, photos);

          state.nextPageToken = data.nextPageToken || '';

          if (state.nextPageToken) {
            const wrap = document.createElement('div');
            wrap.className = 'load-more-wrap';

            const statusEl = document.createElement('div');
            statusEl.className = 'infinite-status';
            statusEl.innerHTML =
              '<span class="infinite-spinner" aria-hidden="true"></span><span>Carregando mais fotos...</span>';

            const retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'btn btn-outline hidden';
            retryBtn.textContent = 'Tentar carregar mais fotos';

            wrap.append(statusEl, retryBtn);
            photosPanel.append(wrap);

            let observer = null;

            const cleanupInfinite = () => {
              if (observer) {
                observer.disconnect();
                observer = null;
              }
              window.removeEventListener('scroll', onScrollCheck);
              window.removeEventListener('resize', onScrollCheck);
            };
            state.infiniteCleanup = cleanupInfinite;

            const isNearBottom = () => {
              if (photosPanel.classList.contains('hidden')) return false;
              const rect = wrap.getBoundingClientRect();
              return rect.top <= window.innerHeight + 950;
            };

            const loadNextPhotosPage = async () => {
              if (state.loadingMore || !state.nextPageToken) return;
              state.loadingMore = true;
              retryBtn.classList.add('hidden');
              statusEl.classList.remove('hidden');

              try {
                const nextRes = await fetch(
                  `${state.currentApiUrl}?pageToken=${encodeURIComponent(state.nextPageToken)}`
                );
                const nextData = await nextRes.json();
                if (!nextRes.ok || !Array.isArray(nextData.photos)) {
                  throw new Error('Falha ao buscar mais fotos.');
                }

                appendPhotosToGrid(grid, nextData.photos);
                state.nextPageToken = nextData.nextPageToken || '';
                const total = state.photos.length;
                photoCountPill.textContent = state.nextPageToken
                  ? `${total}+ fotos`
                  : `${total} fotos`;
                photosTabCount.textContent = state.nextPageToken
                  ? `${total}+`
                  : String(total);

                // Atualiza o contador do Lightbox se estiver aberto vendo fotos
                if (
                  !lightbox.classList.contains('hidden') &&
                  state.lightboxItems === state.photos &&
                  state.lightboxIndex >= 0
                ) {
                  lbCounter.textContent = `${state.lightboxIndex + 1} / ${state.photos.length}`;
                }

                if (!state.nextPageToken) {
                  cleanupInfinite();
                  state.loadNextPage = null;
                  wrap.remove();
                } else {
                  // Se o sentinela continuar próximo/visível (telas grandes ou scroll rápido), continua carregando
                  requestAnimationFrame(() => {
                    if (isNearBottom()) loadNextPhotosPage();
                  });
                }
              } catch {
                statusEl.classList.add('hidden');
                retryBtn.classList.remove('hidden');
                showToast('Não foi possível carregar mais fotos. Tente novamente.');
              } finally {
                state.loadingMore = false;
              }
            };

            state.loadNextPage = loadNextPhotosPage;

            function onScrollCheck() {
              if (!state.loadingMore && state.nextPageToken && isNearBottom()) {
                loadNextPhotosPage();
              }
            }

            retryBtn.addEventListener('click', () => {
              loadNextPhotosPage();
            });

            if (typeof IntersectionObserver !== 'undefined') {
              observer = new IntersectionObserver(
                (entries) => {
                  if (entries.some((e) => e.isIntersecting)) {
                    onScrollCheck();
                  }
                },
                { rootMargin: '950px 0px' }
              );
              observer.observe(wrap);
            }

            window.addEventListener('scroll', onScrollCheck, { passive: true });
            window.addEventListener('resize', onScrollCheck, { passive: true });

            // Caso a tela já mostre o final da primeira página logo ao abrir
            requestAnimationFrame(() => onScrollCheck());
          }
        } else {
          const emptyP = document.createElement('div');
          emptyP.className = 'state-card';
          emptyP.innerHTML =
            '<h2>Nenhuma foto neste álbum</h2><p>Este evento possui apenas vídeos disponíveis na aba Vídeos.</p>';
          photosPanel.append(emptyP);
        }

        // Videos panel
        const videosPanel = document.createElement('div');
        videosPanel.className = 'media-panel';

        if (videos.length > 0) {
          const vGrid = document.createElement('section');
          vGrid.className = 'videos-grid';
          videosPanel.append(vGrid);
          renderVideosGrid(vGrid, videos);
        } else {
          const emptyV = document.createElement('div');
          emptyV.className = 'state-card';
          emptyV.innerHTML =
            '<h2>Nenhum vídeo neste álbum</h2><p>Quando houver vídeos na pasta deste evento no Google Drive, eles aparecerão aqui.</p>';
          videosPanel.append(emptyV);
        }

        rootEl.append(photosPanel, videosPanel);

        function setActiveTab(tab) {
          const isPhotos = tab === 'photos';
          photosTabBtn.classList.toggle('is-active', isPhotos);
          videosTabBtn.classList.toggle('is-active', !isPhotos);
          photosTabBtn.setAttribute('aria-selected', String(isPhotos));
          videosTabBtn.setAttribute('aria-selected', String(!isPhotos));
          photosPanel.classList.toggle('hidden', !isPhotos);
          videosPanel.classList.toggle('hidden', isPhotos);
        }

        photosTabBtn.addEventListener('click', () => setActiveTab('photos'));
        videosTabBtn.addEventListener('click', () => setActiveTab('videos'));

        // Abre direto em Vídeos se o álbum só tiver vídeos
        setActiveTab(photos.length === 0 && videos.length > 0 ? 'videos' : 'photos');
      }

      // Se veio do carrossel (?foto=ID), abre direto o Lightbox naquela foto!
      const requestedPhotoId = new URLSearchParams(window.location.search).get(
        'foto'
      );
      if (requestedPhotoId && /^[a-zA-Z0-9_-]{10,}$/.test(requestedPhotoId)) {
        const foundIdx = state.photos.findIndex(
          (p) => p.id === requestedPhotoId
        );
        if (foundIdx !== -1) {
          openLightbox(state.photos, foundIdx);
        } else {
          state.photos.unshift({
            id: requestedPhotoId,
            type: 'photo',
            name: `${data.title} — Foto em destaque`,
            thumbUrl: `https://drive.google.com/thumbnail?id=${encodeURIComponent(requestedPhotoId)}&sz=w800`,
            fullUrl: `https://drive.google.com/thumbnail?id=${encodeURIComponent(requestedPhotoId)}&sz=w2000`,
            downloadUrl: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(requestedPhotoId)}`,
            viewUrl: `https://drive.google.com/file/d/${encodeURIComponent(requestedPhotoId)}/view`,
          });
          openLightbox(state.photos, 0);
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
  function showLightboxItem(index) {
    const items = state.lightboxItems;
    if (!items || items.length === 0) return;
    const wrapped = (index + items.length) % items.length;
    state.lightboxIndex = wrapped;
    const item = items[wrapped];
    const isVideo = item.type === 'video';

    lbCounter.textContent = `${wrapped + 1} / ${items.length}`;
    if (
      !isVideo &&
      items === state.photos &&
      state.nextPageToken &&
      typeof state.loadNextPage === 'function' &&
      wrapped >= items.length - 6
    ) {
      state.loadNextPage();
    }
    lbFilename.textContent = item.name;
    lbDownload.href = item.downloadUrl;
    lbDownload.setAttribute('download', item.name);
    if (lbDownloadLabel) {
      lbDownloadLabel.textContent = isVideo ? 'Baixar vídeo' : 'Baixar foto';
    }
    lbOpenDrive.href = item.viewUrl;

    if (isVideo) {
      lbImg.classList.add('hidden');
      lbImg.src = '';
      lbLoading.classList.add('hidden');
      lbVideo.classList.remove('hidden');
      lbVideo.src = item.previewUrl;
    } else {
      lbVideo.classList.add('hidden');
      lbVideo.src = '';
      lbImg.classList.remove('hidden');

      lbLoading.classList.remove('hidden');
      lbImg.style.opacity = '0.3';
      delete lbImg.dataset.fallbackTried;
      lbImg.alt = item.name;
      lbImg.src = item.fullUrl;

      lbImg.onload = () => {
        lbLoading.classList.add('hidden');
        lbImg.style.opacity = '1';
      };
      lbImg.onerror = () => {
        if (!lbImg.dataset.fallbackTried) {
          lbImg.dataset.fallbackTried = '1';
          lbImg.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(item.id)}=w2000`;
        } else {
          lbLoading.classList.add('hidden');
          lbImg.style.opacity = '1';
        }
      };
    }
  }

  function openLightbox(items, index) {
    state.lightboxItems = items || [];
    lightbox.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    showLightboxItem(index);
  }

  function closeLightbox() {
    lightbox.classList.add('hidden');
    document.body.style.overflow = '';
    lbImg.src = '';
    lbVideo.src = '';
    lbVideo.classList.add('hidden');
    lbImg.classList.remove('hidden');
    state.lightboxIndex = -1;
    if (window.location.search.includes('foto=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('foto');
      window.history.replaceState(null, '', url.pathname + url.search);
    }
  }

  lbClose.addEventListener('click', closeLightbox);
  lbPrev.addEventListener('click', () =>
    showLightboxItem(state.lightboxIndex - 1)
  );
  lbNext.addEventListener('click', () =>
    showLightboxItem(state.lightboxIndex + 1)
  );
  lbStage.addEventListener('click', (e) => {
    if (e.target === lbStage) closeLightbox();
  });

  document.addEventListener('keydown', (e) => {
    if (lightbox.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') showLightboxItem(state.lightboxIndex - 1);
    else if (e.key === 'ArrowRight') showLightboxItem(state.lightboxIndex + 1);
  });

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
        if (dx < 0) showLightboxItem(state.lightboxIndex + 1);
        else showLightboxItem(state.lightboxIndex - 1);
      }
    },
    { passive: true }
  );

  /* ==================== BOOT ==================== */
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
