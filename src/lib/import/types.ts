// Tipe bersama untuk impor Excel (dipakai parser, penerap, API, dan UI).

export type Size = "KECIL" | "SEDANG" | "BESAR";
export type ProductType = "COMPONENT" | "ALAS" | "PACKING" | "BUNDLE";
export type FieldKind = "SELECT" | "TEXT";

/** Satu masalah di file: sheet + nomor baris Excel (null = masalah umum). */
export type ImportIssue = { sheet: string; row: number | null; message: string };

/** Ringkasan per sheet: berapa baris baru / diperbarui. */
export type ImportSummaryRow = {
  sheet: string;
  label: string;
  baru: number;
  diperbarui: number;
  note?: string;
};

export type ImportResult = {
  ok: boolean; // true = tidak ada masalah
  dryRun: boolean;
  applied: boolean; // true = sudah tertulis ke database
  issues: ImportIssue[];
  summary: ImportSummaryRow[];
};

export type LeadTierRow = { row: number; nama: string; minQty: number; maxQty: number | null; days: number };
export type QtyTierRow = {
  row: number;
  nama: string;
  minQty: number;
  maxQty: number | null;
  unitPrice: number;
  leadDays: number;
};

/** `null` pada kolom opsional = sel dikosongkan = "jangan ubah" (saat update). */
export type ProductRow = {
  row: number;
  nama: string;
  tipe: ProductType | null;
  hpp: number | null;
  hargaJual: number | null;
  stok: number | null;
  ukuran: Size | null;
  kategori: string[] | null;
  jenisKatalog: string | null; // nama/slug; "-" = tanpa jenis
  deskripsi: string | null;
  urlFoto: string | null;
};

export type CategoryRow = { row: number; nama: string };

export type CatalogTypeRow = {
  row: number;
  nama: string;
  slug: string;
  deskripsi: string | null;
  urlFoto: string | null;
  urutan: number | null;
  aktif: boolean | null;
};

export type FieldRow = {
  row: number;
  nama: string;
  tipe: FieldKind | null;
  wajib: boolean | null;
  urutan: number | null;
  opsi: string[] | null;
};

export type RakitTypeRow = {
  row: number;
  nama: string;
  slug: string;
  deskripsi: string | null;
  urutan: number | null;
  aktif: boolean | null;
  produk: string[] | null;
  personalisasi: string[] | null;
};

export type CapacityRow = { row: number; alas: Size; packing: Size; kapasitas: number };

export type Parsed = {
  categories: CategoryRow[];
  catalogTypes: CatalogTypeRow[];
  products: ProductRow[];
  leadTiers: Map<string, LeadTierRow[]>; // kunci = nama produk ternormalisasi
  qtyTiers: Map<string, QtyTierRow[]>;
  fields: FieldRow[];
  rakitTypes: RakitTypeRow[];
  capacity: CapacityRow[];
  pickupBufferDays: { row: number; value: number } | null;
};

/** Nama sheet yang dikenali impor. */
export const SHEETS = {
  kategori: "Kategori",
  jenisKatalog: "JenisKatalog",
  produk: "Produk",
  waktuAlas: "WaktuAlas",
  jenjangBundle: "JenjangBundle",
  personalisasi: "Personalisasi",
  jenisRakit: "JenisRakit",
  kapasitas: "Kapasitas",
  pengaturan: "Pengaturan",
} as const;

/** Kunci pencocokan nama: abaikan huruf besar/kecil & spasi ganda. */
export function nameKey(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}
