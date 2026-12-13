import Link from "next/link";
import { ArrowRight, ChevronRight, ImageIcon, Send } from "lucide-react";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Ornament } from "@/components/brand/ornament";
import { rupiah } from "@/lib/format";

/** Header halaman katalog (eyebrow + judul + deskripsi). */
export function CatalogHero({
  eyebrow,
  title,
  children,
}: {
  eyebrow: React.ReactNode;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <Ornament className="pointer-events-none absolute -right-10 -top-8 w-[min(34vw,300px)] opacity-25" />
      <div className="relative mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="mt-2 font-serif text-[clamp(2rem,5vw,3.2rem)] font-semibold leading-[1.05]">
          {title}
        </h1>
        {children && (
          <p className="mt-3 max-w-[56ch] text-sm font-light text-muted-foreground sm:text-base">
            {children}
          </p>
        )}
      </div>
    </section>
  );
}

/** Jejak navigasi: Katalog › Jenis › Produk. Item terakhir tanpa link. */
export function Breadcrumb({
  items,
}: {
  items: { label: string; href?: string }[];
}) {
  return (
    <nav aria-label="Jejak halaman" className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 opacity-60" />}
            {it.href ? (
              <Link
                href={it.href}
                className="hover:text-[color:var(--gold-hi)] hover:underline"
              >
                {it.label}
              </Link>
            ) : (
              <span aria-current="page" className="text-foreground">
                {it.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Thumb({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string;
  className: string;
}) {
  return (
    <div className={`thumb-bg w-full overflow-hidden ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full items-center justify-center text-[color:var(--gold-hi)]/50">
          <ImageIcon className="h-8 w-8" />
        </div>
      )}
    </div>
  );
}

/** Kartu jenis katalog (langkah 1). */
export function CatalogTypeCard({
  slug,
  name,
  description,
  imageUrl,
  count,
  priceFrom,
}: {
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  count: number;
  priceFrom: number | null;
}) {
  return (
    <Link href={`/katalog/${slug}`} className="group block h-full">
      <Card className="h-full gap-0 overflow-hidden p-0 transition group-hover:-translate-y-1 group-hover:ring-2 group-hover:ring-[color:var(--gold)]">
        <Thumb src={imageUrl} alt={name} className="aspect-[4/3]" />
        <div className="flex flex-1 flex-col gap-1.5 p-4">
          <h2 className="font-serif text-xl font-semibold leading-tight">
            {name}
          </h2>
          {description && (
            <p className="line-clamp-2 text-sm text-muted-foreground">
              {description}
            </p>
          )}
          <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-sm">
            <span className="text-muted-foreground">
              {count > 0 ? (
                <>
                  {count} produk
                  {priceFrom != null && (
                    <>
                      {" · mulai "}
                      <span className="font-medium text-[color:var(--gold-hi)]">
                        {rupiah(priceFrom)}
                      </span>
                    </>
                  )}
                </>
              ) : (
                "Segera hadir"
              )}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-[color:var(--gold-hi)] transition group-hover:translate-x-0.5" />
          </div>
        </div>
      </Card>
    </Link>
  );
}

/** Kartu produk di dalam satu jenis (langkah 2). */
export function CatalogProductCard({
  href,
  name,
  description,
  imageUrl,
  priceFrom,
}: {
  href: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  priceFrom: number | null;
}) {
  return (
    <Link href={href} className="group block h-full">
      <Card className="h-full gap-0 overflow-hidden p-0 transition group-hover:-translate-y-1 group-hover:ring-2 group-hover:ring-[color:var(--gold)]">
        <Thumb src={imageUrl} alt={name} className="aspect-square" />
        <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
          <h2 className="font-serif text-lg font-semibold leading-tight">
            {name}
          </h2>
          {priceFrom != null && (
            <p className="text-sm text-muted-foreground">
              Mulai{" "}
              <span className="font-medium text-[color:var(--gold-hi)]">
                {rupiah(priceFrom)}
              </span>
              /pcs
            </p>
          )}
          {description && (
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {description}
            </p>
          )}
          <span className="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-medium text-[color:var(--gold-hi)]">
            Lihat detail{" "}
            <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </span>
        </div>
      </Card>
    </Link>
  );
}

/** Tombol tanya admin lewat WhatsApp (mis. jenis yang belum ada produknya). */
export function AskWhatsApp({ message }: { message: string }) {
  const number = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;
  if (!number) return null;
  return (
    <a
      href={`https://wa.me/${number}?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ className: "w-fit" })}
    >
      <Send className="h-4 w-4" /> Tanya via WhatsApp
    </a>
  );
}
