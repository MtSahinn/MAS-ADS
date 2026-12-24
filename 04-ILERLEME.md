# İlerleme

Son güncelleme: 24 Aralık 2026

## Durum

Panel bilgisayarınızda çalışıyor, yayında değil. **Google Ads ve Meta Ads hesaplarınız bağlı.** Google verisi geliyor; Meta hesabında henüz reklam verisi yok. Şimdilik yalnızca siz kullanıyorsunuz.

| İş                                                   | Durum                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| ID + şifre girişi, roller, maille şifre sıfırlama    | Bitti, tarayıcıda denendi. Gerçek SMTP ile denenmedi                             |
| Müşteri yönetimi                                     | Bitti, tarayıcıda denendi                                                        |
| Özet: donut grafik, tarih ve işletme seçimi, platform kutuları | Bitti, tarayıcıda denendi. Toplamlar gerçek verinizin kopyasında da kontrol edildi |
| Gündüz / gece modu, daha açık mavi-sarı arka plan | Bitti, iki modda ve telefon genişliğinde denendi |
| Metriklerin yanında "i" açıklama balonu | Bitti, tarayıcıda denendi |
| Paylaşımlar'ın en üstünde müşteri seçimi | Bitti. Liste, bağlı hesaplar ve formlar seçilen müşteriye göre değişir |
| Bağlı hesaplar sayfası (üst menüde) | Bitti, yönetici ve müşteri girişiyle denendi |
| Paylaşımlar: Instagram ve Facebook, küçük resimle | Demo hesapla denendi. **Gerçek hesap için ek Meta izni gerekiyor** |
| Harita menüsü ve üst çubukta ortak müşteri seçimi | Bitti, tarayıcıda denendi. Seçim Özet, Harita, Paylaşımlar ve Bağlı hesaplar'da geçerlidir, tarayıcı kapansa da kalır |
| Hollanda haritası: il, ilçe, mahalle | Bitti. Gerçek Google hesabınızdan 75 ilçe ve 79 posta kodu geldi, hepsi haritada yerini buldu |
| Türkiye haritası: 81 il, 973 ilçe | Bitti, demo veriyle denendi. **Türkiye'den gerçek Google verisiyle denenmedi** |
| Kampanya durdurma / başlatma, bütçe                  | Bütçe demo veriyle tarayıcıda denendi; durdurma ve başlatma testlerle doğrulandı |
| Google ve Meta bağlantısı | Gerçek hesapla çalışıyor |
| TikTok, LinkedIn, ChatGPT Ads (AI Ads) bağlantısı | Kod yazıldı, **gerçek hesapla denenmedi** |
| Bağımsız test ve güvenlik incelemesi | İlk sürümde yapıldı. Bu sürümün yeni parçaları için tekrarlanmadı |

Son kontrol: 272 test geçti, derleme başarılı. Canlı mod ilk sürümde PostgreSQL ile denenmişti, bu sürümde yeniden denenmedi. Paket taraması 4 orta düzey uyarı veriyor. Hepsi yalnızca geliştirmede kullanılan `drizzle-kit` aracından geliyor, canlıya çıkmadan önce tekrar bakılacak.

## Sizi bekleyen adımlar

- [ ] Paneli açıp deneyin: [05-KURULUM.md](05-KURULUM.md)
- [ ] Aşağıdaki kararları gözden geçirin
- [x] Google Ads ve Meta hesabını bağlayın
- [ ] Paylaşımlarınız için ek Meta iznini verin: [06-HESAP-BAGLAMA.md, bölüm 3](06-HESAP-BAGLAMA.md#3-instagram-ve-facebook-paylaşımları)
- [ ] İsterseniz LinkedIn ve ChatGPT Ads'i bağlayın: [bölüm 4 ve 5](06-HESAP-BAGLAMA.md#4-linkedin-ads)
- [ ] Canlıya alınacağı zaman: SMTP, alan adı, sunucu ve güvenlik adımları

## Sizin yerinize verilen kararlar

Hepsi değiştirilebilir.

| Karar                                                                           | Neden                                                                      |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Mahalle = 4 haneli posta kodu bölgesi | Google mahalle adı vermiyor, posta kodu veriyor. Her bölgeye CBS'ye göre en çok kapladığı mahallenin adı yazıldı |
| Harita, en çok harcanan ülkenin illeriyle açılır | İsteğiniz. Bütün tıklamalar tek bir ildense o ilin ilçeleriyle açılır, üstten illere dönülür |
| Yeri bilinmeyen tıklama "başka yer" sayılır | Tek il kararı yanlış verilmesin |
| "AI Ads" = ChatGPT reklamları | Google'ın yapay zekâ yerleşimleri ayrı bir tutar olarak verilmiyor, Google Ads harcamasının içinde |
| "Tüm işletmeler" gerçek hesap varken demo hesapları toplamaz | Demo tutarı gerçek harcama sanılmasın |
| LinkedIn ve ChatGPT Ads yalnızca okunur | Önce veri doğrulansın; durdurma ve bütçe sonra eklenebilir |
| Panel gece moduyla açılır, seçiminiz tarayıcıda saklanır | Digitalization Solutions sitesi de koyu |
| Paylaşım sayıları yayından bugüne toplamdır | Meta paylaşım için günlük sayı vermiyor |
| Yeni müşteri varsayılan olarak yalnızca görüntüler                              | Reklam bütçesi gerçek paradır; yönetim yetkisini siz tek tek açarsınız     |
| Gerçek hesaplarda değişiklik kilitli başlar                                     | Önce demo ile denemeniz için                                               |
| Müşterinin bütçe tavanı tek para biriminde geçerlidir                           | 500 TL'lik tavan euro hesabında 500 € sayılmasın                           |
| Müşteri, bütçesi tavanın üstünde olan kampanyayı başlatamaz                     | Başlatmak da tavanı aşmak olurdu                                           |
| "Son 7/30/90 gün" dünde biter                                                   | Yarım kalan bugün, karşılaştırmayı bozmasın                                |
| Farklı para birimleri toplanmaz                                                 | Kur farkı yanlış toplam üretir                                             |
| Meta dönüşümü = satın alma + potansiyel müşteri + kayıt + başlatılan mesajlaşma | Meta tek bir "dönüşüm" sayısı vermez. Google ile birebir karşılaştırılamaz |

## Güvenlik incelemesinde bulunup düzeltilenler

| Bulgu | Önem |
|---|---|
| Şifre sıfırlanırken eski şifreyle açılan oturum açık kalabiliyordu | Orta |
| Aynı anda açılan sunucular veritabanı kurulumunda çakışıyordu | Düşük-orta |
| Müşteri, hata metninde sunucu ayarının adını görebiliyordu | Düşük |
| ID'yi bilen biri müşterinin sıfırlama bağlantısını iptal ettirebiliyordu | Düşük |
| `1234567890` gibi kolay şifreler kabul ediliyordu | Düşük |
| Eksik ayarla açılan canlı sunucu, maillere yanlış adres koyabiliyordu | Düşük |
| Yönetici oluşturma komutu yanlış veritabanına yazabiliyordu | Düşük |

Müşteriler arası veri sızıntısı veya bütçe tavanını aşma yolu bulunmadı.

## Bilinen sınırlar

- Veri gelince kontrol edilecekler: Google'da Türkiye illerinin ve ilçelerinin hangi alanda geldiği, Meta dönüşüm adları, TikTok, LinkedIn ve ChatGPT Ads yanıt alanları.
- İlçe ve mahalle verisi yalnızca Google'dan gelir. Meta ve TikTok bunu vermez; harita bunu ekranda yazar.
- Google her gösterimin posta kodunu bilmez. Harita, harcamanın yüzde kaçını yerleştirebildiğini gösterir.
- Google'ın Hollanda'daki 1.985 il altı yer adından 222'si bugünkü bir belediyeye eşlenemedi. Çoğu semt, bir bölümü eski belediye veya küçük köy. Veri gelirse "Haritada yeri olmayan kayıtlar"da görünür, kaybolmaz.
- Google Türkiye'de her ilçeyi ayrı bildirmez; tanıdığı 471 yerden 429'u bir ilçeye eşlendi. İlçesi belli olmayan kayıt kendi ilinin altında görünür.
- Türkiye için mahalle veya posta kodu haritası yok.
- Anahtar kelimeler yalnızca Google arama reklamlarından gelir. Performance Max harcaması "Anahtar kelimesi olmayan harcama" satırında görünür.
- Donut'un ortasındaki il, platformların konum verisine göredir. LinkedIn'in bölge adları illerle her zaman eşleşmez.
- 100'den az beğenisi olan Facebook sayfalarında izlenme ve erişim gelmeyebilir. TikTok ve LinkedIn paylaşımları henüz yok.
- Türkiye ve Hollanda dışındaki bölgeler (ör. Bavyera) haritada boyanmaz, "Haritada yeri olmayan kayıtlar"da görünür. Ülke haritası çalışır.
- Meta bölge verisinde ülke yazmadığı için, adı bir Türk veya Hollanda iliyle aynı olan yabancı bölge (ör. Belçika'daki Limburg) o ile sayılabilir.
- Bütçesi reklam seti düzeyinde olan Meta kampanyalarında bütçe panelden değiştirilemez, tavan da denetlenemez.
- Panelden yeni kampanya oluşturulamaz; mevcut kampanyalar yönetilir.
- Yönetici için iki adımlı giriş henüz yok. Panel yalnızca bilgisayarınızda çalıştığı sürece ertelendi; canlıya almadan önce yapılmalı.

## Sonraki aşama

1. Google rakamlarını aynı tarihler için Google Ads ekranıyla karşılaştırma
2. Meta iznini verip kendi paylaşımlarınızı bağlama
3. Canlıya alma kararı verilince: iki adımlı giriş ve diğer güvenlik adımları
4. Otomatik aylık rapor ve uyarılar
