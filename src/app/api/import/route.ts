import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAuthenticated } from "@/lib/auth";
import { parseWorkbook } from "@/lib/import/parse";
import { runImport } from "@/lib/import/apply";
import type { ImportResult } from "@/lib/import/types";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024; // 5MB — cukup untuk ribuan baris

/**
 * Impor data dari Excel. Form-data: `file` (.xlsx) dan `dry` ("1" = hanya periksa,
 * tidak menulis ke database). Admin saja.
 */
export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Tidak diizinkan." }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get("file");
  const dry = form.get("dry") !== "0";

  if (!(file instanceof File) || file.size === 0)
    return NextResponse.json({ error: "Pilih file Excel (.xlsx) dulu." }, { status: 400 });
  if (!file.name.toLowerCase().endsWith(".xlsx"))
    return NextResponse.json(
      { error: "File harus berformat .xlsx (Excel). Simpan ulang dari Excel sebagai .xlsx." },
      { status: 400 }
    );
  if (file.size > MAX_BYTES)
    return NextResponse.json({ error: "File terlalu besar (maks 5MB)." }, { status: 413 });

  let parsedResult;
  try {
    parsedResult = await parseWorkbook(await file.arrayBuffer());
  } catch {
    return NextResponse.json(
      { error: "File tidak bisa dibaca. Pastikan ini file Excel (.xlsx) yang tidak rusak / tidak diberi password." },
      { status: 400 }
    );
  }
  const { parsed, issues: formatIssues, sheetsFound } = parsedResult;

  if (sheetsFound === 0)
    return NextResponse.json(
      {
        error:
          "Tidak ada sheet yang dikenali. Pakai template dari halaman ini (nama sheet: Produk, Kategori, JenisKatalog, dst.).",
      },
      { status: 400 }
    );

  try {
    // Masalah format ikut dilaporkan, tapi tahap pencocokan tetap jalan supaya
    // admin melihat SEMUA masalah sekaligus (hemat bolak-balik).
    const outcome = await runImport(parsed, { dry: dry || formatIssues.length > 0 });
    // Baris yang sudah dilaporkan salah-format tidak perlu dilaporkan lagi
    // (pesannya akan muncul sendiri begitu format diperbaiki & diperiksa ulang).
    const flagged = new Set(formatIssues.map((i) => `${i.sheet}|${i.row}`));
    const issues = [
      ...formatIssues,
      ...outcome.issues.filter((i) => i.row === null || !flagged.has(`${i.sheet}|${i.row}`)),
    ];
    if (outcome.applied) revalidatePath("/", "layout");
    const result: ImportResult = {
      ok: issues.length === 0,
      dryRun: dry,
      applied: outcome.applied,
      issues,
      summary: outcome.summary,
    };
    return NextResponse.json(result);
  } catch (e) {
    console.error("[import]", e);
    return NextResponse.json(
      {
        error:
          "Terjadi kesalahan di server saat memproses. Tidak ada data yang tersimpan. Coba lagi, atau hubungi IT.",
      },
      { status: 500 }
    );
  }
}
