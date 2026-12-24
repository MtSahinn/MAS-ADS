# MAS-ADS

**MAS-ADS is a private advertising dashboard.** It brings reports from Google Ads, Meta Ads, TikTok Ads, LinkedIn Ads and ChatGPT Ads accounts together in one place, so their owner can see what the ads cost and what they achieve. It can also show how the owner's own Instagram and Facebook posts perform.

[Privacy policy](privacy.md) · [Source code](https://github.com/MtSahinn/MAS-ADS) · [Türkçe](#türkçe)

## What it does

- **Performance reports:** spend, impressions, clicks, conversions, cost per conversion and return on ad spend, compared with the previous period.
- **Spend overview:** how spending is divided between platforms for a chosen period and business, with the top keywords or campaigns and provinces.
- **Location map:** results by country, province and municipality, with detailed maps of the Netherlands and Turkey, and by postcode area in the Netherlands. Municipality and postcode data come from Google Ads only.
- **Post metrics:** views, reach, likes, comments, shares and saves of the owner's own Instagram and Facebook posts, next to a small picture of each post.
- **Campaign overview:** every campaign with its status, daily budget and results.
- **Campaign control:** pausing or starting a campaign and changing its daily budget. This is switched off by default. When it is switched on, each change must be confirmed by the user.

## Who uses it

The app is used by its developer to manage their own advertising accounts. It runs on the developer's own computer. There is no public sign-up.

## How it uses the Google Ads API

The account owner connects their account through Google's own sign-in and consent screen. The app then requests one permission, `https://www.googleapis.com/auth/adwords`, and uses it to:

1. list the Google Ads accounts the owner can access,
2. read campaigns, search keywords, daily results and location reports for the accounts the owner selects,
3. pause or start a campaign or change its daily budget, only when campaign control is switched on and the user confirms the change.

The app does not create accounts or campaigns, does not sell data and does not share it with third parties. Details are in the [privacy policy](privacy.md).

## Map data

Netherlands: CBS, Kadaster and PDOK (CC BY 4.0). Turkey: © OpenStreetMap contributors (ODbL 1.0), geoBoundaries. World: @svg-maps/world (CC BY 4.0).

## Contact

Please open an issue on [GitHub](https://github.com/MtSahinn/MAS-ADS/issues). Issues are public, so do not include personal or account information.

---

## Türkçe

**MAS-ADS özel bir reklam yönetim panelidir.** Google Ads, Meta Ads, TikTok Ads, LinkedIn Ads ve ChatGPT Ads raporlarını tek yerde toplar; reklamların kaça mal olduğunu ve ne getirdiğini gösterir.

- **Raporlar:** harcama, gösterim, tıklama, dönüşüm, dönüşüm maliyeti ve reklam getirisi, önceki dönemle karşılaştırmalı.
- **Harcama özeti:** seçilen dönem ve işletme için harcamanın platformlara dağılımı, öne çıkan anahtar kelimeler, kampanyalar ve iller.
- **Harita:** ülke, il ve ilçeye göre sonuçlar, ayrıntılı Hollanda ve Türkiye haritalarıyla; Hollanda'da ayrıca posta kodu bölgeleri. İlçe ve posta kodu verisi yalnızca Google Ads'ten gelir.
- **Paylaşımlar:** hesap sahibinin kendi Instagram ve Facebook paylaşımlarının izlenme, erişim, beğeni, yorum, paylaşma ve kaydetme sayıları, küçük resimleriyle.
- **Kampanyalar:** durum, günlük bütçe ve sonuçlar. Durdurma, başlatma ve bütçe değiştirme varsayılan olarak kapalıdır; açıldığında her değişikliği kullanıcı onaylar.

Uygulamayı yalnızca geliştiricisi, kendi reklam hesapları için ve kendi bilgisayarında kullanır. Herkese açık kayıt yoktur. Verilerin nasıl kullanıldığı [gizlilik politikasında](privacy.md#gizlilik-politikası) yazar.
