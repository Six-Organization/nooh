import { getProductsForPhotos } from "@/lib/actions/photos";
import { PhotoBulkPanel } from "@/components/admin/photo-bulk-panel";

export const dynamic = "force-dynamic";

export default async function PhotoBulkPage() {
  const products = await getProductsForPhotos();
  return (
    <div>
      <h1 className="mb-1 font-serif text-2xl font-semibold">Foto Massal</h1>
      <p className="mb-6 max-w-[70ch] text-sm text-muted-foreground">
        Unggah banyak foto produk sekaligus. Beri nama file sama dengan nama
        produk (mis. <em>Dupa Cendana.jpg</em>) supaya otomatis terpasang ke
        produk yang tepat; yang tidak cocok bisa dipilih manual. Produk harus
        sudah ada (tambahkan lewat menu Produk atau Impor Excel).
      </p>
      <PhotoBulkPanel products={products} />
    </div>
  );
}
