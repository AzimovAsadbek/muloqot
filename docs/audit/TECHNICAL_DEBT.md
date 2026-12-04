# Ustuvor topilmalar va texnik qarz

**Joriy ustuvorlik.** Dala qabuli uchun telefon va operatorlararo aloqa, ona tilidagi ovozni tushunish, huquqi tasdiqlangan mahalliy ishora hamda ovoz konteyneri paketlarini kuzatish ochiq. Katta guruh va tashkilot funksiyalari uchun talab va yuklama dalili kerak. [Ustuvorlik va bajarilgan tuzatishlar](FOYDALANUVCHI_QABULI.md)

Ushbu hujjat dastlabki tekshiruvni qayd etadi. Amalga oshirilgan 2.3 nomzodi, regressiya natijalari va dala cheklovlari [joriy qabul hisobotida](V23_RELEASE.md).

**Mas’ul** — texnik yetakchi va har satrda ko‘rsatilgan modul egasi. **Ko‘rib chiqildi** — 2026-yil 5-dekabr. **Holat** — ochiq topilmalar va qabul shartlari. IDlar [TZ 2.3](../IMKON_AI_TEXNIK_TOPSHIRIQ.md), [dalillar](TEST_COVERAGE_AND_EVIDENCE.md) va [ish navbati](IMPLEMENTATION_STRATEGY.md) uchun bir xil.

P0 tegishli imkoniyatni foydalanuvchiga chiqarishdan oldin bajariladi. P1 kengaytirishga taalluqli. Xavf darajasi oqibatni, ishonch esa mavjud dalilni ifodalaydi. Har bir xulosa qaysi muhitga tegishli ekani [audit doirasida](REPOSITORY_AUDIT.md) belgilangan.

<a id="f01"></a>

### F01 · Muallif tasdig‘isiz chiqadigan subtitr

**Yuqori · P0 · backend va nutq interfeysi.** `Captions.start` ichida baho 0.78 yoki undan yuqori bo‘lsa `publish` chaqiriladi. Xona servisi subtitrda rozilikni tekshiradi, ammo muallif tasdiqlagan tahrir dalili yo‘q. Son yoki inkor o‘zgarsa, boshqa odam bu gapni muallifniki deb olishi mumkin. **Ishonch yuqori**, kod va eski xatti-harakatni kutadigan brauzer testi mavjud. Tarixiy USC namunalarida avtomatik tarqatilgan 107 natijaning 35 tasi tayanch matndan farq qilgan. Ularning hammasi jiddiy ma’no xatosi deb baholanmagan. [Interfeys](../../apps/web/src/Captions.tsx) · [Xona yozuvi](../../apps/api/src/rooms.ts) · [USC natijasi](../HARDENING_AUDIT.md)

**Qaror va sinov.** Qat’iy tasdiq tayyor bo‘lguncha eski avtomatik subtitr yozuvini serverda alohida yopish mumkin. Yangilangan klientda har natija shaxsiy qoralama bo‘ladi. Faqat UI ni almashtirish eski ochiq tablarni qoldiradi. T01/T02/T07, P0-01–04, P0-15, X01. Eski va yangi klientda tasdiqsiz xabar, ovoz va klip soni nol. Qo‘lda yozish ishlaydi.

<a id="f02"></a>

### F02 · Bir rozilik belgisi bir nechta maqsadga xizmat qiladi

**Yuqori · P0 · backend va maxfiylik mas’uli.** Nutqni tanish va o‘qitish bir xil `speechConsent`ga qaraydi. Eski profil butun JSON bilan yoziladi. Oldin va keyin bir xil boolean bo‘lishi orada ruxsat qaytarilib, qayta berilganini ko‘rsatmaydi. Mavjud test qaytarilgan holatda qolgan rozilikni tekshiradi. **Ishonch yuqori** kod uchun, bunday voqeaning haqiqiy foydalanishdagi chastotasi noma’lum. [Profil](../../apps/api/src/app.ts) · [Nutq ruxsati](../../apps/api/src/speech.ts) · [Regressiya](../../apps/api/test/rooms.test.ts)

**Qaror va sinov.** Maqsad, qamrov va rozilik avlodini bog‘lash. Eski UI da rad etish mumkin, eski to‘liq yozuv qaytarilgan ruxsatni qayta bermaydi. Muqobil — faqat klientdagi bekor qilish, u ishlov tugaganida serverga dalil bermaydi. T01/T04/T09, P0-17/P0-21, Y05/Y14, X02. Boshqa odam, yangi maqsad yoki tashqi provayder uchun alohida tanlov talab etiladi.

<a id="f03"></a>

### F03 · Bitta telefon uchun mustaqil kirish yo‘li mavjud emas

**Yuqori · P0 · dizayn va frontend.** Lokal yig‘ilmada `GET /yonma-yon` 404, `/` va `/join` 200. Mavjud kirish profil va imkoniyatlarni yuklaydi, nutq ham, katalog ham xonaga bog‘langan. Kassir mijozning telefoni bilan mustaqil matnli navbatga kira olmaydi. **Ishonch yuqori**, lokal marshrut va kod. [Kirish](../../apps/web/src/main.tsx) · [Sahifa serveri](../../apps/api/src/app.ts)

**Qaror va sinov.** T08 da bitta tab xotirasi, umumiy iboralar va yirik matn. Ochiq sahifada tarmoq uzilganda ham to‘liq savol–javob. Ikki yashirin mehmonli xona matnni tarmoqqa yuboradi va rozilik chegarasini buzadi. T09 ovozi T08 dan keyin. Y01/Y02/Y07/Y11/Y12 va X03. Shaxsiy qurilmada fonga qaytish, umumiy planshetda yangi odamga topshirish alohida qabul qilinadi.

<a id="f04"></a>

### F04 · Ulanish, yangilangan tarix va ovoz navbati turli paytda tayyor bo‘ladi

**Yuqori · P0 · frontend va QA.** Birinchi `sync` kelishi bilanoq `useRoom` «Ulangan» holatini qo‘yadi, snapshot undan keyin qaytadi. `Room` yangi ko‘ringan IDlarni avtomatik o‘qishga qo‘shadi. `usePlayback` navbatida matn bor, xabar tahriri yo‘q. Uzilish paytidagi yozuv qaytgach ovozda yangidek chiqishi yoki tahrirdan oldingi gap navbatda qolishi mumkin. **Ishonch yuqori** kod oqimiga, qurilmadagi takrorlanish chastotasi o‘lchanmagan. [Snapshot](../../apps/web/src/useRoom.ts) · [Xona](../../apps/web/src/Room.tsx) · [Ijro](../../apps/web/src/speech.ts)

**Qaror va sinov.** Yangi ulanishning birinchi vakolatli snapshotini jim boshlang‘ich holat sifatida olish. Navbatni xona, xabar va tahrirga bog‘lash, rad etilgan snapshotda avtomatik ijroni to‘xtatish. Har xabar uchun doimiy o‘qilganlik jadvali bu masalani hal qilish uchun zarur emas. T03/T05, P0-08/P0-10/P0-22, X04. Kutilgan natija — tarix ko‘rinadi, o‘tkazib yuborilgan eski gap o‘zidan-o‘zi o‘qilmaydi.

<a id="f05"></a>

### F05 · Amal kaliti tarixdan oldin yo‘qolishi va tahrir to‘qnashuvi

**Yuqori · P0 · ma’lumot qatlami.** Dublikat kaliti xabar satrining o‘zida. Xabar o‘chirilganda yoki 200 talik tarixdan chiqqanda kalit ham ketadi. `PATCH` muallifni tekshiradi, ammo qaysi versiyadan tahrir boshlanganini olmaydi. `leave` a’zolik satrini o‘chiradi va qayta kirish yangi a’zolik yaratadi. **Ishonch yuqori**, sxema va tranzaksiyalar. [Sxema](../../apps/api/migrations/001_rooms.sql) · [Xabar va a’zolik](../../apps/api/src/rooms.ts)

**Qaror va sinov.** SQLite da tahrir va matnsiz amal qaydi, qayta kirishda yangi a’zolik avlodi. Eski amal yangi a’zolikka o‘tmaydi. Muqobil to‘liq hodisalar jurnali eski ochiq matnni uzoqroq saqlaydi. T01/T03, P0-09/P0-16/P0-19, X05. Eski baza → migratsiya → restart, yo‘qolgan javob, o‘chirish va qayta kirishda bitta natija yoki aniq rad javobi.

<a id="f06"></a>

### F06 · Xona ochish dialogida fokus kelgandagi kontrast beqaror

**O‘rta · P0 yangi interfeys uchun · dizayn va QA.** 320 × 720 Chromium sinovida xona nomiga fokus o‘tgach axe kontrast xatosini topdi. Shu test uch marta qaytarilganda ikki marta yiqildi. Dialog kirish animatsiyasi shaffoflikni 0 dan 1 gacha o‘zgartiradi. **Ishonch yuqori** ogohlantirish qaytalanganiga. Odam o‘qiy olmasligi yoki butun forma doim past kontrastli ekaniga dala dalili yo‘q. [Uslub](../../apps/web/src/style.css) · [Sinov](../../tests/browser/conversation.spec.ts) · [O‘lchov](TEST_COVERAGE_AND_EVIDENCE.md)

**Qaror va sinov.** Fokus tushgan matnni birinchi kadrdan o‘qiladigan qilish. Barqaror holat hamda kamaytirilgan harakat alohida tekshiriladi. Testga doimiy kechikish qo‘shish yoki axe qoidasini o‘chirish muqobil sifatida rad etildi. T06/T08, X06. Fokus, kontrast va modal yopilgandan keyingi qaytish tekshiriladi. O‘qiladigan matn uchun 1.4.3, ko‘rinadigan fokus uchun 2.4.7 va fokus boshqaruv ostida qolmasligi uchun 2.4.11 qo‘llanadi. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

<a id="f07"></a>

### F07 · Telefonda ishora uchun media sifati va uzoq sessiya chegarasi ochiq

**Yuqori · P0 media da’vosi uchun · media muhandisi.** Xonada besh o‘rin bor. Har beshlikda 10 juft va 20 yo‘naltirilgan yuborish bor, har telefon to‘rt sherik bilan ishlaydi. Eski nazoratli sinovda 20 yo‘nalish ishlagan, yuk ortganda eng sust oqim 0,36 fps gacha tushgan. Hozirgi media kodi ulanish xatosini kuzatadi. ICE parametrlari qo‘ng‘iroqqa kirishda olinadi, ruxsat muddati ko‘pi bilan bir soat. Bir mehmonning ikkinchi qo‘ng‘irog‘i hozir bir xona doirasida tekshiriladi. **Ishonch yuqori** kod va tarixiy laboratoriya uchun. Mobil operatorlar yoki uzoq sessiya uchun kafolat ochiq. [Call](../../apps/web/src/call.ts) · [Signaling](../../apps/api/src/realtime.ts) · [ICE](../../apps/api/src/app.ts) · [O‘lchovlar](../HARDENING_AUDIT.md)

**Qaror va sinov.** Avval ikki haqiqiy telefon, so‘ng 3–5. T06/T07, E07–E08, X07. ICE muddati chegarasida va Wi-Fi → mobil o‘tishda qabulning qaytishi, media uchun yangi niyat, eng sust kadr va ishorachining mazmunni tushunishi qayd etiladi. SFU bilan taqqoslash faqat shu vazifani amaldagi mesh bajara olmaganida boshlanadi.

<a id="f08"></a>

### F08 · Til sifati va namoyish huquqining dalili cheklangan

**Yuqori · P0 shu til funksiyasini chiqarish uchun · til mas’uli va ML.** USC yozuvlarida WER bor, suhbatdagi odam tuzatish ulushi va mahalliy tinglovchilar TTS bahosi ochiq. AzSLD yozuvlari boshqa tilda. Mahalliy tasdiqlangan parallel gaplar reyestrida amaliy baho uchun material yo‘q. Katalog yozuvi huquq havolasi va tekshiruvchini majbur qiladi, amal qilish muddati maydoni yo‘q. **Ishonch yuqori** tekshirilgan repo bo‘yicha. [Model hisoboti](../MODEL_EVALUATION_REPORT.md) · [Huquq auditi](../DATASET_LICENSE_AUDIT.md) · [Katalog](../../apps/api/src/signs.ts)

**Qaror va sinov.** Har vazifa va til uchun alohida muzlatilgan to‘plam, mustaqil odam bahosi, jiddiy ma’no xatolari, huquq muddati va qaytarish mashqi. Mahalliy hamkor topilguncha matnli reliz davom eta oladi. Xorijiy benchmarkni mahalliy sifatga ko‘chirish yaroqsiz. T05/T10 va til tadqiqoti, E03–E05, X08.

<a id="f09"></a>

### F09 · Ishchi nusxa, GitHub va ommaviy xizmat turli dalil beradi

**O‘rta · P0 reliz uchun · reliz mas’uli.** GitHub main, lokal HEAD va kommitlanmagan dizayn/TZ alohida. Ochiq salomatlik va bayroqlar javobida build identifikatori yo‘q. Ochiq javobda katalog maydoni berilmagan, ishchi kod esa uni qaytaradi. **Ishonch yuqori** farq borligiga, serverga aynan qaysi manba o‘rnatilgani noma’lum. [Yig‘ilma va dalillar](REPOSITORY_AUDIT.md) · [Server](../../apps/api/src/app.ts)

**Qaror va sinov.** Nomzod manba reviziyasi, artefakt digestlari, kontrakt versiyasi, tekshirilgan bayroqlar va qaytish juftligini reliz yozuvida bog‘lash. Ommaviy qisqa build belgisi yoki operatorning kontentsiz attestatsiyasi yetarli. Salomatlik javobidan versiya yoki sifatni taxmin qilish yaroqsiz. T07, X09. Eski va yangi klient, tiklash hamda qaytish stagingda tekshiriladi.

<a id="f10"></a>

### F10 · Paket tarkibi, xizmat budjeti va tiklash dalili nomzodga bog‘lanishi kerak

**Yuqori · P0 tegishli servis uchun · operator.** Xususiy worker ikki hisoblash o‘rnini cheklaydi. Bazaviy Compose resurs va har bir foydalanish yo‘li uchun alohida budjetni ifodalamaydi. Image bazalarida harakatlanuvchi teglar va build paytida paket yangilanishi bor. Joriy skan lokal ilova va gateway image’larida 7 tadan, nutqda 57 ta yuqori paket–advisory juftligini ko‘rsatdi. Mos ravishda 7, 7 va 6 satrda tuzatilgan versiya bor. Npm auditida 0 topilma chiqdi. **Ishonch yuqori** konfiguratsiya bo‘yicha, ishlab turgan server budjeti va zaxira siyosati operator daliliga bog‘liq. [Worker](../../apps/ai/service.py) · [Compose](../../compose.yaml) · [Avvalgi skan](../SECURITY_FINDINGS.md) · [Joriy tekshiruv](TEST_COVERAGE_AND_EVIDENCE.md)

**Qaror va sinov.** Nomzod image va arxitektura bo‘yicha skan, yangilanish egasi, kontentsiz bandlik/kechikish metrikasi, toza muhitda konfiguratsiya va modeldan tiklash. Navbat yoki yangi pullik worker faqat navbatga sig‘maslik o‘lchanganda qiyoslanadi. T07/T09, X09/X10. Ovoz o‘chirilganida matn ishlashi, mavjud xonalar uchun qaytish xavfsizligi ko‘rsatiladi.
