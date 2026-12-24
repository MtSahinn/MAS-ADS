# İlerleme

Son güncelleme: 24 Aralık 2026

## Durum

Panel bilgisayarınızda **demo verilerle** çalışıyor. Hollanda haritası ve yeni tasarım eklendi. Gerçek reklam hesaplarına henüz bağlı değil, yayında değil. Şimdilik yalnızca siz kullanacaksınız.

| İş                                                   | Durum                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| ID + şifre girişi, roller, maille şifre sıfırlama    | Bitti, tarayıcıda denendi. Gerçek SMTP ile denenmedi                             |
| Müşteri yönetimi                                     | Bitti, tarayıcıda denendi                                                        |
| Müşteri paneli, grafikler, Türkiye ve dünya haritası | Bitti, müşteri paneli telefon genişliğinde de denendi                            |
| Hollanda haritası: il, ilçe, mahalle | Bitti, demo veriyle tarayıcıda denendi. **Gerçek Google verisiyle denenmedi** |
| Digitalization Solutions paletiyle yeni arayüz | Bitti, masaüstünde bütün ana ekranlar, telefon genişliğinde müşteri raporu denendi |
| Kampanya durdurma / başlatma, bütçe                  | Bütçe demo veriyle tarayıcıda denendi; durdurma ve başlatma testlerle doğrulandı |
| Google, Meta, TikTok bağlantıları                    | Kod yazıldı, **gerçek hesapla denenmedi**                                        |
| Bağımsız test ve güvenlik incelemesi                 | Bitti, bulunan hatalar düzeltildi                                                |

Son kontrol: 169 test geçti, derleme başarılı. Canlı mod ilk sürümde PostgreSQL ile denenmişti, bu sürümde yeniden denenmedi. Paket taraması 4 orta düzey uyarı veriyor. Hepsi yalnızca geliştirmede kullanılan `drizzle-kit` aracından geliyor, canlıya çıkmadan önce tekrar bakılacak.

## Sizi bekleyen adımlar

- [ ] Paneli açıp deneyin: [05-KURULUM.md](05-KURULUM.md)
- [ ] Aşağıdaki kararları gözden geçirin
- [ ] Google Ads ve Meta hesabını bağlayın: [06-HESAP-BAGLAMA.md](06-HESAP-BAGLAMA.md)
- [ ] Canlıya alınacağı zaman: SMTP, alan adı, sunucu ve güvenlik adımları

## Sizin yerinize verilen kararlar

Hepsi değiştirilebilir.

| Karar                                                                           | Neden                                                                      |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Mahalle = 4 haneli posta kodu bölgesi | Google mahalle adı vermiyor, posta kodu veriyor. Her bölgeye CBS'ye göre en çok kapladığı mahallenin adı yazıldı |
| Hollanda'nın verisi daha çoksa harita Hollanda ile açılır | Müşterilerinizin çoğu orada |
| Tek koyu tema | Digitalization Solutions sitesi de koyu |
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

- Gerçek hesap bağlanınca kontrol edilecekler: Google'da Türkiye illerinin hangi bölge alanında geldiği, Meta dönüşüm adları, TikTok yanıt alanları ve izin adresi.
- İlçe ve mahalle verisi yalnızca Google'dan gelir. Meta ve TikTok bunu vermez; harita bunu ekranda yazar.
- Google her gösterimin posta kodunu bilmez. Harita, harcamanın yüzde kaçını yerleştirebildiğini gösterir.
- Google'ın Hollanda'daki 1.985 il altı yer adından 222'si bugünkü bir belediyeye eşlenemedi. Çoğu semt, bir bölümü eski belediye veya küçük köy. Veri gelirse "Haritada yeri olmayan kayıtlar"da görünür, kaybolmaz.
- Türkiye'de ilçeler liste olarak görünür, haritada yalnızca iller boyanır.
- Türkiye ve Hollanda dışındaki bölgeler (ör. Bavyera) haritada boyanmaz, "Haritada yeri olmayan kayıtlar"da görünür. Ülke haritası çalışır.
- Meta bölge verisinde ülke yazmadığı için, adı bir Türk veya Hollanda iliyle aynı olan yabancı bölge (ör. Belçika'daki Limburg) o ile sayılabilir.
- Bütçesi reklam seti düzeyinde olan Meta kampanyalarında bütçe panelden değiştirilemez, tavan da denetlenemez.
- Panelden yeni kampanya oluşturulamaz; mevcut kampanyalar yönetilir.
- Yönetici için iki adımlı giriş henüz yok. Panel yalnızca bilgisayarınızda çalıştığı sürece ertelendi; canlıya almadan önce yapılmalı.

## Sonraki aşama

1. Google Ads'i kendi hesabınızla bağlayıp rakamları ve ilçe/mahalle verisini Google Ads ekranıyla karşılaştırma
2. Canlıya alma kararı verilince: iki adımlı giriş ve diğer güvenlik adımları
3. Otomatik aylık rapor ve uyarılar: [03-YOL-HARITASI.md](03-YOL-HARITASI.md)
