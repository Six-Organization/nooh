import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { buildTemplate } from "@/lib/import/template";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Unduh template Excel. `?mode=data` = terisi data saat ini, selain itu kosong. Admin saja. */
export async function GET(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Tidak diizinkan." }, { status: 401 });
  }
  const mode = new URL(req.url).searchParams.get("mode") === "data" ? "data" : "kosong";
  const buf = await buildTemplate(mode);
  const date = new Date().toISOString().slice(0, 10);
  const filename = mode === "data" ? `data-noh-${date}.xlsx` : "template-impor-noh.xlsx";
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
