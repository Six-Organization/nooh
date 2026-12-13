// Kompresi media sisi-klien (browser) sebelum upload ke server (/api/upload).
// - Gambar  -> WebP (canvas), dikecilkan + kualitas dikurangi.
// - Video   -> WebM/VP8 (ffmpeg.wasm), dikecilkan resolusinya.
// Tujuan: media ringan supaya cepat & tidak nge-lag di HP lama.
//
// File ini hanya dipakai di komponen "use client" (akses API browser:
// canvas, createImageBitmap, WASM). Jangan diimpor dari server component.

import type { FFmpeg } from "@ffmpeg/ffmpeg";

/** Hasil kompresi: file baru + info ukuran sebelum/sesudah (byte). */
export type CompressResult = {
  file: File;
  beforeBytes: number;
  afterBytes: number;
};

/* ----------------------------- Gambar -> WebP ---------------------------- */

/**
 * Kecilkan + konversi gambar ke WebP.
 * @param maxDim sisi terpanjang maksimal (px). Lebih dari ini diperkecil.
 * @param quality 0..1 kualitas WebP.
 */
export async function compressImageToWebp(
  file: File,
  { maxDim = 1400, quality = 0.82 }: { maxDim?: number; quality?: number } = {}
): Promise<CompressResult> {
  // Baca gambar (hormati orientasi EXIF dari kamera HP).
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });

  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Browser tidak mendukung canvas untuk kompresi gambar.");
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/webp", quality)
  );
  if (!blob) throw new Error("Gagal mengonversi gambar ke WebP.");

  const name = renameExt(file.name, "webp");
  return {
    file: new File([blob], name, { type: "image/webp" }),
    beforeBytes: file.size,
    afterBytes: blob.size,
  };
}

/* ------------------------------ Video -> WebM ---------------------------- */

let ffmpegPromise: Promise<FFmpeg> | null = null;

/** Muat ffmpeg.wasm sekali (core single-thread dari CDN, tanpa header khusus). */
async function getFFmpeg(onLog?: (msg: string) => void): Promise<FFmpeg> {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const { FFmpeg } = await import("@ffmpeg/ffmpeg");
      const { toBlobURL } = await import("@ffmpeg/util");
      const ffmpeg = new FFmpeg();
      if (onLog) ffmpeg.on("log", ({ message }) => onLog(message));
      // Core single-thread: tidak butuh SharedArrayBuffer / header COOP-COEP.
      const base = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd";
      await ffmpeg.load({
        coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
      });
      return ffmpeg;
    })().catch((e) => {
      ffmpegPromise = null; // biar bisa dicoba lagi kalau gagal muat
      throw e;
    });
  }
  return ffmpegPromise;
}

/**
 * Transcode video apa pun -> WebM (VP8 + Opus), diperkecil ke lebar maks.
 * VP8 dipilih: cepat di-encode & ringan di-decode di HP lama.
 * @param maxWidth lebar maksimal (px); video lebih kecil tidak di-upscale.
 * @param onProgress 0..1 progres encode.
 */
export async function transcodeVideoToWebm(
  file: File,
  {
    maxWidth = 1280,
    crf = 32,
    maxBitrate = "1M",
    audioBitrate = "96k",
  }: {
    maxWidth?: number;
    crf?: number;
    maxBitrate?: string;
    audioBitrate?: string;
  } = {},
  onProgress?: (ratio: number) => void
): Promise<CompressResult> {
  const ffmpeg = await getFFmpeg();
  const { fetchFile } = await import("@ffmpeg/util");

  const progressHandler = ({ progress }: { progress: number }) => {
    if (onProgress) onProgress(Math.max(0, Math.min(1, progress)));
  };
  if (onProgress) ffmpeg.on("progress", progressHandler);

  const inName = "input" + extOf(file.name, ".mp4");
  const outName = "output.webm";
  try {
    await ffmpeg.writeFile(inName, await fetchFile(file));
    await ffmpeg.exec([
      "-i",
      inName,
      // Kecilkan lebar ke maxWidth (tanpa upscale), tinggi auto genap.
      "-vf",
      `scale='min(${maxWidth},iw)':-2`,
      "-c:v",
      "libvpx",
      "-crf",
      String(crf),
      "-b:v",
      maxBitrate,
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "libopus",
      "-b:a",
      audioBitrate,
      "-y",
      outName,
    ]);
    const data = await ffmpeg.readFile(outName);
    // Salin ke buffer baru (lepas dari memori WASM & pastikan ArrayBuffer murni).
    const bytes = new Uint8Array(data as Uint8Array);
    const blob = new Blob([bytes], { type: "video/webm" });
    const out = new File([blob], renameExt(file.name, "webm"), {
      type: "video/webm",
    });
    // Bersihkan file di FS virtual.
    await ffmpeg.deleteFile(inName).catch(() => {});
    await ffmpeg.deleteFile(outName).catch(() => {});
    return { file: out, beforeBytes: file.size, afterBytes: blob.size };
  } finally {
    if (onProgress) ffmpeg.off("progress", progressHandler);
  }
}

/* ------------------------------- Helpers --------------------------------- */

function renameExt(name: string, ext: string): string {
  const base = name.replace(/\.[^.]+$/, "");
  return `${base || "media"}.${ext}`;
}

function extOf(name: string, fallback: string): string {
  const m = name.match(/\.[^.]+$/);
  return m ? m[0] : fallback;
}

/** Format byte -> "1,2 MB" untuk tampilan. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
