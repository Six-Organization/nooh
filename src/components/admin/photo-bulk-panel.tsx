"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { compressImageToWebp, formatBytes } from "@/lib/media/compress";
import { setProductPhoto } from "@/lib/actions/photos";

type Product = {
  id: number;
  name: string;
  type: string;
  imageUrl: string | null;
};

type Status = "idle" | "working" | "done" | "error";
type Item = {
  key: string;
  file: File;
  preview: string;
  productId: number | null; // null = belum dipilih / lewati
  status: Status;
  message?: string;
};

const MAX_FILES = 200;
const CONCURRENCY = 3;

/** Samakan penulisan: huruf kecil, `_`/`-` jadi spasi, spasi ganda dirapikan. */
function norm(s: string) {
  return s.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}
function baseName(filename: string) {
  return filename.replace(/\.[^.]+$/, "");
}

export function PhotoBulkPanel({ products }: { products: Product[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [overwrite, setOverwrite] = useState(false);
  const [running, setRunning] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Nama → id produk (nama ganda tidak dicocokkan otomatis).
  const byName = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const p of products) {
      const k = norm(p.name);
      m.set(k, m.has(k) ? null : p.id);
    }
    return m;
  }, [products]);
  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  // Lepas URL preview saat komponen ditutup.
  useEffect(
    () => () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.preview)),
    []
  );

  function addFiles(list: FileList | File[]) {
    const files = [...list];
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length < files.length)
      toast.error(`${files.length - images.length} file dilewati (bukan gambar).`);
    setItems((prev) => {
      const room = MAX_FILES - prev.length;
      if (images.length > room)
        toast.error(`Maksimal ${MAX_FILES} foto sekali unggah.`);
      const added = images.slice(0, Math.max(0, room)).map<Item>((file) => ({
        key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()
          .toString(36)
          .slice(2, 7)}`,
        file,
        preview: URL.createObjectURL(file),
        productId: byName.get(norm(baseName(file.name))) ?? null,
        status: "idle",
      }));
      return [...prev, ...added];
    });
  }

  function patch(key: string, p: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...p } : i)));
  }
  function remove(key: string) {
    setItems((prev) => {
      const gone = prev.find((i) => i.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return prev.filter((i) => i.key !== key);
    });
  }
  function clearAll() {
    items.forEach((i) => URL.revokeObjectURL(i.preview));
    setItems([]);
  }

  // Produk yang dipilih lebih dari satu foto → tidak boleh jalan.
  const usage = new Map<number, number>();
  for (const i of items)
    if (i.productId !== null && i.status !== "done")
      usage.set(i.productId, (usage.get(i.productId) ?? 0) + 1);
  const hasConflict = [...usage.values()].some((n) => n > 1);

  const skipsExisting = (i: Item) =>
    !overwrite &&
    i.productId !== null &&
    !!productById.get(i.productId)?.imageUrl &&
    i.status !== "done";
  const eligible = items.filter(
    (i) =>
      (i.status === "idle" || i.status === "error") &&
      i.productId !== null &&
      !skipsExisting(i)
  );
  const matched = items.filter((i) => i.productId !== null).length;
  const doneCount = items.filter((i) => i.status === "done").length;

  async function uploadOne(item: Item): Promise<boolean> {
    patch(item.key, { status: "working", message: "Mengompres…" });
    try {
      const r = await compressImageToWebp(item.file);
      patch(item.key, { message: "Mengunggah…" });
      const fd = new FormData();
      fd.append("file", r.file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Upload gagal.");
      const saved = await setProductPhoto(item.productId as number, data.url);
      if (!saved.ok) throw new Error(saved.error);
      patch(item.key, {
        status: "done",
        message: `${formatBytes(r.beforeBytes)} → ${formatBytes(r.afterBytes)}`,
      });
      return true;
    } catch (e) {
      patch(item.key, {
        status: "error",
        message: e instanceof Error ? e.message : "Gagal.",
      });
      return false;
    }
  }

  async function start() {
    const queue = [...eligible];
    if (queue.length === 0) return;
    setRunning(true);
    let ok = 0;
    let fail = 0;
    const worker = async () => {
      for (let it = queue.shift(); it; it = queue.shift()) {
        if (await uploadOne(it)) ok++;
        else fail++;
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker)
    );
    setRunning(false);
    router.refresh();
    if (fail === 0) toast.success(`${ok} foto terpasang.`);
    else toast.error(`${ok} berhasil, ${fail} gagal — lihat tabel, lalu coba lagi.`);
  }

  return (
    <div className="max-w-4xl space-y-4">
      <Card className="gap-3 p-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (!running) addFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition ${
            dragOver ? "border-[color:var(--gold)] bg-muted/40" : "border-border"
          }`}
        >
          <ImagePlus className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm">
            Tarik foto ke sini, atau{" "}
            <button
              type="button"
              className="font-medium underline underline-offset-2"
              onClick={() => inputRef.current?.click()}
              disabled={running}
            >
              pilih dari komputer
            </button>
          </p>
          <p className="text-xs text-muted-foreground">
            Banyak foto sekaligus (maks {MAX_FILES}). Otomatis dikecilkan ke
            WebP sebelum diunggah.
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      </Card>

      {items.length > 0 && (
        <Card className="gap-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              <strong>{items.length}</strong> foto · <strong>{matched}</strong>{" "}
              sudah ada produknya
              {doneCount > 0 && (
                <>
                  {" "}
                  · <strong>{doneCount}</strong> terpasang
                </>
              )}
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => setOverwrite(e.target.checked)}
                disabled={running}
              />
              Timpa foto yang sudah ada
            </label>
          </div>

          <ul className="divide-y rounded-md border">
            {items.map((i) => {
              const p = i.productId !== null ? productById.get(i.productId) : null;
              const dupe = i.productId !== null && (usage.get(i.productId) ?? 0) > 1;
              const skipped = skipsExisting(i);
              return (
                <li key={i.key} className="flex flex-wrap items-center gap-3 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={i.preview}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded object-cover"
                  />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-sm" title={i.file.name}>
                      {i.file.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(i.file.size)}
                    </p>
                  </div>

                  <select
                    value={i.productId ?? ""}
                    disabled={running || i.status === "done"}
                    onChange={(e) =>
                      patch(i.key, {
                        productId: e.target.value ? Number(e.target.value) : null,
                        status: i.status === "error" ? "idle" : i.status,
                        message: undefined,
                      })
                    }
                    className="h-9 w-56 max-w-full rounded-md border bg-background px-2 text-sm"
                    aria-label={`Produk untuk ${i.file.name}`}
                  >
                    <option value="">— pilih produk / lewati —</option>
                    {products.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.name}
                        {pr.imageUrl ? " (sudah ada foto)" : ""}
                      </option>
                    ))}
                  </select>

                  <div className="w-44 text-xs">
                    {i.status === "working" && (
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {i.message}
                      </span>
                    )}
                    {i.status === "done" && (
                      <span className="flex items-center gap-1 text-[color:var(--gold-hi)]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Terpasang ·{" "}
                        {i.message}
                      </span>
                    )}
                    {i.status === "error" && (
                      <span className="flex items-start gap-1 text-destructive">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {i.message}
                      </span>
                    )}
                    {(i.status === "idle" || i.status === "error") && (
                      <>
                        {i.productId === null && i.status === "idle" && (
                          <span className="text-muted-foreground">
                            Belum dipilih — dilewati
                          </span>
                        )}
                        {dupe && (
                          <span className="text-destructive">
                            Produk ini dipakai {usage.get(i.productId as number)}{" "}
                            foto
                          </span>
                        )}
                        {skipped && !dupe && (
                          <span className="text-muted-foreground">
                            Sudah punya foto — dilewati
                          </span>
                        )}
                        {p && !dupe && !skipped && i.status === "idle" && (
                          <span className="text-muted-foreground">Siap</span>
                        )}
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => remove(i.key)}
                    disabled={running && i.status === "working"}
                    className="rounded p-1 text-muted-foreground hover:text-foreground"
                    aria-label={`Hapus ${i.file.name} dari daftar`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>

          {hasConflict && (
            <p role="alert" className="text-sm text-destructive">
              Satu produk hanya punya satu foto. Ada produk yang dipilih lebih
              dari satu foto — ganti atau hapus salah satunya.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={start}
              disabled={running || hasConflict || eligible.length === 0}
              className="btn-gold-grad"
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Mengunggah…
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" /> Unggah {eligible.length} foto
                </>
              )}
            </Button>
            <Button variant="outline" onClick={clearAll} disabled={running}>
              Kosongkan daftar
            </Button>
            <p className="text-xs text-muted-foreground">
              Jangan tutup halaman ini saat mengunggah.
            </p>
          </div>
        </Card>
      )}
    </div>
  );
}
