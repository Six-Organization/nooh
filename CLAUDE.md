@AGENTS.md

# noh-app

Website rakit **custom parcel**: customer memilih & mencampur produk satuan, melihat estimasi harga (Σ harga jual × qty), lalu checkout via **WhatsApp**. Admin (login) mengelola produk & kategori.

## Stack
Next.js 16 (App Router, TS, `src/`, alias `@/*`) · Tailwind v4 · shadcn/ui (pakai `@base-ui`, jadi gunakan prop `render`, BUKAN `asChild`) · Zustand · Prisma 7 → Postgres (produksi: Postgres di VPS; dulu Neon) · Vercel Blob (foto).

## Tema brand (NOOH × Lavanya) — light + dark
Maroon + emas, dua mode. `src/app/globals.css`: `:root` = LIGHT (parchment/cream, emas dalam), `.dark` = NIGHT (maroon) → semua komponen shadcn ikut otomatis. Toggle: `next-themes` via `src/components/theme-provider.tsx` (di `layout.tsx`, `attribute="class"`, `defaultTheme="dark"`, `enableSystem=false`, `html suppressHydrationWarning`) + `src/components/theme-toggle.tsx` (pakai guard `mounted` + aria-label stabil agar tak mismatch hidrasi) di topbar customer, admin dash, & login.
Token theme-aware: `--gold`/`--gold-hi` (emas dalam di light untuk kontras teks), `--page-bg`, `--topbar-bg`, `--footer-bg`. `.thumb-bg` sengaja tetap maroon gelap di kedua mode (tile produk). Font di `layout.tsx`: Jost (`--font-jost`), Cormorant Garamond (`--font-cormorant`, `font-serif`/heading), Great Vibes (`--font-great-vibes`, `font-script`). Helper: `.gold-text`, `.btn-gold-grad`, `.thumb-bg`, `.eyebrow`. Ornamen batik: `src/components/brand/ornament.tsx`; wordmark: `src/components/brand/wordmark.tsx`. Hero + topbar + footer di `page.tsx`.

## Wajib
- **Node 22** (`.nvmrc`). Jalankan `nvm use` sebelum `npm`/`next`. Node 21 bikin Prisma 7 gagal.
- Prisma 7 pakai driver adapter `@prisma/adapter-pg` (`src/lib/prisma.ts`) + generator baru `prisma-client` → output `src/generated/prisma` (gitignored; `postinstall: prisma generate`). Config di `prisma7.config.ts` (datasource hanya `url`).

## Struktur
- `src/app/page.tsx` — **landing company profile** (`force-dynamic`): hero (kanan = kolase 2×2 produk **bundle** → klik ke `/katalog`, fallback foto `public/assets/*.jpeg`), Tentang, Koleksi (galeri), Keunggulan, **Testimoni** (`testimonials-section.tsx`: foto + video autoplay dari model `Testimonial`, dikelola di `/admin/testimoni`), CTA.
- `src/app/rakit/page.tsx` — **pemilih jenis rakit** (`force-dynamic`, `rakit-chooser.tsx`; reset store saat ganti jenis) → `src/app/rakit/[slug]/page.tsx` = **builder** jenis itu → `src/components/customer/customer-store.tsx`. Jenis rakit (`RakitType`) dikelola admin: tiap jenis punya kumpulan produk + field personalisasi sendiri. Semua jenis reuse mekanik sama (alas+packing+poin+matrix).
- `src/app/katalog/page.tsx` — **katalog produk bundle/jadi** (`force-dynamic`) → `src/components/customer/bundle-catalog.tsx`. Alur: pilih **tanggal acara** dulu → produk difilter by sisa waktu (jenjang yang lead time-nya > sisa waktu dicoret) → input pcs → harga/pcs & total per jenjang → checkout WA / Nego WA.
- Header/footer dipakai-ulang: `src/components/site/{site-header,site-footer}.tsx` (header punya CTA "Rakit Parcel" → `/rakit` + toggle tema + Admin)
- `src/app/admin/login` — login; `src/app/admin/(dash)/{products,categories,rakit,personalisasi,kapasitas,bookings}` — dashboard (dilindungi `src/middleware.ts`). **Jenis Rakit**: kelola `RakitType` + assign produk & field. **Personalisasi**: `PersonalizationField` (SELECT/TEXT) + opsi. **Kapasitas**: editor matrix 3×3 (ukuran alas × packing → poin). **Bookings**: daftar nomor WA + ringkasan pesanan customer (model `Booking`), tombol salin nomor ber-consent (bekal broadcast). Products page punya stat tiles (total produk/alas/kategori/nilai stok). Nav aktif: `src/components/admin/admin-nav.tsx`. Form produk: `MoneyInput` (prefix Rp) + indikator untung/markup live; tabel dibungkus `overflow-x-auto` (responsif).
- `src/lib/actions/{products,categories,auth,bookings,capacity,rakit-types,personalization}.ts` — server actions (cek `isAuthenticated()` untuk mutasi; `createBooking` & getter publik). Checkout customer (katalog & rakit) lewat `src/components/customer/checkout-dialog.tsx`: minta nama + nomor WA + consent → simpan `Booking` → buka WhatsApp (pesan WA + ringkasan booking memuat personalisasi).
- `src/store/parcel.ts` — Zustand (persist localStorage)
- `src/app/api/upload/route.ts` — upload foto/video ke Vercel Blob (param `folder`: `products` default / `testimonials`; terima image/* & video/*). Catatan: serverless body limit ~4.5MB — video besar sebaiknya dikonversi ke WebM ringan (atau nanti pakai client upload Blob).
- Admin menu: `/admin/{products,categories,rakit,personalisasi,kapasitas,testimoni,bookings}`.

## Data
Model `Product` (name, hpp, sellPrice, stock, imageUrl?, `size` enum `Size?`, `isBase` bool, `type` enum `ProductType`) ↔ `Category` (many-to-many). **`ProductType`**: `COMPONENT` (item satuan rakit), `ALAS` (base parcel), `PACKING` (pembungkus, dipilih bareng alas; punya ukuran+harga), `BUNDLE` (produk jadi/katalog). Model `CapacityRule` (`alasSize`,`packingSize`,`capacity`, unique) = matrix kapasitas rakit custom. `isBase` disinkron otomatis dengan `type=ALAS` (server action set keduanya). Alas punya `LeadTimeTier[]` (`{minQty, maxQty?, days}`). Bundle punya `QuantityTier[]` (`{minQty, maxQty?, unitPrice, leadDays}`) — jenjang harga+lead time per pcs; divalidasi di `products.ts` (mulai dari 1, nyambung tanpa celah, tepat satu tanpa batas atas). Bundle `sellPrice` diisi otomatis = harga jenjang terendah (tampilan "mulai dari"), `size` null. Helper harga bundle: `src/lib/pricing.ts` (`tierFor`, `bundleTotal`, `priceFrom`, `maxQtyWithinDays`, `isOrderableWithinDays`). `maxQty` null = tanpa batas atas. Item `COMPONENT` wajib punya `size`. Migrasi: `npx prisma migrate dev`.

## Aturan parcel (customer)
1 alas + **1 packing** per parcel + sistem **poin**. `src/lib/capacity.ts`: `ITEM_POINTS` (kecil=1, sedang=2, besar=3). **Kapasitas = matrix kombinasi ukuran alas × ukuran packing** (`capacityFor`), bukan lagi `ALAS_CAPACITY` (konstanta lama masih ada tapi tak dipakai custom). Matrix disimpan di model `CapacityRule` (9 baris 3×3), default `DEFAULT_CAPACITY_MATRIX` kalau DB kosong; dikelola admin di `/admin/kapasitas` (`src/lib/actions/capacity.ts`). Customer: **pilih tanggal acara dulu** (gate di depan) → pilih alas (alas yang lead-time minimalnya > sisa waktu dikunci "Tidak keburu") → pilih packing → isi item (total poin ≤ kapasitas matrix) → isi **pcs**. Waktu pengerjaan dari tier alas sesuai pcs (`src/lib/leadtime.ts`). **Batas pengambilan** = tanggal acara − `AppSetting.pickupBufferDays` (default 5, diatur di `/admin/pengaturan`, `src/lib/actions/settings.ts`); berlaku di rakit & katalog. Kalau `hari ini + leadDays > batas pengambilan` → popup blokir + "Nego via WA". Total = (alas + packing + item) × pcs. Store `src/store/parcel.ts` (punya `base`, `packing`, `items`, `deliveryDate`); UI `customer-store.tsx` (matrix via context, `getCapacityMatrix` dari `rakit/page.tsx`; guard hidrasi `useSyncExternalStore`).

## Env (`.env`, contoh di `.env.example`)
`DATABASE_URL`, `DIRECT_URL`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `NEXT_PUBLIC_WHATSAPP_NUMBER`, `BLOB_READ_WRITE_TOKEN`, `FONNTE_TOKEN` (opsional, broadcast WA via Fonnte).

## Deploy
- **VPS** (DomaiNesia Lite 1GB, Ubuntu 24.04, `103.169.206.192`, domain `mahalilaculture.com`): push ke `main` → `.github/workflows/deploy-vps.yml` build di GitHub (`output: "standalone"`) → rsync ke `/home/deploy/app/releases/<sha>` → symlink `current` → PM2 (`deploy/ecosystem.config.cjs`, app `nooh`, port 3000) → health check + rollback otomatis. Caddy (`deploy/Caddyfile` → `/etc/caddy/Caddyfile`) = reverse proxy + HTTPS. Env runtime di server: `/home/deploy/app/shared/.env` (bukan dari repo). Secrets GitHub: `VPS_HOST`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`, `NEXT_PUBLIC_WHATSAPP_NUMBER`. SSH: user `deploy` (app) / `root` (admin), password login dimatikan.
- **DB produksi = PostgreSQL 18 di VPS** (`127.0.0.1:5432`, db/role `nooh`, tuning 1GB di `/etc/postgresql/18/main/conf.d/10-nooh-1gb.conf`), dimigrasi dari Neon 2026-12-14. Migrasi skema jalan otomatis saat deploy (`prisma migrate deploy`, CLI di `/home/deploy/app/node_modules`). Backup harian 03:00 WITA → `/var/backups/nooh` (14 hari, cron `/etc/cron.d/nooh-db-backup`). Env Neon lama: `shared/.env.neon.bak`.
- **Vercel** (project `nooh`) masih auto-deploy dari `main` juga, tapi masih memakai Neon (data terpisah dari VPS).
- Jangan build di server (RAM 1GB); ubah env → edit `shared/.env` lalu `pm2 restart nooh` (env `NEXT_PUBLIC_*` butuh build ulang).

## Broadcast WA
`/admin/broadcast` (`src/lib/actions/broadcast.ts`): kirim pesan ke nomor ber-consent dari `Booking` lewat gateway **Fonnte** (`FONNTE_TOKEN`). Hanya jalan saat admin menekan tombol (tidak otomatis). Tanpa token → UI tampil tapi kirim dinonaktifkan (bisa salin nomor untuk manual).
