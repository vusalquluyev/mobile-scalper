# Mobile Scalper 4.0 · Exness Demo

4.0 versiyası `v4-full` branch-indədir. 3.1 üçün `main` branch-indəki tətbiqdən və mövcud serverdən istifadə olunur.

## Demo serverinin qurulması

1. Exness Personal Area → Key Management bölməsində dəstəklənən Exness Demo hesabına aid Trading oxuma və ticarət icazələri olan açar yaradın. Serverə `backend/.env.example` faylındakı dəyişənləri gizli mühit dəyişənləri kimi verin. `APP_ACCESS_TOKEN` üçün ən azı 32 baytlıq təsadüfi dəyər seçin. `EXN_DISCOVERY_BASE_URL` üçün DNS widget-indəki Gateway HTTPS ünvanını istifadə edin.
2. Node.js 20 və ya sonrakı versiyada `cd backend && npm install && npm start` işlədin. Render-də `v4-full` branch-indən ayrıca Web Service yaratmaq üçün `render.yaml` mövcuddur. Serveri HTTPS arxasında işlədin. `/health` prosesin işlədiyini göstərir. Broker hesabı tətbiqdən qoşularkən ayrıca yoxlanılır.
3. Expo çalışdırılmadan və ya yığılmadan əvvəl `EXPO_PUBLIC_SCALPER_API_URL` dəyişənini 4.0 serverinin HTTPS ünvanına təyin edin. Bu ünvan tətbiqin etibar etdiyi serverdir. Tətbiq giriş tokenini qoşulma ekranında daxil edin. Uğurlu Demo yoxlamasından sonra token Expo SecureStore-da saxlanılır və növbəti açılışda yenidən yoxlanılır.

Exness private key serverdə qalır. `EXN_INSTRUMENT` təyin edilmədikdə tətbiq XAUUSD istifadə edir. Hesabda alətin adı fərqlidirsə, Exness-in alət siyahısındakı dəqiq adı təyin edin.

## Qrafik və ticarət

- M1, M5, M15, M30, H1 və H4 üçün Exness hesab limiti daxilində 500-dək tarixi BID şamı tələb edilir. Qrafik gələn canlı qiymətləri də göstərir. Tarix alınmayanda mövcud canlı şamlar və xəta göstərilir.
- Qrafiki üfüqi sürüşdürün və ya oxlardan istifadə edin. `+` və `−` görünən şam sayını dəyişir. Tam ekran düyməsi qrafiki ayrıca açır.
- BUY və SELL bazar əmrləridir. Stop Loss və Take Profit mütləq qiymətdir. Brokerin lot intervalı və qiymət dəqiqliyi serverdə yoxlanılır.
- Hər ticarət sorğusundan əvvəl brokerdən `is_demo === true` və hesab nömrəsinin uyğunluğu tələb edilir. Tətbiq qəbul edilmiş əmri Exness yekun statusu gələnədək gözləmədə göstərir. Toplu bağlamada hər mövqenin sorğusu ayrıca göndərilir. Nəticə naməlumdursa, əmri təkrarlamazdan əvvəl aktiv mövqeləri və tarixçəni yoxlayın.
- Tarixçə Exness limitlərinə uyğun olaraq son 30 günədək icra edilmiş əməliyyatları səhifələrlə göstərir.
- Botun STOP idarəetməsi mövcuddur. Təsdiqlənmiş strategiya repozitoriyada olmadığı üçün START deaktivdir və server başlatma sorğusunu rədd edir.

## Yoxlama

`cd backend && npm test` ilə saxta broker cavabları üzərində inteqrasiya testlərini işlədin. Mobil paket üçün layihənin kökündə `npm install && npx expo export --platform android` işlədin. Canlı yoxlama ayrıca Exness Demo açarı və 4.0 HTTPS serveri tələb edir.

- [Exness Trader API və OpenAPI sxemi](https://www.exness-api.com/reference/trading/exness-trader-api)
- [Exness sorğularının imzalanması](https://www.exness-api.com/authentication/request-signing)
- [Əmrlərin icra statusu və tarixçə](https://www.exness-api.com/trading/guides/runtime-semantics)
