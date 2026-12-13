"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, ImageIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { compressImageToWebp } from "@/lib/media/compress";
import { slugify } from "@/lib/catalog";
import {
  createCatalogType,
  updateCatalogType,
  deleteCatalogType,
  type CatalogTypeInput,
} from "@/lib/actions/catalog";

type CatalogType = {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  active: boolean;
  sortOrder: number;
  count: number;
};

export function CatalogTypeManager({ types }: { types: CatalogType[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogType | null>(null);

  function handleDelete(t: CatalogType) {
    const note =
      t.count > 0
        ? ` ${t.count} produk di dalamnya tidak terhapus, tapi pindah ke "Lainnya".`
        : "";
    if (!confirm(`Hapus jenis "${t.name}"?${note}`)) return;
    startTransition(async () => {
      try {
        await deleteCatalogType(t.id);
        toast.success("Jenis dihapus.");
        router.refresh();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Gagal menghapus.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> Tambah Jenis
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Jenis" : "Tambah Jenis"}</DialogTitle>
          </DialogHeader>
          <CatalogTypeForm
            key={editing?.id ?? "new"}
            type={editing}
            nextOrder={Math.max(0, ...types.map((t) => t.sortOrder)) + 1}
            onDone={() => {
              setOpen(false);
              router.refresh();
            }}
          />
        </DialogContent>
      </Dialog>

      {types.length === 0 ? (
        <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
          Belum ada jenis katalog.
        </p>
      ) : (
        <Card className="divide-y p-0">
          {types.map((t) => (
            <div key={t.id} className="flex items-center gap-3 p-3">
              <div className="thumb-bg h-14 w-14 shrink-0 overflow-hidden rounded">
                {t.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={t.imageUrl}
                    alt={t.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-muted-foreground/60">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t.name}</span>
                  {!t.active && <Badge variant="outline">Disembunyikan</Badge>}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  #{t.sortOrder} · /katalog/{t.slug}
                  {t.description ? ` · ${t.description}` : ""}
                </p>
              </div>
              <Badge variant="secondary">{t.count} produk</Badge>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Edit ${t.name}`}
                onClick={() => {
                  setEditing(t);
                  setOpen(true);
                }}
              >
                <Pencil className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Hapus ${t.name}`}
                disabled={pending}
                onClick={() => handleDelete(t)}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

function CatalogTypeForm({
  type,
  nextOrder,
  onDone,
}: {
  type: CatalogType | null;
  nextOrder: number;
  onDone: () => void;
}) {
  const [name, setName] = useState(type?.name ?? "");
  const [slug, setSlug] = useState(type?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(type));
  const [description, setDescription] = useState(type?.description ?? "");
  const [imageUrl, setImageUrl] = useState<string | null>(
    type?.imageUrl ?? null
  );
  const [sortOrder, setSortOrder] = useState(
    String(type?.sortOrder ?? nextOrder)
  );
  const [active, setActive] = useState(type?.active ?? true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const { file: webp } = await compressImageToWebp(file);
      const fd = new FormData();
      fd.append("file", webp);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload gagal.");
      setImageUrl(data.url);
      toast.success("Foto sampul terunggah.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload gagal.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const input: CatalogTypeInput = {
      name,
      slug,
      description,
      imageUrl,
      active,
      sortOrder: Number(sortOrder) || 0,
    };
    setSaving(true);
    try {
      if (type) {
        await updateCatalogType(type.id, input);
        toast.success("Jenis diperbarui.");
      } else {
        await createCatalogType(input);
        toast.success("Jenis ditambahkan.");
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
        <Label htmlFor="ct-name">Nama jenis</Label>
        <Input
          id="ct-name"
          value={name}
          placeholder="mis. Parcel Dupa"
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="ct-slug">Alamat (slug)</Label>
        <Input
          id="ct-slug"
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
        />
        <p className="text-xs text-muted-foreground">
          Jadi alamat halaman: /katalog/{slugify(slug || name) || "…"}
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="ct-desc">Deskripsi singkat (opsional)</Label>
        <textarea
          id="ct-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="ct-foto">Foto sampul (opsional)</Label>
        <div className="flex items-center gap-3">
          <div className="thumb-bg h-16 w-16 shrink-0 overflow-hidden rounded">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt="sampul"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground/60">
                <ImageIcon className="h-5 w-5" />
              </div>
            )}
          </div>
          <div className="space-y-1">
            <Input
              id="ct-foto"
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
              }}
            />
            {uploading ? (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> Mengunggah…
              </p>
            ) : imageUrl ? (
              <button
                type="button"
                onClick={() => setImageUrl(null)}
                className="text-xs text-muted-foreground hover:text-destructive"
              >
                Hapus foto
              </button>
            ) : (
              <p className="text-xs text-muted-foreground">
                Kosong = pakai foto produk pertama di jenis ini.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-end gap-4">
        <div className="space-y-2">
          <Label htmlFor="ct-order">Urutan</Label>
          <Input
            id="ct-order"
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="w-24"
          />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-4 w-4 accent-[color:var(--gold)]"
          />
          Tampilkan di katalog
        </label>
      </div>

      <DialogFooter>
        <Button type="submit" disabled={saving || uploading}>
          {saving ? "Menyimpan…" : type ? "Simpan Perubahan" : "Tambah"}
        </Button>
      </DialogFooter>
    </form>
  );
}
