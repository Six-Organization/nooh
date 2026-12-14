// Membuat file template Excel untuk impor. Dua mode:
//  - "kosong": hanya judul kolom (+ matriks kapasitas & pengaturan yang selalu terisi)
//  - "data"  : sama, tapi terisi data yang sudah ada di sistem (untuk dilanjutkan / cadangan)
// Sheet "Petunjuk" & "Contoh" TIDAK dibaca saat impor.
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { DEFAULT_CAPACITY_MATRIX } from "@/lib/capacity";
import { DEFAULT_PICKUP_BUFFER_DAYS } from "@/lib/leadtime";
import { SHEETS } from "./types";

type Col = { key: string; width: number; hint?: string; numeric?: boolean };

const COLS: Record<string, Col[]> = {
  [SHEETS.kategori]: [
    { key: "nama", width: 28, hint: "Wajib. Nama kategori (tag produk), mis. Dupa, Isian, Alas Sok." },
  ],
  [SHEETS.jenisKatalog]: [
    { key: "nama", width: 26, hint: "Wajib. Jenis di halaman Katalog, mis. Salin Sok, Parcel Natal." },
    { key: "slug", width: 22, hint: "Opsional. Alamat halaman (huruf kecil-tanda hubung). Kosong = dibuat dari nama." },
    { key: "deskripsi", width: 40, hint: "Opsional. Tampil di bawah judul halaman jenis." },
    { key: "urlFoto", width: 34, hint: "Opsional. Alamat foto sampul (diawali / atau https://). Kosong = pakai foto produk pertama." },
    { key: "urutan", width: 10, numeric: true, hint: "Opsional. Angka urutan tampil (kecil = lebih dulu)." },
    { key: "aktif", width: 10, hint: "YA = tampil di katalog, TIDAK = disembunyikan. Kosong = YA (baru)." },
  ],
  [SHEETS.produk]: [
    { key: "nama", width: 30, hint: "Wajib & UNIK. Dipakai sebagai kunci (juga di sheet lain)." },
    { key: "tipe", width: 14, hint: "COMPONENT = item satuan rakit · ALAS = alas parcel · PACKING = pembungkus · BUNDLE = produk jadi/katalog." },
    { key: "hpp", width: 12, numeric: true, hint: "Modal per unit (Rp), angka saja. Wajib untuk produk baru." },
    { key: "hargaJual", width: 12, numeric: true, hint: "Harga jual (Rp). BUNDLE: kosongkan (otomatis = harga jenjang termurah)." },
    { key: "stok", width: 8, numeric: true, hint: "Jumlah stok. Kosong = 0 (baru)." },
    { key: "ukuran", width: 11, hint: "KECIL / SEDANG / BESAR. Wajib untuk COMPONENT, ALAS & PACKING. BUNDLE: kosong." },
    { key: "kategori", width: 24, hint: "Boleh lebih dari satu, pisahkan dengan ; atau koma. Kategori baru dibuat otomatis." },
    { key: "jenisKatalog", width: 22, hint: "Khusus BUNDLE: nama jenis (pilih dari daftar / sheet JenisKatalog). Tulis - untuk tanpa jenis." },
    { key: "deskripsi", width: 44, hint: "Khusus BUNDLE: isi/ukuran/bahan, tampil di halaman detail." },
    { key: "urlFoto", width: 34, hint: "Opsional. Alamat foto (diawali / atau https://). Foto juga bisa diunggah belakangan lewat Admin → Produk." },
  ],
  [SHEETS.waktuAlas]: [
    { key: "namaProduk", width: 30, hint: "Harus sama dengan nama di sheet Produk (tipe ALAS)." },
    { key: "minPcs", width: 9, numeric: true },
    { key: "maksPcs", width: 9, numeric: true, hint: "Kosong = tanpa batas atas (baris terakhir)." },
    { key: "hari", width: 8, numeric: true, hint: "Estimasi hari pengerjaan." },
  ],
  [SHEETS.jenjangBundle]: [
    { key: "namaProduk", width: 30, hint: "Harus sama dengan nama di sheet Produk (tipe BUNDLE)." },
    { key: "minPcs", width: 9, numeric: true, hint: "Jenjang pertama harus mulai dari 1." },
    { key: "maksPcs", width: 9, numeric: true, hint: "Kosong = tanpa batas atas. Tepat satu baris per produk, paling akhir." },
    { key: "hargaPerPcs", width: 13, numeric: true, hint: "Harga jual per pcs di rentang ini (Rp)." },
    { key: "leadHari", width: 10, numeric: true, hint: "Minimal hari sebelum hari-H untuk jumlah ini." },
  ],
  [SHEETS.personalisasi]: [
    { key: "nama", width: 24, hint: "Wajib. Nama isian, mis. Warna Pita, Pesan Kartu." },
    { key: "tipe", width: 10, hint: "SELECT = pilih dari daftar · TEXT = isian bebas." },
    { key: "wajib", width: 9, hint: "YA = wajib diisi customer. Kosong = TIDAK (baru)." },
    { key: "urutan", width: 9, numeric: true },
    { key: "opsi", width: 46, hint: "Khusus SELECT: daftar pilihan, pisahkan dengan titik koma (;). Contoh: Merah; Emas; Hitam." },
  ],
  [SHEETS.jenisRakit]: [
    { key: "nama", width: 24, hint: "Wajib. Jenis rakit, mis. Parcel, Buket." },
    { key: "slug", width: 18, hint: "Opsional. Kosong = dibuat dari nama." },
    { key: "deskripsi", width: 36 },
    { key: "urutan", width: 9, numeric: true },
    { key: "aktif", width: 9, hint: "YA / TIDAK. Kosong = YA (baru)." },
    { key: "produk", width: 50, hint: "Nama produk yang tersedia di jenis ini (COMPONENT/ALAS/PACKING), pisahkan dengan ;. Mengganti seluruh isi. Kosong = tidak diubah." },
    { key: "personalisasi", width: 36, hint: "Nama isian personalisasi untuk jenis ini, pisahkan dengan ;. Kosong = tidak diubah." },
  ],
  [SHEETS.kapasitas]: [
    { key: "ukuranAlas", width: 13, hint: "KECIL / SEDANG / BESAR" },
    { key: "ukuranPacking", width: 14, hint: "KECIL / SEDANG / BESAR" },
    { key: "kapasitas", width: 11, numeric: true, hint: "Total poin yang muat (kecil=1, sedang=2, besar=3 poin per item)." },
  ],
  [SHEETS.pengaturan]: [
    { key: "pengaturan", width: 22 },
    { key: "nilai", width: 10, numeric: true },
  ],
};

const SIZE_LIST = '"KECIL,SEDANG,BESAR"';
const ROWS = 1000; // jumlah baris yang diberi dropdown

const yn = (v: boolean) => (v ? "YA" : "TIDAK");

type Row = (string | number | null)[];

export async function buildTemplate(mode: "kosong" | "data"): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "NOOH";

  /* ------------------------------- data DB ------------------------------- */
  const data: Record<string, Row[]> = {};
  for (const name of Object.keys(COLS)) data[name] = [];

  const [caps, setting] = await Promise.all([
    prisma.capacityRule.findMany(),
    prisma.appSetting.findUnique({ where: { id: 1 } }),
  ]);
  // Kapasitas & pengaturan selalu terisi (nilai saat ini / default).
  for (const a of ["KECIL", "SEDANG", "BESAR"] as const)
    for (const p of ["KECIL", "SEDANG", "BESAR"] as const) {
      const db = caps.find((c) => c.alasSize === a && c.packingSize === p);
      data[SHEETS.kapasitas].push([a, p, db?.capacity ?? DEFAULT_CAPACITY_MATRIX[a][p]]);
    }
  data[SHEETS.pengaturan].push([
    "batasAmbilHari",
    setting?.pickupBufferDays ?? DEFAULT_PICKUP_BUFFER_DAYS,
  ]);

  if (mode === "data") {
    const [cats, types, products, fields, rakit] = await Promise.all([
      prisma.category.findMany({ orderBy: { name: "asc" } }),
      prisma.catalogType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
      prisma.product.findMany({
        orderBy: [{ type: "asc" }, { name: "asc" }],
        include: {
          categories: { select: { name: true } },
          catalogType: { select: { name: true } },
          leadTimeTiers: { orderBy: { minQty: "asc" } },
          quantityTiers: { orderBy: { minQty: "asc" } },
        },
      }),
      prisma.personalizationField.findMany({
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: { options: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
      }),
      prisma.rakitType.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          products: { select: { name: true }, orderBy: { name: "asc" } },
          fields: { select: { name: true } },
        },
      }),
    ]);
    for (const c of cats) data[SHEETS.kategori].push([c.name]);
    for (const t of types)
      data[SHEETS.jenisKatalog].push([t.name, t.slug, t.description, t.imageUrl, t.sortOrder, yn(t.active)]);
    for (const p of products) {
      data[SHEETS.produk].push([
        p.name,
        p.type,
        p.hpp,
        p.type === "BUNDLE" ? null : p.sellPrice,
        p.stock,
        p.size,
        p.categories.map((c) => c.name).join("; ") || null,
        p.catalogType?.name ?? null,
        p.description,
        p.imageUrl,
      ]);
      for (const t of p.leadTimeTiers)
        data[SHEETS.waktuAlas].push([p.name, t.minQty, t.maxQty, t.days]);
      for (const t of p.quantityTiers)
        data[SHEETS.jenjangBundle].push([p.name, t.minQty, t.maxQty, t.unitPrice, t.leadDays]);
    }
    for (const f of fields)
      data[SHEETS.personalisasi].push([
        f.name,
        f.kind,
        yn(f.required),
        f.sortOrder,
        f.kind === "SELECT" ? f.options.map((o) => o.value).join("; ") : null,
      ]);
    for (const r of rakit)
      data[SHEETS.jenisRakit].push([
        r.name,
        r.slug,
        r.description,
        r.sortOrder,
        yn(r.active),
        r.products.map((p) => p.name).join("; ") || null,
        r.fields.map((f) => f.name).join("; ") || null,
      ]);
  } else {
    // Mode kosong: jenis katalog awal (5 jenis dari client) sudah ada di sistem →
    // tidak perlu diketik ulang, jadi sheet-nya dibiarkan kosong.
  }

  /* ----------------------------- sheet Petunjuk --------------------------- */
  const guide = wb.addWorksheet("Petunjuk");
  guide.getColumn(1).width = 110;
  const lines: [string, boolean][] = [
    ["Template Impor Data — NOOH", true],
    ["", false],
    ["CARA PAKAI", true],
    ["1) Isi sheet-sheet di bawah (boleh sebagian dulu, dicicil — tidak harus semuanya sekaligus).", false],
    ["2) Kalau sudah, buka website → Admin → menu 'Impor Excel' → pilih file ini → klik 'Periksa dulu'.", false],
    ["3) Kalau ada baris yang salah, sistem menyebut sheet & nomor barisnya. Perbaiki di Excel, unggah lagi.", false],
    ["4) Kalau sudah bersih, klik 'Impor sekarang'. Semua tersimpan sekaligus (kalau ada yang gagal, tidak ada yang tersimpan).", false],
    ["", false],
    ["ATURAN PENTING", true],
    ["• Impor hanya MENAMBAH dan MEMPERBARUI. Tidak pernah menghapus. Menghapus baris di Excel TIDAK menghapus data di sistem.", false],
    ["• Aman diimpor berulang kali. Data dicocokkan lewat NAMA (produk, kategori, field) atau SLUG (jenis katalog, jenis rakit).", false],
    ["• Sel dikosongkan = tidak diubah (untuk data yang sudah ada). Jadi cukup isi kolom yang mau diubah.", false],
    ["• Baris kosong & sheet yang tidak diisi dilewati. Sheet 'Petunjuk' dan 'Contoh' tidak ikut diimpor.", false],
    ["• Angka tulis polos (150000). Penulisan 150.000 atau Rp 150.000 juga dimengerti.", false],
    ["• Daftar dalam satu sel (kategori, opsi, produk) dipisah titik koma ( ; ).", false],
    ["• Foto: biarkan kolom urlFoto kosong. Setelah impor, pasang foto sekaligus lewat Admin → Foto Massal (nama file foto = nama produk, mis. Dupa Cendana.jpg).", false],
    ["", false],
    ["URUTAN PENGISIAN YANG DISARANKAN", true],
    ["Kategori → JenisKatalog → Produk → WaktuAlas / JenjangBundle → Personalisasi → JenisRakit → Kapasitas → Pengaturan", false],
    ["(Jenis Rakit memakai nama produk & personalisasi, jadi isi itu dulu.)", false],
    ["", false],
    ["ISI TIAP SHEET (arahkan kursor ke judul kolom untuk melihat catatan)", true],
    ["• Produk: semua produk. tipe: COMPONENT (item satuan rakit) · ALAS · PACKING · BUNDLE (produk jadi di katalog).", false],
    ["• WaktuAlas: khusus ALAS — waktu pengerjaan per jumlah pcs. Rentang harus nyambung (maks 5 → berikutnya mulai 6).", false],
    ["• JenjangBundle: khusus BUNDLE — harga & lead time per jumlah pcs. Mulai dari 1, nyambung tanpa celah, tepat satu baris maksPcs kosong di akhir.", false],
    ["• JenisKatalog: pengelompokan produk BUNDLE di halaman Katalog. Produk BUNDLE memilihnya lewat kolom jenisKatalog.", false],
    ["• Personalisasi: isian tambahan customer (mis. Warna Pita). JenisRakit: jenis rakit + produk & personalisasi yang tersedia.", false],
    ["• Kapasitas: matriks poin alas × packing (sudah terisi nilai saat ini). Pengaturan: batasAmbilHari (0–60).", false],
  ];
  lines.forEach(([t, bold], i) => {
    const c = guide.getCell(i + 1, 1);
    c.value = t;
    c.alignment = { wrapText: true, vertical: "top" };
    if (bold) c.font = { bold: true, size: i === 0 ? 14 : 11, color: { argb: "FF6B1E2B" } };
  });

  /* ------------------------------ sheet data ------------------------------ */
  const headFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF6B1E2B" },
  };

  const makeSheet = (name: string) => {
    const cols = COLS[name];
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    cols.forEach((c, i) => {
      ws.getColumn(i + 1).width = c.width;
      const cell = ws.getCell(1, i + 1);
      cell.value = c.key;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = headFill;
      cell.alignment = { vertical: "middle" };
      if (c.hint) cell.note = { texts: [{ text: c.hint }], margins: { insetmode: "auto" } } as ExcelJS.Comment;
    });
    ws.getRow(1).height = 22;
    data[name].forEach((row, r) => {
      row.forEach((v, c) => {
        if (v === null || v === undefined) return;
        const cell = ws.getCell(r + 2, c + 1);
        cell.value = v;
        if (cols[c].numeric) cell.numFmt = "0";
      });
    });
    return ws;
  };
  const list = (ws: ExcelJS.Worksheet, col: number, formula: string, from = 2) => {
    for (let r = from; r <= ROWS + 1; r++)
      ws.getCell(r, col).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [formula],
        showErrorMessage: false,
      };
  };

  makeSheet(SHEETS.kategori);
  const jk = makeSheet(SHEETS.jenisKatalog);
  list(jk, 6, '"YA,TIDAK"');
  const pr = makeSheet(SHEETS.produk);
  list(pr, 2, '"COMPONENT,ALAS,PACKING,BUNDLE"');
  list(pr, 6, SIZE_LIST);
  list(pr, 8, `${SHEETS.jenisKatalog}!$A$2:$A$200`);
  makeSheet(SHEETS.waktuAlas);
  makeSheet(SHEETS.jenjangBundle);
  const pe = makeSheet(SHEETS.personalisasi);
  list(pe, 2, '"SELECT,TEXT"');
  list(pe, 3, '"YA,TIDAK"');
  const jr = makeSheet(SHEETS.jenisRakit);
  list(jr, 5, '"YA,TIDAK"');
  const kp = makeSheet(SHEETS.kapasitas);
  list(kp, 1, SIZE_LIST);
  list(kp, 2, SIZE_LIST);
  makeSheet(SHEETS.pengaturan);

  /* ------------------------------ sheet Contoh ---------------------------- */
  const ex = wb.addWorksheet("Contoh");
  ex.getColumn(1).width = 30;
  for (let i = 2; i <= 10; i++) ex.getColumn(i).width = 20;
  const exBlocks: [string, string[], (string | number | null)[][]][] = [
    ["Produk — satuan, alas, packing", COLS[SHEETS.produk].map((c) => c.key), [
      ["Dupa Cendana", "COMPONENT", 7000, 10000, 50, "SEDANG", "Dupa", null, null, null],
      ["Bokor Besar Mewah", "ALAS", 110000, 160000, 20, "BESAR", "Alas Sok", null, null, null],
      ["Box Kado Kecil", "PACKING", 9000, 15000, 100, "KECIL", "Packing", null, null, null],
    ]],
    ["Produk — BUNDLE (produk jadi di katalog)", COLS[SHEETS.produk].map((c) => c.key), [
      ["Salin Sok Premium", "BUNDLE", 90000, null, 0, null, "Hampers", "Salin Sok", "Berisi 1 sok emas, dupa Lavanya, dan kartu ucapan.", null],
    ]],
    ["JenjangBundle — untuk Salin Sok Premium", COLS[SHEETS.jenjangBundle].map((c) => c.key), [
      ["Salin Sok Premium", 1, 9, 170000, 7],
      ["Salin Sok Premium", 10, 49, 150000, 14],
      ["Salin Sok Premium", 50, null, 135000, 30],
    ]],
    ["WaktuAlas — untuk Bokor Besar Mewah", COLS[SHEETS.waktuAlas].map((c) => c.key), [
      ["Bokor Besar Mewah", 1, 5, 7],
      ["Bokor Besar Mewah", 6, 20, 14],
      ["Bokor Besar Mewah", 21, null, 25],
    ]],
    ["Personalisasi", COLS[SHEETS.personalisasi].map((c) => c.key), [
      ["Warna Pita", "SELECT", "YA", 1, "Merah; Emas; Hitam"],
      ["Pesan Kartu", "TEXT", "TIDAK", 2, null],
    ]],
    ["JenisRakit", COLS[SHEETS.jenisRakit].map((c) => c.key), [
      ["Parcel", "parcel", "Rangkai parcel sesuai selera.", 1, "YA", "Bokor Besar Mewah; Box Kado Kecil; Dupa Cendana", "Warna Pita; Pesan Kartu"],
    ]],
  ];
  let r = 1;
  ex.getCell(r, 1).value = "Contoh pengisian — sheet ini TIDAK ikut diimpor. Salin barisnya ke sheet yang sesuai kalau perlu.";
  ex.getCell(r, 1).font = { bold: true, color: { argb: "FF6B1E2B" } };
  r += 2;
  for (const [title, head, rows] of exBlocks) {
    ex.getCell(r, 1).value = title;
    ex.getCell(r, 1).font = { bold: true };
    r++;
    head.forEach((h, i) => {
      const c = ex.getCell(r, i + 1);
      c.value = h;
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = headFill;
    });
    r++;
    for (const row of rows) {
      row.forEach((v, i) => {
        if (v !== null) ex.getCell(r, i + 1).value = v;
      });
      r++;
    }
    r++;
  }

  // Urutan tab: Petunjuk, lalu sheet data, lalu Contoh di akhir.
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
