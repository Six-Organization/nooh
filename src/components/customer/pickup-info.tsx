import { Send } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { formatDateID, latestPickupISO } from "@/lib/leadtime";

/** Ringkasan batas pengambilan di bawah pilihan tanggal acara. */
export function PickupInfo({
  eventDate,
  remainingDays,
  bufferDays,
}: {
  eventDate: string;
  remainingDays: number;
  bufferDays: number;
}) {
  const workDays = remainingDays - bufferDays;

  if (workDays < 0)
    return (
      <p className="text-sm text-destructive">
        Pesanan harus diambil {bufferDays} hari sebelum acara, jadi batasnya
        sudah lewat untuk tanggal ini.
      </p>
    );

  return (
    <p className="text-sm text-muted-foreground">
      Paling lambat diambil{" "}
      <span className="font-medium text-foreground">
        {formatDateID(latestPickupISO(eventDate, bufferDays))}
      </span>
      {bufferDays > 0 && ` (${bufferDays} hari sebelum acara)`}. Waktu
      pengerjaan{" "}
      <span className="font-medium text-foreground">{workDays} hari</span>.
    </p>
  );
}

/** Status waktu di keranjang: satu kesimpulan, tanpa tanggal yang bertabrakan. */
export function TimeStatus({
  pcs,
  leadDays,
  workDays,
  readyDate,
  latestPickup,
  maxPcs,
  nextEventDate,
}: {
  pcs: number;
  leadDays: number;
  workDays: number;
  readyDate: string;
  latestPickup: string;
  maxPcs: number | null;
  nextEventDate: string;
}) {
  if (readyDate <= latestPickup)
    return (
      <div className="space-y-0.5 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">
          Bisa diambil {formatDateID(readyDate)}
          {readyDate < latestPickup && ` – ${formatDateID(latestPickup)}`}
        </p>
        {leadDays > 0 && <p>Lama pengerjaan {leadDays} hari.</p>}
      </div>
    );

  return (
    <div className="space-y-1.5 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs">
      <p className="font-semibold text-destructive">
        Tidak keburu untuk {pcs} pcs
      </p>
      <p className="text-foreground">
        {workDays < 0
          ? "Batas pengambilan untuk tanggal acara ini sudah lewat."
          : `Butuh ${leadDays} hari pengerjaan, waktu yang ada hanya ${workDays} hari.`}
      </p>
      <p className="text-muted-foreground">Pilihanmu:</p>
      <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
        {maxPcs != null && maxPcs < pcs && (
          <li>Kurangi jadi maksimal {maxPcs} pcs</li>
        )}
        <li>Acara paling cepat {formatDateID(nextEventDate)}</li>
        <li>Atau nego lewat WhatsApp</li>
      </ul>
    </div>
  );
}

/** Tombol nego saat tidak ada pilihan yang keburu untuk tanggal itu. */
export function NegoButton({
  eventDate,
  product,
}: {
  eventDate: string;
  product?: string;
}) {
  const number = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;
  if (!number) return null;
  const message = `Halo, saya mau NEGO pesanan${
    product ? ` ${product}` : ""
  } untuk acara ${formatDateID(
    eventDate
  )} (waktunya mepet). Apakah masih bisa dikerjakan?`;
  return (
    <a
      href={`https://wa.me/${number}?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ className: "w-fit" })}
    >
      <Send className="h-4 w-4" /> Nego via WhatsApp
    </a>
  );
}
