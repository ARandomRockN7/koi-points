export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const PHOTO_MAX_CHARS = 300000;
export const DECLINE_PHOTO_LIMIT = 3;

const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export const isPhotoDataUrl = (v: unknown): v is string =>
  typeof v === 'string' && PHOTO_RE.test(v) && v.length <= PHOTO_MAX_CHARS;

/** Compress a photo for storage, keeping the original shape. */
export async function preparePhoto(file: File, maxSide = 960) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Use a JPEG, PNG, or WebP photo.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let quality = 0.86;
  let photo = canvas.toDataURL('image/jpeg', quality);
  while (photo.length > PHOTO_MAX_CHARS && quality > 0.45) {
    quality -= 0.12;
    photo = canvas.toDataURL('image/jpeg', quality);
  }
  if (photo.length > PHOTO_MAX_CHARS) throw new Error('That photo is too large. Choose a smaller image.');
  return photo;
}

export function declinePhotos(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isPhotoDataUrl) : [];
  } catch {
    return [];
  }
}
