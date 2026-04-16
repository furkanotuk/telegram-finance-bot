# Telegram Finans Takip Botu

Telegram uzerinden gelir, gider ve abonelik takibi yapip verileri Google Sheets'e yazan JavaScript tabanli finans botu.

## Ozellikler

- Butonlu ana menu
- Komutlu veya menulu gelir/gider girisi
- Gunluk, haftalik, aylik ve tum zamanlar analizi
- Abonelik ekleme, duzenleme ve silme
- Bakiye ozeti
- Son islemler listesi
- Yaklasan abonelik gorunumu
- Duzenli ve okunakli HTML mesajlari
- Varsayilan para birimi ile hizli gelir/gider girisi
- Izinli kullanici listesi ile erisim kontrolu

## Kurulum

1. Node.js 20+ kur.
2. Bagimliliklari yukle:

```bash
npm install
```

3. `.env.example` dosyasini `.env` olarak kopyala ve degerleri doldur.
   `ALLOWED_USER_IDS` alanina bota erisebilecek Telegram kullanici ID'lerini virgulle yaz.
4. Google Cloud uzerinden service account olustur.
5. Service account JSON dosyasini proje klasorune koy veya JSON icerigini environment variable olarak sakla.
6. Google Sheet'i service account e-postasi ile paylas.
7. Botu calistir:

```bash
npm start
```

## Komutlar

- `/gelir 1250 TRY maas`
- `/gelir 1250`
- `/gider 480.75 TRY market`
- `/gider 300`
- `/analiz gunluk`
- `/abonelik ekle Netflix 229 TRY 12`
- `/abonelik duzenle Netflix 249 TRY 12`
- `/abonelik cikar Netflix`

## Google Sheet Sekmeleri

- `Transactions`
- `Subscriptions`

Uygulama bu sekmeleri otomatik olusturur.

## Docker / Coolify

Projede `Dockerfile` vardir. Coolify uzerinde `Dockerfile` ile deploy edebilirsin.

Coolify environment variable alanina sunlari gir:

- `TELEGRAM_BOT_TOKEN`
- `GOOGLE_SHEETS_ID`
- `ALLOWED_USER_IDS`
- `DEFAULT_CURRENCY`
- `TIMEZONE`
- `GOOGLE_SERVICE_ACCOUNT_JSON`

Notlar:

- `GOOGLE_SERVICE_ACCOUNT_JSON` alanina service account JSON icerigini tek satir olarak yapistirabilirsin.
- Alternatif olarak bir dosya mount edip `GOOGLE_SERVICE_ACCOUNT_FILE` kullanabilirsin.
- `service-account.json` dosyasini repo'ya ekleme; `.gitignore` ve `.dockerignore` buna gore ayarlandi.
