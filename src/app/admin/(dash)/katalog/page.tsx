import { getCatalogTypes } from "@/lib/actions/catalog";
import { CatalogTypeManager } from "@/components/admin/catalog-type-manager";

export const dynamic = "force-dynamic";

export default async function CatalogTypesPage() {
  const types = await getCatalogTypes();
  return (
    <div>
      <h1 className="mb-1 font-serif text-2xl font-semibold">Jenis Katalog</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Kelompok produk bundle di halaman Katalog (mis. Salin Sok, Parcel
        Dupa). Customer memilih jenis dulu, lalu melihat produknya. Atur jenis
        tiap produk di menu Produk.
      </p>
      <CatalogTypeManager
        types={types.map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          description: t.description,
          imageUrl: t.imageUrl,
          active: t.active,
          sortOrder: t.sortOrder,
          count: t._count.products,
        }))}
      />
    </div>
  );
}
