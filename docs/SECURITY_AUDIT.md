# Laporan Keamanan & Audit Dependensi — GEMA-SIAGA

Dokumen ini disusun untuk memenuhi **Ketentuan Teknis dan Keamanan MAGMA API Hackathon 2026 Bagian 7 (Persyaratan Keamanan Hasil Karya) dan Bagian 5 (Larangan Pengujian Keamanan)**.

> **Kepatuhan Bagian 5:** Tidak ada pemindaian kerentanan, *fuzzing*, maupun pengujian penetrasi apa pun yang diarahkan ke server PVMBG / `vsi.esdm.go.id`. Seluruh pengujian keamanan hanya dilakukan terhadap kode sumber lokal dan server GEMA-SIAGA sendiri dalam mode simulasi offline.

---

## 1. Kontrol Keamanan yang Diimplementasikan

1. **Perlindungan Kredensial & Token (Bagian 2 & 7.1):**
   - `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` hanya dibaca di sisi server (`server/config.js`) dari environment variable atau berkas `.env` yang dikecualikan di `.gitignore`.
   - Tidak ada kredensial maupun Bearer token dalam kode sumber, berkas riwayat Git, respons `/api/system/status`, maupun kode frontend.
   - Token yang diperoleh disimpan secara atomik pada berkas lokal `.cache/magma-token.json` dengan izin akses `0600`.
2. **Perlindungan Batas Penggunaan API (Bagian 3):**
   - Permintaan login dibatasi secara ketat **maksimal 1 kali per jam** (`LOGIN_COOLDOWN_MS = 3600000`) menggunakan *single-flight mutex* dan pengawasan header `Retry-After`.
   - Anggaran permintaan keluar dibatasi pada **40 permintaan/menit** (di bawah batas resmi 60/menit), dengan cache respons 60–180 detik dan interval pembaruan antarmuka otomatis 60 detik (jauh di atas batas minimum 3 detik).
   - Mendeteksi respons HTML F5 WAF (`Request Rejected`) untuk mencegah kegagalan parsing JSON dan mencatat *Support ID* untuk diagnostik.
3. **Header Keamanan HTTP & Anti-XSS (Bagian 7.2–7.4):**
   - `Content-Security-Policy` ketat (`default-src 'self'`; skrip hanya `'self'` & `https://accounts.google.com/gsi/client`; `object-src 'none'`; `frame-ancestors 'none'`; `base-uri 'self'`; `form-action 'self'`).
   - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, serta `Strict-Transport-Security` saat dijalankan di balik HTTPS.
   - Seluruh endpoint perubahan status (`/api/auth/*`, `/api/ux-metrics`) dilindungi pengecekan `Origin` / `Sec-Fetch-Site` anti-CSRF, batas payload `16 KB`, hashing kata sandi Web Crypto `PBKDF2-SHA256` (100.000 iterasi), cookie sesi `HttpOnly; SameSite=Lax`, verifikasi token JWT Google OIDC RS256 lewat JWKS, dan proteksi kunci `__proto__`/`constructor` terhadap *prototype pollution*.
   - Seluruh narasi HTML dari API resmi disanitasi di server (`server/sanitizer.js`) dan dirender ulang di browser melalui `DOMParser` dengan *tag allowlist* ketat tanpa menggunakan `innerHTML` pada data eksternal.
   - Tidak menyediakan endpoint unggah berkas maupun panel admin tanpa autentikasi.
4. **Validasi Masukan & Whitelist Proxy WMS:**
   - Koordinat lokasi divalidasi ketat dalam kotak batas Indonesia (`lat -11.5..6.5`, `lng 94.5..141.5`).
   - Proxy `/api/wms` hanya menerima operasi `GetMap` dan `GetLegendGraphic` pada daftar layer resmi `pmbgi:*` yang disetujui panitia; permintaan `GetCapabilities` atau layer di luar daftar langsung ditolak dengan `HTTP 403`.

---

## 2. Hasil Pemindaian Kerentanan Dependensi (`npm audit`)

Dijalankan pada 13 Desember 2026 terhadap paket terpasang (`package-lock.json`):

```text
$ npm audit
found 0 vulnerabilities
```

Seluruh 150 paket dalam pohon dependensi bersih dari kerentanan kategori *low*, *moderate*, *high*, maupun *critical*.

---

## 3. Hasil Pengujian Keamanan & Fungsionalitas Otomatis (`npm test`)

Dijalankan menggunakan Node.js built-in test runner (`node --test tests/*.test.mjs`):

```text
$ npm test
✔ haversineKm computes expected Indonesia coastal distance
✔ estimatePgaAndMmi obeys attenuation physics
✔ buildAttenuationProfile marks derived model disclaimer and produces curve + vulnerability rows
✔ selectSafeZone matches curated Padang TES and provides adaptive inland point elsewhere
✔ computeEvacuationRoute uses OSRM when available and falls back cleanly when offline
✔ parseExpiredAt handles YYYY-MM-DD and full datetime formats to 00:00 UTC next day
✔ parseRetryAfterMs supports integer seconds
✔ detectWafRejection extracts Support ID from F5 HTML rejection body
✔ MagmaGateway caches token, enforces 1-hour login cooldown, and never leaks secrets in status
✔ MagmaGateway handles WAF 403 HTML cleanly and falls back transparently in auto mode
✔ sanitizeOfficialHtml strips scripts, event handlers, and unsafe tags while preserving safe formatting
✔ stripHtmlToText produces clean plain text
✔ validateIndonesiaCoords accepts Indonesia coordinates and rejects out-of-range or NaN inputs
✔ validateDateIso checks calendar correctness
✔ validateIdentifier rejects path traversal and invalid characters
✔ WMS validation enforces official pmbgi whitelist and forbids GetCapabilities
✔ sanitizeCredentialValue trims whitespace, newlines, and accidental Postman braces
✔ API enforces security headers and mandatory PVMBG attribution
✔ Location assessment validates Indonesia bounds and computes evacuation route
✔ WMS proxy rejects GetCapabilities and unapproved layers with 403
✔ System status masks credentials and never exposes secret keys
✔ Worker handler enforces CSP/security headers, KV token reuse, and 1-hour login cooldown
✔ Worker handler blocks GetCapabilities and unapproved WMS layers with 403 and validates location bounds
✔ PBKDF2 password hashing and HMAC session tokens verify cleanly and reject tampering
✔ verifyGoogleIdToken cryptographically validates RS256 Google OIDC JWT via JWKS
✔ UX metrics calculations (SUS, UEQ-S, NPS) and aggregation compute accurate values
✔ Express and Cloudflare Worker auth + UX metrics endpoints operate cleanly
✔ OWASP Pentest PoC Suite (Local Scope Only): blocks CSRF, XSS, Prototype Pollution, SSRF, Path Traversal & DoS
ℹ tests 28 | pass 28 | fail 0
```

---

## 4. Verifikasi Deployment HTTPS & Pemindaian Riwayat Git (13 Desember 2026)

- **Endpoint HTTPS Publik:** `https://gema-siaga.panjiaji90.workers.dev/` diverifikasi mengembalikan header `strict-transport-security: max-age=31536000; includeSubDomains`, `content-security-policy` ketat (`script-src 'self' https://accounts.google.com/gsi/client`, `object-src 'none'`, `frame-ancestors 'none'`), `x-frame-options: DENY`, `x-content-type-options: nosniff`, `cross-origin-opener-policy: same-origin-allow-popups`, serta `HTTP 403` untuk permintaan terlarang `WMS GetCapabilities`.
- **Pengujian Konektivitas Live API MAGMA:** Berjalan lancar dengan `mode: "live"` tanpa timeout maupun penolakan WAF (`lastWafSupportId: null`, `lastUpstreamError: null`), dengan token disimpan di server `.cache/magma-token.json` dan Cloudflare KV `MAGMA_KV` (`tokenCached: true`) serta nol kebocoran kredensial di `/api/system/status` maupun UI.
- **Google OAuth 2.0 & Tur Interaktif:** `GOOGLE_CLIENT_ID` dipasang secara eksternal via environment Cloudflare Workers/lokal (`Client Secret` tidak disimpan di repo maupun runtime karena verifikasi token dilakukan secara kriptografis melalui JWKS Google RS256). Tur panduan sorotan aktif otomatis hanya untuk pengguna masuk (`Google/Email`) dan nonaktif bagi pengguna tamu.
- **Pemindaian Riwayat Git:** Seluruh riwayat commit dipindai sebelum publikasi ke GitHub (`https://github.com/NjieNjie/gema-siaga`) dan dipastikan bebas dari kredensial MAGMA, `SESSION_SECRET`, `Client Secret` OAuth Google, `.env`, `.cache/`, serta file build `.cloudflare/`.
