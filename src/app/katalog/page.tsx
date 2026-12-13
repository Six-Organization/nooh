import { getPublicCatalogTypes } from "@/lib/actions/catalog";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import {
  CatalogHero,
  CatalogTypeCard,
} from "@/components/customer/catalog-ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Katalog Parcel — NOOH",
};

export default async function KatalogPage() {
  const types = await getPublicCatalogTypes();

  return (
    <>
      <SiteHeader />

      <CatalogHero eyebrow="Produk jadi" title="Katalog Parcel">
        Pilih jenis parcel, lihat produknya, lalu pesan lewat WhatsApp. Makin
        banyak pcs, makin hemat per pcs-nya.
      </CatalogHero>

      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        {types.length === 0 ? (
          <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
            Katalog belum tersedia.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {types.map((t) => (
              <CatalogTypeCard key={t.slug} {...t} />
            ))}
          </div>
        )}
      </main>

      <SiteFooter />
    </>
  );
}
