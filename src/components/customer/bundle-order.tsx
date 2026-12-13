"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, Clock, ShoppingBag } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { rupiah } from "@/lib/format";
import { todayISO, formatDateID, latestPickupISO } from "@/lib/leadtime";
import { PickupInfo, NegoButton } from "@/components/customer/pickup-info";
import {
  tierFor,
  maxQtyWithinDays,
  isOrderableWithinDays,
  type QtyTier,
} from "@/lib/pricing";
import {
  CheckoutDialog,
  type CheckoutPayload,
} from "@/components/customer/checkout-dialog";

function daysBetween(fromISO: string, toISODate: string): number {
  const a = new Date(fromISO + "T00:00:00");
  const b = new Date(toISODate + "T00:00:00");
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function tierRangeLabel(t: QtyTier): string {
  return t.maxQty == null ? `${t.minQty}+` : `${t.minQty}–${t.maxQty}`;
}

/**
 * Tabel jenjang harga + alur pesan di halaman detail produk bundle.
 * Tanggal acara baru ditanya setelah customer menekan "Pesan Sekarang".
 */
export function BundleOrder({
  product,
  typeName,
  pickupBufferDays,
}: {
  product: { id: number; name: string; quantityTiers: QtyTier[] };
  typeName: string;
  pickupBufferDays: number;
}) {
  const tiers = product.quantityTiers;
  const today = todayISO();
  const [started, setStarted] = useState(false);
  const [eventDate, setEventDate] = useState("");
  const [pcs, setPcs] = useState("1");
  const [coOpen, setCoOpen] = useState(false);
  const [payload, setPayload] = useState<CheckoutPayload | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  const remainingDays =
    eventDate && eventDate >= today ? daysBetween(today, eventDate) : null;
  const workDays =
    remainingDays === null ? null : remainingDays - pickupBufferDays;

  const qty = Number(pcs) || 0;
  const tier = qty >= 1 ? tierFor(tiers, qty) : null;
  const total = tier ? tier.unitPrice * qty : null;
  const feasible = tier != null && workDays !== null && tier.leadDays <= workDays;
  const orderable =
    workDays !== null && workDays >= 0 && isOrderableWithinDays(tiers, workDays);
  const maxQty =
    workDays === null ? null : maxQtyWithinDays(tiers, workDays);

  function start() {
    setStarted(true);
    // Tunggu panel tampil, lalu gulir & fokus ke tanggal.
    requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      dateRef.current?.focus({ preventScroll: true });
    });
  }

  function buildMessage(nego: boolean): string {
    return [
      "Halo NOOH, saya mau pesan produk:",
      `Produk: ${product.name} (${typeName})`,
      `Jumlah: ${qty} pcs`,
      tier ? `Harga: ${rupiah(tier.unitPrice)}/pcs` : "",
      `Tanggal acara: ${formatDateID(eventDate)}`,
      `Pengambilan paling lambat: ${formatDateID(
        latestPickupISO(eventDate, pickupBufferDays)
      )}`,
      total ? `Total estimasi: ${rupiah(total)}` : "",
      tier ? `Estimasi pengerjaan: ${tier.leadDays} hari` : "",
      typeof window !== "undefined" ? `Link: ${window.location.href}` : "",
      nego
        ? "\nUntuk jumlah ini waktunya mepet — apakah bisa dikerjakan lebih cepat? Saya siap nego."
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  function order() {
    if (!eventDate || remainingDays === null) {
      toast.error("Pilih tanggal acara dulu.");
      dateRef.current?.focus();
      return;
    }
    if (qty < 1) {
      toast.error("Isi jumlah pcs dulu.");
      return;
    }
    const nego = !feasible;
    setPayload({
      kind: "BUNDLE",
      summary: `${product.name} · ${qty} pcs${
        tier ? ` @ ${rupiah(tier.unitPrice)}` : ""
      }${total != null ? ` = ${rupiah(total)}` : ""}${nego ? " (nego)" : ""}`,
      total,
      eventDate,
      waMessage: buildMessage(nego),
    });
    setCoOpen(true);
  }

  return (
    <div className="space-y-5">
      {/* Jenjang harga */}
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="mb-2 text-sm font-medium">Harga sesuai jumlah pesanan</p>
        <div className="mb-1 flex text-[11px] uppercase tracking-wide text-muted-foreground">
          <span className="flex-1">Jumlah</span>
          <span className="flex-1 text-right">Harga/pcs</span>
          <span className="w-24 text-right">Pengerjaan</span>
        </div>
        {tiers.map((t, i) => {
          const active = started && tier === t;
          const fits = workDays === null || t.leadDays <= workDays;
          return (
            <div
              key={i}
              className={`flex items-center py-0.5 text-sm ${
                active ? "font-semibold text-[color:var(--gold-hi)]" : ""
              } ${fits ? "" : "text-muted-foreground/50 line-through"}`}
            >
              <span className="flex-1">{tierRangeLabel(t)} pcs</span>
              <span className="flex-1 text-right tabular-nums">
                {rupiah(t.unitPrice)}
              </span>
              <span className="w-24 text-right tabular-nums">
                {t.leadDays} hari
              </span>
            </div>
          );
        })}
        <p className="mt-2 text-xs text-muted-foreground">
          Makin banyak pcs, makin hemat per pcs-nya.
        </p>
      </div>

      {!started ? (
        <Button
          type="button"
          size="lg"
          onClick={start}
          className="btn-gold-grad h-12 w-full rounded-full text-base font-semibold"
        >
          <ShoppingBag className="h-5 w-5" /> Pesan Sekarang
        </Button>
      ) : (
        <Card ref={panelRef} className="scroll-mt-24 gap-4 p-5">
          {/* Langkah 1: tanggal acara */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-[color:var(--gold-hi)]" />
              <h2 className="font-semibold">1. Kapan acaramu?</h2>
            </div>
            <Label htmlFor="eventDate" className="sr-only">
              Tanggal acara
            </Label>
            <Input
              ref={dateRef}
              id="eventDate"
              type="date"
              min={today}
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-[200px]"
            />
            {remainingDays !== null && (
              <>
                <p className="text-sm text-muted-foreground">
                  Sisa waktu:{" "}
                  <span className="font-medium text-foreground">
                    {remainingDays} hari
                  </span>{" "}
                  ({formatDateID(eventDate)})
                </p>
                <PickupInfo
                  eventDate={eventDate}
                  remainingDays={remainingDays}
                  bufferDays={pickupBufferDays}
                />
              </>
            )}
          </div>

          {/* Langkah 2: jumlah pcs */}
          {remainingDays !== null &&
            (!orderable ? (
              <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-sm font-medium">
                  Waktunya terlalu dekat untuk produk ini.
                </p>
                <p className="text-sm text-muted-foreground">
                  Jumlah paling sedikit pun butuh{" "}
                  {Math.min(...tiers.map((t) => t.leadDays))} hari pengerjaan.
                  Coba tanggal lebih jauh, atau nego langsung via WhatsApp.
                </p>
                <NegoButton eventDate={eventDate} product={product.name} />
              </div>
            ) : (
              <div className="space-y-3 border-t pt-4">
                <h2 className="font-semibold">2. Berapa pcs?</h2>
                <div className="flex items-end gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="pcs" className="text-xs">
                      Jumlah (pcs)
                    </Label>
                    <Input
                      id="pcs"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={pcs}
                      onChange={(e) => setPcs(e.target.value)}
                      className="w-28"
                    />
                  </div>
                  <div className="flex-1 pb-1 text-right">
                    {total != null && (
                      <>
                        <div className="text-xs text-muted-foreground">
                          Total estimasi
                        </div>
                        <div className="font-serif text-2xl font-semibold tabular-nums">
                          {rupiah(total)}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {maxQty !== null && maxQty !== Infinity && (
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" /> Untuk tanggalmu, maksimal{" "}
                    <span className="font-medium text-foreground">
                      {maxQty} pcs
                    </span>
                  </p>
                )}

                {tier && !feasible && (
                  <p className="text-xs text-destructive">
                    Untuk {qty} pcs butuh {tier.leadDays} hari, waktu
                    pengerjaan {Math.max(workDays ?? 0, 0)} hari. Kurangi
                    jumlah atau nego via WA.
                  </p>
                )}

                <Button
                  type="button"
                  size="lg"
                  onClick={order}
                  className="w-full"
                  variant={feasible ? "default" : "outline"}
                >
                  {feasible ? "Pesan via WhatsApp" : "Nego via WhatsApp"}
                </Button>
              </div>
            ))}
        </Card>
      )}

      <CheckoutDialog open={coOpen} onOpenChange={setCoOpen} payload={payload} />
    </div>
  );
}
