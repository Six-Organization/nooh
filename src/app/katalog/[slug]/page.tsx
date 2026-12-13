import { notFound } from "next/navigation";
import { getCatalogTypeWithProducts } from "@/lib/actions/catalog";
import { priceFrom } from "@/lib/pricing";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import {
  AskWhatsApp,
  Breadcrumb,
  CatalogHero,
  CatalogProductCard,
} from "@/components/customer/catalog-ui";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/katalog/[slug]">) {
  const { slug } = await props.params;
  const type = await getCatalogTypeWithProducts(slug);
  return { title: type ? `${type.name} — Katalog NOOH` : "Katalog — NOOH" };
}

export default async function KatalogTypePage(
  props: PageProps<"/katalog/[slug]">
) {
  const { slug } = await props.params;
  const type = await getCatalogTypeWithProducts(slug);
  if (!type) notFound();

  return (
    <>
      <SiteHeader />

      <CatalogHero
        eyebrow={
          <Breadcrumb
            items={[{ label: "Katalog", href: "/katalog" }, { label: type.name }]}
          />
        }
        title={type.name}
      >
        {type.description ??
          "Pilih produk untuk melihat foto, deskripsi, dan harganya."}
      </CatalogHero>

      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        {type.products.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed px-4 py-12 text-center">
            <p className="text-sm text-muted-foreground">
              Produk {type.name} segera hadir. Mau pesan sekarang? Tanya admin
              langsung.
            </p>
            <AskWhatsApp
              message={`Halo NOOH, saya tertarik dengan ${type.name}. Apakah bisa dipesan?`}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {type.products.map((p) => (
              <CatalogProductCard
                key={p.id}
                href={`/katalog/${type.slug}/${p.id}`}
                name={p.name}
                description={p.description}
                imageUrl={p.imageUrl}
                priceFrom={priceFrom(p.quantityTiers) ?? p.sellPrice}
              />
            ))}
          </div>
        )}
      </main>

      <SiteFooter />
    </>
  );
}
