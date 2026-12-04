"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAuthenticated } from "@/lib/auth";
import { DEFAULT_PICKUP_BUFFER_DAYS } from "@/lib/leadtime";

/** Batas pengambilan (hari sebelum acara). Default kalau belum pernah disimpan. */
export async function getPickupBufferDays(): Promise<number> {
  const row = await prisma.appSetting.findUnique({ where: { id: 1 } });
  return row?.pickupBufferDays ?? DEFAULT_PICKUP_BUFFER_DAYS;
}

export async function savePickupBufferDays(days: number) {
  if (!(await isAuthenticated())) {
    throw new Error("Tidak diizinkan. Silakan login sebagai admin.");
  }
  if (!Number.isInteger(days) || days < 0 || days > 60) {
    throw new Error("Batas pengambilan harus angka 0–60 hari.");
  }
  await prisma.appSetting.upsert({
    where: { id: 1 },
    create: { id: 1, pickupBufferDays: days },
    update: { pickupBufferDays: days },
  });
  revalidatePath("/admin/pengaturan");
  revalidatePath("/rakit", "layout");
  revalidatePath("/katalog");
}
