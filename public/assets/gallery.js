(() => {
  const rootEl = document.getElementById('gallery-root');
  const headerSiteName = document.getElementById('header-site-name');
  const headerSiteSub = document.getElementById('header-site-sub');
  const footerSiteName = document.getElementById('footer-site-name');
  const footerSiteSub = document.getElementById('footer-site-sub');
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

  /* ==================== PARISH WELCOME HERO ==================== */
  function buildParishHero(data) {
    const hero = document.createElement('section');
    hero.className = 'parish-hero';

    const bg = document.createElement('div');
    bg.className = 'parish-hero-bg';
    const scrim = document.createElement('div');
    scrim.className = 'parish-hero-scrim';

    const inner = document.createElement('div');
    inner.className = 'parish-hero-inner';

    const copy = document.createElement('div');
    copy.className = 'parish-hero-copy';

    const eyebrow = document.createElement('span');
    eyebrow.className = 'parish-eyebrow';
    eyebrow.textContent = '✦ Paróquia Santa Cruz • Pascom';

    const h1 = document.createElement('h1');
    h1.className = 'parish-hero-title';
    h1.textContent = data.siteName || 'Fotos Santa Cruz';

    const lead = document.createElement('p');
    lead.className = 'parish-hero-lead';
    lead.textContent =
      data.siteSubtitle ||
      'Celebrando e registrando os momentos de fé, encontro e comunidade da nossa paróquia.';

    const footer = document.createElement('div');
    footer.className = 'parish-hero-footer';

    if (data.albums.length > 0) {
      const primaryBtn = document.createElement('a');
      primaryBtn.className = 'btn-hero-primary';
      primaryBtn.href = '#todos-eventos';
      primaryBtn.textContent = 'Explorar álbuns ↓';
      footer.append(primaryBtn);

      const stat = document.createElement('span');
      stat.className = 'parish-stat-pill';
      stat.textContent =
        data.albums.length === 1
          ? '1 evento publicado'
          : `${data.albums.length} eventos publicados`;
      footer.append(stat);
    }

    copy.append(eyebrow, h1, lead, footer);

    // Framed illuminated cross portrait
    const frame = document.createElement('div');
    frame.className = 'parish-portrait-frame';
    const frameInner = document.createElement('div');
    frameInner.className = 'parish-portrait-inner';
    const img = document.createElement('img');
    img.src = '/assets/igreja-cruz.jpg';
    img.alt = 'Altar e Cruz da Paróquia Santa Cruz';
    const cap = document.createElement('span');
    cap.className = 'parish-portrait-caption';
    cap.textContent = 'Igreja Matriz';
    frameInner.append(img, cap);
    frame.append(frameInner);

    inner.append(copy, frame);
    hero.append(bg, scrim, inner);
    return hero;
  }

  /* ==================== LATEST EVENT CAROUSEL ==================== */
  function buildFeaturedCarousel(featured) {
    const { album, photos } = featured;
    if (!album || !Array.isArray(photos) || photos.length === 0) return null;

    // Allow opening carousel highlights in the Lightbox too!
    state.photos = photos;

    let currentIndex = 0;

    const section = document.createElement('section');
    section.className = 'featured-hero';
    section.setAttribute('aria-label', `Destaques do último evento: ${album.title}`);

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

    const title = document.createElement('h2');
    title.className = 'featured-title';
    title.textContent = album.title;

    copy.append(eyebrow, title);

    if (album.description) {
      const desc = document.createElement('p');
      desc.className = 'featured-desc';
      desc.textContent = album.description;
      copy.append(desc);
    }

    const actions = document.createElement('div');
    actions.className = 'featured-actions';

    const openAlbumBtn = document.createElement('a');
    openAlbumBtn.className = 'btn-hero-primary';
    openAlbumBtn.href = album.path;
    openAlbumBtn.textContent = 'Ver álbum completo →';

    const viewPhotoBtn = document.createElement('button');
    viewPhotoBtn.type = 'button';
    viewPhotoBtn.className = 'btn-hero-ghost';
    viewPhotoBtn.textContent = 'Ampliar foto';
    viewPhotoBtn.addEventListener('click', () => openLightbox(currentIndex));

    actions.append(openAlbumBtn, viewPhotoBtn);
    copy.append(actions);

    // Thumbnail controls
    const controls = document.createElement('div');
    controls.className = 'carousel-controls';

    const countLabel = document.createElement('span');
    countLabel.className = 'carousel-slide-count';

    const thumbsWrap = document.createElement('div');
    thumbsWrap.className = 'carousel-thumbs';

    const thumbBtns = photos.map((photo, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `carousel-thumb-btn${idx === 0 ? ' is-active' : ''}`;
      btn.setAttribute('aria-label', `Ir para foto ${idx + 1}`);
      const img = document.createElement('img');
      img.src = photo.thumbUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener('error', () => fallbackThumb(img, photo.id, 400));
      btn.append(img);
      btn.addEventListener('click', () => goTo(idx));
      thumbsWrap.append(btn);
      return btn;
    });

    controls.append(countLabel, thumbsWrap);
    content.append(copy, controls);
    section.append(slidesWrap, scrim, content);

    function goTo(nextIdx) {
      const wrapped = (nextIdx + photos.length) % photos.length;
      slideEls[currentIndex].classList.remove('is-active');
      thumbBtns[currentIndex].classList.remove('is-active');
      currentIndex = wrapped;
      slideEls[currentIndex].classList.add('is-active');
      thumbBtns[currentIndex].classList.add('is-active');
      countLabel.textContent = `Destaque ${currentIndex + 1} de ${photos.length}`;
    }

    countLabel.textContent = `Destaque 1 de ${photos.length}`;

    if (photos.length > 1) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'carousel-arrow carousel-prev';
      prevBtn.setAttribute('aria-label', 'Foto anterior');
      prevBtn.innerHTML = '&#8249;';
      prevBtn.addEventListener('click', () => goTo(currentIndex - 1));

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'carousel-arrow carousel-next';
      nextBtn.setAttribute('aria-label', 'Próxima foto');
      nextBtn.innerHTML = '&#8250;';
      nextBtn.addEventListener('click', () => goTo(currentIndex + 1));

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

      // Touch swipe support on carousel
      let startX = 0;
      section.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length === 1) {
            startX = e.touches[0].clientX;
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
          if (Math.abs(dx) > 45) {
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

      // Parish welcome hero with church photos
      rootEl.append(buildParishHero(data));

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
      const kicker = document.createElement('span');
      kicker.className = 'section-kicker';
      kicker.textContent = 'Acervo Fotográfico';
      const h2 = document.createElement('h2');
      h2.textContent = 'Todos os Eventos';
      const sub = document.createElement('p');
      sub.textContent =
        data.albums.length === 1
          ? '1 álbum disponível para visualização e download'
          : `${data.albums.length} álbuns disponíveis para visualização e download`;
      heading.append(kicker, h2, sub);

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
          const slugHint = document.createElement('span');
          slugHint.textContent = album.path;
          const cta = document.createElement('span');
          cta.className = 'album-cta';
          cta.textContent = 'Explorar fotos →';
          meta.append(slugHint, cta);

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
    clearInterval(state.carouselTimer);
    state.photos = [];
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
      document.title = `${data.title} — ${data.siteName || 'Fotos Santa Cruz'}`;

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
    lbImg.style.opacity = '0.3';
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
