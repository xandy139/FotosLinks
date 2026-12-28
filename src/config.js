import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

const rawPort = Number.parseInt(process.env.PORT || '3000', 10);
const rawBaseUrl = (process.env.BASE_URL || '').trim().replace(/\/+$/, '');
const rawJsonPath = (process.env.JSON_PATH || './data/links.json').trim();
const rawBlobAccess = (process.env.BLOB_ACCESS || 'private')
  .trim()
  .toLowerCase();

export const config = {
  port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000,
  baseUrl: rawBaseUrl,
  isVercel: Boolean(process.env.VERCEL),
  adminUser: (process.env.ADMIN_USER || 'admin').trim(),
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  sessionSecret:
    process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  sessionTtlMs: 1000 * 60 * 60 * 24 * 7, // 7 dias
  jsonPath: path.isAbsolute(rawJsonPath)
    ? rawJsonPath
    : path.resolve(ROOT_DIR, rawJsonPath),
  blobToken: (process.env.BLOB_READ_WRITE_TOKEN || '').trim(),
  blobStoreId: (process.env.BLOB_STORE_ID || '').trim(),
  blobPath: (process.env.BLOB_PATH || 'drive-links/links.json').trim(),
  blobAccess: rawBlobAccess === 'public' ? 'public' : 'private',
  googleDriveApiKey: (process.env.GOOGLE_DRIVE_API_KEY || '').trim(),
  googleOAuthClientId: (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  defaultRootFolderUrl: (process.env.DRIVE_ROOT_FOLDER_URL || '').trim(),
  publicDir: path.join(ROOT_DIR, 'public'),
};
