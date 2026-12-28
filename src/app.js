import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import {
  readStore,
  getSettings,
  updateSettings,
  updateFolderMeta,
  listLinks,
  getActiveLinkBySlug,
  incrementFolderClick,
  resetFolderClicks,
  resetLinkClicks,
  createLink,
  updateLink,
  deleteLink,
  getStorageMode,
  DuplicateSlugError,
  StorageConfigError,
} from './store.js';
import {
  hasDriveApiKey,
  isHiddenFolderName,
  buildHiddenFolderName,
  listSubfoldersWithCovers,
  listRawSubfolders,
  listAllFolderPhotos,
  listAllFolderVideos,
  listFolderContents,
  listFolderPreviewPhotos,
  buildPhotosFromIds,
  getFolderMetadata,
  getFolderCoverId,
  getFolderCoverInfo,
  getDriveUserInfo,
  findOrCreateHiddenFolder,
  moveDriveFiles,
  buildThumbUrl,
  buildDriveFolderUrl,
  clearDriveCache,
  DriveApiError,
} from './drive.js';
import {
  hasGeminiApiKey,
  analyzePhotosWithGemini,
  planVideoReelWithGemini,
  CurationApiError,
} from './curation.js';
import { formatDriveFolderDisplay } from './textFormat.js';
import { renderGalleryHtml } from './galleryPage.js';
import {
  verifyCredentials,
  createSessionToken,
  getAuthenticatedUser,
  isSecureRequest,
  buildSessionCookie,
  buildClearSessionCookie,
  getClientIp,
  checkLoginRateLimit,
  recordFailedLogin,
  clearFailedLogins,
} from './auth.js';
import {
  validateSlug,
  validateDriveUrl,
  validateTitle,
  validateLinkMode,
  validateEventDate,
  extractDriveFolderId,
} from './validation.js';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_CURATION_BODY_BYTES = 4 * 1024 * 1024;

const STATIC_FILES = {
  '/admin': { file: 'admin/index.html', type: 'text/html; charset=utf-8' },
  '/admin/': { file: 'admin/index.html', type: 'text/html; charset=utf-8' },
  '/assets/styles.css': {
    file: 'assets/styles.css',
    type: 'text/css; charset=utf-8',
  },
  '/assets/app.js': {
    file: 'assets/app.js',
    type: 'application/javascript; charset=utf-8',
  },
  '/assets/curator.js': {
    file: 'assets/curator.js',
    type: 'application/javascript; charset=utf-8',
  },
  '/assets/videoStudio.js': {
    file: 'assets/videoStudio.js',
    type: 'application/javascript; charset=utf-8',
  },
  '/assets/gallery.css': {
    file: 'assets/gallery.css',
    type: 'text/css; charset=utf-8',
  },
  '/assets/gallery.js': {
    file: 'assets/gallery.js',
    type: 'application/javascript; charset=utf-8',
  },
  '/assets/igreja-cruz.jpg': {
    file: 'assets/igreja-cruz.jpg',
    type: 'image/jpeg',
  },
  '/assets/igreja-nave.jpg': {
    file: 'assets/igreja-nave.jpg',
    type: 'image/jpeg',
  },
};

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    ...extraHeaders,
  });
  res.end(body);
}

function sendHtml(res, status, html, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(html);
}

function sendNotFoundPage(res, slug) {
  const safeSlug = String(slug || '').replace(/[<>&"']/g, '');
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Álbum não encontrado</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #fafaf9;
      color: #1c1917;
      padding: 24px;
    }
    .card {
      max-width: 440px;
      width: 100%;
      background: #ffffff;
      border: 1px solid #e7e5e4;
      border-radius: 16px;
      padding: 32px;
      text-align: center;
      box-shadow: 0 10px 30px rgba(28, 25, 23, 0.06);
    }
    .code {
      display: inline-block;
      font-size: 13px;
      font-weight: 600;
      color: #b91c1c;
      background: #fef2f2;
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 12px;
    }
    h1 { margin: 0 0 10px; font-size: 22px; }
    p { margin: 0 0 20px; color: #57534e; line-height: 1.5; font-size: 15px; }
    code {
      background: #f5f5f4;
      padding: 2px 6px;
      border-radius: 6px;
      color: #1c1917;
    }
    a.btn {
      display: inline-block;
      background: #1d4ed8;
      color: #fff;
      text-decoration: none;
      font-weight: 600;
      font-size: 14px;
      padding: 10px 18px;
      border-radius: 10px;
    }
    a.btn:hover { background: #1e40af; }
  </style>
</head>
<body>
  <div class="card">
    <div class="code">404</div>
    <h1>Álbum não encontrado</h1>
    <p>O link <code>/${safeSlug}</code> não existe ou foi desativado.</p>
    <a href="/" class="btn">← Ver todos os álbuns</a>
  </div>
</body>
</html>`;

  sendHtml(res, 404, html, { 'Cache-Control': 'no-store' });
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return Promise.resolve(req.body ? JSON.parse(req.body) : {});
    }
    if (Buffer.isBuffer(req.body)) {
      const text = req.body.toString('utf8');
      return Promise.resolve(text ? JSON.parse(text) : {});
    }
    if (typeof req.body === 'object' && req.body !== null) {
      return Promise.resolve(req.body);
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
}

function requireAuth(req, res) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Faça login para acessar o painel.' });
    return null;
  }
  return user;
}

function parseLinkId(pathname) {
  const match = pathname.match(/^\/api\/links\/(\d+)$/);
  if (!match) return null;
  const id = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function handleKnownError(res, err, fallbackMessage) {
  if (err instanceof DuplicateSlugError) {
    return sendJson(res, 409, { error: err.message });
  }
  if (err instanceof StorageConfigError) {
    return sendJson(res, 503, { error: err.message });
  }
  if (err instanceof DriveApiError) {
    return sendJson(res, err.statusCode || 502, {
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
    });
  }
  if (err instanceof CurationApiError) {
    return sendJson(res, err.statusCode || 502, { error: err.message });
  }
  console.error(fallbackMessage, err);
  return sendJson(res, 500, { error: fallbackMessage });
}

function getGoogleTokenHeader(req) {
  const raw = req.headers['x-google-token'];
  return typeof raw === 'string' ? raw.trim() : '';
}

async function resolveRootSubfolderBySlug(store, slug) {
  const rootFolderId = extractDriveFolderId(store.settings.rootFolderUrl);
  if (!rootFolderId || !hasDriveApiKey()) return null;

  try {
    const subfolders = await listSubfoldersWithCovers(rootFolderId);
    return (
      subfolders.find(
        (sf) =>
          sf.autoSlug.toLowerCase() === slug.toLowerCase() ||
          sf.folderId === slug
      ) || null
    );
  } catch {
    return null;
  }
}

async function buildHomePayload() {
  const store = await readStore();
  const rootFolderId = extractDriveFolderId(store.settings.rootFolderUrl);
  const apiKeyConfigured = hasDriveApiKey();

  const activeLinks = store.links.filter((l) => l.active);
  const linksByFolderId = new Map();
  for (const link of activeLinks) {
    const fid = extractDriveFolderId(link.target_url);
    if (fid && !linksByFolderId.has(fid)) {
      linksByFolderId.set(fid, link);
    }
  }

  const albums = [];
  const includedFolderIds = new Set();
  let driveError = '';

  if (rootFolderId && apiKeyConfigured) {
    try {
      const subfolders = await listSubfoldersWithCovers(rootFolderId);
      for (const sf of subfolders) {
        const customLink = linksByFolderId.get(sf.folderId);
        const metaOverride = store.folderMeta[sf.folderId] || {};
        if (customLink && !customLink.showInHome) {
          includedFolderIds.add(sf.folderId);
          continue;
        }
        includedFolderIds.add(sf.folderId);
        const pathUrl = customLink
          ? `/${customLink.slug}`
          : `/${sf.autoSlug}`;
        const clicks =
          (Number(customLink?.clicks) || 0) +
          (Number(store.folderClicks[sf.folderId]) || 0);

        const effectiveTitle =
          metaOverride.title || customLink?.title || sf.name;
        const effectiveDate =
          metaOverride.eventDate ||
          customLink?.eventDate ||
          sf.detectedDate ||
          sf.createdTime ||
          '';
        const effectiveDesc =
          metaOverride.description || sf.description || '';

        albums.push({
          id: sf.folderId,
          folderId: sf.folderId,
          title: effectiveTitle,
          description: effectiveDesc,
          slug: customLink ? customLink.slug : sf.autoSlug,
          path: pathUrl,
          mode: customLink?.mode || 'gallery',
          coverUrl: sf.coverUrl || '',
          driveUrl: customLink?.target_url || sf.driveUrl,
          date: effectiveDate,
          clicks,
          source: customLink ? 'custom+root' : 'root',
        });
      }
    } catch (err) {
      driveError = err.message || 'Não foi possível ler a pasta raiz do Drive.';
    }
  }

  // Include standalone public custom links not already in root folder
  const standaloneLinks = activeLinks.filter((l) => l.showInHome);
  for (const link of standaloneLinks) {
    const fid = extractDriveFolderId(link.target_url);
    if (fid && includedFolderIds.has(fid)) continue;

    const metaOverride = (fid && store.folderMeta[fid]) || {};
    let coverUrl = '';
    let photoDate = '';
    if (fid && apiKeyConfigured) {
      const coverInfo = await getFolderCoverInfo(fid);
      if (coverInfo.coverId) coverUrl = buildThumbUrl(coverInfo.coverId, 900);
      photoDate = coverInfo.photoDate || '';
    }

    albums.push({
      id: `link-${link.id}`,
      folderId: fid || '',
      title: metaOverride.title || link.title || link.slug,
      description: metaOverride.description || '',
      slug: link.slug,
      path: `/${link.slug}`,
      mode: link.mode,
      coverUrl,
      driveUrl: link.target_url,
      date:
        metaOverride.eventDate ||
        link.eventDate ||
        photoDate ||
        link.created_at,
      clicks: Number(link.clicks) || 0,
      source: 'custom',
    });
  }

  // Sort newest event first by date string (YYYY-MM-DD / ISO)
  albums.sort((a, b) => {
    const da = String(a.date || '').slice(0, 10);
    const db = String(b.date || '').slice(0, 10);
    return db.localeCompare(da);
  });

  // Build featured carousel (manual selection or smart automatic multi-moment highlights)
  let featured = null;
  const carouselCfg = store.settings.carousel || {
    mode: 'auto',
    albumFolderId: '',
    photoIds: [],
  };

  if (albums.length > 0 && apiKeyConfigured) {
    const targetAlbum =
      (carouselCfg.albumFolderId &&
        albums.find((a) => a.folderId === carouselCfg.albumFolderId)) ||
      albums[0];

    if (
      carouselCfg.mode === 'manual' &&
      Array.isArray(carouselCfg.photoIds) &&
      carouselCfg.photoIds.length > 0
    ) {
      featured = {
        mode: 'manual',
        album: targetAlbum,
        photos: buildPhotosFromIds(carouselCfg.photoIds),
      };
    } else if (targetAlbum?.folderId) {
      const previewPhotos = await listFolderPreviewPhotos(
        targetAlbum.folderId,
        8
      );
      if (previewPhotos.length > 0) {
        featured = {
          mode: 'auto',
          album: targetAlbum,
          photos: previewPhotos,
        };
      }
    }
  }

  return {
    siteName: store.settings.siteName,
    siteSubtitle: store.settings.siteSubtitle,
    hasApiKey: apiKeyConfigured,
    hasRootFolder: Boolean(rootFolderId),
    rootDriveUrl: store.settings.rootFolderUrl || '',
    driveError,
    featured,
    albums,
  };
}

async function handleGalleryApi(req, res, pathname, url) {
  const method = req.method || 'GET';
  if (method !== 'GET') {
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }

  if (pathname === '/api/gallery/home') {
    try {
      const payload = await buildHomePayload();
      return sendJson(res, 200, payload);
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao carregar os álbuns.');
    }
  }

  const slugMatch = pathname.match(/^\/api\/gallery\/slug\/([^/]+)$/);
  if (slugMatch) {
    let decodedSlug;
    try {
      decodedSlug = decodeURIComponent(slugMatch[1]).toLowerCase();
    } catch {
      return sendJson(res, 400, { error: 'Link inválido.' });
    }

    const pageToken = url.searchParams.get('pageToken') || '';
    const shouldCount =
      url.searchParams.get('count') === '1' && !pageToken;

    try {
      const store = await readStore();
      const customLink =
        store.links.find((l) => l.active && l.slug === decodedSlug) || null;

      if (customLink) {
        if (shouldCount) {
          await getActiveLinkBySlug(decodedSlug, { countClick: true });
        }
        const folderId = extractDriveFolderId(customLink.target_url);
        if (!folderId) {
          return sendJson(res, 400, {
            error: 'O link cadastrado não aponta para uma pasta do Google Drive.',
            driveUrl: customLink.target_url,
          });
        }

        const contents = await listFolderContents(folderId, { pageToken });
        const metaOverride = store.folderMeta[folderId] || {};
        let fallbackTitle = metaOverride.title || customLink.title;
        let detectedDate = customLink.eventDate || metaOverride.eventDate || '';
        if (!fallbackTitle || !detectedDate) {
          try {
            const meta = await getFolderMetadata(folderId);
            const formatted = formatDriveFolderDisplay(meta.name, meta.createdTime);
            if (!fallbackTitle) fallbackTitle = formatted.displayTitle || meta.name;
            if (!detectedDate) detectedDate = formatted.dateFromName;
          } catch {
            if (!fallbackTitle) fallbackTitle = customLink.slug;
          }
        }

        return sendJson(res, 200, {
          siteName: store.settings.siteName,
          siteSubtitle: store.settings.siteSubtitle,
          slug: customLink.slug,
          title: fallbackTitle,
          description: metaOverride.description || '',
          date: metaOverride.eventDate || customLink.eventDate || detectedDate || '',
          folderId,
          driveUrl: customLink.target_url,
          clicks:
            (Number(customLink.clicks) || 0) + (shouldCount ? 1 : 0),
          folders: contents.folders,
          photos: contents.photos,
          videos: contents.videos || [],
          nextPageToken: contents.nextPageToken,
        });
      }

      const rootSubfolder = await resolveRootSubfolderBySlug(
        store,
        decodedSlug
      );
      if (!rootSubfolder) {
        return sendJson(res, 404, { error: 'Álbum não encontrado.' });
      }

      let clicks = Number(store.folderClicks[rootSubfolder.folderId]) || 0;
      if (shouldCount) {
        clicks = await incrementFolderClick(rootSubfolder.folderId);
      }

      const contents = await listFolderContents(rootSubfolder.folderId, {
        pageToken,
      });
      const metaOverride = store.folderMeta[rootSubfolder.folderId] || {};

      return sendJson(res, 200, {
        siteName: store.settings.siteName,
        siteSubtitle: store.settings.siteSubtitle,
        slug: rootSubfolder.autoSlug,
        title: metaOverride.title || rootSubfolder.name,
        description: metaOverride.description || rootSubfolder.description,
        date: metaOverride.eventDate || rootSubfolder.detectedDate || '',
        folderId: rootSubfolder.folderId,
        driveUrl: rootSubfolder.driveUrl,
        clicks,
        folders: contents.folders,
        photos: contents.photos,
        videos: contents.videos || [],
        nextPageToken: contents.nextPageToken,
      });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao carregar as fotos do álbum.');
    }
  }

  const folderMatch = pathname.match(/^\/api\/gallery\/folder\/([a-zA-Z0-9_-]{10,})$/);
  if (folderMatch) {
    const folderId = folderMatch[1];
    const pageToken = url.searchParams.get('pageToken') || '';
    const shouldCount =
      url.searchParams.get('count') === '1' && !pageToken;

    try {
      const store = await readStore();
      let clicks = Number(store.folderClicks[folderId]) || 0;
      if (shouldCount) {
        clicks = await incrementFolderClick(folderId);
      }

      const [meta, contents] = await Promise.all([
        getFolderMetadata(folderId).catch(() => ({
          id: folderId,
          name: 'Álbum de Fotos',
          description: '',
          createdTime: '',
        })),
        listFolderContents(folderId, { pageToken }),
      ]);
      if (isHiddenFolderName(meta.name)) {
        return sendJson(res, 404, { error: 'Álbum não encontrado.' });
      }
      const metaOverride = store.folderMeta[folderId] || {};
      const formatted = formatDriveFolderDisplay(meta.name, meta.createdTime);

      return sendJson(res, 200, {
        siteName: store.settings.siteName,
        siteSubtitle: store.settings.siteSubtitle,
        folderId,
        title: metaOverride.title || formatted.displayTitle || meta.name,
        description: metaOverride.description || meta.description || '',
        date: metaOverride.eventDate || formatted.dateFromName || '',
        driveUrl: buildDriveFolderUrl(folderId),
        clicks,
        folders: contents.folders,
        photos: contents.photos,
        videos: contents.videos || [],
        nextPageToken: contents.nextPageToken,
      });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao carregar a pasta de fotos.');
    }
  }

  return sendJson(res, 404, { error: 'Rota da galeria não encontrada.' });
}

async function handleApi(req, res, pathname, url) {
  const method = req.method || 'GET';

  if (pathname.startsWith('/api/gallery/')) {
    return handleGalleryApi(req, res, pathname, url);
  }

  if (method === 'POST' && pathname === '/api/login') {
    const ip = getClientIp(req);
    const limit = checkLoginRateLimit(ip);
    if (!limit.allowed) {
      return sendJson(res, 429, {
        error: `Muitas tentativas de login. Tente novamente em ${Math.ceil(limit.retryAfterSec / 60)} min.`,
      });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Requisição inválida.' });
    }

    if (!verifyCredentials(body.username, body.password)) {
      recordFailedLogin(ip);
      return sendJson(res, 401, { error: 'Usuário ou senha inválidos.' });
    }

    clearFailedLogins(ip);
    const token = createSessionToken(config.adminUser);
    const cookie = buildSessionCookie(token, isSecureRequest(req));
    return sendJson(
      res,
      200,
      {
        authenticated: true,
        user: config.adminUser,
        baseUrl: config.baseUrl,
        storage: getStorageMode(),
        hasDriveApiKey: hasDriveApiKey(),
      },
      { 'Set-Cookie': cookie }
    );
  }

  if (method === 'POST' && pathname === '/api/logout') {
    const cookie = buildClearSessionCookie(isSecureRequest(req));
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
  }

  if (method === 'GET' && pathname === '/api/me') {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return sendJson(res, 401, { authenticated: false });
    }
    return sendJson(res, 200, {
      authenticated: true,
      user: user.username,
      baseUrl: config.baseUrl,
      storage: getStorageMode(),
      hasDriveApiKey: hasDriveApiKey(),
    });
  }

  const user = requireAuth(req, res);
  if (!user) return;

  if (method === 'GET' && pathname === '/api/settings') {
    try {
      const settings = await getSettings();
      return sendJson(res, 200, {
        settings,
        hasDriveApiKey: hasDriveApiKey(),
        storage: getStorageMode(),
      });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao carregar configurações.');
    }
  }

  if (method === 'PUT' && pathname === '/api/settings') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Corpo da requisição inválido.' });
    }

    const changes = {};

    if (body.siteName !== undefined) {
      const resName = validateTitle(body.siteName, 80);
      if (!resName.ok || !resName.value) {
        return sendJson(res, 400, {
          error: resName.error || 'Informe o nome da galeria.',
        });
      }
      changes.siteName = resName.value;
    }

    if (body.siteSubtitle !== undefined) {
      const resSub = validateTitle(body.siteSubtitle, 140);
      if (!resSub.ok) return sendJson(res, 400, { error: resSub.error });
      changes.siteSubtitle = resSub.value;
    }

    if (body.rootFolderUrl !== undefined) {
      const rawUrl = String(body.rootFolderUrl || '').trim();
      if (!rawUrl) {
        changes.rootFolderUrl = '';
      } else {
        const resUrl = validateDriveUrl(rawUrl);
        if (!resUrl.ok) return sendJson(res, 400, { error: resUrl.error });
        if (!extractDriveFolderId(resUrl.value)) {
          return sendJson(res, 400, {
            error:
              'Cole o link de uma PASTA do Google Drive (ex: https://drive.google.com/drive/folders/...).',
          });
        }
        changes.rootFolderUrl = resUrl.value;
      }
    }

    if (body.googleOAuthClientId !== undefined) {
      const rawClientId = String(body.googleOAuthClientId || '').trim();
      if (rawClientId && rawClientId.length > 200) {
        return sendJson(res, 400, { error: 'Client ID OAuth inválido.' });
      }
      changes.googleOAuthClientId = rawClientId;
    }

    if (body.carousel !== undefined && body.carousel && typeof body.carousel === 'object') {
      const mode = body.carousel.mode === 'manual' ? 'manual' : 'auto';
      const albumFolderId = String(body.carousel.albumFolderId || '').trim();
      const rawIds = Array.isArray(body.carousel.photoIds)
        ? body.carousel.photoIds
        : [];
      const photoIds = rawIds
        .map((id) => String(id || '').trim())
        .filter((id) => /^[a-zA-Z0-9_-]{10,}$/.test(id))
        .slice(0, 12);
      changes.carousel = { mode, albumFolderId, photoIds };
    }

    try {
      const settings = await updateSettings(changes);
      clearDriveCache();
      return sendJson(res, 200, { settings });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao salvar configurações.');
    }
  }

  if (method === 'GET' && pathname === '/api/curation/config') {
    try {
      const settings = await getSettings();
      const effectiveClientId =
        config.googleOAuthClientId || settings.googleOAuthClientId || '';
      return sendJson(res, 200, {
        hasGeminiApiKey: hasGeminiApiKey(),
        geminiModel: config.geminiModel,
        googleOAuthClientId: effectiveClientId,
        oauthClientIdFromEnv: Boolean(config.googleOAuthClientId),
      });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao carregar configuração da curadoria.');
    }
  }

  if (method === 'POST' && pathname === '/api/curation/oauth-verify') {
    const token = getGoogleTokenHeader(req);
    try {
      const info = await getDriveUserInfo(token);
      return sendJson(res, 200, info);
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao verificar conta Google.');
    }
  }

  const curationAlbumMatch = pathname.match(
    /^\/api\/curation\/album\/([a-zA-Z0-9_-]{10,})$/
  );
  if (curationAlbumMatch && method === 'GET') {
    const folderId = curationAlbumMatch[1];
    const accessToken = getGoogleTokenHeader(req);
    try {
      const [meta, rawSubs, photos] = await Promise.all([
        getFolderMetadata(folderId, { accessToken }),
        listRawSubfolders(folderId, { accessToken }),
        listAllFolderPhotos(folderId, { accessToken, maxPhotos: 1500 }),
      ]);

      const hiddenFolderName = buildHiddenFolderName(meta.name);
      const exactHidden = rawSubs.find(
        (s) => s.name.trim().toLowerCase() === hiddenFolderName.toLowerCase()
      );
      const hiddenSub = exactHidden || rawSubs.find((s) => s.isHidden) || null;
      const visibleSubfolders = rawSubs.filter((s) => !s.isHidden);

      let hiddenPhotos = [];
      if (hiddenSub) {
        hiddenPhotos = await listAllFolderPhotos(hiddenSub.id, {
          accessToken,
          maxPhotos: 1500,
        });
      }

      return sendJson(res, 200, {
        folder: {
          id: meta.id,
          name: meta.name,
        },
        hiddenFolderName: hiddenSub ? hiddenSub.name : hiddenFolderName,
        hiddenFolder: hiddenSub
          ? {
              id: hiddenSub.id,
              name: hiddenSub.name,
              count: hiddenPhotos.length,
            }
          : null,
        subfolders: visibleSubfolders.map((s) => ({
          id: s.id,
          name: s.name,
        })),
        photos,
        hiddenPhotos,
      });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao carregar álbum para curadoria.');
    }
  }

  const curationThumbMatch = pathname.match(
    /^\/api\/curation\/thumb\/([a-zA-Z0-9_-]{10,})$/
  );
  if (curationThumbMatch && method === 'GET') {
    const fileId = curationThumbMatch[1];
    const accessToken = getGoogleTokenHeader(req);
    const rawSz = Number.parseInt(url.searchParams.get('sz') || '320', 10);
    const sz = Number.isFinite(rawSz)
      ? Math.min(Math.max(rawSz, 120), 3200)
      : 320;

    const candidates = [
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w${sz}`,
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${sz}`,
    ];

    try {
      let imgRes = null;
      for (const candidateUrl of candidates) {
        const r = await fetch(candidateUrl, {
          redirect: 'follow',
          headers: { Accept: 'image/*' },
        });
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        if (r.ok && ct.startsWith('image/')) {
          imgRes = r;
          break;
        }
      }

      // Fallback autenticado via Drive API v3 (para arquivos privados ou quando thumbnail público falhar)
      if (!imgRes && accessToken) {
        try {
          const metaRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
              fileId
            )}?fields=thumbnailLink,mimeType&supportsAllDrives=true`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
          );
          if (metaRes.ok) {
            const metaJson = await metaRes.json();
            if (metaJson?.thumbnailLink) {
              const sizedLink = String(metaJson.thumbnailLink).replace(
                /=s\d+$/,
                `=s${sz}`
              );
              const tRes = await fetch(sizedLink, {
                redirect: 'follow',
                headers: { Accept: 'image/*' },
              });
              const tCt = (tRes.headers.get('content-type') || '').toLowerCase();
              if (tRes.ok && tCt.startsWith('image/')) {
                imgRes = tRes;
              }
            }
            if (!imgRes && String(metaJson?.mimeType || '').startsWith('image/')) {
              const rawRes = await fetch(
                `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
                  fileId
                )}?alt=media&supportsAllDrives=true`,
                { headers: { Authorization: `Bearer ${accessToken}` } }
              );
              const rCt = (rawRes.headers.get('content-type') || '').toLowerCase();
              if (rawRes.ok && rCt.startsWith('image/')) {
                imgRes = rawRes;
              }
            }
          }
        } catch {
          // ignore fallback error
        }
      }

      if (!imgRes) {
        return sendJson(res, 404, { error: 'Miniatura indisponível.' });
      }

      const buf = Buffer.from(await imgRes.arrayBuffer());
      res.writeHead(200, {
        'Content-Type': imgRes.headers.get('content-type') || 'image/jpeg',
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(buf);
      return;
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao carregar miniatura da foto.');
    }
  }

  if (method === 'POST' && pathname === '/api/curation/analyze-gemini') {
    let body;
    try {
      body = await readJsonBody(req, MAX_CURATION_BODY_BYTES);
    } catch (err) {
      if (err?.message === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, {
          error: 'Lote de fotos grande demais. Reduza o tamanho do lote.',
        });
      }
      return sendJson(res, 400, { error: 'Corpo da requisição inválido.' });
    }

    const albumName = String(body.albumName || '').slice(0, 120);
    const sensitivity = ['conservative', 'balanced', 'strict'].includes(
      body.sensitivity
    )
      ? body.sensitivity
      : 'conservative';
    const photos = Array.isArray(body.photos) ? body.photos : [];

    if (photos.length === 0) {
      return sendJson(res, 400, { error: 'Nenhuma foto enviada para análise.' });
    }

    try {
      const analysis = await analyzePhotosWithGemini({
        albumName,
        sensitivity,
        photos,
      });
      return sendJson(res, 200, analysis);
    } catch (err) {
      return handleKnownError(res, err, 'Erro na análise com Gemini IA.');
    }
  }

  if (method === 'POST' && pathname === '/api/curation/move') {
    const accessToken = getGoogleTokenHeader(req);
    if (!accessToken) {
      return sendJson(res, 401, {
        error:
          'Conecte sua conta do Google Drive no painel antes de mover fotos.',
        code: 'GOOGLE_AUTH_EXPIRED',
      });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Corpo da requisição inválido.' });
    }

    const albumFolderId = String(body.albumFolderId || '').trim();
    const albumName = String(body.albumName || '').trim().slice(0, 120);
    const direction = body.direction === 'restore' ? 'restore' : 'hide';
    const rawFileIds = Array.isArray(body.fileIds) ? body.fileIds : [];
    const fileIds = rawFileIds
      .map((id) => String(id || '').trim())
      .filter((id) => /^[a-zA-Z0-9_-]{10,}$/.test(id))
      .slice(0, 40);

    if (!/^[a-zA-Z0-9_-]{10,}$/.test(albumFolderId)) {
      return sendJson(res, 400, { error: 'ID da pasta do álbum inválido.' });
    }
    if (fileIds.length === 0) {
      return sendJson(res, 400, {
        error: 'Selecione pelo menos uma foto para mover.',
      });
    }

    try {
      if (direction === 'hide') {
        let hiddenFolderId = String(body.hiddenFolderId || '').trim();
        let hiddenFolder = null;

        if (/^[a-zA-Z0-9_-]{10,}$/.test(hiddenFolderId)) {
          hiddenFolder = {
            id: hiddenFolderId,
            name: buildHiddenFolderName(albumName),
            created: false,
          };
        } else {
          let resolvedName = albumName;
          if (!resolvedName) {
            const meta = await getFolderMetadata(albumFolderId, {
              accessToken,
            });
            resolvedName = meta.name;
          }
          hiddenFolder = await findOrCreateHiddenFolder(
            albumFolderId,
            resolvedName,
            accessToken
          );
          hiddenFolderId = hiddenFolder.id;
        }

        const result = await moveDriveFiles(fileIds, {
          fromFolderId: albumFolderId,
          toFolderId: hiddenFolderId,
          accessToken,
        });

        return sendJson(res, 200, {
          direction: 'hide',
          hiddenFolder,
          movedIds: result.movedIds,
          failed: result.failed,
        });
      }

      const hiddenFolderId = String(body.hiddenFolderId || '').trim();
      if (!/^[a-zA-Z0-9_-]{10,}$/.test(hiddenFolderId)) {
        return sendJson(res, 400, {
          error: 'Pasta de ocultas não informada para restauração.',
        });
      }

      const result = await moveDriveFiles(fileIds, {
        fromFolderId: hiddenFolderId,
        toFolderId: albumFolderId,
        accessToken,
      });

      return sendJson(res, 200, {
        direction: 'restore',
        movedIds: result.movedIds,
        failed: result.failed,
      });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao mover fotos no Google Drive.');
    }
  }

  const videoAlbumMatch = pathname.match(
    /^\/api\/video\/album\/([a-zA-Z0-9_-]{10,})$/
  );
  if (videoAlbumMatch && method === 'GET') {
    const folderId = videoAlbumMatch[1];
    const accessToken = getGoogleTokenHeader(req);
    try {
      const [meta, rawSubs, videos, photos] = await Promise.all([
        getFolderMetadata(folderId, { accessToken }),
        listRawSubfolders(folderId, { accessToken }),
        listAllFolderVideos(folderId, { accessToken, maxVideos: 200 }),
        listAllFolderPhotos(folderId, { accessToken, maxPhotos: 1500 }),
      ]);

      const visibleSubfolders = rawSubs.filter((s) => !s.isHidden);
      return sendJson(res, 200, {
        folder: {
          id: meta.id,
          name: meta.name,
        },
        subfolders: visibleSubfolders.map((s) => ({
          id: s.id,
          name: s.name,
        })),
        videos,
        photos: photos.map((p) => ({
          ...p,
          type: 'photo',
        })),
      });
    } catch (err) {
      return handleKnownError(
        res,
        err,
        'Erro ao carregar takes e fotos para o estúdio de vídeo.'
      );
    }
  }

  if (method === 'POST' && pathname === '/api/video/ai-storyboard') {
    let body;
    try {
      body = await readJsonBody(req, MAX_CURATION_BODY_BYTES);
    } catch (err) {
      if (err?.message === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, {
          error: 'Pacote de miniaturas grande demais. Tente novamente.',
        });
      }
      return sendJson(res, 400, { error: 'Corpo da requisição inválido.' });
    }

    const albumName = String(body.albumName || '').slice(0, 120);
    const targetDurationSec =
      body.targetDurationSec === 'auto' || !body.targetDurationSec
        ? 'auto'
        : Number(body.targetDurationSec) || 'auto';
    const aspectRatio = ['9:16', '4:5', '16:9'].includes(body.aspectRatio)
      ? body.aspectRatio
      : '9:16';
    const mediaMode = ['mixed', 'videos', 'photos'].includes(body.mediaMode)
      ? body.mediaMode
      : 'mixed';
    const mediaItems = Array.isArray(body.mediaItems) ? body.mediaItems : [];

    if (mediaItems.length === 0) {
      return sendJson(res, 400, {
        error: 'Nenhum take ou foto enviado para o roteiro IA.',
      });
    }

    try {
      const plan = await planVideoReelWithGemini({
        albumName,
        targetDurationSec,
        aspectRatio,
        mediaMode,
        mediaItems,
      });
      return sendJson(res, 200, plan);
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao gerar roteiro com Gemini IA.');
    }
  }

  const adminPhotosMatch = pathname.match(
    /^\/api\/drive\/folder-photos\/([a-zA-Z0-9_-]{10,})$/
  );
  if (adminPhotosMatch && method === 'GET') {
    const folderId = adminPhotosMatch[1];
    const pageToken = url.searchParams.get('pageToken') || '';
    try {
      const contents = await listFolderContents(folderId, {
        pageToken,
        pageSize: 48,
      });
      // Se a pasta só tiver subpastas e for a primeira página, lista as fotos da primeira subpasta também
      if (
        !pageToken &&
        contents.photos.length === 0 &&
        contents.folders.length > 0
      ) {
        const subContents = await listFolderContents(
          contents.folders[0].folderId,
          { pageSize: 48 }
        );
        return sendJson(res, 200, {
          photos: subContents.photos,
          nextPageToken: subContents.nextPageToken,
          sourceFolderId: contents.folders[0].folderId,
          subfolders: contents.folders,
        });
      }
      return sendJson(res, 200, {
        photos: contents.photos,
        nextPageToken: contents.nextPageToken,
        sourceFolderId: folderId,
        subfolders: contents.folders,
      });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao listar fotos da pasta.');
    }
  }

  if (method === 'GET' && pathname === '/api/drive/subfolders') {
    try {
      const store = await readStore();
      const rootFolderId = extractDriveFolderId(store.settings.rootFolderUrl);
      if (!rootFolderId) {
        return sendJson(res, 200, {
          hasRootFolder: false,
          hasDriveApiKey: hasDriveApiKey(),
          subfolders: [],
        });
      }
      if (!hasDriveApiKey()) {
        return sendJson(res, 200, {
          hasRootFolder: true,
          hasDriveApiKey: false,
          subfolders: [],
        });
      }

      if (url.searchParams.get('refresh') === '1') {
        clearDriveCache();
      }

      const subfolders = await listSubfoldersWithCovers(rootFolderId);
      const linksByFolderId = new Map();
      for (const link of store.links) {
        const fid = extractDriveFolderId(link.target_url);
        if (fid) linksByFolderId.set(fid, link);
      }

      const enriched = subfolders.map((sf) => {
        const customLink = linksByFolderId.get(sf.folderId) || null;
        const metaOverride = store.folderMeta[sf.folderId] || {};
        return {
          ...sf,
          effectiveTitle: metaOverride.title || customLink?.title || sf.name,
          effectiveDate:
            metaOverride.eventDate ||
            customLink?.eventDate ||
            sf.detectedDate ||
            '',
          customTitle: metaOverride.title || '',
          customEventDate: metaOverride.eventDate || '',
          customDescription: metaOverride.description || '',
          clicks:
            (Number(store.folderClicks[sf.folderId]) || 0) +
            (Number(customLink?.clicks) || 0),
          customSlug: customLink?.slug || '',
        };
      });

      return sendJson(res, 200, {
        hasRootFolder: true,
        hasDriveApiKey: true,
        subfolders: enriched,
      });
    } catch (err) {
      return handleKnownError(
        res,
        err,
        'Erro ao listar subpastas da pasta raiz do Google Drive.'
      );
    }
  }

  const folderResetClicksMatch = pathname.match(
    /^\/api\/drive\/folder-clicks-reset\/([a-zA-Z0-9_-]{10,})$/
  );
  if (folderResetClicksMatch && method === 'POST') {
    const folderId = folderResetClicksMatch[1];
    try {
      await resetFolderClicks(folderId, extractDriveFolderId);
      return sendJson(res, 200, { ok: true, clicks: 0 });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao zerar cliques do evento.');
    }
  }

  const linkResetClicksMatch = pathname.match(
    /^\/api\/links\/(\d+)\/reset-clicks$/
  );
  if (linkResetClicksMatch && method === 'POST') {
    const id = Number.parseInt(linkResetClicksMatch[1], 10);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return sendJson(res, 400, { error: 'ID inválido.' });
    }
    try {
      const updated = await resetLinkClicks(id);
      if (!updated) {
        return sendJson(res, 404, { error: 'Link não encontrado.' });
      }
      return sendJson(res, 200, { ok: true, link: updated });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao zerar cliques do link.');
    }
  }

  const folderMetaMatch = pathname.match(
    /^\/api\/drive\/folder-meta\/([a-zA-Z0-9_-]{10,})$/
  );
  if (folderMetaMatch && method === 'PUT') {
    const folderId = folderMetaMatch[1];
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Corpo da requisição inválido.' });
    }

    const titleRes = validateTitle(body.title, 120);
    if (!titleRes.ok) return sendJson(res, 400, { error: titleRes.error });

    const dateRes = validateEventDate(body.eventDate);
    if (!dateRes.ok) return sendJson(res, 400, { error: dateRes.error });

    const descRes = validateTitle(body.description, 240);
    if (!descRes.ok) return sendJson(res, 400, { error: descRes.error });

    try {
      const saved = await updateFolderMeta(folderId, {
        title: titleRes.value,
        eventDate: dateRes.value,
        description: descRes.value,
      });
      return sendJson(res, 200, { meta: saved });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao salvar dados do evento.');
    }
  }

  if (method === 'GET' && pathname === '/api/links') {
    try {
      const links = await listLinks();
      return sendJson(res, 200, { links });
    } catch (err) {
      return handleKnownError(res, err, 'Erro ao carregar os links.');
    }
  }

  if (method === 'POST' && pathname === '/api/links') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Corpo da requisição inválido.' });
    }

    const slugRes = validateSlug(body.slug);
    if (!slugRes.ok) return sendJson(res, 400, { error: slugRes.error });

    const urlRes = validateDriveUrl(body.target_url);
    if (!urlRes.ok) return sendJson(res, 400, { error: urlRes.error });

    const titleRes = validateTitle(body.title);
    if (!titleRes.ok) return sendJson(res, 400, { error: titleRes.error });

    const dateRes = validateEventDate(body.eventDate);
    if (!dateRes.ok) return sendJson(res, 400, { error: dateRes.error });

    const modeRes = validateLinkMode(body.mode);
    if (!modeRes.ok) return sendJson(res, 400, { error: modeRes.error });

    try {
      const created = await createLink({
        slug: slugRes.value,
        title: titleRes.value,
        eventDate: dateRes.value,
        target_url: urlRes.value,
        mode: modeRes.value,
        showInHome: body.showInHome !== false,
      });
      return sendJson(res, 201, { link: created });
    } catch (err) {
      return handleKnownError(res, err, 'Erro interno ao salvar o link.');
    }
  }

  const linkId = parseLinkId(pathname);
  if (linkId !== null && method === 'PUT') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Corpo da requisição inválido.' });
    }

    const changes = {};

    if (body.slug !== undefined) {
      const slugRes = validateSlug(body.slug);
      if (!slugRes.ok) return sendJson(res, 400, { error: slugRes.error });
      changes.slug = slugRes.value;
    }

    if (body.target_url !== undefined) {
      const urlRes = validateDriveUrl(body.target_url);
      if (!urlRes.ok) return sendJson(res, 400, { error: urlRes.error });
      changes.target_url = urlRes.value;
    }

    if (body.title !== undefined) {
      const titleRes = validateTitle(body.title);
      if (!titleRes.ok) return sendJson(res, 400, { error: titleRes.error });
      changes.title = titleRes.value;
    }

    if (body.eventDate !== undefined) {
      const dateRes = validateEventDate(body.eventDate);
      if (!dateRes.ok) return sendJson(res, 400, { error: dateRes.error });
      changes.eventDate = dateRes.value;
    }

    if (body.mode !== undefined) {
      const modeRes = validateLinkMode(body.mode);
      if (!modeRes.ok) return sendJson(res, 400, { error: modeRes.error });
      changes.mode = modeRes.value;
    }

    if (typeof body.showInHome === 'boolean') {
      changes.showInHome = body.showInHome;
    }

    if (typeof body.active === 'boolean') {
      changes.active = body.active;
    }

    try {
      const updated = await updateLink(linkId, changes);
      if (!updated) {
        return sendJson(res, 404, { error: 'Link não encontrado.' });
      }
      return sendJson(res, 200, { link: updated });
    } catch (err) {
      return handleKnownError(res, err, 'Erro interno ao atualizar o link.');
    }
  }

  if (linkId !== null && method === 'DELETE') {
    try {
      const deleted = await deleteLink(linkId);
      if (!deleted) {
        return sendJson(res, 404, { error: 'Link não encontrado.' });
      }
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return handleKnownError(res, err, 'Erro interno ao excluir o link.');
    }
  }

  return sendJson(res, 404, { error: 'Rota não encontrada.' });
}

function serveStatic(res, entry) {
  const filePath = path.join(config.publicDir, entry.file);
  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': entry.type,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    res.end(content);
  } catch (err) {
    console.error('Erro ao ler arquivo estático:', filePath, err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Erro interno ao carregar a página.');
  }
}

export async function handleRequest(req, res) {
  try {
    const url = new URL(
      req.url || '/',
      `http://${req.headers.host || 'localhost'}`
    );
    const pathname = url.pathname;
    const method = req.method || 'GET';

    if (pathname === '/health') {
      return sendJson(res, 200, {
        ok: true,
        storage: getStorageMode(),
        hasDriveApiKey: hasDriveApiKey(),
      });
    }

    if (pathname.startsWith('/api/')) {
      return await handleApi(req, res, pathname, url);
    }

    if (method === 'GET' && STATIC_FILES[pathname]) {
      return serveStatic(res, STATIC_FILES[pathname]);
    }

    if (method === 'GET' && pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    // Página inicial pública: Galeria de Álbuns
    if ((method === 'GET' || method === 'HEAD') && pathname === '/') {
      let siteName = 'Fotos Paróquia Santa Cruz Londrina';
      let siteSubtitle = 'Pascom • Galeria Oficial de Eventos';
      try {
        const settings = await getSettings();
        siteName = settings.siteName;
        siteSubtitle = settings.siteSubtitle;
      } catch {
        // fallback defaults
      }
      const proto = isSecureRequest(req) ? 'https' : 'http';
      const host = req.headers.host || 'localhost';
      const origin = config.baseUrl || `${proto}://${host}`;
      const html = renderGalleryHtml({
        title: siteName,
        description: siteSubtitle,
        ogImage: `${origin}/assets/igreja-cruz.jpg`,
        siteName,
      });
      return sendHtml(res, 200, method === 'HEAD' ? '' : html);
    }

    // Visualização direta de subpasta por ID: /album/:folderId
    const albumMatch = pathname.match(/^\/album\/([a-zA-Z0-9_-]{10,})\/?$/);
    if ((method === 'GET' || method === 'HEAD') && albumMatch) {
      const folderId = albumMatch[1];
      let siteName = 'Fotos Paróquia Santa Cruz Londrina';
      let pageTitle = 'Álbum de Fotos';
      let ogImage = '';

      try {
        const settings = await getSettings();
        siteName = settings.siteName;
      } catch {
        // ignore
      }

      if (hasDriveApiKey()) {
        try {
          const [meta, coverId] = await Promise.all([
            getFolderMetadata(folderId),
            getFolderCoverId(folderId),
          ]);
          if (isHiddenFolderName(meta?.name)) {
            return sendNotFoundPage(res, `album/${folderId}`);
          }
          if (meta?.name) pageTitle = `${meta.name} — ${siteName}`;
          if (coverId) ogImage = buildThumbUrl(coverId, 1200);
        } catch {
          // ignore
        }
      }

      const html = renderGalleryHtml({
        title: pageTitle,
        description: `Veja e baixe as fotos de ${pageTitle}`,
        ogImage,
        siteName,
      });
      return sendHtml(res, 200, method === 'HEAD' ? '' : html);
    }

    // Link personalizado ou subpasta por nome: /:slug
    if (method === 'GET' || method === 'HEAD') {
      const rawSlug = pathname.replace(/^\/+|\/+$/g, '');
      if (rawSlug && !rawSlug.includes('/')) {
        let decodedSlug;
        try {
          decodedSlug = decodeURIComponent(rawSlug).toLowerCase();
        } catch {
          return sendNotFoundPage(res, rawSlug);
        }

        const store = await readStore();
        const customLink =
          store.links.find((l) => l.active && l.slug === decodedSlug) || null;

        if (customLink) {
          // Modo redirecionamento direto (ou quando não há API Key configurada)
          if (customLink.mode === 'redirect' || !hasDriveApiKey()) {
            if (method === 'GET') {
              await getActiveLinkBySlug(decodedSlug, { countClick: true });
            }
            res.writeHead(302, {
              Location: customLink.target_url,
              'Cache-Control': 'no-store',
              'Referrer-Policy': 'no-referrer',
              'X-Robots-Tag': 'noindex, nofollow',
            });
            res.end();
            return;
          }

          // Modo galeria no site (com Open Graph para WhatsApp!)
          const siteName = store.settings.siteName;
          const folderId = extractDriveFolderId(customLink.target_url);
          let albumTitle = customLink.title || customLink.slug;
          let ogImage = '';
          if (folderId) {
            try {
              const coverId = await getFolderCoverId(folderId);
              if (coverId) ogImage = buildThumbUrl(coverId, 1200);
            } catch {
              // ignore
            }
          }

          const html = renderGalleryHtml({
            title: `${albumTitle} — ${siteName}`,
            description: `Veja e baixe as fotos de ${albumTitle}`,
            ogImage,
            siteName,
          });
          return sendHtml(res, 200, method === 'HEAD' ? '' : html);
        }

        // Fallback: verifica se o slug bate com uma subpasta da Pasta Raiz da Pascom
        const rootSubfolder = await resolveRootSubfolderBySlug(
          store,
          decodedSlug
        );
        if (rootSubfolder) {
          const siteName = store.settings.siteName;
          const html = renderGalleryHtml({
            title: `${rootSubfolder.name} — ${siteName}`,
            description:
              rootSubfolder.description ||
              `Veja e baixe as fotos de ${rootSubfolder.name}`,
            ogImage: rootSubfolder.coverId
              ? buildThumbUrl(rootSubfolder.coverId, 1200)
              : '',
            siteName,
          });
          return sendHtml(res, 200, method === 'HEAD' ? '' : html);
        }

        return sendNotFoundPage(res, decodedSlug);
      }
    }

    sendNotFoundPage(res, pathname.replace(/^\/+/, ''));
  } catch (err) {
    if (err instanceof StorageConfigError) {
      return sendJson(res, 503, { error: err.message });
    }
    console.error('Erro inesperado na requisição:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Erro interno do servidor.' });
    }
  }
}
