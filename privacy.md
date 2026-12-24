---
title: Privacy policy
description: How MAS-ADS accesses, uses, stores and deletes data
---

# Privacy policy

Last updated: 24 December 2026 · [Home](README.md) · [Türkçe](#gizlilik-politikası)

MAS-ADS is a private advertising dashboard. Its developer uses it to manage their own advertising accounts, and it runs on the developer's own computer. This policy explains how the app handles data, including data received from Google APIs.

## Data the app accesses

After the account owner gives permission on the platform's own consent screen, or enters an access key they created on the platform, the app reads:

- **Account details:** account ID, name, currency and time zone.
- **Campaign details:** name, status, type or objective, and daily budget.
- **Daily results:** impressions, clicks, cost, conversions and conversion value.
- **Location results:** the same kind of totals by country and region and, for Google Ads, by city, district and postcode area.
- **Keyword results (Google Ads):** cost, clicks and other totals for the search keywords in the owner's own campaigns.
- **Posts (Instagram and Facebook, only if the owner connects them):** the owner's own posts, meaning their text, link, date, a small copy of the picture, and the total number of views, reach, likes, comments, shares and saves. The app does not store who liked or commented, or the text of comments.

These reports contain totals only. The app does not request the names, contact details or individual activity of the people who see the ads.

For Google, the app requests one permission: `https://www.googleapis.com/auth/adwords`. It does not access Gmail, Drive, contacts or the Google password.

For Meta, the app requests `ads_read`, `ads_management` and `business_management` for advertising accounts. If the owner connects posts, it also requests `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`, `read_insights`, `instagram_basic` and `instagram_manage_insights`. It uses these only to read the owner's own posts and their totals. It does not publish posts or read messages.

For LinkedIn, the app needs `r_ads` and `r_ads_reporting`, which are read-only.

The app also stores the login ID, name, e-mail address and a one-way hash of the password of its own users, and a log of the actions they take in the app.

## How the data is used

The data is used only to show reports to the account owner and to people the owner has given a login. If campaign control is switched on, the app also sends the changes the user confirms, such as pausing a campaign or changing its daily budget.

The data is not used for advertising to people, for profiling, or for training artificial intelligence models.

## Sharing

The app does not sell data or share it with third parties. It communicates only with the platforms the owner connects: Google, Meta, TikTok, LinkedIn and OpenAI (ChatGPT Ads). It contains no analytics or advertising trackers.

## Storage and security

- Data is stored in a database on the computer that runs the app.
- Platform access tokens and keys are encrypted with AES-256-GCM before they are stored.
- Data exchanged with these platforms is sent over HTTPS.
- Access keys and data are not published in the source code repository.

## Retention and deletion

- Reports are kept until the ad account is removed in the app. Removing an account deletes its campaigns and reports from the app's database. The action log keeps the account's name and ID as a record of the removal.
- Removing a connected Instagram or Facebook account deletes its posts, pictures and totals from the app's database.
- Deleting a connection in the app deletes its stored access token.
- Permission can also be withdrawn at any time in the [Google Account settings](https://myaccount.google.com/connections). The app then receives no new data. Permission for Meta can be withdrawn in the Facebook settings under Business integrations.

## Google API Limited Use

MAS-ADS's use and transfer of information received from Google APIs to any other app will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

## This website

These pages are hosted by GitHub Pages. GitHub may record technical information such as visitors' IP addresses. See the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Changes and contact

If the way the app uses data changes, this page will be updated. For questions, open an issue on [GitHub](https://github.com/MtSahinn/MAS-ADS/issues). Issues are public, so do not include personal or account information.

---

# Gizlilik politikası

Son güncelleme: 24 Aralık 2026

MAS-ADS özel bir reklam yönetim panelidir. Geliştiricisi kendi reklam hesapları için kullanır ve uygulama onun bilgisayarında çalışır.

- **Okunan veriler:** reklam hesabı bilgileri, kampanyalar, anahtar kelimeler, günlük sonuçlar ve konuma göre toplamlar. Reklamı gören kişilerin adı, iletişim bilgisi veya tek tek hareketleri istenmez.
- **Paylaşımlar (yalnızca hesap sahibi bağlarsa):** kendi Instagram ve Facebook paylaşımlarının metni, bağlantısı, tarihi, küçük resmi ve toplam izlenme, erişim, beğeni, yorum, paylaşma ve kaydetme sayıları. Kimin beğendiği, kimin yorum yaptığı ve yorum metinleri saklanmaz. Uygulama paylaşım yapmaz, mesajları okumaz.
- **Uygulamanın kendi kullanıcıları:** giriş ID'si, ad, e-posta, şifrenin geri çevrilemeyen özeti ve yapılan işlemlerin kaydı saklanır.
- **Google izni:** yalnızca `https://www.googleapis.com/auth/adwords`. Gmail, Drive, kişiler veya Google şifresine erişilmez.
- **Meta izinleri:** reklam hesapları için `ads_read`, `ads_management`, `business_management`; paylaşımlar bağlanırsa ayrıca `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`, `read_insights`, `instagram_basic`, `instagram_manage_insights`.
- **LinkedIn izinleri:** `r_ads` ve `r_ads_reporting`, yalnızca okuma.
- **Kullanım:** veriler yalnızca hesap sahibine ve onun giriş verdiği kişilere rapor göstermek için kullanılır. Kampanya yönetimi açıksa kullanıcının onayladığı değişiklikler platforma gönderilir. Veriler profil çıkarmak veya yapay zekâ eğitmek için kullanılmaz.
- **Paylaşım:** veriler satılmaz ve üçüncü kişilerle paylaşılmaz. Uygulama yalnızca bağlanan platformlarla (Google, Meta, TikTok, LinkedIn ve ChatGPT Ads için OpenAI) iletişim kurar.
- **Saklama:** veriler uygulamanın çalıştığı bilgisayardaki veritabanında durur. Erişim token'ları AES-256-GCM ile şifrelenir.
- **Silme:** reklam hesabı kaldırılınca kampanyaları ve raporları silinir; işlem kaydında hesabın adı ve numarası kalır. Paylaşım hesabı kaldırılınca paylaşımları ve resimleri silinir. Bağlantı silinince token silinir. İzin, [Google Hesabı ayarlarından](https://myaccount.google.com/connections) her zaman geri alınabilir.
- **Google verileri:** kullanım, Limited Use koşulları dahil [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) kurallarına uyar.
- **İletişim:** [GitHub](https://github.com/MtSahinn/MAS-ADS/issues). Bu kayıtlar herkese açıktır; kişisel bilgi veya hesap bilgisi yazmayın.
