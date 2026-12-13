// Konstanta katalog (bukan server action, jadi aman diimpor dari mana saja).

/** Slug jenis semu untuk produk bundle yang belum punya jenis katalog. */
export const OTHER_CATALOG_SLUG = "lainnya";
export const OTHER_CATALOG_NAME = "Lainnya";

export function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
