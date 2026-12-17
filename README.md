# DataEase — Statistical Calculation Assistant ("Data Made Easy")

Proyek Akhir Pemrograman Website. Aplikasi web statis interaktif untuk menghitung statistika dasar, dibangun hanya dengan **HTML5, CSS3, dan Vanilla JavaScript** (tanpa framework JS maupun CSS). Font dan ikon memakai Google Fonts / Material Symbols.

## 1. Deskripsi
| Halaman | Fungsi |
|---|---|
| `index.html` | Beranda, ringkasan contoh data (dihitung langsung oleh JS), kartu 3 kalkulator, 3 riwayat terakhir |
| `deskriptif.html` | Mean, median, modus, min, max, rentang, varians & standar deviasi (sampel/populasi), diagram batang |
| `frekuensi.html` | Tabel distribusi frekuensi + kumulatif (Sturges/manual 2–20 kelas), histogram |
| `korelasi.html` | Korelasi Pearson (r), arah, kekuatan, r², garis regresi, scatter plot |
| `riwayat.html` | Daftar hasil tersimpan (localStorage): cari, filter, detail, hapus satu/semua, ekspor PDF |

## 2. Struktur
```
dataease/
├── index.html  deskriptif.html  frekuensi.html  korelasi.html  riwayat.html
├── css/style.css      (token desain, Flexbox/Grid, media query, @media print, tema gelap)
├── js/script.js       (logika, DOM, validasi, localStorage, grafik SVG)
├── js/vendor/xlsx.full.min.js   (SheetJS 0.18.5, pembaca Excel; dimuat hanya saat file Excel diunggah)
└── assets/favicon.svg
```

## 3. Cara kerja fitur JavaScript
- **Parsing & validasi:** `parseList()` memecah input (koma/spasi/baris baru), menolak token non-angka, lalu menampilkan pesan error informatif di `#form-errors` dan menandai kolom `aria-invalid`. Validasi khusus: data kosong, n minimum, rentang 0 (frekuensi), k manual 2–20, baris X/Y tidak lengkap, jumlah pasangan < 2, varians X/Y nol.
- **Perhitungan:** `computeDesk`, `computeFreq`, `computePearson`. Interval kelas = ⌈(rentang + satuan data)/k⌉ sehingga kelas tidak tumpang tindih dan nilai maksimum selalu tercakup.
- **Manipulasi DOM dinamis:** hasil dirender ke `#hasil`; penghitung angka langsung saat mengetik; tabel pasangan X–Y bisa tambah/hapus baris; filter & pencarian riwayat real-time; menu hamburger; toast; dialog konfirmasi.
- **Grafik SVG:** dibuat dengan JS dan digambar ulang saat lebar kontainer berubah (`ResizeObserver`), sehingga tajam di mobile.
- **localStorage:** kunci `dataease.riwayat.v1` (riwayat) dan `dataease.tema` (tema terang/gelap). Detail riwayat dihitung ulang dari input yang tersimpan.
- **Ekspor PDF:** `window.print()` dengan laporan khusus (`#print-report`) + `@media print`; pilih "Simpan sebagai PDF" pada dialog cetak.

## 4. Unggah Berkas CSV / Excel
Ketiga kalkulator (Deskriptif, Frekuensi, Korelasi) menerima berkas **.csv, .tsv, .txt, .xlsx, .xls** (maks. 5 MB) lewat tombol *Pilih berkas* atau drag & drop.
- Pemisah CSV (`,` `;` tab `|`), encoding (UTF-8/BOM/UTF-16/Windows-1252), dan baris judul dideteksi otomatis.
- Angka berformat Indonesia (`72,5`, `1.234,56`) maupun internasional (`1,234.56`) dikenali.
- Berkas Excel dengan banyak sheet: pilih sheet dan kolom lewat dropdown. Korelasi: pilih kolom X dan Y.
- Sel kosong/non-angka diabaikan dan dilaporkan; batas data: 1000 angka (deskriptif/frekuensi) dan 200 pasangan (korelasi).
- Semua diproses di browser; berkas tidak dikirim ke server.

## 5. Screenshot
Tempel wireframe (dari folder Stitch) dan screenshot hasil akhir Desktop & Mobile di sini.
