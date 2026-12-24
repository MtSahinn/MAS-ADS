---
title: Privacy policy
description: How MAS-ADS accesses, uses, stores and deletes data
---

# Privacy policy

Last updated: 24 December 2026 · [Home](README.md) · [Türkçe](#gizlilik-politikası)

MAS-ADS is a private advertising dashboard. Its developer uses it to manage their own advertising accounts, and it runs on the developer's own computer. This policy explains how the app handles data, including data received from Google APIs.

## Data the app accesses

After the account owner gives permission on the platform's own consent screen, the app reads:

- **Account details:** account ID, name, currency and time zone.
- **Campaign details:** name, status, type or objective, and daily budget.
- **Daily results:** impressions, clicks, cost, conversions and conversion value.
- **Location results:** the same kind of totals by country and region and, for Google Ads, by city and postcode area.

These reports contain totals only. The app does not request the names, contact details or individual activity of the people who see the ads.

For Google, the app requests one permission: `https://www.googleapis.com/auth/adwords`. It does not access Gmail, Drive, contacts or the Google password.

The app also stores the login ID, name, e-mail address and a one-way hash of the password of its own users, and a log of the actions they take in the app.

## How the data is used

The data is used only to show reports to the account owner and to people the owner has given a login. If campaign control is switched on, the app also sends the changes the user confirms, such as pausing a campaign or changing its daily budget.

The data is not used for advertising to people, for profiling, or for training artificial intelligence models.

## Sharing

The app does not sell data or share it with third parties. It communicates only with the platforms the owner connects: Google, Meta and TikTok. It contains no analytics or advertising trackers.

## Storage and security

- Data is stored in a database on the computer that runs the app.
- Platform access tokens are encrypted with AES-256-GCM before they are stored.
- Data exchanged with Google, Meta and TikTok is sent over HTTPS.
- Access keys and data are not published in the source code repository.

## Retention and deletion

- Reports are kept until the ad account is removed in the app. Removing an account deletes its campaigns and reports from the app's database. The action log keeps the account's name and ID as a record of the removal.
- Deleting a connection in the app deletes its stored access token.
- Permission can also be withdrawn at any time in the [Google Account settings](https://myaccount.google.com/connections). The app then receives no new data.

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

- **Okunan veriler:** reklam hesabı bilgileri, kampanyalar, günlük sonuçlar ve konuma göre toplamlar. Reklamı gören kişilerin adı, iletişim bilgisi veya tek tek hareketleri istenmez.
- **Uygulamanın kendi kullanıcıları:** giriş ID'si, ad, e-posta, şifrenin geri çevrilemeyen özeti ve yapılan işlemlerin kaydı saklanır.
- **Google izni:** yalnızca `https://www.googleapis.com/auth/adwords`. Gmail, Drive, kişiler veya Google şifresine erişilmez.
- **Kullanım:** veriler yalnızca hesap sahibine ve onun giriş verdiği kişilere rapor göstermek için kullanılır. Kampanya yönetimi açıksa kullanıcının onayladığı değişiklikler platforma gönderilir. Veriler profil çıkarmak veya yapay zekâ eğitmek için kullanılmaz.
- **Paylaşım:** veriler satılmaz ve üçüncü kişilerle paylaşılmaz. Uygulama yalnızca bağlanan platformlarla (Google, Meta, TikTok) iletişim kurar.
- **Saklama:** veriler uygulamanın çalıştığı bilgisayardaki veritabanında durur. Erişim token'ları AES-256-GCM ile şifrelenir.
- **Silme:** reklam hesabı kaldırılınca kampanyaları ve raporları silinir; işlem kaydında hesabın adı ve numarası kalır. Bağlantı silinince token silinir. İzin, [Google Hesabı ayarlarından](https://myaccount.google.com/connections) her zaman geri alınabilir.
- **Google verileri:** kullanım, Limited Use koşulları dahil [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) kurallarına uyar.
- **İletişim:** [GitHub](https://github.com/MtSahinn/MAS-ADS/issues). Bu kayıtlar herkese açıktır; kişisel bilgi veya hesap bilgisi yazmayın.
