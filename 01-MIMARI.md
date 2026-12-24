# Mimari

Google, Meta, TikTok, LinkedIn ve ChatGPT reklam hesaplarını tek yerde toplayan, Instagram ve Facebook paylaşımlarının sayılarını gösteren panel. Müşteri yalnızca kendi verisini görür.

## Genel yapı

```mermaid
flowchart LR
  Y[Yönetici] --> P[Panel<br/>Next.js]
  M[Müşteri<br/>ID + şifre] --> P
  P --> K[Kimlik ve roller]
  P --> R[Raporlar ve harita]
  P --> S[Reklam servisi<br/>yetki + bütçe tavanı + kayıt]
  R --> DB[(PostgreSQL)]
  K --> DB
  S --> DB
  S --> G[Google Ads API]
  S --> F[Meta Marketing API]
  S --> T[TikTok Business API]
  S --> L[LinkedIn ve ChatGPT Ads<br/>yalnızca okuma]
  O[Paylaşım servisi] --> F
  O --> DB
  C --> O
  C[Zamanlanmış görev] --> S
  K --> E[E-posta / SMTP]
```

Panel sayfaları platformlara doğrudan gitmez. Veriler zamanlanmış görevle veritabanına çekilir, sayfalar oradan okur. Böylece sayfalar hızlı açılır, API kotaları tükenmez ve bir platform çökse bile geçmiş veri görünür.

## Teknoloji

| Katman          | Seçim                                        | Neden                                                                           |
| --------------- | -------------------------------------------- | ------------------------------------------------------------------------------- |
| Uygulama        | Next.js 16, React 19, TypeScript             | Arayüz ve sunucu tek projede                                                    |
| Veritabanı      | PostgreSQL + Drizzle                         | Yerelde kurulum istemeyen gömülü PostgreSQL (PGlite), canlıda gerçek PostgreSQL |
| Oturum          | Veritabanında tutulan oturum, httpOnly çerez | Bir müşterinin erişimi anında kesilebilir                                       |
| Şifre           | scrypt (Node yerleşik)                       | Ek bağımlılık yok                                                               |
| API anahtarları | AES-256-GCM ile şifreli                      | Veritabanı sızsa da token'lar okunamaz                                          |
| Harita          | SVG: Hollanda (12 il, 342 ilçe, 4 haneli posta kodları), Türkiye (81 il, 973 ilçe), dünya ülkeleri | Harici harita servisi ve API ücreti yok |
| Arayüz bileşenleri | Base UI, Sonner, CVA + clsx, Recharts | Ayrıntı aşağıda: Arayüz |

## Roller ve yetki

| İşlem                          | Yönetici       | Müşteri (görüntüleme) | Müşteri (yönetim açık)                                 |
| ------------------------------ | -------------- | --------------------- | ------------------------------------------------------ |
| Kendi raporları ve haritası    | Tüm müşteriler | Evet                  | Evet                                                   |
| Kampanya durdur / başlat       | Evet           | Hayır                 | Evet (bütçesi tavanın üstündeki kampanyayı başlatamaz) |
| Günlük bütçe değiştir          | Evet           | Hayır                 | Tavan tutarına kadar, yalnızca tavanın para biriminde  |
| Müşteri oluştur, şifre sıfırla | Evet           | Hayır                 | Hayır                                                  |
| Platform bağlantısı ekle       | Evet           | Hayır                 | Hayır                                                  |

Yetki her sunucu işleminde yeniden denetlenir; düğmeyi gizlemek yetki sayılmaz. Her değişiklik `audit_log` tablosuna yazılır.

**Canlı yazma kilidi:** `LIVE_WRITES_ENABLED=true` yapılana kadar gerçek reklam hesaplarına hiçbir değişiklik gönderilmez.

## Veri kuralları

- Para mikro birimdedir (1 TL = 1.000.000). Farklı para birimleri **asla toplanmaz**; rapor para birimi seçtirir.
- `null` dönüşüm "platform vermiyor" demektir, 0 değildir. Ekranda "—" gösterilir.
- Bölge kodları ISO 3166-2'dir (TR-34 = İstanbul). Eşleşmeyen bölge atılmaz, "Eşleşmeyen" altında listelenir.
- Ortak (paylaşılan) bütçeler ve reklam seti düzeyindeki bütçeler panelden değiştirilemez.

## Yeni tablolar

| Tablo | İçerik |
|---|---|
| `keyword_metrics` | Google arama kelimelerinin günlük harcaması ve tıklaması |
| `social_accounts` | Bir müşteriye bağlı Instagram profili veya Facebook sayfası |
| `social_posts` | Paylaşım metni, bağlantısı, küçük resmi ve yayından bugüne toplam sayıları |

Küçük resimler veritabanında durur, çünkü ağların resim adresleri birkaç günde geçersiz olur. `/api/gorsel/<id>` resmi yalnızca o müşteriyi görmeye yetkili kişiye verir.

## Alt agent iş bölümü

İş, birbirinin dosyasına yazmayan alt agentlara bölünür. Koordinatör ortak temeli kurar, üç agent paralel çalışır, sonuçlar birleştirildikten sonra dördüncü agent bağımsız olarak inceler.

```mermaid
flowchart TD
  K0[Koordinatör: şema, sözleşmeler, arayüz parçaları] --> A1[Agent 1<br/>Kimlik ve müşteriler]
  K0 --> A2[Agent 2<br/>Reklam API]
  K0 --> A3[Agent 3<br/>Panel ve harita]
  A1 --> B[Koordinatör: birleştirme, derleme]
  A2 --> B
  A3 --> B
  B --> A4[Agent 4<br/>Test ve güvenlik]
  A4 --> D[Koordinatör: düzeltme, tarayıcı kontrolü, belgeler]
```

| Kim                           | Sorumluluk                                                                      | Yalnızca bu dosyalara yazar (`panel/` altında)                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Koordinatör**               | Şema, sözleşme, ortak arayüz, birleştirme, MD belgeleri                         | `src/lib/db`, `src/lib/contracts.ts`, `src/lib/crypto.ts`, `src/lib/audit.ts`, `src/lib/env.ts`, `src/components/ui`, yapılandırma dosyaları, `../*.md`                                              |
| **Agent 1: Kimlik**           | ID + şifre girişi, roller, maille şifre sıfırlama, müşteri yönetimi             | `src/lib/auth`, `src/lib/mail`, `src/app/giris`, `src/app/sifre-sifirla`, `src/app/sifre-degistir`, `src/app/cikis`, `src/app/admin/musteriler`, `scripts/create-admin.ts`, `tests/auth-*`           |
| **Agent 2: Reklam API**       | Google, Meta, TikTok bağlayıcıları, senkron, kampanya değişiklikleri, demo veri | `src/lib/ads`, `src/app/api`, `src/app/admin/baglantilar`, `scripts/seed.ts`, `tests/ads-*`                                                                                                          |
| **Agent 3: Panel**            | Müşteri paneli, yönetici özeti, grafikler, harita                               | `src/app/page.tsx`, `src/app/panel`, `src/app/admin/layout.tsx`, `src/app/admin/page.tsx`, `src/app/admin/panel`, `src/components` (`ui` hariç), `src/lib/reports`, `public/maps`, `tests/reports-*` |
| **Agent 4: Test ve güvenlik** | Kodu yazanlardan bağımsız inceleme, yetki ihlali denemeleri                     | `tests/security-*` (kaynak kodu değiştirmez, bulgu raporlar)                                                                                                                                         |

### Çalışma kuralları

1. Bir agent yalnızca kendi satırındaki dosyalara yazar.
2. Modüller birbirini `src/lib/contracts.ts` içindeki tiplerle tanır. Sözleşmeyi yalnızca koordinatör değiştirir.
3. Yeni paket veya şema değişikliği gerekirse agent bunu yapmaz, raporunda ister.
4. Paralel aşamada agentlar tip denetimi ve kendi testlerini çalıştırır; uygulamayı derlemek ve açmak koordinatöre aittir.
5. Agent 4 kodu yazan agentlardan biri olamaz.
6. Yeni bir reklam platformu, `src/lib/ads` altında bir adaptör dosyası ve `registry.ts` içinde bir kayıtla eklenir.

### 24 Aralık 2026 turu

Aynı kurallarla beş agent paralel çalıştı. Koordinatör şemayı, sözleşmeyi, anahtar kelime çekimini ve "i" balonunu hazırladı, sonra birleştirip denedi.

| Agent | İş | Alanı |
|---|---|---|
| Tema | Gündüz / gece modu, renkler | `globals.css`, `src/components/ui`, `src/lib/theme.ts` |
| Özet | Donut, tarih, işletmeler, kutular | `src/lib/reports/spend.ts`, `src/components/panel/spend-*` |
| Harita | Türkiye ilçeleri, açılış düzeyi | `src/lib/geo`, `public/maps`, `geo-map.tsx` |
| Paylaşımlar | Instagram ve Facebook metrikleri | `src/lib/social`, `paylasimlar` sayfaları |
| Hesaplar | LinkedIn, ChatGPT Ads, Bağlı hesaplar | `src/lib/ads`, `hesaplar` ve `baglantilar` sayfaları |

## Konum verisi

| Düzey (`geo_metrics.level`) | Kod | Kaynak |
|---|---|---|
| `country` | `NL` | Google, Meta, TikTok |
| `region` (il) | `NL-ZH`, `TR-34` | Google, Meta, TikTok |
| `city` (ilçe) | Hollanda belediye kodu `GM0599`, Türkiye ilçesi `TR-34-kadikoy` | Yalnızca Google: `geo_target_city`, Türkiye'de ayrıca `geo_target_district` |
| `postal` (mahalle, yalnızca Hollanda) | `NL-3011` | Yalnızca Google: `geo_target_postal_code` |

- Her düzey ayrı sorgudur ve ayrı saklanır; düzeyler birbirine eklenmez.
- Yeri bilinmeyen kayıt atılmaz: `?NL:Bilinmeyen`. Google ilçe veya posta kodu sorgusunu reddederse il ve ülke verisi yine kaydedilir.
- Türkiye'de şehir ve ilçe sorgusu aynı gösterimleri iki kez sayabileceği için toplanmaz; daha çok gösterimi ilçeye yerleştiren kullanılır.
- Açılış düzeyi `src/lib/geo/start.ts` içinde: iller. Bütün tıklamalar tek ildense o ilin ilçeleri.
- Türkiye sınırları: © OpenStreetMap katkıcıları (ODbL 1.0), geoBoundaries. Yeniden üretmek için `panel/scripts/build-tr-maps.mjs`.
- Hollanda sınırları CBS, Kadaster ve PDOK'tan (CC BY 4.0). Belediyeler 2026, mahalle adları 2025, posta kodları 2024 tarihli.
- Yöneticinin müşteri seçimi `musteri` çerezinde durur ve `src/lib/customer-choice.ts` ile okunur. Yalnızca görünüm tercihidir, erişim hakkı vermez; müşteri paneli bu çerezi okumaz.
- Hollanda haritasını yeniden üretmek için `panel/scripts/build-nl-maps.mjs`. Çıktılar `public/maps/nl.json`, `public/maps/nl-pc4/` ve `src/lib/geo/nl.json`.

## Arayüz

Renkler Digitalization Solutions sitesinden alındı ve `src/app/globals.css` içinde tanımlı.

Gece modu varsayılandır. Seçim `tema` çerezinde durur, sunucu sayfayı doğrudan o renklerle gönderir; açılışta renk değişmez.

| Renk | Gece | Gündüz | Kullanım |
|---|---|---|---|
| Zemin | `#181E2C` | `#F3F2EC` | Sayfa. Gece: üst çubuğun altında, sağ üstte ve sol altta yumuşak sarı ışık. Gündüz: maviden sarıya geçiş |
| Yüzey | `#222A3D` | `#FFFFFF` | Bölümler |
| Metin | `#F4F1EA` | `#101B30` | Ana metin |
| İkincil metin | `#B9C0D0` | `#515A6B` | Açıklama, etiket |
| Altın metin | `#D6AF5B` | `#7D5A12` | Bağlantı, seçim |
| Altın düğme | `#D6AF5B` | `#D6AF5B` | Ana düğme |
| Google | `#297DCB` | `#3863AD` | Platform ayrımı |
| Meta | `#D98748` | `#CF7943` | Platform ayrımı |
| TikTok | `#B65D8C` | `#99416C` | Platform ayrımı |
| LinkedIn | `#3FB2A6` | `#179586` | Platform ayrımı |
| AI Ads | `#A588F6` | `#9987DE` | Platform ayrımı |

Harita beş altın tonu kullanır. Değer arttıkça gece modunda açılır, gündüz modunda koyulaşır.

Başlıklar Bricolage Grotesque, metin DM Sans. Harita ve platform renkleri renk körlüğü ve karşıtlık denetiminden geçti.

`pick-ui-library` incelemesiyle seçilenler:

- **Base UI:** seçim kutusu, pencere ve düğme grubu. Klavye ve ekran okuyucu desteği hazır, görünümü bize ait.
- **Sonner:** kısa başarı bildirimleri. Form hataları formda kalır.
- **CVA + clsx:** düğme çeşitleri.
- **Recharts:** ilk sürümden kaldı.
- **Kullanılmayanlar:** Motion (hareketler CSS ile yeterli), cmdk (komut menüsüne ihtiyaç yok), NumberFlow (Türkçe para biçimi sunucu ile tarayıcıda farklı çıkabiliyor).
