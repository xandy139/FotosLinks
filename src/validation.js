const RESERVED_SLUGS = new Set([
  'admin',
  'album',
  'api',
  'assets',
  'static',
  'login',
  'logout',
  'health',
  'favicon.ico',
  'robots.txt',
]);

const ALLOWED_DRIVE_HOSTS = new Set([
  'drive.google.com',
  'docs.google.com',
]);

export function normalizeSlug(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '');
}

export function validateSlug(raw) {
  const slug = normalizeSlug(raw);
  if (!slug) {
    return { ok: false, error: 'Informe um nome personalizado para o link.' };
  }
  if (slug.length < 2 || slug.length > 80) {
    return {
      ok: false,
      error: 'O nome do link deve ter entre 2 e 80 caracteres.',
    };
  }
  if (!/^[a-z0-9][a-z0-9_-]*[a-z0-9]$/.test(slug)) {
    return {
      ok: false,
      error: 'Use apenas letras, números, hífen (-) ou underline (_).',
    };
  }
  if (RESERVED_SLUGS.has(slug)) {
    return {
      ok: false,
      error: `O nome "${slug}" é reservado pelo sistema. Escolha outro.`,
    };
  }
  return { ok: true, value: slug };
}

export function validateDriveUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Informe o link da pasta do Google Drive.' };
  }

  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return {
      ok: false,
      error: 'Link inválido. Cole a URL completa começando com https://',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'O link precisa começar com https://',
    };
  }

  if (!ALLOWED_DRIVE_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      error:
        'Informe um link do Google Drive (ex: https://drive.google.com/drive/folders/...).',
    };
  }

  return { ok: true, value: parsed.toString() };
}

export function validateTitle(raw, maxLen = 120) {
  if (raw === undefined || raw === null) {
    return { ok: true, value: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'O texto informado é inválido.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    return {
      ok: false,
      error: `O texto deve ter no máximo ${maxLen} caracteres.`,
    };
  }
  return { ok: true, value: trimmed };
}

export function validateLinkMode(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: 'gallery' };
  }
  if (raw === 'gallery' || raw === 'redirect') {
    return { ok: true, value: raw };
  }
  return { ok: false, error: 'Modo inválido. Use "gallery" ou "redirect".' };
}

export function validateEventDate(raw) {
  if (raw === undefined || raw === null) {
    return { ok: true, value: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Data inválida.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { ok: false, error: 'Informe a data no formato AAAA-MM-DD.' };
  }
  return { ok: true, value: trimmed };
}

export function extractDriveFolderId(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Raw Drive folder ID
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed) && !trimmed.includes('http')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const folderMatch = parsed.pathname.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
    if (folderMatch) return folderMatch[1];

    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) {
      return idParam;
    }
  } catch {
    return null;
  }

  return null;
}
