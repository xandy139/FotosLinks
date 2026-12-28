import { config } from './config.js';
import { normalizeSlug } from './validation.js';
import { formatDriveFolderDisplay, parseExifDate } from './textFormat.js';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_ABOUT_URL = 'https://www.googleapis.com/drive/v3/about';
const CACHE_TTL_MS = 60 * 1000; // 1 minuto em memória

const cache = new Map();

export function isHiddenFolderName(name) {
  const clean = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (!clean) return false;
  if (clean.startsWith('.') || clean.startsWith('_ocult')) return true;
  return /(?:^|[\s\-–—_])ocultas?$/.test(clean);
}

export function buildHiddenFolderName(albumName) {
  const clean = String(albumName || 'Álbum')
    .trim()
    .replace(/\s*[-–—]\s*ocultas?$/i, '')
    .trim();
  return `${clean || 'Álbum'} - Ocultas`;
}

export class DriveApiError extends Error {
  constructor(message, statusCode = 502, code = '') {
    super(message);
    this.name = 'DriveApiError';
    this.statusCode = statusCode;
    this.code = code;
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

export function buildDriveFilePreviewUrl(fileId) {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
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

async function driveFetch(pathOrQuery, { accessToken = '', method = 'GET', body = null } = {}) {
  const token = String(accessToken || '').trim();
  if (!token && !config.googleDriveApiKey) {
    throw new DriveApiError(
      'Chave da API do Google Drive não configurada. Adicione GOOGLE_DRIVE_API_KEY nas variáveis de ambiente.',
      503
    );
  }

  let url = `${DRIVE_API_BASE}${pathOrQuery}`;
  const headers = { Accept: 'application/json' };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else {
    const separator = pathOrQuery.includes('?') ? '&' : '?';
    url = `${url}${separator}key=${encodeURIComponent(config.googleDriveApiKey)}`;
  }

  const fetchOptions = { method, headers };
  if (body !== null && body !== undefined) {
    headers['Content-Type'] = 'application/json; charset=utf-8';
    fetchOptions.body = JSON.stringify(body);
  }

  const res = await fetch(url, fetchOptions);

  if (!res.ok) {
    let details = '';
    try {
      const errJson = await res.json();
      details = errJson?.error?.message || '';
    } catch {
      // ignore
    }

    if (res.status === 401 && token) {
      throw new DriveApiError(
        'A conexão com o Google Drive expirou. Clique em "Conectar Google Drive" novamente.',
        401,
        'GOOGLE_AUTH_EXPIRED'
      );
    }
    if (res.status === 404) {
      throw new DriveApiError(
        'Pasta ou arquivo não encontrado no Google Drive (ou sem permissão de acesso).',
        404
      );
    }
    if (res.status === 403) {
      throw new DriveApiError(
        details
          ? `Acesso negado pela API do Google Drive: ${details}`
          : 'Acesso negado pela API do Google Drive. Verifique se a Google Drive API está ativada e se você tem permissão de edição na pasta.',
        403
      );
    }
    throw new DriveApiError(
      details || `Erro ao consultar o Google Drive (HTTP ${res.status}).`,
      502
    );
  }

  if (res.status === 204) return {};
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

export async function getFolderCoverInfo(folderId) {
  const cacheKey = `coverInfo:${folderId}`;
  const cached = getCached(cacheKey);
  if (cached !== null) return cached;

  const fetchFirstPhoto = async (parentId) => {
    const q = `'${escapeDriveQuery(
      parentId
    )}' in parents and mimeType contains 'image/' and trashed = false`;
    const params = new URLSearchParams({
      q,
      pageSize: '1',
      orderBy: 'createdTime asc',
      fields: 'files(id,imageMediaMetadata(time))',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const data = await driveFetch(`?${params.toString()}`);
    const file = data.files?.[0];
    if (!file) return null;
    return {
      coverId: String(file.id),
      photoDate: parseExifDate(file.imageMediaMetadata?.time || ''),
    };
  };

  try {
    let info = await fetchFirstPhoto(folderId);

    // Fallback: if folder only has subfolders, grab cover + EXIF date from first visible subfolder
    if (!info) {
      const subQ = `'${escapeDriveQuery(
        folderId
      )}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
      const subParams = new URLSearchParams({
        q: subQ,
        pageSize: '20',
        orderBy: 'createdTime desc',
        fields: 'files(id,name)',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      const subData = await driveFetch(`?${subParams.toString()}`);
      const visibleSub = (subData.files || []).find(
        (f) => !isHiddenFolderName(f.name)
      );
      if (visibleSub?.id) {
        info = await fetchFirstPhoto(visibleSub.id);
      }
    }

    return setCached(cacheKey, info || { coverId: '', photoDate: '' });
  } catch {
    return { coverId: '', photoDate: '' };
  }
}

export async function getFolderCoverId(folderId) {
  const info = await getFolderCoverInfo(folderId);
  return info.coverId || '';
}

function mapPreviewFile(file) {
  return {
    id: String(file.id),
    name: String(file.name || 'Foto'),
    width: Number(file.imageMediaMetadata?.width) || 0,
    height: Number(file.imageMediaMetadata?.height) || 0,
    size: Number(file.size) || 0,
    captureTime: String(file.imageMediaMetadata?.time || file.createdTime || ''),
    thumbUrl: buildThumbUrl(file.id, 1000),
    heroUrl: buildThumbUrl(file.id, 1600),
    fullUrl: buildThumbUrl(file.id, 2000),
    downloadUrl: file.webContentLink || buildDownloadUrl(file.id),
    viewUrl: buildDriveFileViewUrl(file.id),
  };
}

/**
 * Pontua uma foto para o carrossel principal:
 * - Valoriza fotos horizontais (enquadram melhor no hero largo sem cortar pessoas)
 * - Valoriza boa resolução e tamanho de arquivo saudável (mais nitidez/detalhe)
 */
function scorePhotoForCarousel(photo) {
  let score = 0;
  const w = photo.width;
  const h = photo.height;

  if (w > 0 && h > 0) {
    const ratio = w / h;
    // Ideal para carrossel: paisagem entre 1.25 e 1.85 (4:3, 3:2, 16:9)
    if (ratio >= 1.25 && ratio <= 1.85) {
      score += 55;
    } else if (ratio > 1.0 && ratio < 2.2) {
      score += 32;
    } else {
      // Vertical ainda pode ser escolhida se não houver horizontais na faixa
      score += 8;
    }

    const megapixels = (w * h) / 1_000_000;
    score += Math.min(megapixels, 12) * 2.2;
  }

  if (photo.size > 0) {
    const mb = photo.size / (1024 * 1024);
    // Fotos entre 0.4MB e 8MB tendem a ter ótima nitidez e informação visual
    if (mb >= 0.4 && mb <= 10) {
      score += 12 + Math.min(mb, 5) * 1.5;
    } else if (mb > 0.15) {
      score += 6;
    }
  }

  return score;
}

/**
 * Seleciona até `limit` fotos de momentos DIFERENTES do evento,
 * dividindo o álbum em faixas cronológicas e pegando a melhor foto de cada faixa.
 */
export function selectSmartHighlightPhotos(photos, limit = 8) {
  if (!Array.isArray(photos) || photos.length === 0) return [];
  if (photos.length <= limit) return photos;

  const sorted = [...photos].sort((a, b) => {
    const ta = a.captureTime || a.name;
    const tb = b.captureTime || b.name;
    return String(ta).localeCompare(String(tb));
  });

  const selected = [];
  const bucketSize = sorted.length / limit;

  for (let i = 0; i < limit; i += 1) {
    const start = Math.floor(i * bucketSize);
    const end = Math.max(start + 1, Math.floor((i + 1) * bucketSize));
    const bucket = sorted.slice(start, Math.min(end, sorted.length));
    if (bucket.length === 0) continue;

    let best = bucket[0];
    let bestScore = scorePhotoForCarousel(best);
    for (let j = 1; j < bucket.length; j += 1) {
      const s = scorePhotoForCarousel(bucket[j]);
      if (s > bestScore) {
        best = bucket[j];
        bestScore = s;
      }
    }
    selected.push(best);
  }

  return selected;
}

export async function listFolderPreviewPhotos(folderId, limit = 8) {
  if (!folderId) return [];
  const cacheKey = `smartPreview:${folderId}:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const fetchBatch = async (parentId) => {
    const q = `'${escapeDriveQuery(
      parentId
    )}' in parents and mimeType contains 'image/' and trashed = false`;
    const params = new URLSearchParams({
      q,
      pageSize: '100',
      orderBy: 'createdTime asc',
      fields:
        'files(id,name,size,createdTime,imageMediaMetadata(width,height,time),webContentLink)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const data = await driveFetch(`?${params.toString()}`);
    return (data.files || []).map(mapPreviewFile);
  };

  try {
    let allPhotos = await fetchBatch(folderId);

    // Se a pasta do evento tiver apenas subpastas, coleta fotos das primeiras subpastas visíveis
    if (allPhotos.length === 0) {
      const subQ = `'${escapeDriveQuery(
        folderId
      )}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
      const subParams = new URLSearchParams({
        q: subQ,
        pageSize: '20',
        orderBy: 'createdTime asc',
        fields: 'files(id,name)',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      const subData = await driveFetch(`?${subParams.toString()}`);
      const subIds = (subData.files || [])
        .filter((f) => !isHiddenFolderName(f.name))
        .slice(0, 4)
        .map((f) => f.id);
      const batches = await runWithConcurrency(subIds, 4, fetchBatch);
      allPhotos = batches.flat();
    }

    const highlights = selectSmartHighlightPhotos(allPhotos, limit);
    return setCached(cacheKey, highlights);
  } catch {
    return [];
  }
}

export function buildPhotosFromIds(photoIds) {
  return (photoIds || [])
    .filter(Boolean)
    .map((id) => ({
      id: String(id),
      name: 'Foto em destaque',
      thumbUrl: buildThumbUrl(id, 1000),
      heroUrl: buildThumbUrl(id, 1600),
      fullUrl: buildThumbUrl(id, 2000),
      downloadUrl: buildDownloadUrl(id),
      viewUrl: buildDriveFileViewUrl(id),
    }));
}

export async function getFolderMetadata(folderId, { accessToken = '' } = {}) {
  const cacheKey = accessToken ? '' : `meta:${folderId}`;
  if (cacheKey) {
    const cached = getCached(cacheKey);
    if (cached) return cached;
  }

  const params = new URLSearchParams({
    fields: 'id,name,description,createdTime,modifiedTime',
    supportsAllDrives: 'true',
  });
  const data = await driveFetch(
    `/${encodeURIComponent(folderId)}?${params.toString()}`,
    { accessToken }
  );
  const result = {
    id: String(data.id),
    name: String(data.name || 'Álbum de Fotos'),
    description: String(data.description || ''),
    createdTime: String(data.createdTime || ''),
    modifiedTime: String(data.modifiedTime || ''),
  };
  return cacheKey ? setCached(cacheKey, result) : result;
}

export async function listSubfoldersWithCovers(
  rootFolderId,
  { includeHidden = false } = {}
) {
  const cacheKey = `subfolders:${rootFolderId}:${includeHidden ? 'all' : 'vis'}`;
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
  const rawFolders = (data.files || []).filter(
    (folder) => includeHidden || !isHiddenFolderName(folder.name)
  );

  const withCovers = await runWithConcurrency(rawFolders, 6, async (folder) => {
    const coverInfo = await getFolderCoverInfo(folder.id);
    const rawName = String(folder.name || 'Sem nome');
    const createdTime = String(folder.createdTime || '');
    const { displayTitle, dateFromName } = formatDriveFolderDisplay(
      rawName,
      createdTime
    );
    const detectedDate =
      dateFromName ||
      coverInfo.photoDate ||
      (createdTime ? createdTime.slice(0, 10) : '');

    return {
      folderId: String(folder.id),
      rawName,
      name: displayTitle || rawName,
      autoSlug: normalizeSlug(rawName) || String(folder.id),
      description: String(folder.description || ''),
      createdTime,
      modifiedTime: String(folder.modifiedTime || ''),
      detectedDate,
      coverId: coverInfo.coverId || '',
      coverUrl: coverInfo.coverId ? buildThumbUrl(coverInfo.coverId, 900) : '',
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
    const vidQuery = `'${escapeDriveQuery(
      folderId
    )}' in parents and mimeType contains 'video/' and trashed = false`;
    const vidParams = new URLSearchParams({
      q: vidQuery,
      pageSize: '100',
      orderBy: 'name asc',
      fields:
        'files(id,name,mimeType,size,createdTime,videoMediaMetadata(width,height,durationMillis),webContentLink)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    tasks.push(driveFetch(`?${vidParams.toString()}`));
    tasks.push(listSubfoldersWithCovers(folderId));
  }

  const [imgData, vidData, subfolders] = await Promise.all(tasks);

  const photos = (imgData.files || []).map((file) => ({
    id: String(file.id),
    type: 'photo',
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

  const videos = ((vidData && vidData.files) || []).map((file) => ({
    id: String(file.id),
    type: 'video',
    name: String(file.name || 'Vídeo'),
    mimeType: String(file.mimeType || 'video/mp4'),
    width: Number(file.videoMediaMetadata?.width) || 0,
    height: Number(file.videoMediaMetadata?.height) || 0,
    durationMs: Number(file.videoMediaMetadata?.durationMillis) || 0,
    createdTime: String(file.createdTime || ''),
    thumbUrl: buildThumbUrl(file.id, 800),
    previewUrl: buildDriveFilePreviewUrl(file.id),
    downloadUrl: file.webContentLink || buildDownloadUrl(file.id),
    viewUrl: buildDriveFileViewUrl(file.id),
  }));

  const result = {
    folders: subfolders || [],
    photos,
    videos,
    nextPageToken: imgData.nextPageToken || '',
  };

  return setCached(cacheKey, result);
}

export async function listRawSubfolders(folderId, { accessToken = '' } = {}) {
  const q = `'${escapeDriveQuery(
    folderId
  )}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q,
    pageSize: '100',
    orderBy: 'name asc',
    fields: 'files(id,name,createdTime)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const data = await driveFetch(`?${params.toString()}`, { accessToken });
  return (data.files || []).map((f) => ({
    id: String(f.id),
    name: String(f.name || ''),
    createdTime: String(f.createdTime || ''),
    isHidden: isHiddenFolderName(f.name),
  }));
}

export async function listAllFolderPhotos(
  folderId,
  { accessToken = '', maxPhotos = 1500 } = {}
) {
  const photos = [];
  let pageToken = '';
  const q = `'${escapeDriveQuery(
    folderId
  )}' in parents and mimeType contains 'image/' and trashed = false`;

  do {
    const remaining = maxPhotos - photos.length;
    if (remaining <= 0) break;
    const pageSize = Math.min(100, remaining);
    const params = new URLSearchParams({
      q,
      pageSize: String(pageSize),
      orderBy: 'name asc',
      fields:
        'nextPageToken,files(id,name,mimeType,size,createdTime,thumbnailLink,imageMediaMetadata(width,height,time),webContentLink)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await driveFetch(`?${params.toString()}`, { accessToken });
    for (const file of data.files || []) {
      const apiThumbUrl = file.thumbnailLink
        ? String(file.thumbnailLink).replace(/=s\d+$/, '=s480')
        : '';
      photos.push({
        id: String(file.id),
        name: String(file.name || 'Foto'),
        mimeType: String(file.mimeType || 'image/jpeg'),
        size: Number(file.size) || 0,
        width: Number(file.imageMediaMetadata?.width) || 0,
        height: Number(file.imageMediaMetadata?.height) || 0,
        captureTime: String(
          file.imageMediaMetadata?.time || file.createdTime || ''
        ),
        createdTime: String(file.createdTime || ''),
        apiThumbUrl,
        thumbUrl: buildThumbUrl(file.id, 480),
        fullUrl: buildThumbUrl(file.id, 1800),
        downloadUrl: file.webContentLink || buildDownloadUrl(file.id),
        viewUrl: buildDriveFileViewUrl(file.id),
      });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken && photos.length < maxPhotos);

  // Ordena cronologicamente (EXIF time / createdTime / name) para agrupar sequências corretamente
  photos.sort((a, b) => {
    const ta = a.captureTime || a.name;
    const tb = b.captureTime || b.name;
    const cmp = String(ta).localeCompare(String(tb));
    return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
  });

  return photos;
}

export async function listAllFolderVideos(
  folderId,
  { accessToken = '', maxVideos = 200 } = {}
) {
  const videos = [];
  let pageToken = '';
  const q = `'${escapeDriveQuery(
    folderId
  )}' in parents and mimeType contains 'video/' and trashed = false`;

  do {
    const remaining = maxVideos - videos.length;
    if (remaining <= 0) break;
    const pageSize = Math.min(100, remaining);
    const params = new URLSearchParams({
      q,
      pageSize: String(pageSize),
      orderBy: 'name asc',
      fields:
        'nextPageToken,files(id,name,mimeType,size,createdTime,thumbnailLink,videoMediaMetadata(width,height,durationMillis),webContentLink)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await driveFetch(`?${params.toString()}`, { accessToken });
    for (const file of data.files || []) {
      const apiThumbUrl = file.thumbnailLink
        ? String(file.thumbnailLink).replace(/=s\d+$/, '=s480')
        : '';
      videos.push({
        id: String(file.id),
        type: 'video',
        name: String(file.name || 'Vídeo'),
        mimeType: String(file.mimeType || 'video/mp4'),
        size: Number(file.size) || 0,
        width: Number(file.videoMediaMetadata?.width) || 0,
        height: Number(file.videoMediaMetadata?.height) || 0,
        durationMs: Number(file.videoMediaMetadata?.durationMillis) || 0,
        createdTime: String(file.createdTime || ''),
        apiThumbUrl,
        thumbUrl: buildThumbUrl(file.id, 480),
        previewUrl: buildDriveFilePreviewUrl(file.id),
        downloadUrl: file.webContentLink || buildDownloadUrl(file.id),
        viewUrl: buildDriveFileViewUrl(file.id),
      });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken && videos.length < maxVideos);

  videos.sort((a, b) => {
    const cmp = String(a.name).localeCompare(String(b.name));
    return cmp !== 0
      ? cmp
      : String(a.createdTime).localeCompare(String(b.createdTime));
  });

  return videos;
}

export async function getDriveUserInfo(accessToken) {
  const token = String(accessToken || '').trim();
  if (!token) {
    throw new DriveApiError('Token do Google Drive não informado.', 401);
  }
  const url = `${DRIVE_ABOUT_URL}?fields=user(displayName,emailAddress)`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new DriveApiError(
      'Sessão do Google Drive inválida ou expirada. Conecte novamente.',
      401,
      'GOOGLE_AUTH_EXPIRED'
    );
  }
  const data = await res.json();
  return {
    displayName: String(data?.user?.displayName || ''),
    emailAddress: String(data?.user?.emailAddress || ''),
  };
}

export async function findOrCreateHiddenFolder(
  albumFolderId,
  albumName,
  accessToken
) {
  const token = String(accessToken || '').trim();
  if (!token) {
    throw new DriveApiError(
      'Conecte sua conta do Google Drive no painel para criar a pasta de ocultas.',
      401
    );
  }

  const targetName = buildHiddenFolderName(albumName);
  const subfolders = await listRawSubfolders(albumFolderId, {
    accessToken: token,
  });

  // Prioriza pasta com o nome exato "<Album> - Ocultas", ou qualquer subpasta oculta existente
  const normalizedTarget = targetName.toLowerCase();
  const exact = subfolders.find(
    (f) => f.name.trim().toLowerCase() === normalizedTarget
  );
  if (exact) {
    return { id: exact.id, name: exact.name, created: false };
  }

  const anyHidden = subfolders.find((f) => f.isHidden);
  if (anyHidden) {
    return { id: anyHidden.id, name: anyHidden.name, created: false };
  }

  const params = new URLSearchParams({
    supportsAllDrives: 'true',
    fields: 'id,name',
  });
  const created = await driveFetch(`?${params.toString()}`, {
    accessToken: token,
    method: 'POST',
    body: {
      name: targetName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [albumFolderId],
    },
  });

  clearDriveCache();
  return {
    id: String(created.id),
    name: String(created.name || targetName),
    created: true,
  };
}

export async function moveDriveFiles(
  fileIds,
  { fromFolderId, toFolderId, accessToken }
) {
  const token = String(accessToken || '').trim();
  if (!token) {
    throw new DriveApiError(
      'Conecte sua conta do Google Drive para mover as fotos.',
      401
    );
  }

  const movedIds = [];
  const failed = [];

  await runWithConcurrency(fileIds, 5, async (fileId) => {
    try {
      const params = new URLSearchParams({
        addParents: toFolderId,
        removeParents: fromFolderId,
        supportsAllDrives: 'true',
        fields: 'id,parents',
      });
      await driveFetch(`/${encodeURIComponent(fileId)}?${params.toString()}`, {
        accessToken: token,
        method: 'PATCH',
        body: {},
      });
      movedIds.push(fileId);
    } catch (err) {
      failed.push({
        id: fileId,
        error: err?.message || 'Erro ao mover arquivo.',
      });
    }
  });

  clearDriveCache();
  return { movedIds, failed };
}
