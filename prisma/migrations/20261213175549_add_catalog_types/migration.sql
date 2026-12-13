-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "catalogTypeId" INTEGER,
ADD COLUMN     "description" TEXT;

-- CreateTable
CREATE TABLE "CatalogType" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "imageUrl" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogType_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogType_slug_key" ON "CatalogType"("slug");

-- CreateIndex
CREATE INDEX "Product_catalogTypeId_idx" ON "Product"("catalogTypeId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_catalogTypeId_fkey" FOREIGN KEY ("catalogTypeId") REFERENCES "CatalogType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed: jenis katalog awal dari client (bisa diubah/dihapus di /admin/katalog).
INSERT INTO "CatalogType" ("name", "slug", "sortOrder") VALUES
  ('Salin Sok', 'salin-sok', 1),
  ('Parcel Dupa', 'parcel-dupa', 2),
  ('Parcel Snack & Dupa', 'parcel-snack-dupa', 3),
  ('Parcel Snack', 'parcel-snack', 4),
  ('Parcel Natal', 'parcel-natal', 5)
ON CONFLICT ("slug") DO NOTHING;
