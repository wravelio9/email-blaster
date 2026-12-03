# Email Blaster: Google Sheets + Template HTML

Mengirim email massal yang dipersonalisasi. Datanya diambil dari Google Sheets, isinya dari template HTML. Pengiriman berjalan paralel lewat SMTP, dan status tiap baris otomatis ditulis kembali ke sheet.

## Fitur
- **Cepat**: beberapa koneksi SMTP berjalan paralel dan setiap koneksi dipakai ulang (tidak login per email). Di tes lokal, 500 email terkirim dalam sekitar 2 detik. Di dunia nyata, kecepatannya dibatasi oleh provider SMTP.
- **Personalisasi**: semua kolom sheet bisa dipakai di template dan subjek, misalnya `{{ name }}`, `{{ company }}`, atau `{{ kode_voucher }}`.
- **Aman diulang**: kolom `status` dan `sent_at` terisi otomatis. Kalau dijalankan lagi, baris yang sudah `SENT` dilewati, jadi tidak ada yang menerima email dobel.
- Email yang tidak valid dan duplikat ditandai lalu dilewati. Baris berstatus `UNSUBSCRIBED` tidak akan pernah dikirimi.
- Ada retry otomatis untuk error sementara (4xx atau koneksi putus) dan rate limit global.
- Template dicek di semua baris sebelum pengiriman dimulai, jadi blast tidak berhenti di tengah jalan gara-gara ada variabel yang hilang.
- Setiap email berisi versi teks polos dan header `List-Unsubscribe` supaya tidak mudah masuk spam.

## Format Google Sheets
Baris pertama berisi header. Kolom `email` wajib ada, kolom lain bebas:

| email | name | company | status | sent_at |
|---|---|---|---|---|
| andi@contoh.com | Andi | PT Maju | | |

Kolom `status` dan `sent_at` dibuat otomatis kalau belum ada.

## Setup

### 1. Service account Google (agar script bisa membaca/menulis sheet)
1. Buka https://console.cloud.google.com, lalu buat atau pilih project.
2. Masuk ke **APIs & Services → Library** dan aktifkan **Google Sheets API**.
3. Masuk ke **APIs & Services → Credentials → Create credentials → Service account**. Setelah dibuat, buka tab **Keys → Add key → JSON**, lalu simpan file-nya sebagai `service_account.json` di folder ini.
4. Buka Google Sheet kamu, klik **Share**, lalu tambahkan email service account (`xxx@xxx.iam.gserviceaccount.com`) sebagai **Editor**.

### 2. SMTP
- **Gmail / Google Workspace**: aktifkan 2FA, buat **App Password** di https://myaccount.google.com/apppasswords, lalu isi `SMTP_PASS` dengan App Password tersebut. Batasnya sekitar 500 email/hari (Gmail biasa) atau sekitar 2.000/hari (Workspace).
- **Volume besar (ribuan ke atas)**: pakai layanan khusus seperti Amazon SES, Brevo, Mailgun, atau SendGrid. Layanan ini lebih cepat, limitnya lebih tinggi, dan deliverability-nya lebih baik.

### 3. Install & konfigurasi
```bash
pip install -r requirements.txt
cp .env.example .env      # lalu isi SHEET_ID, SMTP_USER, SMTP_PASS, dst.
```

## Cara pakai
```bash
# 1) Cek dulu: render tanpa mengirim
python blaster.py --template template.html --dry-run

# 2) Kirim 1 email tes ke diri sendiri untuk cek tampilan di inbox
python blaster.py --template template.html --test-to emailkamu@domain.com

# 3) Uji coba ke 20 kontak pertama
python blaster.py --template template.html --limit 20

# 4) Blast semuanya
python blaster.py --template template.html --subject "Promo Desember untuk {{ name }}"
```

Opsi lain:
- `--workers 10` menambah jumlah koneksi paralel.
- `--rate 10` mengatur maksimal email per detik (`0` berarti tanpa batas).
- `--resend` mengirim ulang ke baris yang sudah `SENT`.
- `--csv file.csv` memakai file CSV lokal sebagai pengganti Sheets (cocok untuk uji coba). Hasilnya ditulis ke `file.result.csv`.

## Rekomendasi kecepatan per provider
| Provider | WORKERS | RATE_PER_SEC |
|---|---|---|
| Gmail biasa | 2 | 1 |
| Google Workspace | 3 | 2 |
| Amazon SES / Brevo / Mailgun / SendGrid | 10–20 | sesuai kuota akun (mis. 14–50) |

Kalau banyak yang `FAILED` dengan kode 421, 450, atau 454, artinya kamu kena throttle. Turunkan `--rate`, lalu jalankan ulang. Baris yang gagal akan otomatis dicoba lagi.

## Supaya tidak masuk spam
- Kirim hanya ke kontak yang memberi izin (opt-in), dan sediakan link berhenti berlangganan. Orang yang berhenti berlangganan ditandai `UNSUBSCRIBED` di sheet.
- Pakai domain sendiri dan atur **SPF, DKIM, DMARC**. Gmail dan Yahoo mewajibkan ini untuk pengirim massal.
- Untuk domain baru, naikkan volume secara bertahap (warm-up).
