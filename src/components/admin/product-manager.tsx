"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, ImageIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { rupiah } from "@/lib/format";
import { compressImageToWebp, formatBytes } from "@/lib/media/compress";
import {
  createProduct,
  updateProduct,
  deleteProduct,
  type ProductInput,
} from "@/lib/actions/products";

type Size = "KECIL" | "SEDANG" | "BESAR";
type ProductType = "COMPONENT" | "ALAS" | "PACKING" | "BUNDLE";
const SIZE_LABELS: Record<Size, string> = {
  KECIL: "Kecil",
  SEDANG: "Sedang",
  BESAR: "Besar",
};
const TYPE_LABELS: Record<ProductType, string> = {
  COMPONENT: "Komponen",
  ALAS: "Alas",
  PACKING: "Packing",
  BUNDLE: "Bundle",
};

type Category = { id: number; name: string };
type CatalogTypeOption = { id: number; name: string };
type LeadTier = { minQty: number; maxQty: number | null; days: number };
type QtyTier = {
  minQty: number;
  maxQty: number | null;
  unitPrice: number;
  leadDays: number;
};
type Product = {
  id: number;
  name: string;
  hpp: number;
  sellPrice: number;
  stock: number;
  imageUrl: string | null;
  size: Size | null;
  isBase: boolean;
  type: ProductType;
  description: string | null;
  catalogTypeId: number | null;
  categories: Category[];
  leadTimeTiers: LeadTier[];
  quantityTiers: QtyTier[];
};

export function ProductManager({
  products,
  categories,
  catalogTypes,
}: {
  products: Product[];
  categories: Category[];
  catalogTypes: CatalogTypeOption[];
}) {
  const catalogName = new Map(catalogTypes.map((t) => [t.id, t.name]));
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  function openNew() {
    setEditing(null);
    setOpen(true);
  }
  function openEdit(p: Product) {
    setEditing(p);
    setOpen(true);
  }

  function handleDelete(p: Product) {
    if (!confirm(`Hapus produk "${p.name}"?`)) return;
    startTransition(async () => {
      try {
        await deleteProduct(p.id);
        toast.success("Produk dihapus.");
        router.refresh();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Gagal menghapus.");
      }
    });
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Tambah Produk
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {editing ? "Edit Produk" : "Tambah Produk"}
              </DialogTitle>
            </DialogHeader>
            <ProductForm
              key={editing?.id ?? "new"}
              product={editing}
              categories={categories}
              catalogTypes={catalogTypes}
              onDone={() => {
                setOpen(false);
                router.refresh();
              }}
            />
          </DialogContent>
        </Dialog>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <div className="overflow-x-auto">
        <Table className="min-w-[780px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-14">Foto</TableHead>
              <TableHead>Nama</TableHead>
              <TableHead>Tipe / Ukuran</TableHead>
              <TableHead>Kategori</TableHead>
              <TableHead className="text-right">HPP</TableHead>
              <TableHead className="text-right">Harga Jual</TableHead>
              <TableHead className="text-right">Stok</TableHead>
              <TableHead className="w-24 text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="py-10 text-center text-muted-foreground"
                >
                  Belum ada produk.
                </TableCell>
              </TableRow>
            ) : (
              products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="h-10 w-10 overflow-hidden rounded bg-muted">
                      {p.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-muted-foreground">
                          <ImageIcon className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={p.type === "COMPONENT" ? "outline" : "default"}>
                        {TYPE_LABELS[p.type]}
                      </Badge>
                      {p.size && (
                        <Badge variant="outline">{SIZE_LABELS[p.size]}</Badge>
                      )}
                      {p.type === "BUNDLE" && (
                        <>
                          <Badge variant="secondary">
                            {p.quantityTiers.length} jenjang
                          </Badge>
                          <Badge
                            variant="outline"
                            className={
                              p.catalogTypeId == null
                                ? "border-dashed text-muted-foreground"
                                : ""
                            }
                          >
                            {p.catalogTypeId == null
                              ? "Jenis: Lainnya"
                              : catalogName.get(p.catalogTypeId) ?? "Jenis?"}
                          </Badge>
                        </>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {p.categories.map((c) => (
                        <Badge key={c.id} variant="secondary">
                          {c.name}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {rupiah(p.hpp)}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {p.type === "BUNDLE" ? (
                      <span className="text-muted-foreground">dari </span>
                    ) : null}
                    {rupiah(p.sellPrice)}
                  </TableCell>
                  <TableCell className="text-right">{p.stock}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => openEdit(p)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => handleDelete(p)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        </div>
      </div>
    </div>
  );
}

function ProductForm({
  product,
  categories,
  catalogTypes,
  onDone,
}: {
  product: Product | null;
  categories: Category[];
  catalogTypes: CatalogTypeOption[];
  onDone: () => void;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [catalogTypeId, setCatalogTypeId] = useState<string>(
    product?.catalogTypeId != null ? String(product.catalogTypeId) : ""
  );
  const [hpp, setHpp] = useState(product ? String(product.hpp) : "");
  const [sellPrice, setSellPrice] = useState(
    product ? String(product.sellPrice) : ""
  );
  const [stock, setStock] = useState(product ? String(product.stock) : "0");
  const [imageUrl, setImageUrl] = useState<string | null>(
    product?.imageUrl ?? null
  );
  const [selectedCats, setSelectedCats] = useState<number[]>(
    product?.categories.map((c) => c.id) ?? []
  );
  const [type, setType] = useState<ProductType>(
    product?.type ?? (product?.isBase ? "ALAS" : "COMPONENT")
  );
  const [size, setSize] = useState<Size | "">(product?.size ?? "");
  const [leadTiers, setLeadTiers] = useState<
    { minQty: string; maxQty: string; days: string }[]
  >(
    product?.leadTimeTiers.map((t) => ({
      minQty: String(t.minQty),
      maxQty: t.maxQty == null ? "" : String(t.maxQty),
      days: String(t.days),
    })) ?? []
  );
  const [qtyTiers, setQtyTiers] = useState<
    { minQty: string; maxQty: string; unitPrice: string; leadDays: string }[]
  >(
    product?.quantityTiers.map((t) => ({
      minQty: String(t.minQty),
      maxQty: t.maxQty == null ? "" : String(t.maxQty),
      unitPrice: String(t.unitPrice),
      leadDays: String(t.leadDays),
    })) ?? []
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const isBundle = type === "BUNDLE";
  const isAlas = type === "ALAS";
  const isComponent = type === "COMPONENT";
  const isPacking = type === "PACKING";

  const profit = (Number(sellPrice) || 0) - (Number(hpp) || 0);
  const markup =
    Number(hpp) > 0 ? Math.round((profit / Number(hpp)) * 100) : null;

  // --- Lead time tiers (ALAS) ---
  function addLeadTier() {
    setLeadTiers((prev) => [...prev, { minQty: "", maxQty: "", days: "" }]);
  }
  function updateLeadTier(
    i: number,
    field: "minQty" | "maxQty" | "days",
    val: string
  ) {
    setLeadTiers((prev) =>
      prev.map((t, idx) => (idx === i ? { ...t, [field]: val } : t))
    );
  }
  function removeLeadTier(i: number) {
    setLeadTiers((prev) => prev.filter((_, idx) => idx !== i));
  }

  // --- Quantity tiers (BUNDLE) ---
  function addQtyTier() {
    setQtyTiers((prev) => [
      ...prev,
      { minQty: "", maxQty: "", unitPrice: "", leadDays: "" },
    ]);
  }
  function updateQtyTier(
    i: number,
    field: "minQty" | "maxQty" | "unitPrice" | "leadDays",
    val: string
  ) {
    setQtyTiers((prev) =>
      prev.map((t, idx) => (idx === i ? { ...t, [field]: val } : t))
    );
  }
  function removeQtyTier(i: number) {
    setQtyTiers((prev) => prev.filter((_, idx) => idx !== i));
  }

  function toggleCat(id: number) {
    setSelectedCats((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      // Kompres ke WebP di browser dulu biar ringan.
      let toSend = file;
      if (file.type.startsWith("image/")) {
        const r = await compressImageToWebp(file);
        toSend = r.file;
        if (r.afterBytes < r.beforeBytes) {
          toast.message(
            `Foto dikompres ${formatBytes(r.beforeBytes)} → ${formatBytes(
              r.afterBytes
            )}`
          );
        }
      }
      const fd = new FormData();
      fd.append("file", toSend);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload gagal.");
      setImageUrl(data.url);
      toast.success("Foto terunggah.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload gagal.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if ((isComponent || isPacking) && !size) {
      toast.error("Item / packing wajib punya ukuran.");
      return;
    }

    const parsedLead = isAlas
      ? leadTiers.map((t) => ({
          minQty: Number(t.minQty),
          maxQty: t.maxQty.trim() === "" ? null : Number(t.maxQty),
          days: Number(t.days),
        }))
      : [];

    const parsedQty = isBundle
      ? qtyTiers.map((t) => ({
          minQty: Number(t.minQty),
          maxQty: t.maxQty.trim() === "" ? null : Number(t.maxQty),
          unitPrice: Number(t.unitPrice),
          leadDays: Number(t.leadDays),
        }))
      : [];

    if (isBundle && parsedQty.length === 0) {
      toast.error("Produk bundle wajib punya minimal 1 jenjang harga.");
      return;
    }

    // Bundle: harga jual = harga terendah (buat tampilan "mulai dari").
    const effectiveSell = isBundle
      ? parsedQty.length
        ? Math.min(...parsedQty.map((t) => t.unitPrice || 0))
        : 0
      : Number(sellPrice);

    const input: ProductInput = {
      name,
      hpp: Number(hpp),
      sellPrice: effectiveSell,
      stock: Number(stock),
      imageUrl,
      size: isBundle ? null : size === "" ? null : size,
      type,
      categoryIds: selectedCats,
      description: isBundle ? description : null,
      catalogTypeId:
        isBundle && catalogTypeId !== "" ? Number(catalogTypeId) : null,
      leadTimeTiers: parsedLead,
      quantityTiers: parsedQty,
    };
    setSaving(true);
    try {
      if (product) {
        await updateProduct(product.id, input);
        toast.success("Produk diperbarui.");
      } else {
        await createProduct(input);
        toast.success("Produk ditambahkan.");
      }
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name">Nama produk</Label>
        <Input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="ptype">Tipe produk</Label>
        <select
          id="ptype"
          value={type}
          onChange={(e) => setType(e.target.value as ProductType)}
          className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="COMPONENT">Komponen (item satuan untuk rakit)</option>
          <option value="ALAS">Alas (base parcel)</option>
          <option value="PACKING">Packing (pembungkus, dipilih di rakit)</option>
          <option value="BUNDLE">Bundle (produk jadi / katalog)</option>
        </select>
        <p className="text-xs text-muted-foreground">
          {isBundle
            ? "Harga & waktu diatur per jenjang jumlah pcs di bawah."
            : isAlas
            ? "Alas punya ukuran + waktu pengerjaan per pcs. Kapasitas dari matrix alas×packing."
            : isPacking
            ? "Packing dipilih customer bersama alas; kapasitas dari matrix alas×packing."
            : "Komponen dipakai di halaman rakit custom."}
        </p>
      </div>

      {isBundle && (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="space-y-2">
            <Label htmlFor="ctype">Jenis katalog</Label>
            <select
              id="ctype"
              value={catalogTypeId}
              onChange={(e) => setCatalogTypeId(e.target.value)}
              className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">— Lainnya (tanpa jenis) —</option>
              {catalogTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Customer memilih jenis dulu di halaman Katalog. Kelola daftar
              jenis di menu Jenis Katalog.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="desc">Deskripsi</Label>
            <textarea
              id="desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Isi parcel, ukuran, bahan, catatan…"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p className="text-xs text-muted-foreground">
              Tampil di halaman detail produk. Enter untuk baris baru.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="hpp">HPP / modal</Label>
          <MoneyInput id="hpp" value={hpp} onChange={setHpp} required />
        </div>
        {!isBundle && (
          <div className="space-y-2">
            <Label htmlFor="sell">Harga jual</Label>
            <MoneyInput
              id="sell"
              value={sellPrice}
              onChange={setSellPrice}
              required
            />
          </div>
        )}
      </div>

      {!isBundle && hpp !== "" && sellPrice !== "" && (
        <p
          className={`-mt-1 text-xs ${
            profit < 0 ? "text-destructive" : "text-muted-foreground"
          }`}
        >
          {profit < 0 ? (
            "Harga jual di bawah modal."
          ) : (
            <>
              Untung{" "}
              <span className="font-medium text-foreground">
                {rupiah(profit)}
              </span>
              /unit
              {markup !== null && ` · markup ${markup}%`}
            </>
          )}
        </p>
      )}

      <div className="space-y-2">
        <Label htmlFor="stock">Stok</Label>
        <Input
          id="stock"
          type="number"
          min={0}
          value={stock}
          onChange={(e) => setStock(e.target.value)}
          required
        />
      </div>

      {/* Ukuran — untuk komponen & alas */}
      {!isBundle && (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="space-y-2">
            <Label htmlFor="size">
              {isAlas
                ? "Ukuran alas"
                : isPacking
                ? "Ukuran packing"
                : "Ukuran item"}
            </Label>
            <select
              id="size"
              value={size}
              onChange={(e) => setSize(e.target.value as Size | "")}
              className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">— pilih ukuran (wajib) —</option>
              <option value="KECIL">Kecil</option>
              <option value="SEDANG">Sedang</option>
              <option value="BESAR">Besar</option>
            </select>
            {(isComponent || isPacking) && (
              <p className="text-xs text-muted-foreground">
                {isPacking
                  ? "Ukuran packing dipakai di matrix kapasitas."
                  : "Item satuan wajib punya ukuran."}
              </p>
            )}
          </div>

          {isAlas && (
            <div className="space-y-2 border-t pt-3">
              <div className="flex items-center justify-between">
                <Label>Waktu pengerjaan (per pcs)</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addLeadTier}
                >
                  <Plus className="h-3 w-3" /> Tier
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Contoh: 1–10 pcs = 3 hari, 11–50 pcs = 7 hari. Kosongkan
                &quot;maks&quot; untuk tanpa batas atas (mis. 51+).
              </p>
              {leadTiers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada tier. Tanpa tier, alas bisa dipesan kapan saja tanpa
                  cek waktu.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-2 text-xs text-muted-foreground">
                    <span className="flex-1">Min pcs</span>
                    <span className="flex-1">Maks pcs</span>
                    <span className="flex-1">Hari</span>
                    <span className="w-8" />
                  </div>
                  {leadTiers.map((t, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        placeholder="1"
                        value={t.minQty}
                        onChange={(e) =>
                          updateLeadTier(i, "minQty", e.target.value)
                        }
                        className="flex-1"
                      />
                      <Input
                        type="number"
                        min={1}
                        placeholder="∞"
                        value={t.maxQty}
                        onChange={(e) =>
                          updateLeadTier(i, "maxQty", e.target.value)
                        }
                        className="flex-1"
                      />
                      <Input
                        type="number"
                        min={0}
                        placeholder="hari"
                        value={t.days}
                        onChange={(e) =>
                          updateLeadTier(i, "days", e.target.value)
                        }
                        className="flex-1"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="w-8 shrink-0"
                        onClick={() => removeLeadTier(i)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Jenjang harga + lead time — untuk bundle */}
      {isBundle && (
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <Label>Jenjang harga &amp; waktu (per pcs)</Label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={addQtyTier}
            >
              <Plus className="h-3 w-3" /> Jenjang
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Mulai dari 1 pcs, nyambung tanpa celah. Jenjang terakhir kosongkan
            &quot;maks&quot; (tanpa batas atas). Makin banyak biasanya harga/pcs
            turun &amp; hari lebih panjang.
          </p>
          {qtyTiers.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada jenjang. Tambah minimal satu (mis. 1–∞).
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex gap-2 text-xs text-muted-foreground">
                <span className="w-[52px]">Min</span>
                <span className="w-[52px]">Maks</span>
                <span className="flex-1">Harga/pcs</span>
                <span className="w-[52px]">Hari</span>
                <span className="w-7" />
              </div>
              {qtyTiers.map((t, i) => {
                const up = Number(t.unitPrice) || 0;
                const perProfit = up - (Number(hpp) || 0);
                return (
                  <div key={i} className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        placeholder="1"
                        value={t.minQty}
                        onChange={(e) =>
                          updateQtyTier(i, "minQty", e.target.value)
                        }
                        className="w-[52px] px-2"
                      />
                      <Input
                        type="number"
                        min={1}
                        placeholder="∞"
                        value={t.maxQty}
                        onChange={(e) =>
                          updateQtyTier(i, "maxQty", e.target.value)
                        }
                        className="w-[52px] px-2"
                      />
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder="Rp/pcs"
                        value={t.unitPrice}
                        onChange={(e) =>
                          updateQtyTier(i, "unitPrice", e.target.value)
                        }
                        className="flex-1 tabular-nums"
                      />
                      <Input
                        type="number"
                        min={0}
                        placeholder="hari"
                        value={t.leadDays}
                        onChange={(e) =>
                          updateQtyTier(i, "leadDays", e.target.value)
                        }
                        className="w-[52px] px-2"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="w-7 shrink-0"
                        onClick={() => removeQtyTier(i)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                    {t.unitPrice !== "" && hpp !== "" && (
                      <p
                        className={`pl-1 text-xs ${
                          perProfit < 0
                            ? "text-destructive"
                            : "text-muted-foreground"
                        }`}
                      >
                        {perProfit < 0
                          ? "harga di bawah modal"
                          : `untung ${rupiah(perProfit)}/pcs`}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <Label>Kategori</Label>
        {categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Belum ada kategori. Buat dulu di menu Kategori.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => {
              const active = selectedCats.includes(c.id);
              return (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => toggleCat(c.id)}
                  className={`rounded-full border px-3 py-1 text-sm transition ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-accent"
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="foto">Foto produk</Label>
        <div className="flex items-center gap-3">
          <div className="h-16 w-16 overflow-hidden rounded bg-muted">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt="preview"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                <ImageIcon className="h-5 w-5" />
              </div>
            )}
          </div>
          <div className="space-y-1">
            <Input
              id="foto"
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
              }}
            />
            {uploading && (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> Mengunggah…
              </p>
            )}
            {imageUrl && !uploading && (
              <button
                type="button"
                onClick={() => setImageUrl(null)}
                className="text-xs text-muted-foreground hover:text-destructive"
              >
                Hapus foto
              </button>
            )}
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button type="submit" disabled={saving || uploading}>
          {saving ? "Menyimpan…" : product ? "Simpan Perubahan" : "Tambah"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function MoneyInput({
  id,
  value,
  onChange,
  required,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
        Rp
      </span>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="pl-9 tabular-nums"
      />
    </div>
  );
}
