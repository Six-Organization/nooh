import { notFound, redirect } from "next/navigation";
import { ImageIcon } from "lucide-react";
import { getCatalogProduct } from "@/lib/actions/catalog";
import { getPickupBufferDays } from "@/lib/actions/settings";
import { priceFrom } from "@/lib/pricing";
import { rupiah } from "@/lib/format";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { Breadcrumb } from "@/components/customer/catalog-ui";
import { BundleOrder } from "@/components/customer/bundle-order";

export const dynamic = "force-dynamic";

async function load(idRaw: string) {
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id < 1) return null;
  return getCatalogProduct(id);
}

export async function generateMetadata(
  props: PageProps<"/katalog/[slug]/[id]">
) {
  const { id } = await props.params;
  const data = await load(id);
  return {
    title: data ? `${data.product.name} — Katalog NOOH` : "Katalog — NOOH",
  };
}

export default async function KatalogProductPage(
  props: PageProps<"/katalog/[slug]/[id]">
) {
  const { slug, id } = await props.params;
  const [data, pickupBufferDays] = await Promise.all([
    load(id),
    getPickupBufferDays(),
  ]);
  if (!data) notFound();
  const { product, type } = data;
  // Produk pindah jenis → arahkan ke alamat yang benar.
  if (type.slug !== slug) redirect(`/katalog/${type.slug}/${product.id}`);

  const from = priceFrom(product.quantityTiers) ?? product.sellPrice;

  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <Breadcrumb
          items={[
            { label: "Katalog", href: "/katalog" },
            { label: type.name, href: `/katalog/${type.slug}` },
            { label: product.name },
          ]}
        />

        <div className="mt-5 grid gap-6 lg:grid-cols-2 lg:gap-10">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <div className="thumb-bg aspect-square w-full overflow-hidden rounded-[22px] border border-[color:var(--line-strong)]">
              {product.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={product.imageUrl}
                  alt={product.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-[color:var(--gold-hi)]/50">
                  <ImageIcon className="h-12 w-12" />
                </div>
              )}
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <span className="eyebrow">{type.name}</span>
              <h1 className="mt-2 font-serif text-[clamp(1.9rem,4.5vw,2.8rem)] font-semibold leading-[1.05]">
                {product.name}
              </h1>
              <p className="mt-2 text-muted-foreground">
                Mulai{" "}
                <span className="font-serif text-2xl font-semibold text-[color:var(--gold-hi)]">
                  {rupiah(from)}
                </span>
                /pcs
              </p>
            </div>

            {product.description && (
              <div className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground sm:text-base">
                {product.description}
              </div>
            )}

            {product.quantityTiers.length > 0 ? (
              <BundleOrder
                product={{
                  id: product.id,
                  name: product.name,
                  quantityTiers: product.quantityTiers,
                }}
                typeName={type.name}
                pickupBufferDays={pickupBufferDays}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Harga produk ini belum diatur. Silakan tanya admin.
              </p>
            )}
          </div>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
