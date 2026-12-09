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

const EMPTY_STORE = () => ({ nextId: 1, links: [] });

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
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.links)) {
    return EMPTY_STORE();
  }
  const links = raw.links.map((item) => ({
    id: Number(item.id),
    slug: String(item.slug || '').toLowerCase(),
    title: String(item.title || ''),
    target_url: String(item.target_url || ''),
    active: item.active !== false,
    clicks: Number(item.clicks) || 0,
    created_at: String(item.created_at || new Date().toISOString()),
    updated_at: String(item.updated_at || new Date().toISOString()),
  }));
  const maxId = links.reduce((max, item) => Math.max(max, item.id || 0), 0);
  const nextId = Math.max(Number(raw.nextId) || 1, maxId + 1);
  return { nextId, links };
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

async function readStore() {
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

  // Local JSON file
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

  // Local JSON file (atomic write)
  await fs.mkdir(path.dirname(config.jsonPath), { recursive: true });
  const tempPath = `${config.jsonPath}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tempPath, config.jsonPath);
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

export async function createLink({ slug, title, target_url }) {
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
    target_url,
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

  if (
    store.links.some((item) => item.id !== id && item.slug === nextSlug)
  ) {
    throw new DuplicateSlugError(nextSlug);
  }

  const updated = {
    ...current,
    slug: nextSlug,
    title: changes.title ?? current.title,
    target_url: changes.target_url ?? current.target_url,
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
