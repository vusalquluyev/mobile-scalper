# Mobile Scalper — Android başlanğıc prototipi

Bu layihə yalnız UI/iş axını prototipidir. Real broker bağlantısı və real sifariş göndərilməsi YOXDUR.

## Başlatmaq
1. Node.js LTS quraşdırın.
2. Layihə qovluğunda `npm install` icra edin.
3. `npx expo start` icra edin.
4. Expo Go ilə QR kodu oxudaraq ekranda prototipi yoxlayın.

## Növbəti mühəndislik mərhələsi
- Exness API-yə uyğunluq və hesabın API üçün uyğunluğunu yoxlamaq.
- XM üçün rəsmi, icazəli ticarət interfeysini təsdiqləmək.
- Serverdə təhlükəsiz token saxlama və Android Keystore inteqrasiyası.
- Real qiymət axını, sifarişlərin icrası, reconnect, audit log.
- Demo hesabda broker tərəfindən verilən test imkanları ilə sınaq.

Heç bir MT5 parolu və ya API sirri bu prototipə daxil edilməməlidir.
