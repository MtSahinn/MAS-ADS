# Veriler çekilebilir mi? API erişim rehberi

**Evet.** Google Ads, Meta Ads ve TikTok Ads'in üçü de resmi API ile hem veri okumaya hem kampanya yönetmeye izin verir. Kod tek başına yetmez: her platform uygulamanızı onaylamalıdır. Bu başvuruları yalnızca siz yapabilirsiniz.

Bilgiler 24 Aralık 2026'da kontrol edildi.

## Özet

|                                     | Google Ads                              | Meta Ads                                          | TikTok Ads                   |
| ----------------------------------- | --------------------------------------- | ------------------------------------------------- | ---------------------------- |
| Kampanya, harcama, tıklama, dönüşüm | Evet                                    | Evet                                              | Evet                         |
| Durdur / başlat, bütçe              | Evet                                    | Evet                                              | Evet                         |
| Harita: ülke                        | Evet                                    | Evet                                              | Evet                         |
| Harita: ilçe ve mahalle (posta kodu) | Evet, gerçek hesapla doğrulanacak | Hayır | Hayır |
| Harita: il / bölge                  | Evet                                    | Evet, **bölgesel dönüşüm (web sitesi vb.) hariç** | Evet                         |
| Kullandığımız sürüm                 | v26 (Kasım 2027'ye kadar)               | v27.0                                             | v1.3                         |
| Onay                                | Google Cloud projesi için erişim düzeyi | App Review + işletme doğrulaması                  | Geliştirici uygulaması onayı |

## Google Ads

> **Yeni kural:** Developer token sistemi 9 Eylül 2026'da kapandı. İnternetteki eski rehberler hâlâ token istemeyi anlatır, dikkate almayın. Erişim artık Google Cloud projesine verilir.

> Yalnızca kendi hesabınızı bağlıyorsanız MCC gerekmez: [06-HESAP-BAGLAMA.md](06-HESAP-BAGLAMA.md)

1. Müşteri hesaplarını tek bir **yönetici hesabına (MCC)** bağlayın.
2. Google Cloud'da proje açın ve Google Ads API'yi etkinleştirin.
3. OAuth istemcisi oluşturun. Yönlendirme adresi: `<APP_URL>/api/oauth/google/callback`
4. Google Ads API "Overview" sayfasından erişim düzeyi isteyin:

| Düzey    | Günlük işlem | Koşul                                                                         |
| -------- | ------------ | ----------------------------------------------------------------------------- |
| Test     | 15.000       | Yalnızca test hesapları                                                       |
| Explorer | 2.880        | Çoğunlukla otomatik onay. **Buradan başlayın**                                |
| Basic    | 15.000       | Marka doğrulaması gerekir                                                     |
| Standard | Sınırsız     | Elle inceleme, genellikle 10 iş günü. Zorunlu özellik listesi (RMF) uygulanır |

## Meta Ads

1. Müşterilerin reklam hesaplarını **Business Manager**'ınıza ortak olarak ekletin.
2. developers.facebook.com'da uygulama açın, Marketing API ürününü ekleyin.
3. Şirketiniz için **işletme doğrulamasını** tamamlayın.
4. App Review'dan `ads_read` ve `ads_management` için Advanced Access isteyin. Meta, başkalarının reklam hesaplarını yöneten uygulamalardan bunu ister.
5. Business Manager'da **sistem kullanıcısı** açıp token'ını panelde "Bağlantılar" sayfasına ekleyin.
6. Son 15 günde en az 500 API çağrısı ve %15'in altında hata oranı sağlanınca "Full Access" isteyin. Varsayılan düzey canlı kullanım için uygun değildir.

## TikTok Ads

1. Reklam hesaplarını **TikTok Business Center**'da toplayın.
2. business-api.tiktok.com üzerinden geliştirici uygulaması oluşturun; raporlama ve kampanya yönetimi izinlerini seçin.
3. Yönlendirme adresi: `<APP_URL>/api/oauth/tiktok/callback`
4. Onay bir bağlayıcı üreticisinin belgesine göre 7 iş gününe kadar sürebilir. Resmi süreyi doğrulayamadık.

## Önerilen sıra

1. **Bugün:** Google Explorer başvurusu ve Meta işletme doğrulaması.
2. Google ile kendi hesabınızda canlı veri testi.
3. Meta App Review. Çalışan panelin ekran kaydı gerekeceği için panel hazır olduktan sonra.
4. TikTok.

## Müşterilere açmadan önce

- **KVKK / GDPR:** Müşterilerle veri işleme sözleşmesi, sitede gizlilik politikası. Platform başvuruları da gizlilik politikası adresi ister. Metinleri bir hukukçuya onaylatın.
- **Yetki yazısı:** Hesaplarını yöneteceğinize dair müşteriden yazılı onay.

## Kaynaklar

- [Google: erişim düzeyleri](https://developers.google.com/google-ads/api/docs/api-policy/access-levels)
- [Google: developer token'ın kaldırılması](https://developers.google.com/google-ads/api/docs/first-call/dev-token)
- [Google: sürüm takvimi](https://developers.google.com/google-ads/api/docs/sunset-dates)
- [Google: zorunlu özellikler (RMF)](https://developers.google.com/google-ads/api/docs/rmf)
- [Meta: yetkilendirme](https://developers.facebook.com/documentation/ads-commerce/marketing-api/get-started/authorization)
- [Meta: kırılımlar](https://developers.facebook.com/documentation/ads-commerce/marketing-api/insights/breakdowns)
- [Meta: sürüm notları](https://developers.facebook.com/docs/graph-api/changelog)
- [TikTok: konum kırılımları (Supermetrics)](https://docs.supermetrics.com/docs/en/tiktok-ads-fields)
- [TikTok: başvuru süresi (OWOX)](https://docs.owox.com/packages/connectors/src/sources/tik-tok-ads/credentials)
