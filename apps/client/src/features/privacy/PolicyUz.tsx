import type { OperatorDetails } from "./PolicyPage.tsx";

/** Privacy policy, Uzbek (Latin) translation. The Russian text prevails. */
export function PolicyUz({ operator }: { operator: OperatorDetails }) {
  return (
    <>
      <p>{operator.effectiveDate} dan boshlab amal qiladi. Bu tarjima; rus tilidagi matn ustun turadi.</p>
      <h2>Maʼlumotlarni kim qayta ishlaydi</h2>
      <p>
        Shaxsiy maʼlumotlar operatori — {operator.name} ({operator.registration}), manzil: {operator.address}. Maʼlumotlar boʻyicha savollar va soʻrovlar: {operator.contactEmail}.
      </p>
      <h2>Biz nimani saqlaymiz</h2>
      <ul>
        <li>Kartalaringizni tanish uchun cookieʼdagi qurilmaning tasodifiy identifikatori. Cookie 400 kungacha saqlanadi.</li>
        <li>Muassasalardagi kartalaringiz: mehmon raqami, belgilar hamda ularni hisoblash va yechib olish tarixi.</li>
        <li>Abonementlar, agar ularni sotib olgan boʻlsangiz: nomi, narxi, qoldigʻi hamda xarid, yechib olish va qaytarish tarixi, ularni qaysi xodim yozgani. Bizda toʻlov maʼlumotlari yoʻq: siz muassasa kassasida toʻlaysiz.</li>
        <li>Balansni aloqasiz koʻrsatish uchun qurilmangizdagi kartalaringiz nusxasi: muassasa, mehmon raqami, balans, abonementlar qoldigʻi, dastur qoidalari va dasturda darajalar boʻlsa, darajangiz hamda u hisoblanadigan xaridlar soni yoki summasi. Unda ismingiz, tugʻilgan kuningiz va xaridlar tarixi yoʻq. Nusxa maʼlumotlaringiz bilan birga oʻchiriladi; boshqa qurilmangizda — u yerdagi ilova yana aloqaga chiqqanda.</li>
        <li>Bildirishnomalarga obuna, agar ularni yoqqan boʻlsangiz: brauzer bildirishnomalarni yetkazish uchun bergan manzil.</li>
        <li>Aksiyalar va yangiliklarni olishga roziliklar: muassasa, rozilik matnining versiyasi va uni bergan yoki qaytarib olgan vaqtingiz.</li>
        <li>Tiklash usullari, agar ularni qoʻshgan boʻlsangiz: passkeyʼning ochiq kaliti va email.</li>
        <li>
          Bogʻlangan Telegram, Yandex ID yoki VK ID akkaunti, agar uni bogʻlagan boʻlsangiz: faqat provayderdagi identifikatoringiz xeshi va bogʻlangan sana. Akkauntning ismi, surati,
          logini va emailini biz olmaymiz va saqlamaymiz.
        </li>
        <li>Agar doʻstlaringizni taklif qilgan boʻlsangiz, taklif havolangiz kodi va siz kimning havolasi orqali kelganingiz haqidagi belgi.</li>
        <li>
          Muassasa kartasida kiritgan boʻlsangiz, ismingiz: sizning roziligingiz bilan (matn versiyasi va vaqti). Uni kassada sizga ismingiz bilan murojaat qilish uchun shu muassasa xodimlari koʻradi. Ismni kartada istalgan vaqtda oʻchirish yoki oʻzgartirish mumkin.
        </li>
        <li>
          Sovgʻa olish uchun muassasa kartasida kiritgan boʻlsangiz, tugʻilgan kuningiz va oyingiz: yilsiz, sizning roziligingiz bilan (matn versiyasi va vaqti). Kassir sanani koʻrmaydi — faqat sovgʻa kunlari kelganini koʻradi. Sanani kartada istalgan vaqtda oʻchirish mumkin, oʻzgartirish esa — yiliga bir marta.
        </li>
        <li>Egasiga yuborgan fikrlaringiz: baho, sabablar, matn va vaqt. Fikr bilan birga sizga qaysi kassir xizmat koʻrsatgani va egasining nima qilingani haqidagi qaydi saqlanadi. Bularning hammasini faqat muassasa egasi koʻradi; fikr va qayd maʼlumotlaringiz bilan birga oʻchiriladi.</li>
        <li>
          Muassasa soʻrovnomalariga javoblaringiz, agar ulardan oʻtgan boʻlsangiz: tanlangan variantlar, baholar, matn va vaqt. Ularni faqat muassasa egasi koʻradi; javoblar
          maʼlumotlaringiz bilan birga oʻchiriladi.
        </li>
      </ul>
      <h2 id="partners">Muassasalarning hamkorlari</h2>
      <p>
        Muassasa kartangizda oʻz hamkorlari — boshqa muassasalarning takliflarini koʻrsatishi mumkin. Hamkordagi kartani faqat oʻzingiz “Karta olish” tugmasini bosib olasiz. Hamkor siz
        haqingizda hech narsa bilmaydi: na mehmon raqamingizni, na belgilaringizni, na birinchi muassasadagi xaridlaringiz tarixini. Hamkordagi kartangiz — birinchi muassasadagi karta
        bilan hech qanday bogʻlanmagan alohida karta. Muassasalar faqat hamkorlik orqali yana bir mehmon kelganini bilishadi: bu siz haqingizda maʼlumotsiz oddiy son. Takliflar blokini
        kartada yashirish va sozlamalarda qaytarish mumkin; bu faqat qurilmangizda saqlanadi.
      </p>
      <h2 id="wallet">Wallet’dagi kartalar</h2>
      <p>
        Muassasa kartasini Apple Wallet yoki Google Wallet’ga faqat oʻzingiz, kartadagi tugmani bosib qoʻshishingiz mumkin. Wallet’dagi kartada muassasa nomi, balans, kassir uchun
        karta kodi va muassasa nuqtalarining manzillari bor; unda ism, telefon va xaridlar tarixi yoʻq. Wallet orqali biz faqat karta yangilanishlarini yuboramiz, reklamasiz. Kartani
        Wallet’ning oʻzida oʻchirish mumkin.
      </p>
      <p>
        Apple Wallet kartani qurilmangizda saqlaydi. Uni yangilash uchun karta Wallet’da turgan paytda qurilmaning xizmat raqami va yangilanish manzilini saqlaymiz. Google Wallet kartani
        Google hisobingizda saqlaydi va uni Rossiyadan tashqarida saqlaydi: Google karta mazmunini siz uni qoʻshganingizda va balans har safar oʻzgarganda oladi.
      </p>
      <p>Maʼlumotlaringizni oʻchirganingizda Wallet’dagi kartalar bekor qilinadi: karta kodi ishlamay qoladi, Wallet’dagi karta esa yaroqsizligini koʻrsatadi.</p>
      <h2>Biz nimani soʻramaymiz</h2>
      <p>
        Biz telefoningiz va tugʻilgan yilingizni soʻramaymiz va geolokatsiyadan foydalanmaymiz. Ism — faqat oʻzingiz kiritishni istasangiz. Tugʻilgan kun va oy — faqat sovgʻa uchun oʻzingiz kiritsangiz. Email faqat
        kartalarni tiklash uchun va faqat oʻzingiz kiritsangiz kerak.
      </p>
      <h2>Nima uchun</h2>
      <p>
        Belgilarni hisoblash, ismingizni kiritgan boʻlsangiz, kassada sizga ismingiz bilan murojaat qilish, sovgʻalarni yechib olishni bildirishnoma orqali tasdiqlash, kartalarni tiklash va roziligingiz bilan muassasalarning aksiyalarini yuborish hamda tugʻilgan kun
        sovgʻasini berish uchun.
      </p>
      <h2>Maʼlumotlar qayerda saqlanadi</h2>
      <p>
        Maʼlumotlar Rossiyadagi serverlarda saqlanadi. Bildirishnomalarni brauzeringizning bildirishnoma xizmati (masalan, Apple, Google yoki Mozilla) yetkazadi: unga faqat
        bildirishnomaning shifrlangan mazmuni uzatiladi.
      </p>
      <p>Google Wallet’dagi kartalarni Google saqlaydi, «Wallet’dagi kartalar» boʻlimiga qarang.</p>
      <h2>Qancha vaqt saqlaymiz</h2>
      <p>
        Kartalardan foydalanayotganingizcha yoki maʼlumotlar oʻchirilgunga qadar. Ism va tugʻilgan kun — ularni oʻchirmaguningizcha. Oʻchirilgandan keyin muassasalar hisobotlaridagi operatsiyalar
        siz bilan bogʻlanmagan holda qoladi. Sotilgan abonementlar haqidagi yozuvlar ham shunday, olinmagan porsiyalar esa yoʻqoladi.
      </p>
      <h2>Sizning huquqlaringiz</h2>
      <ul>
        <li>Muassasa aksiyalariga roziligingizni qaytarib olish — kartada yoki sozlamalarda.</li>
        <li>Barcha maʼlumotlarni oʻchirish — sozlamalardagi “Maʼlumotlarimni oʻchirish” tugmasi. Shundan soʻng belgilarni qaytarib boʻlmaydi.</li>
        <li>Maʼlumotlaringiz haqida maʼlumot soʻrash yoki ularni aniqlashtirish — {operator.contactEmail} manzili orqali.</li>
      </ul>
    </>
  );
}
