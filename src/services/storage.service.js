const crypto = require('crypto');
const path = require('path');

let warnedMissingStorageConfig = false;

function getSafeExtension(originalname, mimetype) {
    const ext = path.extname(originalname || '').toLowerCase();
    if (/^\.[a-z0-9]{1,8}$/.test(ext)) {
        return ext;
    }
    const mimeMap = {
        'image/jpeg': '.jpg',
        'image/jpg': '.jpg',
        'image/png': '.png',
        'image/gif': '.gif',
        'image/webp': '.webp',
        'application/pdf': '.pdf',
        'application/msword': '.doc',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx'
    };
    return mimeMap[(mimetype || '').toLowerCase()] || '.bin';
}

async function ensurePublicBucket(supabaseUrl, serviceKey, bucket) {
    const res = await fetch(`${supabaseUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${serviceKey}`,
            apikey: serviceKey,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ id: bucket, name: bucket, public: true })
    });
    return res.ok || res.status === 409;
}

/**
 * Resolves an uploaded Multer file to a persistent URL.
 * - Uses local `/uploads/...` when diskStorage wrote `file.filename`.
 * - Uploads `file.buffer` to Supabase Storage when configured (Vercel Serverless).
 * - Falls back cleanly to `null` if storage env vars are not configured.
 */
async function resolveUploadedFileUrl(file, folder = 'jobs') {
    if (!file) return null;

    if (file.filename) {
        return `/uploads/${folder}/${file.filename}`;
    }

    if (!file.buffer) {
        return null;
    }

    const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const bucket = (process.env.SUPABASE_STORAGE_BUCKET || 'forsa-uploads').trim();

    if (!supabaseUrl || !serviceKey) {
        if (!warnedMissingStorageConfig) {
            warnedMissingStorageConfig = true;
            console.warn('⚠️ [Storage] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing; skipping file upload in serverless mode.');
        }
        return null;
    }

    const ext = getSafeExtension(file.originalname, file.mimetype);
    const objectPath = `${folder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const uploadEndpoint = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
    const headers = {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': file.mimetype || 'application/octet-stream',
        'x-upsert': 'true'
    };

    try {
        let uploadRes = await fetch(uploadEndpoint, {
            method: 'POST',
            headers,
            body: file.buffer
        });

        if (!uploadRes.ok && (uploadRes.status === 400 || uploadRes.status === 404)) {
            const errText = await uploadRes.text();
            if (/bucket/i.test(errText) && await ensurePublicBucket(supabaseUrl, serviceKey, bucket)) {
                uploadRes = await fetch(uploadEndpoint, {
                    method: 'POST',
                    headers,
                    body: file.buffer
                });
            }
        }

        if (!uploadRes.ok) {
            const msg = await uploadRes.text();
            console.error('❌ [Storage] Supabase upload failed:', uploadRes.status, msg.slice(0, 200));
            return null;
        }

        return `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
    } catch (error) {
        console.error('❌ [Storage] Upload request error:', error.message);
        return null;
    }
}

module.exports = { resolveUploadedFileUrl };
