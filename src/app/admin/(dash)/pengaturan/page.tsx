import { getPickupBufferDays } from "@/lib/actions/settings";
import { PickupSettingForm } from "@/components/admin/pickup-setting-form";

export const dynamic = "force-dynamic";

export default async function PengaturanPage() {
  const days = await getPickupBufferDays();

  return (
    <div>
      <h1 className="mb-1 font-serif text-2xl font-semibold">Pengaturan</h1>
      <p className="mb-6 max-w-[60ch] text-sm text-muted-foreground">
        Batas pengambilan: customer harus mengambil pesanan paling lambat sekian
        hari sebelum acara. Waktu pengerjaan dihitung sampai batas ini, di Rakit
        Parcel dan Katalog.
      </p>
      <PickupSettingForm initial={days} />
    </div>
  );
}
