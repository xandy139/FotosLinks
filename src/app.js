import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import {
  listLinks,
  getActiveLinkBySlug,
  createLink,
  updateLink,
  deleteLink,
  getStorageMode,
  DuplicateSlugError,
  StorageConfigError,
} from './store.js';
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
} from './validation.js';

const MAX_BODY_BYTES = 64 * 1024;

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

function sendNotFoundPage(res, slug) {
  const safeSlug = String(slug || '').replace(/[<>&"']/g, '');
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Link não encontrado</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      padding: 24px;
    }
    .card {
      max-width: 440px;
      width: 100%;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 32px;
      text-align: center;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.06);
    }
    .code {
      display: inline-block;
      font-size: 13px;
      font-weight: 600;
      color: #dc2626;
      background: #fef2f2;
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 12px;
    }
    h1 { margin: 0 0 10px; font-size: 22px; }
    p { margin: 0; color: #475569; line-height: 1.5; font-size: 15px; }
    code {
      background: #f1f5f9;
      padding: 2px 6px;
      border-radius: 6px;
      color: #0f172a;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="code">404</div>
    <h1>Link não encontrado</h1>
    <p>O link personalizado <code>/${safeSlug}</code> não existe ou foi desativado.</p>
  </div>
</body>
</html>`;

  res.writeHead(404, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(html);
}

function readJsonBody(req) {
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
      if (totalBytes > MAX_BODY_BYTES) {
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

function handleStoreError(res, err, fallbackMessage) {
  if (err instanceof DuplicateSlugError) {
    return sendJson(res, 409, { error: err.message });
  }
  if (err instanceof StorageConfigError) {
    return sendJson(res, 503, { error: err.message });
  }
  console.error(fallbackMessage, err);
  return sendJson(res, 500, { error: fallbackMessage });
}

async function handleApi(req, res, pathname) {
  const method = req.method || 'GET';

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
    });
  }

  const user = requireAuth(req, res);
  if (!user) return;

  if (method === 'GET' && pathname === '/api/links') {
    try {
      const links = await listLinks();
      return sendJson(res, 200, { links });
    } catch (err) {
      return handleStoreError(res, err, 'Erro ao carregar os links.');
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

    try {
      const created = await createLink({
        slug: slugRes.value,
        title: titleRes.value,
        target_url: urlRes.value,
      });
      return sendJson(res, 201, { link: created });
    } catch (err) {
      return handleStoreError(res, err, 'Erro interno ao salvar o link.');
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
      return handleStoreError(res, err, 'Erro interno ao atualizar o link.');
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
      return handleStoreError(res, err, 'Erro interno ao excluir o link.');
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
      return sendJson(res, 200, { ok: true, storage: getStorageMode() });
    }

    if (pathname.startsWith('/api/')) {
      return await handleApi(req, res, pathname);
    }

    if (method === 'GET' && pathname === '/') {
      res.writeHead(302, { Location: '/admin' });
      res.end();
      return;
    }

    if (method === 'GET' && STATIC_FILES[pathname]) {
      return serveStatic(res, STATIC_FILES[pathname]);
    }

    if (method === 'GET' && pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      const rawSlug = pathname.replace(/^\/+|\/+$/g, '');
      if (rawSlug && !rawSlug.includes('/')) {
        let decodedSlug;
        try {
          decodedSlug = decodeURIComponent(rawSlug).toLowerCase();
        } catch {
          return sendNotFoundPage(res, rawSlug);
        }

        const link = await getActiveLinkBySlug(decodedSlug, {
          countClick: method === 'GET',
        });
        if (link) {
          res.writeHead(302, {
            Location: link.target_url,
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
            'X-Robots-Tag': 'noindex, nofollow',
          });
          res.end();
          return;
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
