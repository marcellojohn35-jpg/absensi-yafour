# Absensi Yafour — P0 V0.8 (candidate)

Private school attendance prototype. Only synthetic records are permitted until the school approves an actual pilot. P0 is a source release; the previous privately hosted V0.7 remains unchanged.

## Changes
- Four role-specific sign-in portals (student, teacher, parent, administrator). The API requires the selected role and rejects mismatched credentials without issuing a session; existing approved accounts and passwords remain unchanged.
- Persistent students, create/edit/deactivate/reactivate, opaque DB-generated 192-bit QR tokens and replacement. Old demo QR codes intentionally fail after migration. Existing attendance is copied and retained.
- Accounts have independently salted password hashes, generated one-time temporary passwords, required password change, admin approval, reset and revocation. Admin checks guardian/student relationship manually before approval; this is not identity verification automation.
- Role-scoped API roster and card endpoints; student gets own card only, parent gets linked attendance and no QR token, gate teacher sees active roster but not cards. Static browser assets no longer contain QR packs, roster, or shared passwords. The older QR files are synthetic test fixtures only.
- Configurable weekday and late cutoff in Asia/Jakarta. Changes affect new scans, not prior attendance.

## Build / verify
Node.js 24, Python 3 with Pillow and libzbar, and Poppler (pdfinfo/pdftoppm/pdftotext).
```sh
npm install --ignore-scripts
npm test
node scripts/test-dynamic-qr.mjs
npm run build
node --check dist/server/index.js
```
The build bundles the pinned qrcode-terminal QR encoder (MIT-licensed upstream QRCode component) from installed dependencies. No external QR API receives tokens. `YAF_QR_PACKAGE_DIR` is an optional override for an already-installed copy used in an offline build.

## Hosting prerequisites
- Private ChatGPT Sites Worker, DB binding, trusted outer authentication header and existing hosting manifest (not committed).
- Configure a unique 16+ character random `YAF_BOOTSTRAP_PASSWORD` through the hosting secret manager before deployment. Never commit the value. On initial login as `admin-demo`, the admin must change it; once the account exists the bootstrap secret is no longer accepted. Remove the bootstrap secret after successful setup.
- Apply migration 0004 in staging first. It preserves attendance and invalidates legacy sessions, subscriptions and QR tokens. Previously printed cards must be replaced; existing demo accounts must be recreated. Back up the existing DB first.
- The optional VAPID private key is a deployment secret; re-register devices after migration.
- Outer private Site remains owner-only; independent parent/teacher access for production still requires hosting/auth design and school authorization. No actual school NISN or contact details should be uploaded to this demo.

## Remaining
Live browser/phone tests, hosting migration and performance, verification and approval process by school staff, audit logs, retention/backups, queueing and recovery when offline, attendance correction/holidays, and QR-sharing prevention remain open. The random QR is a bearer credential; staff should verify the student presenting it.

## V0.9 staging operations
- Admin-only dated reports and CSV, manual attendance corrections with a required reason, actor and timestamp. Raw scans stay immutable in the application; the newest correction changes the effective attendance for student, guardian and staff.
- Admin-only school holidays (set/cancel with reason); holidays block new QR scans, never erase existing attendance. Holiday decisions are retained.
- The report includes original scans, corrections and holiday history. This is an operational attendance audit, not yet a comprehensive security/account audit or independent tamper-proof storage.
- Apply migration 0005 only to staging using synthetic data. Prior raw attendance is preserved. Test results below are local, not a school-approved production launch.

## Vercel demo migration
V0.9 uses a separate PostgreSQL database with only generated 458 fictional student records. The prior private D1 Site and its data are untouched. Run postgres/schema.sql once on the new empty database. Set DATABASE_URL securely, as well as YAF_SETUP_TOKEN_HASH (the SHA-256 hash of a random, single-use 32-byte token). Open /setup.html#TOKEN privately to choose a temporary administrator password. Only one demo admin may exist. After activation, sign in and change the temporary password. Never commit secrets or actual student records. Push notifications need separate VAPID setup and device tests.

## V0.10 — pilot fiktif
- Terapkan migrasi tambahan `postgres/006_v010.sql` tepat satu kali setelah schema V0.9; migrasi tidak menghapus data.
- Admin: Ganti password → Buat kode pemulihan (sekali pakai, 30 hari, simpan secara pribadi). Kode lama batal saat membuat kode baru atau mengganti password. Jika lupa password sebelum membuat kode, hubungi pengelola deployment.
- Admin: Data siswa → impor CSV `kode,nama,kelas` (maksimal 250 baris per batch, kode unik case-insensitive, kelas X/XI/XII-N). Baris yang memiliki kode yang sama dengan database dilewati; siswa lama tanpa kode tidak otomatis dicocokkan. Gunakan hanya data fiktif.
- Tes: `npm test`; `node scripts/test-postgres.mjs` menerima URL database QA kosong dari stdin, bukan database produksi. Tes menulis akun/siswa fiktif ke QA; jangan menyimpan atau mencetak URL.
- Belum untuk data sungguhan: uji fisik scanner, push perangkat, prosedur persetujuan sekolah, retensi data, dan backup/restore masih diperlukan.
