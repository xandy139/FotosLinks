import { config } from './config.js';
import { normalizeSlug } from './validation.js';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const CACHE_TTL_MS = 60 * 1000; // 1 minuto em memória

const cache = new Map();

export class DriveApiError extends Error {
  constructor(message, statusCode = 502) {
    super(message);
    this.name = 'DriveApiError';
    this.statusCode = statusCode;
  }
}

export function hasDriveApiKey() {
  return Boolean(config.googleDriveApiKey);
}

export function buildThumbUrl(fileId, width = 800) {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${width}`;
}

export function buildDownloadUrl(fileId) {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
}

export function buildDriveFolderUrl(folderId) {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

export function buildDriveFileViewUrl(fileId) {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.exp) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value) {
  if (cache.size > 200) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, { value, exp: Date.now() + CACHE_TTL_MS });
  return value;
}

export function clearDriveCache() {
  cache.clear();
}

async function driveFetch(pathOrQuery) {
  if (!config.googleDriveApiKey) {
    throw new DriveApiError(
      'Chave da API do Google Drive não configurada. Adicione GOOGLE_DRIVE_API_KEY nas variáveis de ambiente.',
      503
    );
  }

  const separator = pathOrQuery.includes('?') ? '&' : '?';
  const url = `${DRIVE_API_BASE}${pathOrQuery}${separator}key=${encodeURIComponent(
    config.googleDriveApiKey
  )}`;

  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    let details = '';
    try {
      const errJson = await res.json();
      details = errJson?.error?.message || '';
    } catch {
      // ignore
    }

    if (res.status === 404) {
      throw new DriveApiError(
        'Pasta não encontrada ou sem permissão pública ("Qualquer pessoa com o link").',
        404
      );
    }
    if (res.status === 403) {
      throw new DriveApiError(
        details
          ? `Acesso negado pela API do Google Drive: ${details}`
          : 'Acesso negado pela API do Google Drive. Verifique se a Google Drive API está ativada e se a pasta está pública.',
        403
      );
    }
    throw new DriveApiError(
      details || `Erro ao consultar o Google Drive (HTTP ${res.status}).`,
      502
    );
  }

  return res.json();
}

function escapeDriveQuery(val) {
  return String(val).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let index = 0;

  async function next() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current], current);
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => next()
  );
  await Promise.all(workers);
  return results;
}

export async function getFolderCoverId(folderId) {
  const cacheKey = `cover:${folderId}`;
  const cached = getCached(cacheKey);
  if (cached !== null) return cached;

  try {
    const q = `'${escapeDriveQuery(
      folderId
    )}' in parents and mimeType contains 'image/' and trashed = false`;
    const params = new URLSearchParams({
      q,
      pageSize: '1',
      orderBy: 'createdTime asc',
      fields: 'files(id)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const data = await driveFetch(`?${params.toString()}`);
    const id = data.files?.[0]?.id || '';
    return setCached(cacheKey, id);
  } catch {
    return '';
  }
}

export async function getFolderMetadata(folderId) {
  const cacheKey = `meta:${folderId}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({
    fields: 'id,name,description,createdTime,modifiedTime',
    supportsAllDrives: 'true',
  });
  const data = await driveFetch(`/${encodeURIComponent(folderId)}?${params.toString()}`);
  return setCached(cacheKey, {
    id: String(data.id),
    name: String(data.name || 'Álbum de Fotos'),
    description: String(data.description || ''),
    createdTime: String(data.createdTime || ''),
    modifiedTime: String(data.modifiedTime || ''),
  });
}

export async function listSubfoldersWithCovers(rootFolderId) {
  const cacheKey = `subfolders:${rootFolderId}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const q = `'${escapeDriveQuery(
    rootFolderId
  )}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q,
    pageSize: '100',
    orderBy: 'createdTime desc',
    fields: 'files(id,name,description,createdTime,modifiedTime)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch(`?${params.toString()}`);
  const rawFolders = data.files || [];

  const withCovers = await runWithConcurrency(rawFolders, 6, async (folder) => {
    const coverId = await getFolderCoverId(folder.id);
    return {
      folderId: String(folder.id),
      name: String(folder.name || 'Sem nome'),
      autoSlug: normalizeSlug(folder.name || '') || String(folder.id),
      description: String(folder.description || ''),
      createdTime: String(folder.createdTime || ''),
      modifiedTime: String(folder.modifiedTime || ''),
      coverId: coverId || '',
      coverUrl: coverId ? buildThumbUrl(coverId, 900) : '',
      driveUrl: buildDriveFolderUrl(folder.id),
    };
  });

  return setCached(cacheKey, withCovers);
}

export async function listFolderContents(
  folderId,
  { pageToken = '', pageSize = 60 } = {}
) {
  const safePageSize = Math.min(Math.max(Number(pageSize) || 60, 10), 100);
  const cacheKey = `contents:${folderId}:${pageToken}:${safePageSize}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const imgQuery = `'${escapeDriveQuery(
    folderId
  )}' in parents and mimeType contains 'image/' and trashed = false`;
  const imgParams = new URLSearchParams({
    q: imgQuery,
    pageSize: String(safePageSize),
    orderBy: 'name asc',
    fields:
      'nextPageToken,files(id,name,mimeType,size,createdTime,imageMediaMetadata(width,height),webContentLink)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  if (pageToken) {
    imgParams.set('pageToken', pageToken);
  }

  const tasks = [driveFetch(`?${imgParams.toString()}`)];
  if (!pageToken) {
    tasks.push(listSubfoldersWithCovers(folderId));
  }

  const [imgData, subfolders] = await Promise.all(tasks);

  const photos = (imgData.files || []).map((file) => ({
    id: String(file.id),
    name: String(file.name || 'Foto'),
    mimeType: String(file.mimeType || 'image/jpeg'),
    width: Number(file.imageMediaMetadata?.width) || 0,
    height: Number(file.imageMediaMetadata?.height) || 0,
    createdTime: String(file.createdTime || ''),
    thumbUrl: buildThumbUrl(file.id, 800),
    fullUrl: buildThumbUrl(file.id, 2000),
    downloadUrl: file.webContentLink || buildDownloadUrl(file.id),
    viewUrl: buildDriveFileViewUrl(file.id),
  }));

  const result = {
    folders: subfolders || [],
    photos,
    nextPageToken: imgData.nextPageToken || '',
  };

  return setCached(cacheKey, result);
}
