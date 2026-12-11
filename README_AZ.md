# Mobile Scalper — Exness Demo read-only

Layihəyə Exness Trading API üçün yalnız oxuma icazəli backend əlavə edilib. Sifariş açmaq, dəyişmək, ləğv etmək və mövqe bağlamaq endpoint-ləri yoxdur.

## Arxitektura
- Android tətbiqi HTTPS vasitəsilə backend-ə və tətbiq tokeninə müraciət edir.
- Backend Exness private signing key ilə Ed25519 imzası yaradır.
- Backend Key Management DNS widget-indəki Gateway host vasitəsilə hesabın Access Point ünvanını tapır.
- Hesab parametrləri yalnız GET /v1/configuration/accounts/{account_id}/account ilə oxunur.

## Backend yerləşdirmə
1. Render-də yeni Web Service yaradın; repoda olan render.yaml blueprint-dən istifadə etmək olar.
2. backend/.env.example-dəki beş dəyişəni hostun Environment Variables bölməsində qurun. EXN_DISCOVERY_BASE_URL üçün Exness Key Management səhifəsində DNS widget-ində göstərilən Gateway hostunu dəqiq köçürün.
3. APP_ACCESS_TOKEN üçün uzun təsadüfi token yaradın. Exness private key-i bu token kimi istifadə etməyin.
4. Deploy edin və https://SERVER/health ünvanının ok:true qaytardığını yoxlayın.

## Android tətbiqi
Tətbiqdə HTTPS server ünvanını və APP_ACCESS_TOKEN dəyərini daxil edin, sonra Exness Demo hesabına qoşul düyməsinə basın.

## Təhlükəsizlik
- Exness private key-i APK-ya, GitHub-a, şəkilə və ya söhbətə qoymayın.
- Real .env faylını Git-ə əlavə etməyin.
- Yalnız demo hesabına məhdudlaşdırılmış API açarından istifadə edin.
- Bu versiya read-only-dir; ticarət əməliyyatı göndərən marşrut yoxdur.

Backend şəxsi Exness məlumatları və Gateway hostu hostun gizli environment dəyişənləri ilə qurulmadan qoşulmayacaq.
