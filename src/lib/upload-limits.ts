// Batas upload media admin (dipakai client & server).
// Upload disimpan di disk VPS (bukan lagi Vercel Blob yang dibatasi ~4,5MB).
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "25MB";
