import { Loader2 } from "lucide-react";
import { SiteHeader } from "@/components/site/site-header";

/** Tampilan sementara saat halaman customer sedang dimuat. */
export function PageLoading() {
  return (
    <>
      <SiteHeader />
      <main
        role="status"
        className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4"
      >
        <Loader2 className="h-9 w-9 animate-spin text-[color:var(--gold)]" />
        <p className="text-sm text-muted-foreground">Memuat…</p>
      </main>
    </>
  );
}
