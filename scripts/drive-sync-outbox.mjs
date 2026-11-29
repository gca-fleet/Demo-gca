#!/usr/bin/env node
/**
 * Transfère les ZIP en attente (drive_outbox) vers Google Drive, puis nettoie le storage.
 * Auth (préférence OAuth pour quota Gmail perso) :
 *   GOOGLE_OAUTH_CLIENT_ID + GOOGLE_OAUTH_CLIENT_SECRET + GOOGLE_OAUTH_REFRESH_TOKEN
 * Fallback compte de service :
 *   GOOGLE_SERVICE_ACCOUNT_JSON
 * Autres secrets : SUPABASE_URL, SUPABASE_ANON_KEY, GOOGLE_DRIVE_FOLDER_ID
 */
import { Readable } from 'node:stream';
import { google } from 'googleapis';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const GOOGLE_DRIVE_FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID || '';
const GOOGLE_SERVICE_ACCOUNT_JSON = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '';
const GOOGLE_OAUTH_CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID || '';
const GOOGLE_OAUTH_CLIENT_SECRET = process.env.GOOGLE_OAUTH_CLIENT_SECRET || '';
const GOOGLE_OAUTH_REFRESH_TOKEN = process.env.GOOGLE_OAUTH_REFRESH_TOKEN || '';

const OUTBOX_URL = `${SUPABASE_URL}/rest/v1/drive_outbox`;
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

function headers(extra = {}) {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    ...extra,
  };
}

function hasOAuth() {
  return Boolean(
    GOOGLE_OAUTH_CLIENT_ID &&
      GOOGLE_OAUTH_CLIENT_SECRET &&
      GOOGLE_OAUTH_REFRESH_TOKEN
  );
}

function assertEnv() {
  const missing = [];
  if (!SUPABASE_URL) missing.push('SUPABASE_URL');
  if (!SUPABASE_ANON_KEY) missing.push('SUPABASE_ANON_KEY');
  if (!GOOGLE_DRIVE_FOLDER_ID) missing.push('GOOGLE_DRIVE_FOLDER_ID');
  if (!hasOAuth() && !GOOGLE_SERVICE_ACCOUNT_JSON) {
    missing.push(
      'GOOGLE_OAUTH_CLIENT_ID+GOOGLE_OAUTH_CLIENT_SECRET+GOOGLE_OAUTH_REFRESH_TOKEN (ou GOOGLE_SERVICE_ACCOUNT_JSON)'
    );
  }
  if (missing.length) {
    console.error('Missing env:', missing.join(', '));
    process.exit(1);
  }
}

function parseServiceAccount() {
  try {
    return JSON.parse(GOOGLE_SERVICE_ACCOUNT_JSON);
  } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON');
  }
}

function createDriveClient() {
  if (hasOAuth()) {
    const oauth2Client = new google.auth.OAuth2(
      GOOGLE_OAUTH_CLIENT_ID,
      GOOGLE_OAUTH_CLIENT_SECRET
    );
    oauth2Client.setCredentials({
      refresh_token: GOOGLE_OAUTH_REFRESH_TOKEN,
    });
    console.log('Auth: OAuth (user quota)');
    return google.drive({ version: 'v3', auth: oauth2Client });
  }

  const credentials = parseServiceAccount();
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: [DRIVE_SCOPE],
  });
  console.log('Auth: service account');
  return google.drive({ version: 'v3', auth });
}

async function fetchPendingRows() {
  const url = `${OUTBOX_URL}?status=eq.pending&order=created_at.asc&select=*`;
  const res = await fetch(url, { headers: headers({ Accept: 'application/json' }) });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`List pending failed (${res.status}): ${t.slice(0, 300)}`);
  }
  return res.json();
}

async function downloadFromStorage(storagePath) {
  const objectUrl = `${SUPABASE_URL}/storage/v1/object/daf-documents/${storagePath.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetch(objectUrl, { headers: headers() });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Storage download failed (${res.status}): ${t.slice(0, 300)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return buf;
}

async function markOutbox(id, patch) {
  const url = `${OUTBOX_URL}?id=eq.${encodeURIComponent(id)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: headers({
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    }),
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Patch outbox ${id}: HTTP ${res.status} ${t.slice(0, 200)}`);
  }
}

async function removeStorageObject(storagePath) {
  const enc = storagePath.split('/').map(encodeURIComponent).join('/');
  const delUrl = `${SUPABASE_URL}/storage/v1/object/daf-documents/${enc}`;
  const res = await fetch(delUrl, {
    method: 'DELETE',
    headers: headers(),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Storage delete failed (${res.status}): ${t.slice(0, 200)}`);
  }
}

async function uploadToDrive(drive, filename, buffer) {
  const body = Readable.from(buffer);
  const res = await drive.files.create({
    requestBody: {
      name: filename,
      parents: [GOOGLE_DRIVE_FOLDER_ID],
    },
    media: {
      mimeType: 'application/zip',
      body,
    },
    fields: 'id',
    supportsAllDrives: true,
  });
  return res.data.id;
}

async function processRow(drive, row) {
  const id = row.id;
  const storagePath = row.storage_path;
  const filename = row.filename || 'archive.zip';
  if (!storagePath) {
    await markOutbox(id, {
      status: 'error',
      error: 'storage_path manquant',
      processed_at: new Date().toISOString(),
    });
    return;
  }
  try {
    const buffer = await downloadFromStorage(storagePath);
    const driveFileId = await uploadToDrive(drive, filename, buffer);
    await removeStorageObject(storagePath);
    await markOutbox(id, {
      status: 'done',
      drive_file_id: driveFileId,
      error: null,
      processed_at: new Date().toISOString(),
    });
    console.log(`OK ${filename} → Drive file ${driveFileId}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`FAIL ${filename}:`, msg);
    await markOutbox(id, {
      status: 'error',
      error: msg.slice(0, 2000),
      processed_at: new Date().toISOString(),
    });
  }
}

async function main() {
  assertEnv();
  const drive = createDriveClient();

  const pending = await fetchPendingRows();
  if (!pending.length) {
    console.log('No pending drive_outbox rows.');
    return;
  }
  console.log(`Processing ${pending.length} pending row(s)...`);
  for (const row of pending) {
    await processRow(drive, row);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
