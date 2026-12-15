const MAX_MEDIA_URL_LEN = 1_150_000;
const DANGEROUS_DATA_MIME_RE =
  /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/javascript|application\/(x-)?javascript|application\/ecmascript|text\/xml|application\/xml)$/i;
const SAFE_MEDIA_MIME_RE =
  /^(image\/(png|jpeg|jpg|webp|gif|avif|bmp)|video\/(mp4|webm|quicktime|ogg|3gpp|x-matroska)|audio\/(webm|ogg|mpeg|mp3|mp4|wav|aac|x-m4a|m4a|flac))$/i;

/**
 * Validates that a media/avatar/download URL is a safe https URL, bundled asset path,
 * or non-executable base64 data URI (blocking javascript:, vbscript:, SVG/HTML payloads).
 */
export function sanitizeMediaUrl(
  raw?: string | null,
  allowDocumentData = false
): string | undefined {
  if (!raw || typeof raw !== 'string' || raw.length > MAX_MEDIA_URL_LEN) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return trimmed.length <= 512 && !trimmed.includes('..') && !/[\x00-\x1f]/.test(trimmed)
      ? trimmed
      : undefined;
  }
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      return u.protocol === 'https:' && trimmed.length <= 2048 ? trimmed : undefined;
    } catch {
      return undefined;
    }
  }
  if (/^data:/i.test(trimmed)) {
    const lower = trimmed.slice(0, 200).toLowerCase();
    const b64Idx = lower.indexOf(';base64,');
    if (b64Idx === -1) return undefined;
    const mimeAndParams = lower.slice(5, b64Idx);
    const mime = mimeAndParams.split(';')[0].trim();
    if (!mime || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime)) return undefined;
    if (DANGEROUS_DATA_MIME_RE.test(mime)) return undefined;
    if (!allowDocumentData && !SAFE_MEDIA_MIME_RE.test(mime)) return undefined;
    if (
      allowDocumentData &&
      (mime.includes('html') ||
        mime.includes('svg') ||
        mime.includes('script') ||
        mime === 'text/xml' ||
        mime === 'application/xml')
    ) {
      return undefined;
    }
    const b64Payload = trimmed.slice(b64Idx + 8);
    return b64Payload.length > 0 && /^[A-Za-z0-9+/=]+$/.test(b64Payload) ? trimmed : undefined;
  }
  return undefined;
}

/**
 * Compresses an image File/Blob to a JPEG data URL under `maxBytes`
 * so it safely fits inside Cloudflare Workers' 1 MB WebSocket frame limit.
 */
export async function compressImageFile(
  file: Blob,
  maxDimension = 1080,
  maxBytes = 550 * 1024
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image'));
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });

  if (dataUrl.length <= maxBytes) {
    return dataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image file'));
    image.src = dataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.82;
  let result = canvas.toDataURL('image/jpeg', quality);
  while (result.length > maxBytes && quality > 0.35) {
    quality -= 0.12;
    result = canvas.toDataURL('image/jpeg', quality);
  }
  return result;
}
