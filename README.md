# OBM IG UNFOLLOWER

Chrome / Opera / Opera GX için geliştirilmiş Instagram analiz ve yarı otomatik takibi bırakma eklentisi.

## Özellikler

- Request öncelikli hızlı tarama (followers/following)
- DOM fallback ile dayanıklı toplama
- Beni takip etmeyenler / benim takip etmediklerim / karşılıklı takip analizi
- Yoksay (ignore) listesi desteği
- Tekli ve toplu yarı otomatik takibi bırakma
- Başarılı takibi bırakma sonrası listeden otomatik düşürme
- CSV dışa aktarma ve panoya kopyalama
- Yerel tanılama kayıtları (log)
- Modern, canlı ve responsive arayüz

## Ekranlar

- Popup: hızlı panel açılışı
- Dashboard (sidepanel.html): tarama, analiz, filtreleme, dışa aktarım, unfollow ve log yönetimi

## Kurulum (Local - Developer Mode)

1. `chrome://extensions` (Opera için `opera://extensions`) sayfasını aç.
2. **Developer mode** seçeneğini aktif et.
3. **Load unpacked** ile bu klasörü seç.
4. Instagram hesabında oturum aç.
5. Eklenti popup’ından **Kontrol Panelini Aç** butonuna bas.

## Kullanım Akışı

1. Instagram’da kendi profil sayfanı aç.
2. Dashboard’da önce **Takipçileri Tara**, ardından **Takip Ettiklerini Tara**.
3. Gerekirse **Analizi Yenile** ile sonuçları güncelle.
4. Filtre listesinden istediğin görünümü seç.
5. İstersen:
   - **CSV Dışa Aktar**
   - **Kopyala**
   - **Takibi Bırak**

## Takibi Bırak (Yarı Otomatik)

- İşlem kullanıcı onayıyla başlar.
- Akış request öncelikli çalışır, gerekirse DOM fallback devreye girer.
- Başarılı işlem sonrası kullanıcı analiz listesinden otomatik kaldırılır.
- Büyük hesaplarda küçük batch (5-10) ile ilerlemen önerilir.

## Önemli Notlar

- Bu proje Instagram arayüz/API değişikliklerinden etkilenebilir.
- Eklenti verileri yerel olarak (`chrome.storage.local`) tutulur.
- Hesap güvenliği ve platform koşullarına uyum kullanıcı sorumluluğundadır.

## Hızlı Linkler

- Instagram: https://www.instagram.com/orhanbektas5516/
- R10: https://www.r10.net/profil/107948-orhanbektas.html
- GitHub: https://github.com/orhanbektas
- Web: https://orhanbektas.com.tr

## Sürüm

- Mevcut sürüm: `1.0.0`
- Eklenti adı: `OBM IG UNFOLLOWER`
