#!/usr/bin/env node
/**
 * Alertes Web Push lorsque le stockage daf-documents atteint ≥ 75 %.
 * Lancé par GitHub Actions (secrets : SUPABASE_*, VAPID_*).
 */
import webpush from 'web-push';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';

const MAX_MB = 1000;
const ALERT_PCT = 75;
const BUCKET_URL = `${SUPABASE_URL}/rest/v1/app_settings`;
const SUBS_URL = `${SUPABASE_URL}/rest/v1/push_subscriptions`;
const LIST_URL = `${SUPABASE_URL}/storage/v1/object/list/daf-documents`;
const APP_URL = 'https://gca-fleet.github.io/Demo-gca/';

function headers(extra = {}) {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    ...extra,
  };
}

function isStorageFolder(item) {
  return !item || item.id === null || !(item.metadata && item.metadata.size != null);
}

async function listStorageFolderBytes(prefix = '') {
  const res = await fetch(LIST_URL, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      prefix,
      limit: 1000,
      offset: 0,
      sortBy: { column: 'name', order: 'asc' },
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Storage list failed (${res.status}): ${t.slice(0, 300)}`);
  }
  const items = await res.json();
  let total = 0;
  for (const item of items) {
    if (isStorageFolder(item)) {
      const next = prefix ? `${prefix}/${item.name}` : item.name;
      total += await listStorageFolderBytes(next);
    } else {
      total += Number(item.metadata?.size) || 0;
    }
  }
  return total;
}

async function getSetting(key) {
  const url = `${BUCKET_URL}?key=eq.${encodeURIComponent(key)}&select=value`;
  const res = await fetch(url, { headers: headers({ Accept: 'application/json' }) });
  if (!res.ok) throw new Error(`getSetting ${key}: HTTP ${res.status}`);
  const rows = await res.json();
  return rows[0]?.value ?? null;
}

async function upsertSetting(key, value) {
  const res = await fetch(BUCKET_URL, {
    method: 'POST',
    headers: headers({
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    }),
    body: JSON.stringify({ key, value: String(value) }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`upsertSetting: HTTP ${res.status} ${t.slice(0, 200)}`);
  }
}

async function loadSubscriptions() {
  const res = await fetch(`${SUBS_URL}?select=endpoint,p256dh,auth`, {
    headers: headers({ Accept: 'application/json' }),
  });
  if (!res.ok) throw new Error(`loadSubscriptions: HTTP ${res.status}`);
  return res.json();
}

async function deleteSubscription(endpoint) {
  const res = await fetch(
    `${SUBS_URL}?endpoint=eq.${encodeURIComponent(endpoint)}`,
    { method: 'DELETE', headers: headers() }
  );
  if (!res.ok && res.status !== 404) {
    console.warn('deleteSubscription', res.status, endpoint.slice(0, 60));
  }
}

function formatMB(mb) {
  if (mb < 10) return (Math.round(mb * 10) / 10).toString().replace('.', ',');
  return String(Math.round(mb));
}

async function main() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.error('Missing SUPABASE_URL, SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY');
    process.exit(1);
  }

  webpush.setVapidDetails('mailto:admin@gca-fleet.github.io', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const totalBytes = await listStorageFolderBytes('');
  const usedMB = totalBytes / (1024 * 1024);
  const pct = Math.min((usedMB / MAX_MB) * 100, 100);
  console.log(`Storage: ${formatMB(usedMB)} Mo / ${MAX_MB} Mo (${pct.toFixed(1)} %)`);

  if (pct < ALERT_PCT) {
    await upsertSetting('storage_push_bucket', '0');
    console.log('Below 75 % — bucket reset to 0, no push.');
    return;
  }

  const bucket = Math.floor(pct / 5) * 5;
  const lastRaw = await getSetting('storage_push_bucket');
  const last = parseInt(lastRaw || '0', 10);
  if (bucket <= last) {
    console.log(`Already notified for bucket ${last} (current ${bucket}), skip.`);
    return;
  }

  const subs = await loadSubscriptions();
  if (!subs.length) {
    console.log('No push subscriptions — updating bucket only.');
    await upsertSetting('storage_push_bucket', String(bucket));
    return;
  }

  const title = 'GCA Fleet — Stockage';
  const body = `Stockage à ${Math.round(pct)} % — ${formatMB(usedMB)} Mo utilisés sur 1 Go.`;
  const payload = JSON.stringify({
    title,
    body,
    tag: 'gca-storage-alert-' + bucket,
    url: APP_URL,
  });

  let sent = 0;
  for (const row of subs) {
    const pushSub = {
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    };
    try {
      await webpush.sendNotification(pushSub, payload);
      sent++;
    } catch (err) {
      const code = err.statusCode;
      console.warn('Push failed', code, row.endpoint?.slice(0, 50));
      if (code === 404 || code === 410) await deleteSubscription(row.endpoint);
    }
  }

  await upsertSetting('storage_push_bucket', String(bucket));
  console.log(`Sent ${sent}/${subs.length} push(es), bucket=${bucket}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});