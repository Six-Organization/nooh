"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAuthenticated } from "@/lib/auth";
import {
  OTHER_CATALOG_NAME,
  OTHER_CATALOG_SLUG,
  slugify,
} from "@/lib/catalog";

async function requireAdmin() {
  if (!(await isAuthenticated())) {
    throw new Error("Tidak diizinkan. Silakan login sebagai admin.");
  }
}

export type CatalogTypeInput = {
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  active: boolean;
  sortOrder: number;
};

const ORDER = [{ sortOrder: "asc" as const }, { name: "asc" as const }];

/** Field produk bundle untuk customer (tanpa HPP/modal). */
const BUNDLE_SELECT = {
  id: true,
  name: true,
  description: true,
  sellPrice: true,
  imageUrl: true,
  quantityTiers: {
    orderBy: { minQty: "asc" as const },
    select: { minQty: true, maxQty: true, unitPrice: true, leadDays: true },
  },
} as const;

/** Admin: semua jenis katalog + jumlah produk. */
export async function getCatalogTypes() {
  return prisma.catalogType.findMany({
    orderBy: ORDER,
    include: { _count: { select: { products: true } } },
  });
}

/**
 * Publik: daftar jenis untuk halaman /katalog. Sampul = foto jenis, atau foto
 * produk pertama. Produk bundle tanpa jenis dikumpulkan di jenis semu "Lainnya".
 */
export async function getPublicCatalogTypes() {
  const [types, otherProducts] = await Promise.all([
    prisma.catalogType.findMany({
      where: { active: true },
      orderBy: ORDER,
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        imageUrl: true,
        products: {
          where: { type: "BUNDLE" },
          orderBy: { name: "asc" },
          select: { imageUrl: true, sellPrice: true },
        },
      },
    }),
    prisma.product.findMany({
      where: { type: "BUNDLE", catalogTypeId: null },
      orderBy: { name: "asc" },
      select: { imageUrl: true, sellPrice: true },
    }),
  ]);

  const summarize = (
    products: { imageUrl: string | null; sellPrice: number }[]
  ) => ({
    count: products.length,
    fallbackImage: products.find((p) => p.imageUrl)?.imageUrl ?? null,
    priceFrom: products.length
      ? Math.min(...products.map((p) => p.sellPrice))
      : null,
  });

  const list = types.map((t) => {
    const s = summarize(t.products);
    return {
      slug: t.slug,
      name: t.name,
      description: t.description,
      imageUrl: t.imageUrl ?? s.fallbackImage,
      count: s.count,
      priceFrom: s.priceFrom,
    };
  });

  if (otherProducts.length > 0) {
    const s = summarize(otherProducts);
    list.push({
      slug: OTHER_CATALOG_SLUG,
      name: OTHER_CATALOG_NAME,
      description: null,
      imageUrl: s.fallbackImage,
      count: s.count,
      priceFrom: s.priceFrom,
    });
  }
  return list;
}

/** Publik: satu jenis + produk bundle di dalamnya. null kalau tidak ada. */
export async function getCatalogTypeWithProducts(slug: string) {
  if (slug === OTHER_CATALOG_SLUG) {
    const products = await prisma.product.findMany({
      where: { type: "BUNDLE", catalogTypeId: null },
      orderBy: { name: "asc" },
      select: BUNDLE_SELECT,
    });
    if (products.length === 0) return null;
    return {
      slug: OTHER_CATALOG_SLUG,
      name: OTHER_CATALOG_NAME,
      description: null as string | null,
      products,
    };
  }

  return prisma.catalogType.findFirst({
    where: { slug, active: true },
    select: {
      slug: true,
      name: true,
      description: true,
      products: {
        where: { type: "BUNDLE" },
        orderBy: { name: "asc" },
        select: BUNDLE_SELECT,
      },
    },
  });
}

/** Publik: detail satu produk bundle + jenisnya. null kalau tidak ada. */
export async function getCatalogProduct(id: number) {
  const p = await prisma.product.findFirst({
    where: { id, type: "BUNDLE" },
    select: {
      ...BUNDLE_SELECT,
      catalogType: { select: { slug: true, name: true, active: true } },
    },
  });
  if (!p) return null;
  const { catalogType, ...product } = p;
  const type =
    catalogType && catalogType.active
      ? { slug: catalogType.slug, name: catalogType.name }
      : catalogType
        ? null // jenisnya dinonaktifkan → produk ikut tersembunyi
        : { slug: OTHER_CATALOG_SLUG, name: OTHER_CATALOG_NAME };
  if (!type) return null;
  return { product, type };
}

function normalize(input: CatalogTypeInput) {
  const name = input.name.trim();
  if (!name) throw new Error("Nama jenis wajib diisi.");
  const slug = slugify(input.slug || name);
  if (!slug) throw new Error("Slug tidak valid.");
  if (slug === OTHER_CATALOG_SLUG)
    throw new Error(`Slug "${OTHER_CATALOG_SLUG}" dipakai sistem, pilih yang lain.`);
  if (!Number.isInteger(input.sortOrder))
    throw new Error("Urutan harus bilangan bulat.");
  return {
    name,
    slug,
    description: input.description?.trim() || null,
    imageUrl: input.imageUrl || null,
    active: input.active,
    sortOrder: input.sortOrder,
  };
}

async function assertSlugFree(slug: string, exceptId?: number) {
  const other = await prisma.catalogType.findUnique({ where: { slug } });
  if (other && other.id !== exceptId)
    throw new Error(`Slug "${slug}" sudah dipakai jenis "${other.name}".`);
}

function revalidateCatalog() {
  revalidatePath("/admin/katalog");
  revalidatePath("/admin/products");
  revalidatePath("/katalog", "layout");
}

export async function createCatalogType(input: CatalogTypeInput) {
  await requireAdmin();
  const data = normalize(input);
  await assertSlugFree(data.slug);
  await prisma.catalogType.create({ data });
  revalidateCatalog();
}

export async function updateCatalogType(id: number, input: CatalogTypeInput) {
  await requireAdmin();
  const data = normalize(input);
  await assertSlugFree(data.slug, id);
  await prisma.catalogType.update({ where: { id }, data });
  revalidateCatalog();
}

/** Hapus jenis. Produknya tidak ikut terhapus (pindah ke "Lainnya"). */
export async function deleteCatalogType(id: number) {
  await requireAdmin();
  await prisma.catalogType.delete({ where: { id } });
  revalidateCatalog();
}
