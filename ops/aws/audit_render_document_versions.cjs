/* Read-only audit of immutable document versions and licence cryptography. */
const { createDecipheriv } = require('node:crypto');
const { Client } = require('pg');
const { HeadObjectCommand, S3Client } = require('@aws-sdk/client-s3');

const expectedHost = 'dpg-dbdia7hsrm7s73brlpk0-a.oregon-postgres.render.com';
const config = process.env;
if (config.PGHOST !== expectedHost || config.PGDATABASE !== 'multipleride_j9os') {
  process.exit(2);
}

function licenceAuthenticates(row, key) {
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) return false;
  const parts = /^v1:([a-f0-9]{24}):([a-f0-9]{32}):([a-f0-9]+)$/i.exec(row.ciphertext);
  if (!parts || parts[3].length % 2) return false;
  let plaintext;
  try {
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), Buffer.from(parts[1], 'hex'));
    decipher.setAAD(Buffer.from(row.id, 'utf8'));
    decipher.setAuthTag(Buffer.from(parts[2], 'hex'));
    plaintext = decipher.update(Buffer.from(parts[3], 'hex'));
    decipher.final().fill(0);
    return true;
  } catch {
    return false;
  } finally {
    plaintext?.fill(0);
  }
}

async function inspectObject(s3, d) {
  if (!d.storage_key || !d.storage_version_id || !d.storage_etag || !d.checksum_sha256) {
    return 'unpinned';
  }
  if (!s3 || !d.storage_key.startsWith(d.kind === 'delivery' ? 'delivery-proofs/' : 'onboarding/')) {
    return 'scope_unverified';
  }
  try {
    const result = await s3.send(new HeadObjectCommand({
      Bucket: config.MR_RENDER_STORAGE_BUCKET,
      Key: d.storage_key,
      VersionId: d.storage_version_id,
    }), { abortSignal: AbortSignal.timeout(7500) });
    const matches = result.VersionId === d.storage_version_id
      && result.ETag?.replaceAll('"', '') === d.storage_etag.replaceAll('"', '')
      && result.ContentLength === d.size_bytes
      && result.ContentType === d.content_type
      && result.Metadata?.documentid === d.doc_id
      && result.ServerSideEncryption === 'AES256';
    return matches ? 'pinned_metadata_verified' : 'metadata_mismatch';
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 403) return 'access_denied';
    if (error.$metadata?.httpStatusCode === 404) return 'version_missing';
    return 'provider_unverified';
  }
}

async function main() {
  const fs = require('node:fs');
  const db = new Client({
    ssl: { rejectUnauthorized: true, ca: fs.readFileSync(config.PGSSLROOTCERT, 'utf8') },
    options: '-c default_transaction_read_only=on',
    application_name: 'multipleride-original-version-audit',
    connectionTimeoutMillis: 8000,
    statement_timeout: 10000,
  });
  await db.connect();
  try {
    if (!db.connection.stream.authorized) throw new Error('unverified_source_tls');
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: licences } = await db.query(`SELECT id::text,
      driving_license_ciphertext AS ciphertext,
      driving_license_number IS NOT NULL AS legacy_plaintext_exists
      FROM drivers`);
    const { rows: documents } = await db.query(`
      SELECT 'kyc' AS kind,id::text AS doc_id,storage_key,storage_version_id,storage_etag,
             checksum_sha256,content_type,size_bytes FROM kyc_documents
      UNION ALL
      SELECT 'vehicle',id::text,storage_key,storage_version_id,storage_etag,
             checksum_sha256,content_type,size_bytes FROM vehicle_documents
      UNION ALL
      SELECT 'delivery',id::text,key,storage_version_id,storage_etag,
             checksum_sha256,content_type,size_bytes FROM delivery_proofs`);
    await db.query('ROLLBACK');

    const encrypted = licences.filter((row) => row.ciphertext !== null);
    const key = config.MR_RENDER_LICENCE_KEY;
    const region = config.MR_RENDER_STORAGE_REGION;
    const safeEndpoint = !config.MR_RENDER_STORAGE_ENDPOINT
      || config.MR_RENDER_STORAGE_ENDPOINT === `https://s3.${region}.amazonaws.com`;
    const s3 = /^[a-z0-9-]+$/.test(region ?? '') && safeEndpoint
      && /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(config.MR_RENDER_STORAGE_BUCKET ?? '')
      && config.MR_RENDER_STORAGE_ACCESS_KEY && config.MR_RENDER_STORAGE_SECRET
      ? new S3Client({
        region, maxAttempts: 2,
        credentials: {
          accessKeyId: config.MR_RENDER_STORAGE_ACCESS_KEY,
          secretAccessKey: config.MR_RENDER_STORAGE_SECRET,
        },
      }) : null;
    const documentsByKind = {};
    try {
      for (let i = 0; i < documents.length; i += 6) {
        const batch = documents.slice(i, i + 6);
        const outcomes = await Promise.all(batch.map((doc) => inspectObject(s3, doc)));
        for (const [index, doc] of batch.entries()) {
          const counts = documentsByKind[doc.kind] ??= {};
          const outcome = outcomes[index];
          counts[outcome] = (counts[outcome] ?? 0) + 1;
        }
      }
    } finally {
      s3?.destroy();
    }
    console.log(JSON.stringify({
      source_tls_verified: true,
      original_s3_in_region: s3 ? region : null,
      documents: documentsByKind,
      licences: {
        encrypted_rows: encrypted.length,
        authenticated_with_render_key: encrypted.filter((row) => licenceAuthenticates(row, key)).length,
        source_key_available: Boolean(key),
        legacy_plaintext_field_present: licences.filter((row) => row.legacy_plaintext_exists).length,
      },
    }));
  } finally {
    await db.end();
  }
}

main().catch(() => {
  console.error('Original storage audit failed without exposing provider or database data');
  process.exitCode = 1;
});
