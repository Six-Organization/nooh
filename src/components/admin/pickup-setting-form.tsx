"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { savePickupBufferDays } from "@/lib/actions/settings";

export function PickupSettingForm({ initial }: { initial: number }) {
  const router = useRouter();
  const [days, setDays] = useState(String(initial));
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(days);
    if (days === "" || !Number.isInteger(n) || n < 0 || n > 60) {
      toast.error("Isi angka 0–60 hari.");
      return;
    }
    setSaving(true);
    try {
      await savePickupBufferDays(n);
      toast.success("Batas pengambilan disimpan.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <Label htmlFor="pickupDays">
          Pengambilan paling lambat (hari sebelum acara)
        </Label>
        <Input
          id="pickupDays"
          type="number"
          inputMode="numeric"
          min={0}
          max={60}
          value={days}
          onChange={(e) => setDays(e.target.value)}
          className="w-32"
        />
      </div>
      <Button type="submit" disabled={saving}>
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        {saving ? "Menyimpan…" : "Simpan"}
      </Button>
    </form>
  );
}
