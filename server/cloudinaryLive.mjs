// Live Cloudinary adapter (uses installed `cloudinary` SDK) for uploads, signed private reads, and deletes.
// Preserves exact public vs. authenticated boundaries from server/cloudinary.mjs.
import { v2 as cloudinary } from 'cloudinary';
import { buildAssetSpec, MEDIA_POLICIES, validateJpegUpload } from './cloudinary.mjs';
import { httpError } from './lib/rules.mjs';

export function createCloudinaryAdapter(config) {
  const ready = Boolean(config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret);
  if (ready) {
    cloudinary.config({
      cloud_name: config.cloudinary.cloudName,
      api_key: config.cloudinary.apiKey,
      api_secret: config.cloudinary.apiSecret,
      secure: true,
    });
  }

  const ensureReady = () => {
    if (!ready) throw httpError('Photo storage is not configured.', 503);
  };

  return Object.freeze({
    ready,

    async uploadJpeg(bucket, id, bytes, { ownerId } = {}) {
      ensureReady();
      const check = validateJpegUpload(bytes, bucket);
      if (!check.ok) throw httpError(check.error, check.status);
      const spec = buildAssetSpec(bucket, id, { folderPrefix: config.cloudinary.folderPrefix, ownerId });
      const folder = spec.publicId.split('/').slice(0, -1).join('/');
      const dataUri = `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;
      const res = await cloudinary.uploader.upload(dataUri, {
        public_id: spec.publicId,
        asset_folder: folder,
        resource_type: 'image',
        type: spec.deliveryType,
        overwrite: false,
        unique_filename: false,
      });
      return { publicId: spec.publicId, secureUrl: res.secure_url, deliveryType: spec.deliveryType };
    },

    signedPrivateUrl(bucket, id, { ownerId, ttlSeconds = 300 } = {}) {
      ensureReady();
      const policy = MEDIA_POLICIES[bucket];
      if (!policy || !policy.requiresAuthRead) throw httpError('Invalid private bucket.', 400);
      const spec = buildAssetSpec(bucket, id, { folderPrefix: config.cloudinary.folderPrefix, ownerId });
      const expiresAt = Math.floor(Date.now() / 1000) + Math.min(Math.max(Number(ttlSeconds), 30), 900);
      return cloudinary.utils.private_download_url(spec.publicId, 'jpg', {
        resource_type: 'image',
        type: spec.deliveryType,
        expires_at: expiresAt,
      });
    },

    async deleteAsset(bucket, id, { ownerId } = {}) {
      ensureReady();
      const spec = buildAssetSpec(bucket, id, { folderPrefix: config.cloudinary.folderPrefix, ownerId });
      await cloudinary.uploader.destroy(spec.publicId, { resource_type: 'image', type: spec.deliveryType, invalidate: true });
    },
  });
}
