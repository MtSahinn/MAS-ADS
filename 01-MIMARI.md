# Mimari

Google Ads, Meta Ads ve TikTok Ads hesaplarını tek yerden yöneten, müşterilere kendi verilerini gösteren panel.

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
| Harita          | SVG: Hollanda (12 il, 342 ilçe, 4 haneli posta kodları), Türkiye 81 il, dünya ülkeleri | Harici harita servisi ve API ücreti yok |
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
6. İleride yeni bir platform (ör. LinkedIn Ads) için Agent 2'nin alanında tek bir adaptör dosyası eklemek yeterlidir.

## Konum verisi

| Düzey (`geo_metrics.level`) | Kod | Kaynak |
|---|---|---|
| `country` | `NL` | Google, Meta, TikTok |
| `region` (il) | `NL-ZH`, `TR-34` | Google, Meta, TikTok |
| `city` (ilçe) | Hollanda belediye kodu, `GM0599` | Yalnızca Google: `geo_target_city` |
| `postal` (mahalle) | `NL-3011` | Yalnızca Google: `geo_target_postal_code` |

- Her düzey ayrı sorgudur ve ayrı saklanır; düzeyler birbirine eklenmez.
- Yeri bilinmeyen kayıt atılmaz: `?NL:Bilinmeyen`. Google ilçe veya posta kodu sorgusunu reddederse il ve ülke verisi yine kaydedilir.
- Sınırlar CBS, Kadaster ve PDOK'tan (CC BY 4.0). Belediyeler 2026, mahalle adları 2025, posta kodları 2024 tarihli.
- Haritaları yeniden üretmek için `panel/scripts/build-nl-maps.mjs`. Çıktılar `public/maps/nl.json`, `public/maps/nl-pc4/` ve `src/lib/geo/nl.json`.

## Arayüz

Renkler Digitalization Solutions sitesinden alındı ve `src/app/globals.css` içinde tanımlı.

| Renk | Kod | Kullanım |
|---|---|---|
| Zemin | `#090B0F` | Sayfa |
| Yüzey | `#101319`, `#191D25` | Bölümler, açılır kutular |
| Metin | `#F4F1EA` | Ana metin |
| İkincil metin | `#A6A9B2` | Açıklama, etiket |
| Çizgi | `#262A32` | Ayraçlar |
| Altın | `#D6AF5B` | Ana düğme, seçim, asıl veri |
| Açık altın | `#F0D496` | Üzerine gelme, vurgu |
| Harita (az → çok) | `#5A4A27` `#846A35` `#AF8A42` `#D6AF5B` `#F3DDA6` | Değer yoğunluğu |
| Platformlar | Google `#4F86E8`, Meta `#C97A2E`, TikTok `#B9559B` | Yalnızca platform ayrımı |

Başlıklar Bricolage Grotesque, metin DM Sans. Harita ve platform renkleri renk körlüğü ve karşıtlık denetiminden geçti.

`pick-ui-library` incelemesiyle seçilenler:

- **Base UI:** seçim kutusu, pencere ve düğme grubu. Klavye ve ekran okuyucu desteği hazır, görünümü bize ait.
- **Sonner:** kısa başarı bildirimleri. Form hataları formda kalır.
- **CVA + clsx:** düğme çeşitleri.
- **Recharts:** ilk sürümden kaldı.
- **Kullanılmayanlar:** Motion (hareketler CSS ile yeterli), cmdk (komut menüsüne ihtiyaç yok), NumberFlow (Türkçe para biçimi sunucu ile tarayıcıda farklı çıkabiliyor).
