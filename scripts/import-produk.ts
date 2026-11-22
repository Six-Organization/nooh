/**
 * Import data produk dari file Excel (template-produk-noh.xlsx) ke database.
 *
 * Jalankan:  npm run import:produk -- <file.xlsx> [--dry]
 *   --dry  : hanya validasi & tampilkan ringkasan, TIDAK menulis ke DB.
 *
 * Membaca 3 sheet: Produk, WaktuAlas (tier ALAS), JenjangBundle (tier BUNDLE).
 * Bersifat upsert: produk dengan nama sama akan diperbarui (tier & kategori
 * di-replace). Validasi mengikuti aturan yang sama dengan form admin.
 */
import "dotenv/config";
import path from "node:path";
import process from "node:process";
import ExcelJS from "exceljs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

type ProductType = "COMPONENT" | "ALAS" | "PACKING" | "BUNDLE";
type Size = "KECIL" | "SEDANG" | "BESAR";
const TYPES: ProductType[] = ["COMPONENT", "ALAS", "PACKING", "BUNDLE"];
const SIZES: Size[] = ["KECIL", "SEDANG", "BESAR"];

type LeadTier = { minQty: number; maxQty: number | null; days: number };
type QtyTier = {
  minQty: number;
  maxQty: number | null;
  unitPrice: number;
  leadDays: number;
};
type ProductRow = {
  nama: string;
  tipe: ProductType;
  hpp: number;
  hargaJual: number | null;
  stok: number;
  ukuran: Size | null;
  kategori: string[];
  urlFoto: string | null;
  leadTimeTiers: LeadTier[];
  quantityTiers: QtyTier[];
};

/* ------------------------------- util baca ------------------------------- */

function cellVal(v: ExcelJS.CellValue): unknown {
  if (v && typeof v === "object") {
    if ("result" in v) return (v as { result: unknown }).result;
    if ("text" in v) return (v as { text: unknown }).text;
    if ("richText" in v)
      return (v as { richText: { text: string }[] }).richText
        .map((t) => t.text)
        .join("");
  }
  return v;
}

function readSheet(
  wb: ExcelJS.Workbook,
  name: string
): Record<string, unknown>[] {
  const ws = wb.getWorksheet(name);
  if (!ws) return [];
  const headers: string[] = [];
  ws.getRow(1).eachCell((cell, col) => {
    headers[col] = String(cellVal(cell.value) ?? "").trim();
  });
  const out: Record<string, unknown>[] = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj: Record<string, unknown> = {};
    let hasData = false;
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      const key = headers[col];
      if (!key) return; // kolom tanpa header (mis. kolom catatan) diabaikan
      const v = cellVal(cell.value);
      obj[key] = v;
      if (v !== null && v !== undefined && String(v).trim() !== "")
        hasData = true;
    });
    if (hasData) out.push(obj);
  });
  return out;
}

function toStr(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}
function toNum(v: unknown): number | null {
  const s = toStr(v);
  if (s === "") return null;
  const n = Number(s.replace(/[.,]\s*$/, ""));
  return Number.isFinite(n) ? n : NaN;
}

/* ------------------------------ validasi tier ---------------------------- */

function validateQtyTiers(nama: string, tiers: QtyTier[], errs: string[]) {
  if (tiers.length === 0) {
    errs.push(`BUNDLE "${nama}": wajib punya minimal 1 jenjang (sheet JenjangBundle).`);
    return;
  }
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  if (sorted[0].minQty !== 1)
    errs.push(`BUNDLE "${nama}": jenjang pertama harus mulai dari 1 pcs.`);
  const open = sorted.filter((t) => t.maxQty == null);
  if (open.length !== 1)
    errs.push(`BUNDLE "${nama}": harus tepat satu jenjang tanpa batas atas (maksPcs kosong).`);
  if (sorted[sorted.length - 1].maxQty != null)
    errs.push(`BUNDLE "${nama}": jenjang tanpa batas atas harus paling akhir.`);
  for (let i = 0; i < sorted.length - 1; i++) {
    const cur = sorted[i];
    const next = sorted[i + 1];
    if (cur.maxQty == null) {
      errs.push(`BUNDLE "${nama}": hanya jenjang terakhir yang boleh tanpa batas atas.`);
      break;
    }
    if (next.minQty !== cur.maxQty + 1)
      errs.push(
        `BUNDLE "${nama}": jenjang harus nyambung — setelah ${cur.maxQty} pcs harus mulai ${cur.maxQty + 1}.`
      );
  }
}

/* --------------------------------- main ---------------------------------- */

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const fileArg = args.find((a) => !a.startsWith("--"));
  if (!fileArg) {
    console.error("Pemakaian: npm run import:produk -- <file.xlsx> [--dry]");
    process.exit(1);
  }
  const filePath = path.resolve(fileArg);
  console.log(`📄 Membaca: ${filePath}${dry ? "  (DRY RUN)" : ""}`);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);

  const produkRaw = readSheet(wb, "Produk");
  const waktuRaw = readSheet(wb, "WaktuAlas");
  const jenjangRaw = readSheet(wb, "JenjangBundle");

  const errs: string[] = [];

  // Kelompokkan tier per nama produk.
  const leadByName = new Map<string, LeadTier[]>();
  waktuRaw.forEach((r, i) => {
    const nama = toStr(r.namaProduk);
    const min = toNum(r.minPcs);
    const maks = toNum(r.maksPcs);
    const hari = toNum(r.hari);
    if (!nama) return;
    if (!Number.isInteger(min as number) || (min as number) < 1)
      errs.push(`WaktuAlas baris ${i + 2}: minPcs harus bilangan ≥ 1.`);
    if (maks !== null && (!Number.isInteger(maks) || (maks as number) < (min as number)))
      errs.push(`WaktuAlas baris ${i + 2}: maksPcs harus ≥ minPcs (atau kosong).`);
    if (!Number.isInteger(hari as number) || (hari as number) < 0)
      errs.push(`WaktuAlas baris ${i + 2}: hari tidak valid.`);
    const list = leadByName.get(nama) ?? [];
    list.push({ minQty: min as number, maxQty: maks, days: hari as number });
    leadByName.set(nama, list);
  });

  const qtyByName = new Map<string, QtyTier[]>();
  jenjangRaw.forEach((r, i) => {
    const nama = toStr(r.namaProduk);
    const min = toNum(r.minPcs);
    const maks = toNum(r.maksPcs);
    const harga = toNum(r.hargaPerPcs);
    const lead = toNum(r.leadHari);
    if (!nama) return;
    if (!Number.isInteger(min as number) || (min as number) < 1)
      errs.push(`JenjangBundle baris ${i + 2}: minPcs harus bilangan ≥ 1.`);
    if (maks !== null && (!Number.isInteger(maks) || (maks as number) < (min as number)))
      errs.push(`JenjangBundle baris ${i + 2}: maksPcs harus ≥ minPcs (atau kosong).`);
    if (!Number.isFinite(harga as number) || (harga as number) <= 0)
      errs.push(`JenjangBundle baris ${i + 2}: hargaPerPcs harus > 0.`);
    if (!Number.isInteger(lead as number) || (lead as number) < 0)
      errs.push(`JenjangBundle baris ${i + 2}: leadHari tidak valid.`);
    const list = qtyByName.get(nama) ?? [];
    list.push({
      minQty: min as number,
      maxQty: maks,
      unitPrice: harga as number,
      leadDays: lead as number,
    });
    qtyByName.set(nama, list);
  });

  // Parse & validasi produk.
  const products: ProductRow[] = [];
  const seenNames = new Set<string>();
  produkRaw.forEach((r, i) => {
    const line = i + 2;
    const nama = toStr(r.nama);
    if (!nama) {
      errs.push(`Produk baris ${line}: nama kosong.`);
      return;
    }
    if (seenNames.has(nama.toLowerCase()))
      errs.push(`Produk baris ${line}: nama "${nama}" ganda.`);
    seenNames.add(nama.toLowerCase());

    const tipe = toStr(r.tipe).toUpperCase() as ProductType;
    if (!TYPES.includes(tipe))
      errs.push(`Produk baris ${line}: tipe "${r.tipe}" tidak valid (COMPONENT/ALAS/PACKING/BUNDLE).`);

    const hpp = toNum(r.hpp);
    if (!Number.isFinite(hpp as number) || (hpp as number) < 0)
      errs.push(`Produk baris ${line}: hpp tidak valid.`);
    const stok = toNum(r.stok) ?? 0;

    const ukuranRaw = toStr(r.ukuran).toUpperCase();
    const ukuran = ukuranRaw ? (ukuranRaw as Size) : null;
    if (ukuran && !SIZES.includes(ukuran))
      errs.push(`Produk baris ${line}: ukuran "${r.ukuran}" tidak valid.`);
    if ((tipe === "COMPONENT" || tipe === "PACKING") && !ukuran)
      errs.push(`Produk baris ${line}: ${tipe} wajib punya ukuran.`);

    const kategori = toStr(r.kategori)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const urlFoto = toStr(r.urlFoto) || null;

    const leadTimeTiers = tipe === "ALAS" ? leadByName.get(nama) ?? [] : [];
    const quantityTiers = tipe === "BUNDLE" ? qtyByName.get(nama) ?? [] : [];

    let hargaJual = toNum(r.hargaJual);
    if (tipe === "BUNDLE") {
      validateQtyTiers(nama, quantityTiers, errs);
      // Bundle: harga jual otomatis = jenjang termurah; ukuran diabaikan.
      if (quantityTiers.length)
        hargaJual = Math.min(...quantityTiers.map((t) => t.unitPrice));
    } else {
      if (!Number.isFinite(hargaJual as number) || (hargaJual as number) < 0)
        errs.push(`Produk baris ${line}: hargaJual tidak valid.`);
    }

    products.push({
      nama,
      tipe,
      hpp: hpp as number,
      hargaJual: hargaJual as number,
      stok,
      ukuran: tipe === "BUNDLE" ? null : ukuran,
      kategori,
      urlFoto,
      leadTimeTiers,
      quantityTiers,
    });
  });

  // Tier yang namaProduk-nya tidak ada di sheet Produk = peringatan.
  const names = new Set(products.map((p) => p.nama));
  for (const n of leadByName.keys())
    if (!names.has(n))
      errs.push(`WaktuAlas: produk "${n}" tidak ada di sheet Produk.`);
  for (const n of qtyByName.keys())
    if (!names.has(n))
      errs.push(`JenjangBundle: produk "${n}" tidak ada di sheet Produk.`);

  // Ringkasan
  const byType = (t: ProductType) => products.filter((p) => p.tipe === t).length;
  console.log(
    `\n📦 Terbaca: ${products.length} produk ` +
      `(COMPONENT ${byType("COMPONENT")}, ALAS ${byType("ALAS")}, ` +
      `PACKING ${byType("PACKING")}, BUNDLE ${byType("BUNDLE")}), ` +
      `${waktuRaw.length} baris WaktuAlas, ${jenjangRaw.length} baris JenjangBundle.`
  );

  if (errs.length) {
    console.error(`\n❌ ${errs.length} masalah ditemukan — tidak ada yang disimpan:\n`);
    errs.forEach((e) => console.error("  • " + e));
    process.exit(1);
  }
  console.log("✅ Validasi lolos.");

  if (dry) {
    console.log("🔎 DRY RUN — tidak menulis ke database.");
    return;
  }

  // ------------------------------ tulis ke DB -----------------------------
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  let created = 0;
  let updated = 0;
  try {
    for (const p of products) {
      // Pastikan kategori ada, kumpulkan id.
      const catIds: number[] = [];
      for (const name of p.kategori) {
        const cat = await prisma.category.upsert({
          where: { name },
          create: { name },
          update: {},
        });
        catIds.push(cat.id);
      }

      const existing = await prisma.product.findFirst({
        where: { name: p.nama },
        select: { id: true },
      });

      const base = {
        name: p.nama,
        hpp: p.hpp,
        sellPrice: p.hargaJual ?? 0,
        stock: p.stok,
        imageUrl: p.urlFoto,
        size: p.ukuran,
        type: p.tipe,
        isBase: p.tipe === "ALAS",
      };

      if (existing) {
        await prisma.product.update({
          where: { id: existing.id },
          data: {
            ...base,
            categories: { set: catIds.map((id) => ({ id })) },
            leadTimeTiers: {
              deleteMany: {},
              create: p.leadTimeTiers.map((t) => ({
                minQty: t.minQty,
                maxQty: t.maxQty,
                days: t.days,
              })),
            },
            quantityTiers: {
              deleteMany: {},
              create: p.quantityTiers.map((t) => ({
                minQty: t.minQty,
                maxQty: t.maxQty,
                unitPrice: t.unitPrice,
                leadDays: t.leadDays,
              })),
            },
          },
        });
        updated++;
      } else {
        await prisma.product.create({
          data: {
            ...base,
            categories: { connect: catIds.map((id) => ({ id })) },
            leadTimeTiers: {
              create: p.leadTimeTiers.map((t) => ({
                minQty: t.minQty,
                maxQty: t.maxQty,
                days: t.days,
              })),
            },
            quantityTiers: {
              create: p.quantityTiers.map((t) => ({
                minQty: t.minQty,
                maxQty: t.maxQty,
                unitPrice: t.unitPrice,
                leadDays: t.leadDays,
              })),
            },
          },
        });
        created++;
      }
    }
    console.log(`\n✅ Selesai: ${created} produk baru, ${updated} diperbarui.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("\n💥 Gagal import:", e instanceof Error ? e.message : e);
  process.exit(1);
});
