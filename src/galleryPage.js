function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderGalleryHtml({
  title = 'Fotos Paróquia Santa Cruz Londrina',
  description = 'Pascom • Galeria Oficial de Eventos',
  ogImage = '',
  siteName = 'Fotos Paróquia Santa Cruz Londrina',
} = {}) {
  const safeTitle = escapeAttr(title);
  const safeDesc = escapeAttr(description);
  const safeSite = escapeAttr(siteName);
  const ogImageTag = ogImage
    ? `\n  <meta property="og:image" content="${escapeAttr(ogImage)}" />`
    : '';

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${safeSite}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />${ogImageTag}
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/assets/gallery.css" />
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand-link" id="brand-home">
        <span class="brand-mark" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>
            <circle cx="12" cy="13" r="3"/>
          </svg>
        </span>
        <span class="brand-text">
          <strong id="header-site-name">${safeSite}</strong>
          <small id="header-site-sub">${safeDesc}</small>
        </span>
      </a>

      <nav class="header-actions" id="header-actions">
        <a href="/" class="nav-pill" id="nav-albums">Álbuns</a>
      </nav>
    </div>
  </header>

  <main class="container page-main" id="gallery-root">
    <div class="loading-shell">
      <div class="spinner" aria-hidden="true"></div>
      <p>Carregando galeria...</p>
    </div>
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-brand">
        <strong id="footer-site-name">${safeSite}</strong>
        <span class="footer-dot" aria-hidden="true">•</span>
        <span id="footer-site-sub">${safeDesc}</span>
      </div>
      <a href="/admin" class="footer-admin-link">Área administrativa</a>
    </div>
  </footer>

  <!-- Lightbox de visualização em tela cheia -->
  <div id="lightbox" class="lightbox hidden" role="dialog" aria-modal="true" aria-label="Visualização da foto">
    <div class="lightbox-topbar">
      <div class="lightbox-meta">
        <span id="lb-counter" class="lb-counter"></span>
        <span id="lb-filename" class="lb-filename"></span>
      </div>
      <div class="lightbox-actions">
        <a id="lb-download" class="lb-btn lb-btn-primary" href="#" target="_blank" rel="noopener noreferrer" download>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
          <span>Baixar foto</span>
        </a>
        <a id="lb-open-drive" class="lb-btn" href="#" target="_blank" rel="noopener noreferrer">
          Abrir no Drive
        </a>
        <button id="lb-close" type="button" class="lb-icon-btn" aria-label="Fechar">&times;</button>
      </div>
    </div>

    <div class="lightbox-stage" id="lb-stage">
      <button id="lb-prev" type="button" class="lb-nav lb-prev" aria-label="Foto anterior">&#8249;</button>
      <div class="lb-img-wrap">
        <div id="lb-loading" class="spinner spinner-light hidden" aria-hidden="true"></div>
        <img id="lb-img" alt="" />
      </div>
      <button id="lb-next" type="button" class="lb-nav lb-next" aria-label="Próxima foto">&#8250;</button>
    </div>
  </div>

  <div id="toast" class="toast hidden" role="status" aria-live="polite"></div>

  <script src="/assets/gallery.js"></script>
</body>
</html>`;
}
