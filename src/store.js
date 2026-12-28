import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

export class DuplicateSlugError extends Error {
  constructor(slug) {
    super(`O nome "${slug}" já está em uso. Escolha outro.`);
    this.name = 'DuplicateSlugError';
  }
}

export class StorageConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StorageConfigError';
  }
}

const DEFAULT_CAROUSEL = () => ({
  mode: 'auto', // 'auto' | 'manual'
  albumFolderId: '',
  photoIds: [],
});

const DEFAULT_SETTINGS = () => ({
  siteName: 'Fotos Paróquia Santa Cruz Londrina',
  siteSubtitle: 'Pascom • Galeria Oficial de Eventos',
  rootFolderUrl: config.defaultRootFolderUrl || '',
  googleOAuthClientId: '',
  carousel: DEFAULT_CAROUSEL(),
});

const EMPTY_STORE = () => ({
  nextId: 1,
  settings: DEFAULT_SETTINGS(),
  links: [],
  folderClicks: {},
  folderMeta: {},
});

let blobSdkPromise = null;
let detectedBlobAccess = config.blobAccess;

async function getBlobSdk() {
  if (!blobSdkPromise) {
    blobSdkPromise = import('@vercel/blob');
  }
  return blobSdkPromise;
}

export function getStorageMode() {
  if (config.blobToken || config.blobStoreId) return 'vercel-blob';
  if (config.isVercel) return 'unconfigured-vercel';
  return 'local-json';
}

function normalizeStore(raw) {
  if (!raw || typeof raw !== 'object') {
    return EMPTY_STORE();
  }

  const defaults = DEFAULT_SETTINGS();
  const rawSettings =
    raw.settings && typeof raw.settings === 'object' ? raw.settings : {};

  const rawSiteName = String(rawSettings.siteName || '').trim();
  const migratedSiteName =
    !rawSiteName || rawSiteName === 'Fotos Santa Cruz'
      ? defaults.siteName
      : rawSiteName;

  const rawCarousel =
    rawSettings.carousel && typeof rawSettings.carousel === 'object'
      ? rawSettings.carousel
      : {};
  const carousel = {
    mode: rawCarousel.mode === 'manual' ? 'manual' : 'auto',
    albumFolderId: String(rawCarousel.albumFolderId || '').trim(),
    photoIds: Array.isArray(rawCarousel.photoIds)
      ? rawCarousel.photoIds
          .map((id) => String(id || '').trim())
          .filter(Boolean)
          .slice(0, 12)
      : [],
  };

  const settings = {
    siteName: migratedSiteName,
    siteSubtitle:
      rawSettings.siteSubtitle !== undefined
        ? String(rawSettings.siteSubtitle).trim()
        : defaults.siteSubtitle,
    rootFolderUrl: String(
      rawSettings.rootFolderUrl || defaults.rootFolderUrl || ''
    ).trim(),
    googleOAuthClientId: String(
      rawSettings.googleOAuthClientId || ''
    ).trim(),
    carousel,
  };

  const links = Array.isArray(raw.links)
    ? raw.links.map((item) => ({
        id: Number(item.id),
        slug: String(item.slug || '').toLowerCase(),
        title: String(item.title || ''),
        eventDate: String(item.eventDate || ''),
        target_url: String(item.target_url || ''),
        mode: item.mode === 'redirect' ? 'redirect' : 'gallery',
        showInHome: item.showInHome !== false,
        active: item.active !== false,
        clicks: Number(item.clicks) || 0,
        created_at: String(item.created_at || new Date().toISOString()),
        updated_at: String(item.updated_at || new Date().toISOString()),
      }))
    : [];

  const folderClicks = {};
  if (raw.folderClicks && typeof raw.folderClicks === 'object') {
    for (const [k, v] of Object.entries(raw.folderClicks)) {
      const n = Number(v);
      if (k && Number.isFinite(n) && n >= 0) {
        folderClicks[k] = n;
      }
    }
  }

  const folderMeta = {};
  if (raw.folderMeta && typeof raw.folderMeta === 'object') {
    for (const [k, v] of Object.entries(raw.folderMeta)) {
      if (k && v && typeof v === 'object') {
        folderMeta[k] = {
          title: String(v.title || '').trim(),
          eventDate: String(v.eventDate || '').trim(),
          description: String(v.description || '').trim(),
        };
      }
    }
  }

  const maxId = links.reduce((max, item) => Math.max(max, item.id || 0), 0);
  const nextId = Math.max(Number(raw.nextId) || 1, maxId + 1);
  return { nextId, settings, links, folderClicks, folderMeta };
}

function isAccessMismatchError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('access') &&
    (msg.includes('public') || msg.includes('private'))
  );
}

function isNotFoundError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.name === 'BlobNotFoundError' ||
    err?.statusCode === 404 ||
    msg.includes('not found') ||
    msg.includes('does not exist')
  );
}

async function readBlobStore(access) {
  const { get } = await getBlobSdk();
  const options = {
    access,
    useCache: false,
    ...(config.blobToken ? { token: config.blobToken } : {}),
  };
  const result = await get(config.blobPath, options);

  if (!result || result.statusCode === 404 || !result.stream) {
    return EMPTY_STORE();
  }

  const text = await new Response(result.stream).text();
  if (!text.trim()) return EMPTY_STORE();
  return normalizeStore(JSON.parse(text));
}

async function writeBlobStore(data, access) {
  const { put } = await getBlobSdk();
  const options = {
    access,
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 0,
    ...(config.blobToken ? { token: config.blobToken } : {}),
  };
  await put(config.blobPath, JSON.stringify(data, null, 2), options);
}

export async function readStore() {
  const mode = getStorageMode();

  if (mode === 'unconfigured-vercel') {
    throw new StorageConfigError(
      'Conecte um Vercel Blob Store no painel do projeto na Vercel (Storage -> Create -> Blob) para salvar o links.json.'
    );
  }

  if (mode === 'vercel-blob') {
    try {
      return await readBlobStore(detectedBlobAccess);
    } catch (err) {
      if (isNotFoundError(err)) return EMPTY_STORE();
      if (isAccessMismatchError(err)) {
        const alt = detectedBlobAccess === 'private' ? 'public' : 'private';
        try {
          const data = await readBlobStore(alt);
          detectedBlobAccess = alt;
          return data;
        } catch (altErr) {
          if (isNotFoundError(altErr)) {
            detectedBlobAccess = alt;
            return EMPTY_STORE();
          }
          throw altErr;
        }
      }
      throw err;
    }
  }

  try {
    const content = await fs.readFile(config.jsonPath, 'utf8');
    if (!content.trim()) return EMPTY_STORE();
    return normalizeStore(JSON.parse(content));
  } catch (err) {
    if (err?.code === 'ENOENT') return EMPTY_STORE();
    throw err;
  }
}

async function writeStore(data) {
  const mode = getStorageMode();

  if (mode === 'unconfigured-vercel') {
    throw new StorageConfigError(
      'Conecte um Vercel Blob Store no painel do projeto na Vercel (Storage -> Create -> Blob) para salvar o links.json.'
    );
  }

  if (mode === 'vercel-blob') {
    try {
      await writeBlobStore(data, detectedBlobAccess);
      return;
    } catch (err) {
      if (isAccessMismatchError(err)) {
        const alt = detectedBlobAccess === 'private' ? 'public' : 'private';
        await writeBlobStore(data, alt);
        detectedBlobAccess = alt;
        return;
      }
      throw err;
    }
  }

  await fs.mkdir(path.dirname(config.jsonPath), { recursive: true });
  const tempPath = `${config.jsonPath}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tempPath, config.jsonPath);
}

export async function getSettings() {
  const store = await readStore();
  return store.settings;
}

export async function updateSettings(changes) {
  const store = await readStore();
  const nextCarousel = changes.carousel
    ? {
        mode: changes.carousel.mode === 'manual' ? 'manual' : 'auto',
        albumFolderId: String(changes.carousel.albumFolderId || '').trim(),
        photoIds: Array.isArray(changes.carousel.photoIds)
          ? changes.carousel.photoIds
              .map((id) => String(id || '').trim())
              .filter(Boolean)
              .slice(0, 12)
          : [],
      }
    : store.settings.carousel;

  store.settings = {
    siteName: changes.siteName ?? store.settings.siteName,
    siteSubtitle: changes.siteSubtitle ?? store.settings.siteSubtitle,
    rootFolderUrl: changes.rootFolderUrl ?? store.settings.rootFolderUrl,
    googleOAuthClientId:
      changes.googleOAuthClientId ?? store.settings.googleOAuthClientId ?? '',
    carousel: nextCarousel,
  };
  await writeStore(store);
  return store.settings;
}

export async function listLinks() {
  const store = await readStore();
  return [...store.links].sort((a, b) => b.id - a.id);
}

export async function getActiveLinkBySlug(slug, { countClick = false } = {}) {
  const store = await readStore();
  const normalized = String(slug || '').toLowerCase();
  const link =
    store.links.find((item) => item.active && item.slug === normalized) || null;

  if (link && countClick) {
    link.clicks = (Number(link.clicks) || 0) + 1;
    try {
      await writeStore(store);
    } catch (err) {
      console.error('Erro ao registrar clique no JSON:', err);
    }
  }

  return link;
}

export async function incrementFolderClick(folderId) {
  if (!folderId) return 0;
  const store = await readStore();
  const next = (Number(store.folderClicks[folderId]) || 0) + 1;
  store.folderClicks[folderId] = next;
  try {
    await writeStore(store);
  } catch (err) {
    console.error('Erro ao registrar clique da pasta:', err);
  }
  return next;
}

export async function resetFolderClicks(folderId, extractFolderIdFn) {
  if (!folderId) return;
  const store = await readStore();
  store.folderClicks[folderId] = 0;
  if (typeof extractFolderIdFn === 'function') {
    for (const link of store.links) {
      if (extractFolderIdFn(link.target_url) === folderId) {
        link.clicks = 0;
      }
    }
  }
  await writeStore(store);
}

export async function resetLinkClicks(id) {
  const store = await readStore();
  const link = store.links.find((item) => item.id === id);
  if (!link) return null;
  link.clicks = 0;
  await writeStore(store);
  return link;
}

export async function updateFolderMeta(folderId, { title, eventDate, description }) {
  const store = await readStore();
  const next = {
    title: String(title || '').trim(),
    eventDate: String(eventDate || '').trim(),
    description: String(description || '').trim(),
  };

  if (!next.title && !next.eventDate && !next.description) {
    delete store.folderMeta[folderId];
  } else {
    store.folderMeta[folderId] = next;
  }

  await writeStore(store);
  return next;
}

export async function createLink({
  slug,
  title,
  eventDate = '',
  target_url,
  mode = 'gallery',
  showInHome = true,
}) {
  const store = await readStore();
  const normalized = slug.toLowerCase();

  if (store.links.some((item) => item.slug === normalized)) {
    throw new DuplicateSlugError(normalized);
  }

  const now = new Date().toISOString();
  const created = {
    id: store.nextId,
    slug: normalized,
    title,
    eventDate,
    target_url,
    mode: mode === 'redirect' ? 'redirect' : 'gallery',
    showInHome: showInHome !== false,
    active: true,
    clicks: 0,
    created_at: now,
    updated_at: now,
  };

  store.nextId += 1;
  store.links.push(created);
  await writeStore(store);
  return created;
}

export async function updateLink(id, changes) {
  const store = await readStore();
  const idx = store.links.findIndex((item) => item.id === id);
  if (idx === -1) return null;

  const current = store.links[idx];
  const nextSlug = (changes.slug ?? current.slug).toLowerCase();

  if (store.links.some((item) => item.id !== id && item.slug === nextSlug)) {
    throw new DuplicateSlugError(nextSlug);
  }

  const updated = {
    ...current,
    slug: nextSlug,
    title: changes.title ?? current.title,
    eventDate: changes.eventDate ?? current.eventDate,
    target_url: changes.target_url ?? current.target_url,
    mode:
      changes.mode === 'redirect' || changes.mode === 'gallery'
        ? changes.mode
        : current.mode,
    showInHome:
      typeof changes.showInHome === 'boolean'
        ? changes.showInHome
        : current.showInHome,
    active:
      typeof changes.active === 'boolean' ? changes.active : current.active,
    updated_at: new Date().toISOString(),
  };

  store.links[idx] = updated;
  await writeStore(store);
  return updated;
}

export async function deleteLink(id) {
  const store = await readStore();
  const before = store.links.length;
  store.links = store.links.filter((item) => item.id !== id);
  if (store.links.length === before) return false;
  await writeStore(store);
  return true;
}
