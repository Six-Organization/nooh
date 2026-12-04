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

/** Tombol nego saat tidak ada pilihan yang keburu untuk tanggal itu. */
export function NegoButton({ eventDate }: { eventDate: string }) {
  const number = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;
  if (!number) return null;
  const message = `Halo, saya mau NEGO pesanan untuk acara ${formatDateID(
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
