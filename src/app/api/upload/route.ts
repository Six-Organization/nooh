import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/lib/upload-limits";

// Upload disimpan di disk server, disajikan di URL `/uploads/<folder>/<nama>`.
// Produksi (VPS): UPLOAD_DIR=/srv/nooh/uploads, dilayani langsung oleh Caddy.
// Lokal (dev): default `public/uploads` → dilayani `next dev`.
// `turbopackIgnore`: folder data runtime, jangan ikut di-trace ke output build.
const UPLOAD_DIR =
  process.env.UPLOAD_DIR ||
  path.join(/* turbopackIgnore: true */ process.cwd(), "public", "uploads");

const FOLDERS = new Set(["products", "testimonials"]);

// Ekstensi di-whitelist (tanpa svg/html) supaya file yang disajikan aman.
const IMAGE_EXT = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif"]);
const VIDEO_EXT = new Set(["mp4", "webm", "mov", "m4v"]);
const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Tidak diizinkan." }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get("file");
  const folderRaw = form.get("folder");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File tidak ditemukan." }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "File kosong." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: `File terlalu besar (maks ${MAX_UPLOAD_LABEL}).` },
      { status: 413 }
    );
  }

  const isImage = file.type.startsWith("image/");
  const isVideo = file.type.startsWith("video/");
  const nameExt = path.extname(file.name).slice(1).toLowerCase();
  const ext = MIME_EXT[file.type] ?? nameExt;
  const allowed = isImage ? IMAGE_EXT : isVideo ? VIDEO_EXT : null;
  if (!allowed || !allowed.has(ext)) {
    return NextResponse.json(
      { error: "File harus berupa gambar (jpg/png/webp/gif/avif) atau video (mp4/webm/mov)." },
      { status: 400 }
    );
  }

  // Folder di-whitelist agar tidak sembarang path.
  const folder =
    typeof folderRaw === "string" && FOLDERS.has(folderRaw) ? folderRaw : "products";

  const base = path
    .basename(file.name, path.extname(file.name))
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 60) || "file";
  const filename = `${Date.now()}-${randomBytes(4).toString("hex")}-${base}.${ext}`;

  const dir = path.join(UPLOAD_DIR, folder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));

  return NextResponse.json({
    url: `/uploads/${folder}/${filename}`,
    kind: isVideo ? "VIDEO" : "PHOTO",
  });
}
