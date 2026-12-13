#!/usr/bin/env bash
# Batasi port 80/443 di VPS hanya untuk IP Cloudflare (domain di-proxy Cloudflare).
# Aman dijalankan ulang (idempotent); dijalankan mingguan via /etc/cron.d/ufw-cloudflare.
# Lokasi di server: /usr/local/sbin/ufw-cloudflare.sh  (jalan sebagai root)
set -euo pipefail

TAG="cloudflare"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
V4RE='^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$'
V6RE='^[0-9a-f:]+/[0-9]{1,3}$'

curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4 -o "$TMP/v4"
curl -fsS --max-time 20 https://www.cloudflare.com/ips-v6 -o "$TMP/v6"
# Pastikan diakhiri newline, lalu buang baris kosong.
for f in "$TMP/v4" "$TMP/v6"; do echo >> "$f"; sed -i '/^[[:space:]]*$/d' "$f"; done

# Validasi: format CIDR benar & jumlahnya masuk akal (jangan sampai mengunci diri).
if grep -Evq "$V4RE" "$TMP/v4" || grep -Evq "$V6RE" "$TMP/v6"; then
  echo "Daftar IP Cloudflare formatnya aneh — batal." >&2; exit 1
fi
[ "$(grep -c . "$TMP/v4")" -ge 10 ] && [ "$(grep -c . "$TMP/v6")" -ge 5 ] || {
  echo "Daftar IP Cloudflare terlalu sedikit — batal." >&2; exit 1; }
cat "$TMP/v4" "$TMP/v6" > "$TMP/all"

# 1) Tambah aturan untuk semua IP Cloudflare (yang sudah ada otomatis dilewati).
while read -r cidr; do
  ufw allow proto tcp from "$cidr" to any port 80,443 comment "$TAG" >/dev/null
done < "$TMP/all"

# 2) Hapus aturan Cloudflare lama yang IP-nya sudah tidak ada di daftar baru.
ufw status numbered | grep "# $TAG" | tac | while read -r line; do
  num="$(echo "$line" | grep -oE '^\[ *[0-9]+\]' | tr -dc '0-9')"
  cidr="$(echo "$line" | grep -oE '([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]+|[0-9a-f]*:[0-9a-f:]*/[0-9]+' | head -1)"
  if [ -n "$num" ] && [ -n "$cidr" ] && ! grep -qxF "$cidr" "$TMP/all"; then
    ufw --force delete "$num" >/dev/null && echo "hapus aturan lama: $cidr"
  fi
done

# 3) Tutup akses 80/443 dari mana saja (setelah aturan Cloudflare terpasang).
ufw --force delete allow 80/tcp >/dev/null 2>&1 || true
ufw --force delete allow 443/tcp >/dev/null 2>&1 || true

echo "OK: $(ufw status | grep -c "# $TAG") aturan Cloudflare aktif untuk port 80,443."
