# Hesapları bağlama

Bu rehber **kendi reklam hesaplarınızı, bilgisayarınızda çalışan panele** bağlamak içindir. Google Ads ve Meta Ads'i bağladıysanız doğrudan [3. bölüme](#3-instagram-ve-facebook-paylaşımları) geçin.

Son kontrol: 24 Aralık 2026. Menü adları değişebilir; ekranda farklı bir şey görürseniz bana ekran görüntüsü atın. Görüntüde gizli anahtar veya token görünmesin.

**Panel gerçek hesapta hiçbir şeyi değiştirmez.** `LIVE_WRITES_ENABLED=false` olduğu sürece yalnızca okur.

## Başlamadan önce

1. `panel` klasöründe PowerShell açıp paneli başlatın:

   ```powershell
   npm run dev
   ```

2. http://localhost:3100 adresine `ADMIN` ile girin. Geçici şifre `panel\.data\ILK-GIRIS.txt` dosyasında.
3. **Müşteri Yönetimi → Yeni müşteri** ile kendi şirketinizi ekleyin. Reklam hesapları bir müşteriye bağlandığı için bu kayıt gerekli.

> Gizli anahtarları ve token'ları sohbete yazmayın. Onları yalnızca aşağıda belirtilen dosyaya veya panele girin.

---

## 1. Google Ads

Developer token gerekmez; bu sistem 9 Eylül 2026'da kapandı. Hesabınıza doğrudan giriyorsanız yönetici hesabı (MCC) da gerekmez.

### Adım 1: Proje ve API

1. [console.cloud.google.com](https://console.cloud.google.com) adresini açın. Google Ads'e girdiğiniz Google hesabını kullanın.
2. Yeni proje oluşturun, örneğin `reklam-paneli`.
3. **APIs & Services → Library** bölümünde `Google Ads API` aratın ve **Enable** deyin.

### Adım 2: İzin ekranı

**Google Auth Platform** bölümünde:

1. **Branding:** uygulama adı olarak `MAS-ADS` yazın ve e-posta adresinizi seçin. Sayfa alanları:

   | Alan | Değer |
   |---|---|
   | Application home page | `https://mtsahinn.github.io/MAS-ADS/` |
   | Privacy policy link | `https://mtsahinn.github.io/MAS-ADS/privacy.html` |
   | Authorized domains | `mtsahinn.github.io` |

2. **Audience:** kullanıcı türü olarak **External** seçin. Şirketiniz Google Workspace kullanıyorsa ve **Internal** seçilebiliyorsa onu seçin; o zaman 4. maddeyi atlayın.
3. **Data Access:** şu kapsamı ekleyin:

   ```text
   https://www.googleapis.com/auth/adwords
   ```

4. **Audience** sayfasında **Publish app** deyip durumu **In production** yapın.

> 4. maddeyi atlamayın. Uygulama "Testing" durumunda kalırsa bağlantı 7 günde bir kopar.

### Adım 3: Kimlik ve gizli anahtar

1. **Clients → Create client**, tür: **Web application**.
2. **Authorized redirect URIs** alanına aynen şunu yazın:

   ```text
   http://localhost:3100/api/oauth/google/callback
   ```

3. **Client ID** ve **Client secret** değerlerini kopyalayın. Gizli anahtar **yalnızca bu ekranda bir kez** gösterilir.

### Adım 4: Explorer erişimi

Yeni proje yalnızca test hesaplarını okuyabilir. Gerçek hesabınız için:

1. [Google Ads API Overview](https://console.cloud.google.com/google/ads-apis/overview) sayfasını açın ve doğru projenin seçili olduğuna bakın.
2. **Upgrade access level** bölümünü açın. Sonraki düzey **Explorer** görünmeli.
3. **Apply for access** deyin.

Onay çoğunlukla otomatiktir. Sayfa kendiliğinden yenilenmez, siz yenileyin. Explorer günde 2.880 işleme izin verir.

### Adım 5: Panele girin

1. `panel` klasöründe ayar dosyasını açın:

   ```powershell
   notepad .env.local
   ```

2. Şu iki satırı doldurup kaydedin:

   ```text
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```

   `GOOGLE_LOGIN_CUSTOMER_ID` boş kalsın. Yalnızca reklam hesabınıza bir MCC üzerinden erişiyorsanız MCC numarasını tiresiz yazın.

3. Paneli `Ctrl + C` ile durdurup `npm run dev` ile yeniden açın.
4. **Bağlı hesaplar → Hesap bağla → Google Ads → Bağlan** deyin ve izin verin.
   "Google bu uygulamayı doğrulamadı" uyarısı çıkabilir. Uygulama size ait olduğu için **Advanced** (Gelişmiş) seçeneğinden devam edebilirsiniz.
5. **Kayıtlı bağlantılar** altında **Hesapları listele** deyin, hesabınızın yanında şirketinizi seçip **Müşteriye ata** deyin.

İlk veriler birkaç dakikada gelir. Sonra paneldeki harcama ve tıklamayı aynı tarihler için Google Ads ekranıyla karşılaştırın.

---

## 2. Meta Ads

Yalnızca kendi hesabınız için App Review gerekmez.

Panelde **sistem kullanıcısı token'ı** yöntemini kullanın. Meta'nın **Bağlan** düğmesi yerine bunu öneriyorum, çünkü kişisel girişle alınan bağlantı yaklaşık 60 günde bir yenilenmek ister.

Meta'nın kendi belgeleri bu ekranları adım adım anlatmıyor. Aşağıdaki menü adları büyük ölçüde Airbyte'ın rehberinden alındı, sizde biraz farklı görünebilir.

### Adım 1: Uygulama

1. [developers.facebook.com/apps](https://developers.facebook.com/apps/) → **Create App**.
2. Kullanım amacı olarak **Marketing API** geçen seçeneği seçin, örneğin "Measure ad performance data with Marketing API".
3. Uygulamayı, reklam hesabınızın bulunduğu **işletme portföyüne** bağlayın.
4. Uygulamanın ayarlarından (genellikle **App settings → Basic**) **App ID** ve **App secret** değerlerini alın.

### Adım 2: Sistem kullanıcısı

1. [business.facebook.com/settings](https://business.facebook.com/settings) → **Users → System users → Add**.
2. Kullanıcıyı seçip **Assign assets** deyin ve ikisini de atayın:
   - reklam hesabınız
   - 1. adımda açtığınız uygulama
3. **Generate new token** deyin, uygulamayı seçin.
4. Süre olarak **Never** seçin. Seçenek çıkmazsa 60 gün seçin; o durumda token'ı süresi dolmadan yenilemeniz gerekir.
5. Şu izinleri işaretleyin: `ads_read`, `ads_management`, `business_management`.
6. Token'ı kopyalayın. Yalnızca bir kez gösterilir.

### Adım 3: Panele girin

1. `.env.local` dosyasında doldurun, kaydedin ve paneli yeniden başlatın:

   ```text
   META_APP_ID=...
   META_APP_SECRET=...
   ```

2. **Bağlı hesaplar → Hesap bağla** sayfasındaki token formunda **Meta Ads (sistem kullanıcısı)** seçin, bir ad ve token'ı girin, **Doğrula ve kaydet** deyin.
3. **Hesapları listele → Müşteriye ata**.

---

## 3. Instagram ve Facebook paylaşımları

Reklam bağlantısı paylaşımları okuyamaz, ek izin gerekir. Uygulamada rolü olan biri (siz) için App Review de işletme doğrulaması da gerekmez. Uygulama "Yayınlanmamış" kalabilir.

**Önce kontrol edin:** Instagram hesabınız işletme veya içerik üretici hesabı olmalı ve bir Facebook sayfasına bağlı olmalı.

1. [developers.facebook.com/apps](https://developers.facebook.com/apps/) adresinde uygulamanızı açın.
2. **Use cases → Add use cases** ile şu ikisini ekleyin:
   - **Manage everything on your Page**
   - **Manage messaging & content on Instagram**
3. Her birinde **Customize → Permissions and features** bölümünü açıp şu izinlerin yanındaki **Add** düğmesine basın. Bunlar kendiliğinden eklenmez:

   | Kullanım alanı | Eklenecek izinler |
   |---|---|
   | Manage everything on your Page | `pages_read_engagement`, `pages_read_user_content`, `read_insights` |
   | Manage messaging & content on Instagram | `instagram_basic`, `instagram_manage_insights` |

   Instagram tarafında **API setup with Facebook Login** kurulumunu seçin. `instagram_business_` ile başlayan izinler diğer kuruluma aittir, bu panelde kullanılmaz.
4. Uygulamanın giriş ayarlarında (**Facebook Login → Settings**) yönlendirme adresi istenirse şunu yazın:

   ```text
   http://localhost:3100/api/oauth/meta/callback
   ```

5. Panelde **Paylaşımlar** sayfasını açıp **Paylaşımları bağla** deyin. Facebook penceresinde sayfanızı ve Instagram hesabınızı seçip onaylayın.
6. Listeden hesabı bir müşteriye atayın. Paylaşımlar resimleriyle birkaç dakikada gelir.

Facebook "Invalid Scopes" hatası verirse, hatada adı geçen izinler 3. adımda eklenmemiştir. Bu bağlantı yaklaşık 60 günde bir yenilenmek ister.

---

## 4. LinkedIn Ads

LinkedIn token ile bağlanır. `.env.local` dosyasına Client ID veya Client Secret yazmanız **gerekmez**. LinkedIn'in uygulamanızı onaylaması gerekir.

1. LinkedIn'de bir şirket sayfanız yoksa önce onu açın.
2. [linkedin.com/developers/apps/new](https://www.linkedin.com/developers/apps/new) adresinde şirket sayfanıza bağlı bir uygulama oluşturun.
3. Uygulamanın **Products** sekmesinde **Advertising API** için başvurun, erişim formunu doldurun ve onayı bekleyin. İlk seviye (Development) yeterlidir: yöneticisi olduğunuz reklam hesaplarını okumak için sınır yoktur.
4. Onaydan sonra yine **Products** sekmesinde **View Ad Accounts → Add Ad Account** ile reklam hesabınızın numarasını ekleyin. Numara Campaign Manager'da yazar.
5. [Token üreticisini](https://www.linkedin.com/developers/tools/oauth/token-generator) açın, uygulamanızı seçin, `r_ads` ve `r_ads_reporting` izinlerini işaretleyip token'ı kopyalayın.
   - Bu izinler listede yoksa Advertising API başvurunuz henüz onaylanmamıştır; önce onayı bekleyin.
   - "state parameter was modified" hatası LinkedIn'in sayfasındandır. Sayfayı gizli pencerede açın.
6. Panelde **Bağlı hesaplar → Hesap bağla → LinkedIn Ads → Token ile bağla**. Token'ı yapıştırıp **Doğrula ve kaydet** deyin.
7. Kayıtlı bağlantının yanındaki **Hesapları listele** ile reklam hesabını müşteriye atayın.

Token 60 gün geçerlidir, sonra yenisini eklemeniz gerekir. Token'ı kimseyle paylaşmayın.

---

## 5. ChatGPT Ads (panelde "AI Ads")

1. ChatGPT Ads Manager'da **Settings** sayfasından API anahtarı oluşturun.
2. Panelde **Bağlı hesaplar → Hesap bağla → AI Ads → Anahtarla bağla**.

Her anahtar tek bir reklam hesabına aittir. ChatGPT'de reklam vermiyorsanız bu bölümü atlayın.

---

## Sorun çıkarsa

| Gördüğünüz | Yapılacak |
|---|---|
| Google: `redirect_uri_mismatch` | Adres Adım 3'tekiyle harfi harfine aynı olmalı. Değişikliğin işlemesi 5 dakika ile birkaç saat sürebilir |
| "erişimi yalnızca test hesaplarına açık" | Explorer onayı henüz yok, ya da Client ID başka bir projeye ait |
| "ortam değişkenleri eksik" | `.env.local` kaydedilmemiş veya panel yeniden başlatılmamış |
| Google bağlantısı bir hafta sonra koptu | Uygulama "Testing" durumunda kalmış (Adım 2, madde 4) |
| Hesap listesi boş (Google) | Yanlış Google hesabıyla izin verilmiş veya hesaba MCC üzerinden erişiyorsunuz |
| Hesap listesi boş (Meta) | Reklam hesabı sistem kullanıcısına atanmamış |
| Paylaşımlarda izlenme veya erişim "—" | Meta bu sayıyı vermedi. 100'den az beğenili Facebook sayfalarında olur |

## Bitince bana yazın

"Google bağlandı" veya gördüğünüz hata metnini yazmanız yeterli.

## Kaynaklar

- [Google: erişim düzeyleri](https://developers.google.com/google-ads/api/docs/api-policy/access-levels)
- [Google: developer token'ın kaldırılması](https://developers.google.com/google-ads/api/docs/first-call/dev-token)
- [Google: uygulama durumu ve 7 gün kuralı](https://support.google.com/cloud/answer/15549945?hl=en)
- [Google: OAuth istemcileri](https://support.google.com/cloud/answer/15549257?hl=en)
- [Meta: yetkilendirme](https://developers.facebook.com/documentation/ads-commerce/marketing-api/get-started/authorization)
- [Meta: kullanım alanları ve izinler tablosu](https://developers.facebook.com/documentation/development/create-an-app/use-cases-permission-mapping)
- [Meta: işletme doğrulaması](https://developers.facebook.com/docs/development/release/business-verification)
- [Meta: uygulama oluşturma](https://developers.facebook.com/docs/development/create-an-app/)
- [Airbyte: Meta token adımları (üçüncü taraf)](https://docs.airbyte.com/integrations/sources/facebook-marketing)
