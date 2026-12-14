"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAuthenticated } from "@/lib/auth";

/** Daftar produk ringkas untuk halaman Foto Massal. */
export async function getProductsForPhotos() {
  if (!(await isAuthenticated())) {
    throw new Error("Tidak diizinkan. Silakan login sebagai admin.");
  }
  return prisma.product.findMany({
    select: { id: true, name: true, type: true, imageUrl: true },
    orderBy: [{ name: "asc" }],
  });
}

/**
 * Pasang foto (hasil /api/upload) ke satu produk. Dipanggil per foto dari
 * halaman Foto Massal. Hanya menerima URL upload produk milik sistem ini.
 */
export async function setProductPhoto(
  productId: number,
  url: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await isAuthenticated())) {
    return { ok: false, error: "Tidak diizinkan. Silakan login ulang." };
  }
  if (!/^\/uploads\/products\/[A-Za-z0-9._-]+$/.test(url)) {
    return { ok: false, error: "Alamat foto tidak valid." };
  }
  const found = await prisma.product.updateMany({
    where: { id: productId },
    data: { imageUrl: url },
  });
  if (found.count === 0) return { ok: false, error: "Produk tidak ditemukan." };

  revalidatePath("/admin/products");
  revalidatePath("/admin/foto");
  revalidatePath("/");
  revalidatePath("/katalog", "layout");
  return { ok: true };
}
