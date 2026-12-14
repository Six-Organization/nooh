// Tahap 2 impor: cocokkan data file dengan database, validasi hubungan antar
// data (jenis katalog, produk di jenis rakit, dst.), lalu — kalau tidak ada
// masalah dan bukan dry-run — tulis SEMUA dalam satu transaksi.
//
// Aturan aman: impor hanya MENAMBAH / MEMPERBARUI (upsert). Tidak pernah
// menghapus apa pun. Sel dikosongkan = "jangan ubah" (saat update).
import { prisma } from "@/lib/prisma";
import { bundleTierError } from "@/lib/pricing";
import type { Prisma } from "@/generated/prisma/client";
import {
  nameKey,
  type FieldKind,
  type ImportIssue,
  type ImportSummaryRow,
  type LeadTierRow,
  type Parsed,
  type ProductType,
  type QtyTierRow,
  type Size,
} from "./types";

type ProductOp = {
  row: number;
  key: string;
  name: string;
  existingId: number | null;
  type: ProductType;
  hpp: number | null;
  sellPrice: number | null;
  stock: number | null;
  imageUrl: string | null;
  size: Size | null;
  categories: string[] | null;
  /** undefined = tidak diubah; null = tanpa jenis; string = slug jenis katalog */
  catalogSlug: string | null | undefined;
  description: string | null;
  lead: LeadTierRow[] | null;
  qty: QtyTierRow[] | null;
};

export type ApplyOutcome = {
  issues: ImportIssue[];
  summary: ImportSummaryRow[];
  applied: boolean;
};

export async function runImport(
  parsed: Parsed,
  opts: { dry: boolean }
): Promise<ApplyOutcome> {
  const issues: ImportIssue[] = [];
  const bad = (sheet: string, row: number | null, message: string) =>
    issues.push({ sheet, row, message });

  /* ------------------------------ data DB -------------------------------- */
  const [dbCats, dbTypes, dbProducts, dbFields, dbRakit, dbCaps] =
    await Promise.all([
      prisma.category.findMany({ select: { id: true, name: true } }),
      prisma.catalogType.findMany({
        select: { id: true, name: true, slug: true, sortOrder: true },
      }),
      prisma.product.findMany({
        select: {
          id: true,
          name: true,
          type: true,
          size: true,
          _count: { select: { leadTimeTiers: true, quantityTiers: true } },
        },
      }),
      prisma.personalizationField.findMany({
        select: {
          id: true,
          name: true,
          kind: true,
          sortOrder: true,
          _count: { select: { options: true } },
        },
      }),
      prisma.rakitType.findMany({
        select: { id: true, slug: true, sortOrder: true },
      }),
      prisma.capacityRule.findMany(),
    ]);

  const group = <T extends { name: string }>(list: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of list) {
      const k = nameKey(x.name);
      m.set(k, [...(m.get(k) ?? []), x]);
    }
    return m;
  };
  const dbProductsByKey = group(dbProducts);
  const dbFieldsByKey = group(dbFields);
  const dbCatByKey = new Map(dbCats.map((c) => [nameKey(c.name), c]));
  const dbTypeBySlug = new Map(dbTypes.map((t) => [t.slug, t]));
  const dbRakitBySlug = new Map(dbRakit.map((t) => [t.slug, t]));

  /* ------------------------- 1. jenis katalog ---------------------------- */
  const S_JK = "JenisKatalog";
  // Referensi jenis katalog: nama (ternormalisasi) & slug → slug
  const typeSlugByRef = new Map<string, string>();
  for (const t of dbTypes) {
    typeSlugByRef.set(nameKey(t.name), t.slug);
    typeSlugByRef.set(t.slug, t.slug);
  }
  for (const t of parsed.catalogTypes) {
    typeSlugByRef.set(nameKey(t.nama), t.slug);
    typeSlugByRef.set(t.slug, t.slug);
  }
  const maxTypeOrder = Math.max(0, ...dbTypes.map((t) => t.sortOrder));
  let typeOrderNext = maxTypeOrder;

  /* ---------------------------- 2. produk ------------------------------- */
  const S_P = "Produk";
  const ops: ProductOp[] = [];
  const productRows = [...parsed.products];
  const inSheet = new Set(parsed.products.map((p) => nameKey(p.nama)));

  // Baris jenjang untuk produk yang TIDAK ada di sheet Produk → harus produk DB.
  for (const [sheetName, map] of [
    ["WaktuAlas", parsed.leadTiers],
    ["JenjangBundle", parsed.qtyTiers],
  ] as const) {
    for (const [key, rows] of map) {
      if (inSheet.has(key)) continue;
      const found = dbProductsByKey.get(key);
      if (!found) {
        bad(
          sheetName,
          rows[0].row,
          `produk "${rows[0].nama}" tidak ada di sheet Produk maupun di database.`
        );
        continue;
      }
      inSheet.add(key);
      productRows.push({
        row: rows[0].row,
        nama: found[0].name,
        tipe: null,
        hpp: null,
        hargaJual: null,
        stok: null,
        ukuran: null,
        kategori: null,
        jenisKatalog: null,
        deskripsi: null,
        urlFoto: null,
      });
    }
  }

  for (const p of productRows) {
    const key = nameKey(p.nama);
    const matches = dbProductsByKey.get(key) ?? [];
    if (matches.length > 1) {
      bad(
        S_P,
        p.row,
        `ada ${matches.length} produk bernama "${p.nama}" di database — ubah salah satunya dulu lewat Admin → Produk.`
      );
      continue;
    }
    const existing = matches[0] ?? null;
    const type = p.tipe ?? existing?.type ?? null;
    if (!type) {
      bad(S_P, p.row, `tipe wajib diisi untuk produk baru "${p.nama}".`);
      continue;
    }
    const lead = parsed.leadTiers.get(key) ?? null;
    const qty = parsed.qtyTiers.get(key) ?? null;
    const before = issues.length;

    if (!existing && p.hpp === null)
      bad(S_P, p.row, `hpp wajib diisi untuk produk baru "${p.nama}".`);

    if (type !== "BUNDLE") {
      if (!existing && p.hargaJual === null)
        bad(S_P, p.row, `hargaJual wajib diisi untuk produk baru "${p.nama}".`);
      const size = p.ukuran ?? existing?.size ?? null;
      if ((type === "COMPONENT" || type === "PACKING") && !size)
        bad(S_P, p.row, `${type} "${p.nama}" wajib punya ukuran (KECIL/SEDANG/BESAR).`);
      if (type === "ALAS" && !existing && !size)
        bad(S_P, p.row, `ALAS "${p.nama}" wajib punya ukuran (dipakai matriks kapasitas).`);
      if (p.jenisKatalog !== null)
        bad(S_P, p.row, `jenisKatalog hanya untuk produk BUNDLE ("${p.nama}" bertipe ${type}).`);
      if (p.deskripsi !== null)
        bad(S_P, p.row, `deskripsi hanya untuk produk BUNDLE ("${p.nama}" bertipe ${type}).`);
      if (qty)
        bad("JenjangBundle", qty[0].row, `"${p.nama}" bertipe ${type}, bukan BUNDLE — jenjang harga tidak dipakai.`);
    } else {
      if (qty) {
        const err = bundleTierError(
          qty.map((t) => ({
            minQty: t.minQty,
            maxQty: t.maxQty,
            unitPrice: t.unitPrice,
            leadDays: t.leadDays,
          }))
        );
        if (err) bad("JenjangBundle", qty[0].row, `"${p.nama}": ${err}`);
      } else if (!existing || existing.type !== "BUNDLE" || existing._count.quantityTiers === 0) {
        bad(S_P, p.row, `BUNDLE "${p.nama}" wajib punya jenjang harga (isi di sheet JenjangBundle).`);
      }
    }
    if (type !== "ALAS" && lead)
      bad("WaktuAlas", lead[0].row, `"${p.nama}" bertipe ${type}, bukan ALAS — waktu pengerjaan tidak dipakai.`);

    // Jenis katalog (BUNDLE saja).
    let catalogSlug: string | null | undefined = undefined;
    if (type === "BUNDLE" && p.jenisKatalog !== null) {
      if (p.jenisKatalog === "-") catalogSlug = null;
      else {
        const slug =
          typeSlugByRef.get(nameKey(p.jenisKatalog)) ??
          typeSlugByRef.get(p.jenisKatalog.toLowerCase());
        if (!slug)
          bad(
            S_P,
            p.row,
            `jenisKatalog "${p.jenisKatalog}" tidak ditemukan — tambahkan dulu di sheet JenisKatalog (atau tulis - untuk tanpa jenis).`
          );
        else catalogSlug = slug;
      }
    }
    if (issues.length > before) continue;

    const minTier = qty ? Math.min(...qty.map((t) => t.unitPrice)) : null;
    ops.push({
      row: p.row,
      key,
      name: existing?.name ?? p.nama,
      existingId: existing?.id ?? null,
      type,
      hpp: p.hpp,
      sellPrice: type === "BUNDLE" ? minTier : p.hargaJual,
      stock: p.stok,
      imageUrl: p.urlFoto,
      size: type === "BUNDLE" ? null : p.ukuran,
      categories: p.kategori,
      catalogSlug,
      description: type === "BUNDLE" ? p.deskripsi : null,
      lead,
      qty,
    });
  }

  // Tipe akhir tiap produk (untuk cek jenis rakit): DB lalu ditimpa file.
  const finalType = new Map<string, ProductType>();
  for (const [k, list] of dbProductsByKey)
    if (list.length === 1) finalType.set(k, list[0].type);
  for (const o of ops) finalType.set(o.key, o.type);

  /* ------------------------- 3. personalisasi ---------------------------- */
  const S_F = "Personalisasi";
  type FieldOp = {
    row: number;
    name: string;
    existingId: number | null;
    kind: FieldKind;
    required: boolean | null;
    sortOrder: number | null;
    options: string[] | null;
  };
  const fieldOps: FieldOp[] = [];
  for (const f of parsed.fields) {
    const key = nameKey(f.nama);
    const matches = dbFieldsByKey.get(key) ?? [];
    if (matches.length > 1) {
      bad(S_F, f.row, `ada ${matches.length} field bernama "${f.nama}" di database — rapikan dulu lewat Admin → Personalisasi.`);
      continue;
    }
    const existing = matches[0] ?? null;
    const kind = f.tipe ?? existing?.kind ?? null;
    if (!kind) {
      bad(S_F, f.row, `tipe wajib diisi untuk field baru "${f.nama}" (SELECT / TEXT).`);
      continue;
    }
    if (kind === "SELECT") {
      if (!f.opsi && (!existing || existing.kind !== "SELECT" || existing._count.options === 0))
        bad(S_F, f.row, `field pilihan "${f.nama}" wajib punya opsi (pisahkan dengan titik koma ;).`);
    } else if (f.opsi) {
      bad(S_F, f.row, `field teks "${f.nama}" tidak memakai opsi — kosongkan kolom opsi.`);
    }
    fieldOps.push({
      row: f.row,
      name: existing?.name ?? f.nama,
      existingId: existing?.id ?? null,
      kind,
      required: f.wajib,
      sortOrder: f.urutan,
      options: kind === "SELECT" ? f.opsi : null,
    });
  }
  const fieldInSheet = new Set(fieldOps.map((f) => nameKey(f.name)));

  /* -------------------------- 4. jenis rakit ----------------------------- */
  const S_R = "JenisRakit";
  const resolveProductNames = (row: number, names: string[]): string[] => {
    const out: string[] = [];
    for (const n of names) {
      const k = nameKey(n);
      const t = finalType.get(k);
      if (!t) {
        const amb = (dbProductsByKey.get(k) ?? []).length > 1;
        bad(S_R, row, amb ? `produk "${n}" ganda di database.` : `produk "${n}" tidak ditemukan (isi di sheet Produk atau cek ejaan).`);
      } else if (t === "BUNDLE") {
        bad(S_R, row, `produk "${n}" bertipe BUNDLE — tidak bisa dipakai di jenis rakit (pakai COMPONENT/ALAS/PACKING).`);
      } else if (!out.includes(k)) out.push(k);
    }
    return out;
  };
  const resolveFieldNames = (row: number, names: string[]): string[] => {
    const out: string[] = [];
    for (const n of names) {
      const k = nameKey(n);
      const inDb = dbFieldsByKey.get(k) ?? [];
      if (!fieldInSheet.has(k) && inDb.length === 0)
        bad(S_R, row, `personalisasi "${n}" tidak ditemukan (isi di sheet Personalisasi atau cek ejaan).`);
      else if (!fieldInSheet.has(k) && inDb.length > 1)
        bad(S_R, row, `personalisasi "${n}" ganda di database.`);
      else if (!out.includes(k)) out.push(k);
    }
    return out;
  };
  type RakitOp = {
    row: number;
    nama: string;
    slug: string;
    existingId: number | null;
    deskripsi: string | null;
    urutan: number | null;
    aktif: boolean | null;
    productKeys: string[] | null;
    fieldKeys: string[] | null;
  };
  const rakitOps: RakitOp[] = [];
  let rakitOrderNext = Math.max(0, ...dbRakit.map((t) => t.sortOrder));
  for (const r of parsed.rakitTypes) {
    const before = issues.length;
    const productKeys = r.produk ? resolveProductNames(r.row, r.produk) : null;
    const fieldKeys = r.personalisasi ? resolveFieldNames(r.row, r.personalisasi) : null;
    if (issues.length > before) continue;
    const existing = dbRakitBySlug.get(r.slug) ?? null;
    rakitOps.push({
      row: r.row,
      nama: r.nama,
      slug: r.slug,
      existingId: existing?.id ?? null,
      deskripsi: r.deskripsi,
      urutan: r.urutan,
      aktif: r.aktif,
      productKeys,
      fieldKeys,
    });
  }

  /* ----------------------------- ringkasan ------------------------------- */
  const catNamesNeeded = new Map<string, string>(); // nameKey → nama
  for (const c of parsed.categories) catNamesNeeded.set(nameKey(c.nama), c.nama);
  for (const o of ops) for (const c of o.categories ?? []) if (!catNamesNeeded.has(nameKey(c))) catNamesNeeded.set(nameKey(c), c);
  const newCats = [...catNamesNeeded].filter(([k]) => !dbCatByKey.has(k));

  const capDb = new Map(dbCaps.map((c) => [`${c.alasSize}-${c.packingSize}`, c]));
  const capNew = parsed.capacity.filter((c) => !capDb.has(`${c.alas}-${c.packing}`)).length;

  const summary: ImportSummaryRow[] = [
    { sheet: "Kategori", label: "Kategori", baru: newCats.length, diperbarui: 0, note: newCats.length ? "yang sudah ada dilewati" : undefined },
    {
      sheet: S_JK,
      label: "Jenis Katalog",
      baru: parsed.catalogTypes.filter((t) => !dbTypeBySlug.has(t.slug)).length,
      diperbarui: parsed.catalogTypes.filter((t) => dbTypeBySlug.has(t.slug)).length,
    },
    {
      sheet: S_P,
      label: "Produk",
      baru: ops.filter((o) => o.existingId === null).length,
      diperbarui: ops.filter((o) => o.existingId !== null).length,
      note: `${ops.filter((o) => o.qty).length} dengan jenjang harga, ${ops.filter((o) => o.lead).length} dengan waktu pengerjaan`,
    },
    {
      sheet: S_F,
      label: "Personalisasi",
      baru: fieldOps.filter((f) => f.existingId === null).length,
      diperbarui: fieldOps.filter((f) => f.existingId !== null).length,
    },
    {
      sheet: S_R,
      label: "Jenis Rakit",
      baru: rakitOps.filter((r) => r.existingId === null).length,
      diperbarui: rakitOps.filter((r) => r.existingId !== null).length,
    },
    { sheet: "Kapasitas", label: "Kapasitas", baru: capNew, diperbarui: parsed.capacity.length - capNew },
    {
      sheet: "Pengaturan",
      label: "Pengaturan",
      baru: 0,
      diperbarui: parsed.pickupBufferDays ? 1 : 0,
    },
  ].filter((s) => s.baru + s.diperbarui > 0);

  if (issues.length > 0 || opts.dry) return { issues, summary, applied: false };

  /* ------------------------------ tulis DB ------------------------------- */
  await prisma.$transaction(
    async (tx) => {
      // Kategori
      const catId = new Map<string, number>(dbCats.map((c) => [nameKey(c.name), c.id]));
      for (const [k, nama] of newCats) {
        const c = await tx.category.create({ data: { name: nama } });
        catId.set(k, c.id);
      }

      // Jenis katalog
      const typeId = new Map<string, number>(dbTypes.map((t) => [t.slug, t.id]));
      for (const t of parsed.catalogTypes) {
        const existing = dbTypeBySlug.get(t.slug);
        const common = {
          name: t.nama,
          ...(t.deskripsi !== null && { description: t.deskripsi }),
          ...(t.urlFoto !== null && { imageUrl: t.urlFoto }),
          ...(t.aktif !== null && { active: t.aktif }),
        };
        if (existing) {
          await tx.catalogType.update({
            where: { id: existing.id },
            data: { ...common, ...(t.urutan !== null && { sortOrder: t.urutan }) },
          });
        } else {
          const created = await tx.catalogType.create({
            data: {
              ...common,
              slug: t.slug,
              sortOrder: t.urutan ?? ++typeOrderNext,
            },
          });
          typeId.set(t.slug, created.id);
        }
      }

      // Produk
      const productId = new Map<string, number>();
      for (const [k, list] of dbProductsByKey) if (list.length === 1) productId.set(k, list[0].id);
      const leadData = (rows: LeadTierRow[]) =>
        rows.map((t) => ({ minQty: t.minQty, maxQty: t.maxQty, days: t.days }));
      const qtyData = (rows: QtyTierRow[]) =>
        rows.map((t) => ({
          minQty: t.minQty,
          maxQty: t.maxQty,
          unitPrice: t.unitPrice,
          leadDays: t.leadDays,
        }));
      const catConnect = (names: string[]) =>
        names.map((n) => ({ id: catId.get(nameKey(n)) as number }));
      const catalogTypeId = (slug: string | null | undefined) =>
        slug === undefined ? undefined : slug === null ? null : (typeId.get(slug) as number);

      for (const o of ops) {
        const isBundle = o.type === "BUNDLE";
        if (o.existingId === null) {
          const created = await tx.product.create({
            data: {
              name: o.name,
              hpp: o.hpp ?? 0,
              sellPrice: o.sellPrice ?? 0,
              stock: o.stock ?? 0,
              imageUrl: o.imageUrl,
              size: o.size,
              type: o.type,
              isBase: o.type === "ALAS",
              description: o.description,
              catalogTypeId: catalogTypeId(o.catalogSlug) ?? null,
              categories: { connect: catConnect(o.categories ?? []) },
              leadTimeTiers: { create: o.type === "ALAS" && o.lead ? leadData(o.lead) : [] },
              quantityTiers: { create: isBundle && o.qty ? qtyData(o.qty) : [] },
            },
          });
          productId.set(o.key, created.id);
        } else {
          const data: Prisma.ProductUpdateInput = {
            type: o.type,
            isBase: o.type === "ALAS",
            ...(o.hpp !== null && { hpp: o.hpp }),
            ...(o.sellPrice !== null && { sellPrice: o.sellPrice }),
            ...(o.stock !== null && { stock: o.stock }),
            ...(o.imageUrl !== null && { imageUrl: o.imageUrl }),
            ...(isBundle ? { size: null } : o.size !== null ? { size: o.size } : {}),
            description: isBundle ? (o.description ?? undefined) : null,
            ...(isBundle
              ? o.catalogSlug !== undefined && {
                  catalogType:
                    o.catalogSlug === null
                      ? { disconnect: true }
                      : { connect: { id: typeId.get(o.catalogSlug) as number } },
                }
              : { catalogType: { disconnect: true } }),
            ...(o.categories && { categories: { set: catConnect(o.categories) } }),
            ...(o.type !== "ALAS"
              ? { leadTimeTiers: { deleteMany: {} } }
              : o.lead && { leadTimeTiers: { deleteMany: {}, create: leadData(o.lead) } }),
            ...(!isBundle
              ? { quantityTiers: { deleteMany: {} } }
              : o.qty && { quantityTiers: { deleteMany: {}, create: qtyData(o.qty) } }),
          };
          await tx.product.update({ where: { id: o.existingId }, data });
        }
      }

      // Personalisasi
      const fieldId = new Map<string, number>();
      for (const [k, list] of dbFieldsByKey) if (list.length === 1) fieldId.set(k, list[0].id);
      let fieldOrderNext = Math.max(0, ...dbFields.map((f) => f.sortOrder));
      for (const f of fieldOps) {
        const optionData = (f.options ?? []).map((value, i) => ({ value, sortOrder: i }));
        if (f.existingId === null) {
          const created = await tx.personalizationField.create({
            data: {
              name: f.name,
              kind: f.kind,
              required: f.required ?? false,
              sortOrder: f.sortOrder ?? ++fieldOrderNext,
              options: { create: optionData },
            },
          });
          fieldId.set(nameKey(f.name), created.id);
        } else {
          await tx.personalizationField.update({
            where: { id: f.existingId },
            data: {
              name: f.name,
              kind: f.kind,
              ...(f.required !== null && { required: f.required }),
              ...(f.sortOrder !== null && { sortOrder: f.sortOrder }),
              ...(f.kind === "TEXT"
                ? { options: { deleteMany: {} } }
                : f.options && { options: { deleteMany: {}, create: optionData } }),
            },
          });
        }
      }

      // Jenis rakit
      for (const r of rakitOps) {
        const productConnect = r.productKeys?.map((k) => ({ id: productId.get(k) as number }));
        const fieldConnect = r.fieldKeys?.map((k) => ({ id: fieldId.get(k) as number }));
        if (r.existingId === null) {
          await tx.rakitType.create({
            data: {
              name: r.nama,
              slug: r.slug,
              description: r.deskripsi,
              active: r.aktif ?? true,
              sortOrder: r.urutan ?? ++rakitOrderNext,
              products: { connect: productConnect ?? [] },
              fields: { connect: fieldConnect ?? [] },
            },
          });
        } else {
          await tx.rakitType.update({
            where: { id: r.existingId },
            data: {
              name: r.nama,
              ...(r.deskripsi !== null && { description: r.deskripsi }),
              ...(r.aktif !== null && { active: r.aktif }),
              ...(r.urutan !== null && { sortOrder: r.urutan }),
              ...(productConnect && { products: { set: productConnect } }),
              ...(fieldConnect && { fields: { set: fieldConnect } }),
            },
          });
        }
      }

      // Kapasitas
      for (const c of parsed.capacity) {
        await tx.capacityRule.upsert({
          where: { alasSize_packingSize: { alasSize: c.alas, packingSize: c.packing } },
          create: { alasSize: c.alas, packingSize: c.packing, capacity: c.kapasitas },
          update: { capacity: c.kapasitas },
        });
      }

      // Pengaturan
      if (parsed.pickupBufferDays) {
        await tx.appSetting.upsert({
          where: { id: 1 },
          create: { id: 1, pickupBufferDays: parsed.pickupBufferDays.value },
          update: { pickupBufferDays: parsed.pickupBufferDays.value },
        });
      }
    },
    { timeout: 120_000, maxWait: 10_000 }
  );

  return { issues, summary, applied: true };
}
