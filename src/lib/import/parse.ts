// Membaca file Excel (.xlsx) → data terstruktur + daftar masalah format.
// Tahap ini murni (tanpa database): hanya cek format sel & duplikat dalam file.
import ExcelJS from "exceljs";
import { slugify } from "@/lib/catalog";
import {
  SHEETS,
  nameKey,
  type CapacityRow,
  type CatalogTypeRow,
  type FieldKind,
  type FieldRow,
  type ImportIssue,
  type LeadTierRow,
  type Parsed,
  type ProductRow,
  type ProductType,
  type QtyTierRow,
  type RakitTypeRow,
  type Size,
} from "./types";

const TYPES: ProductType[] = ["COMPONENT", "ALAS", "PACKING", "BUNDLE"];
const SIZES: Size[] = ["KECIL", "SEDANG", "BESAR"];

/* ------------------------------ baca sel -------------------------------- */

function cellValue(v: ExcelJS.CellValue): unknown {
  if (v && typeof v === "object") {
    if ("result" in v) return (v as { result: unknown }).result;
    if ("richText" in v)
      return (v as { richText: { text: string }[] }).richText
        .map((t) => t.text)
        .join("");
    if ("text" in v) return (v as { text: unknown }).text; // hyperlink
    if (v instanceof Date) return v.toISOString();
  }
  return v;
}

/** Judul kolom dinormalkan: "Harga Jual" / "hargaJual" / "harga_jual" → "hargajual". */
function headerKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

type RawRow = { row: number; cells: Map<string, string> };

function readSheet(wb: ExcelJS.Workbook, name: string): RawRow[] | null {
  const ws = wb.worksheets.find(
    (w) => w.name.trim().toLowerCase() === name.toLowerCase()
  );
  if (!ws) return null;
  const headers: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const raw = cellValue(cell.value);
    headers[col] = headerKey(raw == null ? "" : String(raw));
  });
  const out: RawRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const cells = new Map<string, string>();
    let hasData = false;
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      const key = headers[col];
      if (!key) return; // kolom tanpa judul (catatan) diabaikan
      const v = cellValue(cell.value);
      const str = v == null ? "" : String(v).trim();
      if (str !== "") {
        cells.set(key, str);
        hasData = true;
      }
    });
    if (hasData) out.push({ row: rowNumber, cells });
  });
  return out;
}

/** Angka bulat: terima "150000", "150.000", "Rp 150.000", 150000. */
function parseInt0(raw: string | undefined): number | null | typeof NaN {
  if (raw === undefined) return null;
  let s = raw.replace(/rp/gi, "").replace(/\s/g, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
  if (!/^-?\d+(\.0+)?$/.test(s)) return NaN;
  return Number(s);
}

function parseBool(raw: string | undefined): boolean | null | "bad" {
  if (raw === undefined) return null;
  const s = raw.toLowerCase();
  if (["ya", "y", "yes", "true", "1", "aktif", "ok"].includes(s)) return true;
  if (["tidak", "t", "no", "false", "0", "nonaktif", "off"].includes(s))
    return false;
  return "bad";
}

function parseList(raw: string | undefined): string[] | null {
  if (raw === undefined) return null;
  const items = raw
    .split(/[;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length ? items : null;
}

/** Kategori boleh dipisah koma atau titik koma. */
function parseCategoryList(raw: string | undefined): string[] | null {
  if (raw === undefined) return null;
  const items = raw
    .split(/[;,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length ? items : null;
}

function parseSize(raw: string | undefined): Size | null | "bad" {
  if (raw === undefined) return null;
  const s = raw.toUpperCase();
  return (SIZES as string[]).includes(s) ? (s as Size) : "bad";
}

function isUrl(s: string): boolean {
  return s.startsWith("/") || /^https?:\/\//i.test(s);
}

/* -------------------------------- parse --------------------------------- */

export async function parseWorkbook(
  buffer: Buffer | ArrayBuffer
): Promise<{ parsed: Parsed; issues: ImportIssue[]; sheetsFound: number }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as ArrayBuffer);

  const issues: ImportIssue[] = [];
  const bad = (sheet: string, row: number | null, message: string) =>
    issues.push({ sheet, row, message });

  const parsed: Parsed = {
    categories: [],
    catalogTypes: [],
    products: [],
    leadTiers: new Map(),
    qtyTiers: new Map(),
    fields: [],
    rakitTypes: [],
    capacity: [],
    pickupBufferDays: null,
  };
  let sheetsFound = 0;

  /** Helper angka opsional (≥ min) — null kalau kosong, melapor kalau salah. */
  const optInt = (
    sheet: string,
    r: RawRow,
    key: string,
    label: string,
    min = 0
  ): number | null => {
    const v = parseInt0(r.cells.get(key));
    if (v === null) return null;
    if (Number.isNaN(v) || (v as number) < min) {
      bad(sheet, r.row, `${label} harus bilangan bulat ≥ ${min} (isi: "${r.cells.get(key)}").`);
      return null;
    }
    return v as number;
  };
  const optBool = (sheet: string, r: RawRow, key: string, label: string) => {
    const v = parseBool(r.cells.get(key));
    if (v === "bad") {
      bad(sheet, r.row, `${label} harus YA atau TIDAK (isi: "${r.cells.get(key)}").`);
      return null;
    }
    return v;
  };
  const optUrl = (sheet: string, r: RawRow, key: string): string | null => {
    const v = r.cells.get(key);
    if (v === undefined) return null;
    if (!isUrl(v)) {
      bad(
        sheet,
        r.row,
        `urlFoto harus alamat gambar (diawali / atau https://), bukan "${v}". Foto bisa diunggah belakangan lewat Admin → Produk.`
      );
      return null;
    }
    return v;
  };

  /* --- Kategori --- */
  const kat = readSheet(wb, SHEETS.kategori);
  if (kat) {
    sheetsFound++;
    const seen = new Set<string>();
    for (const r of kat) {
      const nama = r.cells.get("nama");
      if (!nama) {
        bad(SHEETS.kategori, r.row, "nama kosong.");
        continue;
      }
      if (seen.has(nameKey(nama))) {
        bad(SHEETS.kategori, r.row, `kategori "${nama}" ganda di sheet ini.`);
        continue;
      }
      seen.add(nameKey(nama));
      parsed.categories.push({ row: r.row, nama });
    }
  }

  /* --- Jenis katalog --- */
  const jk = readSheet(wb, SHEETS.jenisKatalog);
  if (jk) {
    sheetsFound++;
    const seen = new Set<string>();
    for (const r of jk) {
      const S = SHEETS.jenisKatalog;
      const nama = r.cells.get("nama");
      if (!nama) {
        bad(S, r.row, "nama kosong.");
        continue;
      }
      const slug = slugify(r.cells.get("slug") || nama);
      if (!slug) {
        bad(S, r.row, `slug untuk "${nama}" tidak valid.`);
        continue;
      }
      if (slug === "lainnya") {
        bad(S, r.row, `slug "lainnya" dipakai sistem, pilih nama/slug lain.`);
        continue;
      }
      if (seen.has(slug)) {
        bad(S, r.row, `jenis "${nama}" (slug ${slug}) ganda di sheet ini.`);
        continue;
      }
      seen.add(slug);
      const row: CatalogTypeRow = {
        row: r.row,
        nama,
        slug,
        deskripsi: r.cells.get("deskripsi") ?? null,
        urlFoto: optUrl(S, r, "urlfoto"),
        urutan: optInt(S, r, "urutan", "urutan", -9999),
        aktif: optBool(S, r, "aktif", "aktif"),
      };
      parsed.catalogTypes.push(row);
    }
  }

  /* --- Produk --- */
  const prod = readSheet(wb, SHEETS.produk);
  if (prod) {
    sheetsFound++;
    const S = SHEETS.produk;
    const seen = new Set<string>();
    for (const r of prod) {
      const nama = r.cells.get("nama");
      if (!nama) {
        bad(S, r.row, "nama kosong.");
        continue;
      }
      if (seen.has(nameKey(nama))) {
        bad(S, r.row, `produk "${nama}" ganda di sheet ini (nama harus unik).`);
        continue;
      }
      seen.add(nameKey(nama));

      let tipe: ProductType | null = null;
      const tipeRaw = r.cells.get("tipe");
      if (tipeRaw !== undefined) {
        const t = tipeRaw.toUpperCase();
        if ((TYPES as string[]).includes(t)) tipe = t as ProductType;
        else
          bad(S, r.row, `tipe "${tipeRaw}" tidak valid (COMPONENT / ALAS / PACKING / BUNDLE).`);
      }
      const ukuran = parseSize(r.cells.get("ukuran"));
      if (ukuran === "bad")
        bad(S, r.row, `ukuran "${r.cells.get("ukuran")}" tidak valid (KECIL / SEDANG / BESAR).`);

      const row: ProductRow = {
        row: r.row,
        nama,
        tipe,
        hpp: optInt(S, r, "hpp", "hpp"),
        hargaJual: optInt(S, r, "hargajual", "hargaJual"),
        stok: optInt(S, r, "stok", "stok"),
        ukuran: ukuran === "bad" ? null : ukuran,
        kategori: parseCategoryList(r.cells.get("kategori")),
        jenisKatalog: r.cells.get("jeniskatalog") ?? null,
        deskripsi: r.cells.get("deskripsi") ?? null,
        urlFoto: optUrl(S, r, "urlfoto"),
      };
      parsed.products.push(row);
    }
  }

  /* --- WaktuAlas --- */
  const wa = readSheet(wb, SHEETS.waktuAlas);
  if (wa) {
    sheetsFound++;
    const S = SHEETS.waktuAlas;
    for (const r of wa) {
      const nama = r.cells.get("namaproduk");
      if (!nama) {
        bad(S, r.row, "namaProduk kosong.");
        continue;
      }
      const before = issues.length;
      const min = optInt(S, r, "minpcs", "minPcs", 1);
      const maks = optInt(S, r, "makspcs", "maksPcs", 1);
      const hari = optInt(S, r, "hari", "hari");
      if (issues.length > before) continue;
      if (min === null || hari === null) {
        bad(S, r.row, "minPcs dan hari wajib diisi.");
        continue;
      }
      if (maks !== null && maks < min) {
        bad(S, r.row, "maksPcs harus ≥ minPcs (atau kosongkan = tanpa batas atas).");
        continue;
      }
      const list = parsed.leadTiers.get(nameKey(nama)) ?? [];
      list.push({ row: r.row, nama, minQty: min, maxQty: maks, days: hari } satisfies LeadTierRow);
      parsed.leadTiers.set(nameKey(nama), list);
    }
  }

  /* --- JenjangBundle --- */
  const jb = readSheet(wb, SHEETS.jenjangBundle);
  if (jb) {
    sheetsFound++;
    const S = SHEETS.jenjangBundle;
    for (const r of jb) {
      const nama = r.cells.get("namaproduk");
      if (!nama) {
        bad(S, r.row, "namaProduk kosong.");
        continue;
      }
      const before = issues.length;
      const min = optInt(S, r, "minpcs", "minPcs", 1);
      const maks = optInt(S, r, "makspcs", "maksPcs", 1);
      const harga = optInt(S, r, "hargaperpcs", "hargaPerPcs", 1);
      const lead = optInt(S, r, "leadhari", "leadHari");
      if (issues.length > before) continue;
      if (min === null || harga === null || lead === null) {
        bad(S, r.row, "minPcs, hargaPerPcs, dan leadHari wajib diisi.");
        continue;
      }
      if (maks !== null && maks < min) {
        bad(S, r.row, "maksPcs harus ≥ minPcs (atau kosongkan = tanpa batas atas).");
        continue;
      }
      const list = parsed.qtyTiers.get(nameKey(nama)) ?? [];
      list.push({
        row: r.row,
        nama,
        minQty: min,
        maxQty: maks,
        unitPrice: harga,
        leadDays: lead,
      } satisfies QtyTierRow);
      parsed.qtyTiers.set(nameKey(nama), list);
    }
  }

  /* --- Personalisasi --- */
  const pers = readSheet(wb, SHEETS.personalisasi);
  if (pers) {
    sheetsFound++;
    const S = SHEETS.personalisasi;
    const seen = new Set<string>();
    for (const r of pers) {
      const nama = r.cells.get("nama");
      if (!nama) {
        bad(S, r.row, "nama kosong.");
        continue;
      }
      if (seen.has(nameKey(nama))) {
        bad(S, r.row, `field "${nama}" ganda di sheet ini.`);
        continue;
      }
      seen.add(nameKey(nama));
      let tipe: FieldKind | null = null;
      const tipeRaw = r.cells.get("tipe");
      if (tipeRaw !== undefined) {
        const t = tipeRaw.toUpperCase();
        if (["SELECT", "PILIHAN"].includes(t)) tipe = "SELECT";
        else if (["TEXT", "TEKS"].includes(t)) tipe = "TEXT";
        else bad(S, r.row, `tipe "${tipeRaw}" tidak valid (SELECT = pilihan, TEXT = isian bebas).`);
      }
      const row: FieldRow = {
        row: r.row,
        nama,
        tipe,
        wajib: optBool(S, r, "wajib", "wajib"),
        urutan: optInt(S, r, "urutan", "urutan", -9999),
        opsi: parseList(r.cells.get("opsi")),
      };
      parsed.fields.push(row);
    }
  }

  /* --- JenisRakit --- */
  const jr = readSheet(wb, SHEETS.jenisRakit);
  if (jr) {
    sheetsFound++;
    const S = SHEETS.jenisRakit;
    const seen = new Set<string>();
    for (const r of jr) {
      const nama = r.cells.get("nama");
      if (!nama) {
        bad(S, r.row, "nama kosong.");
        continue;
      }
      const slug = slugify(r.cells.get("slug") || nama);
      if (!slug) {
        bad(S, r.row, `slug untuk "${nama}" tidak valid.`);
        continue;
      }
      if (seen.has(slug)) {
        bad(S, r.row, `jenis rakit "${nama}" (slug ${slug}) ganda di sheet ini.`);
        continue;
      }
      seen.add(slug);
      const row: RakitTypeRow = {
        row: r.row,
        nama,
        slug,
        deskripsi: r.cells.get("deskripsi") ?? null,
        urutan: optInt(S, r, "urutan", "urutan", -9999),
        aktif: optBool(S, r, "aktif", "aktif"),
        produk: parseList(r.cells.get("produk")),
        personalisasi: parseList(r.cells.get("personalisasi")),
      };
      parsed.rakitTypes.push(row);
    }
  }

  /* --- Kapasitas --- */
  const kap = readSheet(wb, SHEETS.kapasitas);
  if (kap) {
    sheetsFound++;
    const S = SHEETS.kapasitas;
    const seen = new Set<string>();
    for (const r of kap) {
      const alas = parseSize(r.cells.get("ukuranalas"));
      const packing = parseSize(r.cells.get("ukuranpacking"));
      const cap = parseInt0(r.cells.get("kapasitas"));
      if (!alas || alas === "bad" || !packing || packing === "bad") {
        bad(S, r.row, "ukuranAlas & ukuranPacking harus KECIL / SEDANG / BESAR.");
        continue;
      }
      if (cap === null || Number.isNaN(cap) || (cap as number) < 0) {
        bad(S, r.row, "kapasitas harus bilangan bulat ≥ 0 (total poin).");
        continue;
      }
      const k = `${alas}-${packing}`;
      if (seen.has(k)) {
        bad(S, r.row, `kombinasi ${alas} × ${packing} ganda di sheet ini.`);
        continue;
      }
      seen.add(k);
      parsed.capacity.push({
        row: r.row,
        alas,
        packing,
        kapasitas: cap as number,
      } satisfies CapacityRow);
    }
  }

  /* --- Pengaturan --- */
  const set = readSheet(wb, SHEETS.pengaturan);
  if (set) {
    sheetsFound++;
    const S = SHEETS.pengaturan;
    for (const r of set) {
      const key = headerKey(r.cells.get("pengaturan") ?? "");
      if (!key) continue;
      if (key === "batasambilhari" || key === "batasambil" || key === "bataspengambilan") {
        const v = parseInt0(r.cells.get("nilai"));
        if (v === null || Number.isNaN(v) || (v as number) < 0 || (v as number) > 60)
          bad(S, r.row, "batasAmbilHari harus angka 0–60.");
        else parsed.pickupBufferDays = { row: r.row, value: v as number };
      } else {
        bad(S, r.row, `pengaturan "${r.cells.get("pengaturan")}" tidak dikenal (yang ada: batasAmbilHari).`);
      }
    }
  }

  return { parsed, issues, sheetsFound };
}
