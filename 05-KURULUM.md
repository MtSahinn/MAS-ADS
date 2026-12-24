# Kurulum ve kullanım

## Bilgisayarınızda açma

`panel` klasöründe PowerShell açın:

```powershell
npm run dev
```

Adres: http://localhost:3100

- **Giriş ID:** `ADMIN`
- **Geçici şifre:** `panel\.data\ILK-GIRIS.txt` dosyasında. İlk girişte yeni şifre belirlersiniz; sonra bu dosyayı silin.

Panelde üç örnek müşteri ve demo reklam verisi hazırdır. Gerçek hesaplara bağlı değildir.

## İlk denemeler

1. **Müşteri Yönetimi → Yeni müşteri:** ID kendiliğinden önerilir, geçici şifre ekranda bir kez görünür.
2. **Bağlı hesaplar → Hesap bağla → Demo hesap ekle:** yeni müşteriye örnek veri bağlayın.
3. Gizli pencerede müşteri olarak girin ve onun ne gördüğüne bakın.

SMTP ayarlanana kadar e-postalar gönderilmez, `panel\.data\outbox` klasörüne dosya olarak yazılır.

## Komutlar

| Komut | İşi |
|---|---|
| `npm run dev` | Paneli açar |
| `npm test` | Testleri çalıştırır |
| `npm run typecheck` | Tip denetimi |
| `npm run build` | Canlı sürümü derler |
| `npm run db:seed` | Örnek müşterileri yükler |
| `npm run admin:create -- --id ID --email ad@alan.com --name "Ad"` | Yeni yönetici oluşturur |

Son iki komuttan önce paneli kapatın: yerel veritabanını aynı anda tek program açabilir. Canlı sunucuda bu komutları `NODE_ENV=production` ile çalıştırın; komut hangi veritabanına yazdığını ekranda gösterir.

## Yayına alma

Eksik zorunlu ayar varsa canlı sunucu açılmaz ve eksik olanı yazar.

1. HTTPS'li bir alan adı ve Node.js çalıştıran bir sunucu.
2. PostgreSQL veritabanı ve günlük yedek.
3. Ayarlar (`.env.example` dosyasındaki açıklamalarla):

| Ayar | Not |
|---|---|
| `DATABASE_URL` | Zorunlu |
| `APP_URL` | Tam adres, ör. `https://panel.alanadiniz.com` |
| `ENCRYPTION_KEY` | Canlı için yeni üretin ve ayrıca saklayın. Kaybolursa platform bağlantıları yeniden kurulur |
| `CRON_SECRET` | Yeni üretin |
| `SMTP_*`, `MAIL_FROM` | Şifre sıfırlama için zorunlu |
| `TRUSTED_PROXY_HOPS` | Öndeki proxy sayısı, genellikle 1 |
| `GOOGLE_*`, `META_*`, `TIKTOK_*` | [API erişim rehberi](02-API-ERISIM.md) |

4. Verilerin kendiliğinden güncellenmesi için zamanlanmış görev (ör. 3 saatte bir): `POST <APP_URL>/api/cron/sync`, başlık `Authorization: Bearer <CRON_SECRET>`.
5. Gerçek veriler platformların kendi panelleriyle karşılaştırılıp doğrulanana kadar `LIVE_WRITES_ENABLED=false` kalsın.

`.env.local` dosyasını ve `.data` klasörünü kimseyle paylaşmayın.

## GitHub

Kod [MtSahinn/MAS-ADS](https://github.com/MtSahinn/MAS-ADS) deposunda tutulur ve depo herkese açıktır.

- GitHub'a gitmeyenler: `panel/.env.local` (anahtarlar), `panel/.data` (veritabanı) ve `03-YOL-HARITASI.md` (iş planı).
- Bu üçünün GitHub'da yedeği yoktur. `ENCRYPTION_KEY` kaybolursa platform bağlantıları yeniden kurulur.
- Yeni bilgisayarda: depoyu indirin, `.env.example` dosyasından `.env.local` oluşturun, yukarıdaki kurulum adımlarını izleyin.
