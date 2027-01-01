// Pictures are stored in Cloudflare R2 and reached only through worker/index.ts, on the same address as the site.
import { supabase } from './supabase';

export const publicPhoto = (name: string) => (/^https?:\/\//i.test(name) ? name : `/img/${name}`);
// The small copy for cards and thumbnails. Uses Cloudinary's on-the-fly WebP transform for Cloudinary URLs.
export const smallPhoto = (url: string) =>
  url.includes('res.cloudinary.com/') && url.includes('/image/upload/')
    ? url.replace('/image/upload/', '/image/upload/w_640,f_webp,q_75/')
    : `${url}?small`;

// Masking of names and tags in screenshots is switched off for now. Set to true to bring back the
// "check this picture" step for sellers and the "Hide text" button for staff.
export const MASKING = false;

// The picture as a JPEG (the only type the store accepts), with nothing hidden.
// With `max`, it is shrunk so neither side is longer than that.
export async function toJpeg(file: Blob, max?: number): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = max ? Math.min(1, max / Math.max(image.width, image.height)) : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('Could not read the picture.'))), 'image/jpeg', 0.9));
}

type Result = { data: Blob | null; error: { message: string } | null };

async function call(method: string, path: string, body?: Blob): Promise<Result> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  try {
    const response = await fetch(`/api/v1/media/${path}`, { method, body, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const type = response.headers.get('Content-Type') ?? '';
    if (response.ok && method === 'GET' && type.startsWith('image/')) return { data: await response.blob(), error: null };
    const answer = type.includes('json') ? ((await response.json()) as { ok?: boolean; error?: string }) : null;
    if (answer?.ok) return { data: null, error: null };
    return { data: null, error: { message: answer?.error ?? 'Photo storage is not available.' } };
  } catch {
    return { data: null, error: { message: 'Could not reach photo storage. Check your connection.' } };
  }
}

export const uploadOriginal = (path: string, blob: Blob) => call('PUT', `originals/${path}`, blob);
export const downloadOriginal = (path: string) => call('GET', `originals/${path}`);
export const deleteOriginal = (path: string) => call('DELETE', `originals/${path}`);
export const uploadPublic = (name: string, blob: Blob) => call('PUT', `public/${name}`, blob);
export const avatarUrl = (name: string) => (/^https?:\/\//i.test(name) ? name : `/img/avatars/${name}.jpg`);
export const uploadAvatar = (name: string, blob: Blob) => call('PUT', `avatars/${name}.jpg`, blob);
// only a picture you have replaced or removed
export const deleteAvatar = (name: string) => call('DELETE', `avatars/${name}.jpg`);
// pictures sent in a chat; the Worker hands one out only to the people who can read that chat
export const uploadChatPhoto = (name: string, blob: Blob) => call('PUT', `chat/${name}.jpg`, blob);
export const chatPhoto = (name: string) => call('GET', `chat/${name}.jpg`);
// allowed only after the database has stopped using the copy (deleted, rejected or replaced)
export const deletePublic = (name: string) => call('DELETE', `public/${name}`);

// After a listing or photo is deleted: takes the pictures off the bucket. Returns how many could not be removed.
// shortcut: a failed removal is not retried, add a cleanup job if leftovers ever matter.
export async function deleteFiles(photos: { original_path: string; public_path: string | null }[]) {
  const results = await Promise.all(photos.flatMap((p) => [deleteOriginal(p.original_path), ...(p.public_path ? [deletePublic(p.public_path)] : [])]));
  return results.filter((r) => r.error).length;
}

// Staff only: publishes pictures uploaded before photos stopped needing approval. Returns how many failed.
export async function publishWaiting(photos: { id: number; original_path: string }[]) {
  let failed = 0;
  for (const photo of photos) {
    const original = await downloadOriginal(photo.original_path);
    const name = `${crypto.randomUUID()}.jpg`;
    if (!original.data || (await uploadPublic(name, original.data)).error) failed++;
    else if ((await supabase?.rpc('review_photo', { p_id: photo.id, p_approve: true, p_public_path: name }))?.error) failed++;
  }
  return failed;
}
