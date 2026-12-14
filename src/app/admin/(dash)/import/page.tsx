import { ImportPanel } from "@/components/admin/import-panel";

export const dynamic = "force-dynamic";

export default function ImportPage() {
  return (
    <div>
      <h1 className="mb-1 font-serif text-2xl font-semibold">Impor Excel</h1>
      <p className="mb-6 max-w-[70ch] text-sm text-muted-foreground">
        Isi semua data di Excel dulu (boleh dicicil), lalu impor sekaligus:
        produk, kategori, jenis katalog, jenjang harga, jenis rakit,
        personalisasi, kapasitas, dan pengaturan. Impor hanya menambah &amp;
        memperbarui, tidak pernah menghapus. Foto produk dipasang setelahnya
        lewat menu Foto Massal.
      </p>
      <ImportPanel />
    </div>
  );
}
