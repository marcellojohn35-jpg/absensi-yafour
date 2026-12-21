# Absensi Yafour — demo V0.6

Prototipe absensi QR sekolah dengan 458 siswa fiktif, admin, guru, satu akun siswa dan satu akun orang tua demo. Semua identitas dan QR hanya contoh. Portal orang tua menampilkan riwayat 31 hari terakhir. Rekap harian dapat diunduh CSV dan kartu dapat dicetak per kelas.

## Pemeriksaan lokal

Gunakan Node.js 24 atau versi yang mendukung `node:sqlite`:

```sh
node scripts/test.mjs
node scripts/test-push.mjs
node scripts/build.mjs
node --check dist/server/index.js
```

QR yang sudah dihasilkan tersedia sebagai `web/qr-pack-*.json`. Untuk membuat ulang dan menguji pembacaan QR secara mandiri, gunakan Python 3, Pillow, ReportLab, dan libzbar:

```sh
python scripts/make-qr.py
python scripts/test-qr.py
```

Hosting menggunakan Cloudflare Worker dan D1 melalui ChatGPT Sites. Repo tidak mengandung manifest identitas deployment maupun secret VAPID. Build lokal menghasilkan Worker, tetapi membutuhkan lingkungan hosting dengan binding DB dan autentikasi Sites agar bisa dijalankan. Terapkan migrasi sesuai jurnal.

## Status

- Tes API lokal: 458 kartu unik diproses, semua percobaan ganda ditolak; pengujian role, login, persetujuan, dan push tiruan berhasil.
- QR: 458 kartu didekode oleh ZBar.
- Belum teruji: kamera, latensi hosting, notifikasi push di perangkat sungguhan.
- Sebelum produksi: persetujuan pihak sekolah, akun unik dan proses verifikasi wali, pengelolaan roster, token QR acak yang bisa dicabut, HTTPS dan kebijakan akses, uji gerbang, keamanan/privasi, backup dan prosedur pemulihan.
- Demo dibatasi untuk pemilik Site, jangan masukkan identitas siswa asli. QR demo dapat diprediksi; akun dan kata sandi demo tidak boleh dipakai untuk produksi.
