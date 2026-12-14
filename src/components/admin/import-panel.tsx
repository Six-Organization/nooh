"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ImportResult } from "@/lib/import/types";

type Phase = "idle" | "checking" | "importing";
const MAX_SHOWN = 200;

export function ImportPanel() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reset(next: File | null) {
    setFile(next);
    setResult(null);
    setError(null);
  }

  async function send(dry: boolean) {
    if (!file) return;
    setPhase(dry ? "checking" : "importing");
    setError(null);
    if (dry) setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("dry", dry ? "1" : "0");
      const res = await fetch("/api/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal memproses file.");
      setResult(data as ImportResult);
      if (!dry && data.applied) {
        toast.success("Impor selesai.");
        router.refresh();
      }
    } catch (e) {
      // File yang diedit di Excel setelah dipilih bisa jadi tidak terbaca lagi.
      const msg =
        e instanceof TypeError
          ? "File tidak bisa dibaca. Kalau barusan diedit, pilih ulang filenya."
          : e instanceof Error
            ? e.message
            : "Gagal memproses file.";
      setError(msg);
    } finally {
      setPhase("idle");
    }
  }

  const busy = phase !== "idle";
  const checkedOk = result?.ok && !result.applied && result.dryRun;
  const grouped = result
    ? Object.entries(
        result.issues.reduce<Record<string, ImportResult["issues"]>>((acc, i) => {
          (acc[i.sheet] ??= []).push(i);
          return acc;
        }, {})
      )
    : [];
  let shown = 0;

  return (
    <div className="max-w-3xl space-y-5">
      {/* Langkah 1 */}
      <Card className="gap-3 p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <span className="btn-gold-grad flex h-6 w-6 items-center justify-center rounded-full text-xs">
            1
          </span>
          Unduh template Excel
        </h2>
        <p className="text-sm text-muted-foreground">
          Berisi petunjuk, contoh, dan satu sheet untuk tiap jenis data. Tidak
          harus diisi semua; sheet yang kosong dilewati.
        </p>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/import/template"
            download
            className={buttonVariants({ variant: "default" })}
          >
            <Download className="h-4 w-4" /> Template kosong
          </a>
          <a
            href="/api/import/template?mode=data"
            download
            className={buttonVariants({ variant: "outline" })}
          >
            <Download className="h-4 w-4" /> Template + data saat ini
          </a>
        </div>
        <p className="text-xs text-muted-foreground">
          &quot;Data saat ini&quot; = semua yang sudah ada di sistem, bisa
          dilanjutkan di Excel dan sekaligus berfungsi sebagai cadangan.
        </p>
      </Card>

      {/* Langkah 2 */}
      <Card className="gap-3 p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <span className="btn-gold-grad flex h-6 w-6 items-center justify-center rounded-full text-xs">
            2
          </span>
          Unggah &amp; periksa
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            ref={fileRef}
            type="file"
            accept=".xlsx"
            disabled={busy}
            onChange={(e) => reset(e.target.files?.[0] ?? null)}
            className="max-w-sm"
          />
          <Button onClick={() => send(true)} disabled={!file || busy}>
            {phase === "checking" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Memeriksa…
              </>
            ) : (
              <>
                <FileSpreadsheet className="h-4 w-4" /> Periksa dulu
              </>
            )}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          &quot;Periksa dulu&quot; tidak menyimpan apa pun. Kamu bisa
          memperbaiki file dan memeriksa ulang sebanyak yang dibutuhkan.
        </p>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </p>
        )}

        {/* Ada masalah */}
        {result && !result.ok && (
          <div className="space-y-3" role="alert">
            <p className="flex items-center gap-2 text-sm font-medium text-destructive">
              <AlertTriangle className="h-4 w-4" />
              {result.issues.length} masalah ditemukan — belum ada yang
              disimpan. Perbaiki di Excel, lalu periksa lagi.
            </p>
            <div className="max-h-96 space-y-3 overflow-y-auto rounded-md border p-3">
              {grouped.map(([sheet, list]) => (
                <div key={sheet}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Sheet {sheet} ({list.length})
                  </p>
                  <ul className="space-y-1 text-sm">
                    {list.map((i, idx) => {
                      if (shown >= MAX_SHOWN) return null;
                      shown++;
                      return (
                        <li key={idx} className="flex gap-2">
                          <span className="w-16 shrink-0 tabular-nums text-muted-foreground">
                            {i.row ? `baris ${i.row}` : "umum"}
                          </span>
                          <span>{i.message}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {result.issues.length > MAX_SHOWN && (
                <p className="text-xs text-muted-foreground">
                  …dan {result.issues.length - MAX_SHOWN} masalah lain.
                  Perbaiki yang di atas dulu, lalu periksa ulang.
                </p>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Langkah 3 */}
      {result?.ok && (
        <Card className="gap-3 p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <span className="btn-gold-grad flex h-6 w-6 items-center justify-center rounded-full text-xs">
              3
            </span>
            {result.applied ? "Selesai" : "Siap diimpor"}
          </h2>

          {result.summary.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Tidak ada baris data yang terbaca di file ini.
            </p>
          ) : (
            <div className="overflow-hidden rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="p-2 text-left font-medium">Data</th>
                    <th className="p-2 text-right font-medium">Baru</th>
                    <th className="p-2 text-right font-medium">Diperbarui</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {result.summary.map((s) => (
                    <tr key={s.sheet}>
                      <td className="p-2">
                        {s.label}
                        {s.note && (
                          <span className="block text-xs text-muted-foreground">
                            {s.note}
                          </span>
                        )}
                      </td>
                      <td className="p-2 text-right tabular-nums">{s.baru}</td>
                      <td className="p-2 text-right tabular-nums">
                        {s.diperbarui}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {result.applied ? (
            <p className="flex items-center gap-2 text-sm font-medium text-[color:var(--gold-hi)]">
              <CheckCircle2 className="h-4 w-4" /> Semua data tersimpan. Cek di
              menu Produk, Jenis Katalog, dan lainnya.
            </p>
          ) : (
            checkedOk &&
            result.summary.length > 0 && (
              <div className="space-y-2">
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-[color:var(--gold-hi)]" />
                  Tidak ada masalah. Tidak ada data yang dihapus; yang sudah ada
                  hanya diperbarui sesuai file.
                </p>
                <Button
                  onClick={() => send(false)}
                  disabled={busy}
                  className="btn-gold-grad"
                >
                  {phase === "importing" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Mengimpor…
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" /> Impor sekarang
                    </>
                  )}
                </Button>
              </div>
            )
          )}
        </Card>
      )}
    </div>
  );
}
