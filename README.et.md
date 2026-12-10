<p align="center">
  <img src="docs/images/icon.png" width="96" height="96" alt="">
</p>

<h1 align="center">Varu</h1>

<p align="center">
  <b>Kaardid, varjumiskohad ja raamatukogu, mis töötavad ka siis, kui internet ei tööta.</b><br>
  Sinu arvutis, telefonis ja sahtlis ootaval USB-mälupulgal.
</p>

<p align="center">
  🇪🇪 <b>Eesti keeles</b> &nbsp;·&nbsp; 🇬🇧 <a href="README.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/renereose/varu/releases/latest"><b>⬇&nbsp; Laadi Varu alla</b></a>
  &nbsp;·&nbsp; <a href="#-tee-perele-varu-mälupulk">Tee mälupulk</a>
  &nbsp;·&nbsp; <a href="#-paigalda-android-telefoni">Android-telefon</a>
  &nbsp;·&nbsp; <a href="#-paigalda-brauserist">iPhone / brauser</a>
  &nbsp;·&nbsp; <a href="https://varuapp.eu/live/">Proovi veebis</a>
  &nbsp;·&nbsp; <a href="#-küsimused-ja-mured">Abi</a>
</p>

<p align="center">
  <img src="docs/images/et/map.jpg" alt="Varu kaart Tallinna kesklinnast: avalikud varjumiskohad, haiglad ja joogivesi, vasakul kaardikihtide nimekiri">
</p>

> [!IMPORTANT]
> **Varu on uus ja alles testimisel.** Kõik ei pruugi veel sujuda, seega ära
> looda hädaolukorras ainult sellele. Leidsid vea või midagi on puudu?
> [Anna teada GitHubis](https://github.com/renereose/varu/issues).

Kui kaob vool või mobiilside, lakkavad töötamast ka harjumuspärased äpid:
veebikaardid, otsing, uudised. **Varu** hoiab kõige vajalikuma sinu enda
seadmetes, nii et see töötab täiesti ilma internetita:

- 🗺️ **Sinu riigi või mitme riigi kaart**: Eesti, Läti, Leedu, Soome. Kodu ümber tänavate täpsusega, iga riik tervikuna reisimiseks.
- 🛡️ **Avalikud varjumiskohad**: Eesti, Läti ja Leedu ametlikud nimekirjad ning Helsingi avalikud varjendid, lisaks haiglad, apteegid, joogivesi, tanklad, toidupoed, politsei ja muu.
- 🔎 **Otsing**: linnad, külad, tänavad ja majaaadressid kõigis valitud riikides.
- 🧭 **Teejuhised**: jalgsi või autoga, ka üle piiri ja „vii mind lähimasse varjumiskohta, mööda teid”.
- 📍 **Juhised teel** telefonis: järgmine pööre, tänava nimi ja kui palju on jäänud.
- 📚 **Raamatukogu**: sinu riigi keeles Vikipeedia (iga valitud riigi oma), meditsiinientsüklopeedia, katastroofijärgse toimetuleku käsiraamatud ja Varu enda käsiraamatud (esmaabi, ellujäämine, talvine ellujäämine, kodune valmisolek ja ohutu vesi; eesti, läti, leedu, soome ja inglise keeles), kõik otsitavad.

Varu on tasuta ja avatud lähtekoodiga. See ei jälgi sind, sel pole reklaame
ega kasutajakontosid ning internetti on vaja vaid üks kord, et kõik alla laadida.

Varu on sõltumatu projekt: seda pole teinud ega sellega pole seotud ükski
riigiasutus ega päästeteenistus. Varu ise ei saada kuhugi midagi.
Allalaadimised tulevad GitHubist (rakendused ja nende andmed); veebirakendus
ja Varu veebis saavad kaardi- ja teeandmed Cloudflare'ist. Nagu iga
veebileht, näevad need sinu IP-aadressi. Veebileht varuapp.eu loendab
külastusi Cloudflare Web Analyticsiga, ilma küpsiste ja isikuandmeteta.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/images/et/home.jpg" width="240" alt="Varu avaleht"><br><sub>Avaleht</sub></td>
    <td align="center" width="33%"><img src="docs/images/et/nearest.jpg" width="240" alt="Tee lähimasse varjumiskohta"><br><sub>Lähim varjumiskoht, mööda teid</sub></td>
    <td align="center" width="33%"><img src="docs/images/et/navigate.jpg" width="240" alt="Juhised teel"><br><sub>Juhised teel</sub></td>
  </tr>
</table>

---

## Sisukord

1. [Mida on vaja](#-mida-on-vaja)
2. [Paigalda arvutisse](#-paigalda-arvutisse) (Mac, Windows, Linux)
3. [Tee perele Varu mälupulk](#-tee-perele-varu-mälupulk)
4. [Paigalda Android-telefoni](#-paigalda-android-telefoni)
5. [Paigalda brauserist](#-paigalda-brauserist) (iPhone, iPad, iga brauser)
6. [Varu kasutamine](#-varu-kasutamine): kaart, varjumiskohad, teejuhised, raamatukogu
7. [Mälupulga avamine teises arvutis](#-mälupulga-avamine-teises-arvutis)
8. [Varu uuendamine](#-varu-uuendamine)
9. [Raspberry Pi](#-raspberry-pi)
10. [Hädaolukorras](#-hädaolukorras)
11. [Küsimused ja mured](#-küsimused-ja-mured)
12. [Kust andmed pärinevad](#-kust-andmed-pärinevad)

---

## ✅ Mida on vaja

- **Arvuti** (Mac, Windows või Linux) või **Android-telefon** (Android 7 või uuem).
  iPhone'is või iPadis [paigalda brauserist](#-paigalda-brauserist).
- **Internetiühendus üks kord**, et Varu alla laadida. Hiljem pole seda vaja.
- **Mälupulga jaoks:** sobib **16 GB** pulk. Ühe riigi jaoks mahub kõik ka 8 GB pulgale (Soome puhul siis, kui valid tänavate täpsuse kodu ümber, mitte kogu riigile), kuid raamatu uuendamisel on korraks vaja ruumi nii vanale kui ka uuele koopiale. Mitu riiki vajavad rohkem: vaata tabeli alt.
- **Aega:** allalaadimine võtab mõnest minutist (ainult kaart) kuni tunni või rohkemani (kõik raamatud aeglase ühendusega).

| Mida valid | Umbes nii palju laaditakse alla |
|---|---|
| Sinu riigi kaart ja kõik kohad | Eesti 0,4 GB, Läti 0,6 GB, Leedu 0,7 GB, Soome 2,0 GB |
| Varu Windowsile, Macile ja Linuxile (läheb igale pulgale) | 0,5 GB |
| Sinu riigi keeles Vikipeedia | eesti 3,1 GB, läti 1,9 GB, leedu 2,6 GB, soome (piltideta) 2,8 GB |
| WikiMed, meditsiinientsüklopeedia (inglise keeles) | 2,0 GB |
| Post Disaster Resource Library (inglise keeles) | 0,6 GB |
| Varu käsiraamatud (eesti, läti, leedu, soome ja inglise keeles): esmaabi, ellujäämine, talvine ellujäämine, „Kas oled valmis?“, ohutu vesi. Valitud vaikimisi | 5,2 MB |

Mitme riigi puhul on Varul üks kaart kõigist: kodu ümber tänavate tasemel,
ülejäänud iga riik linnade tasemeni. Kui kodu on Tartus ja tänavate täpsus
selle ümber, on kaart ainult Eestiga umbes 80 MB, Eesti ja Lätiga 160 MB ja
kõigi neljaga 0,8 GB, sest ainuüksi Soome linnade tasemel kaart on umbes
0,55 GB. Teedevõrk ja aadressiotsing hõlmavad alati iga riiki tervikuna.

> 💡 iPhone'iga saab kasutada ka täit Varut koos raamatukoguga WiFi kaudu,
> kui arvuti või Android-telefon [seda jagab](#jagamine-teiste-telefonidega),
> või [koduse WiFi kaudu Raspberry Pi pealt](#-raspberry-pi).

---

## 💻 Paigalda arvutisse

Laadi oma arvuti jaoks sobiv fail
**[viimasest väljalaskest](https://github.com/renereose/varu/releases/latest)**:

| Sinu arvuti | Laadi alla |
|---|---|
| 🍎 **Mac** | [`Varu-macOS.dmg`](https://github.com/renereose/varu/releases/latest/download/Varu-macOS.dmg) |
| 🪟 **Windows** | [`Varu-Setup-Windows.exe`](https://github.com/renereose/varu/releases/latest/download/Varu-Setup-Windows.exe) |
| 🐧 **Linux** | [`Varu-Linux-x86_64.AppImage`](https://github.com/renereose/varu/releases/latest/download/Varu-Linux-x86_64.AppImage) või `.deb`-fail [väljalaske lehelt](https://github.com/renereose/varu/releases/latest) |

<details>
<summary><b>🍎 Mac samm-sammult</b></summary>

1. Ava allalaaditud **Varu-macOS.dmg**. Avaneb aken, kus on Varu ja kaust Applications.
2. **Lohista Varu kausta Applications.**
3. Ava kaust **Applications** ja tee topeltklõps **Varu** peal.
4. Esimesel korral võib Mac öelda *„Apple could not verify Varu…”*. Põhjus on
   selles, et Varu on tasuta projekt, mis pole Apple'i juures registreeritud.
   Et see ikkagi avada:
   - Klõpsa **Done** (Valmis).
   - Ava **System Settings → Privacy & Security** (Süsteemiseaded → Privaatsus ja turvalisus) ja keri alla.
   - Rea *„Varu was blocked…”* juures klõpsa **Open Anyway** (Ava ikkagi) ja sisesta parool.
   - Edaspidi avaneb Varu tavapäraselt.
5. Varu käivitab paigaldusviisardi: jätka peatükiga
   [Tee mälupulk](#-tee-perele-varu-mälupulk). Viisard on sama, olenemata
   sellest, kas valid mälupulga või selle arvuti.

</details>

<details>
<summary><b>🪟 Windows samm-sammult</b></summary>

1. Ava allalaaditud **Varu-Setup-Windows.exe**.
2. Kui Windows ütleb *„Windows protected your PC”* (Windows kaitses teie
   arvutit), klõpsa **More info** (Rohkem teavet) ja siis **Run anyway**
   (Käivita ikkagi). Varu on tasuta projekt, millel pole Microsofti tasulist sertifikaati.
3. Varu paigaldab end ise ja avab paigaldusviisardi: jätka peatükiga
   [Tee mälupulk](#-tee-perele-varu-mälupulk).

Ei taha midagi paigaldada? Väljalaske lehel olev `Varu-Windows.exe` töötab ka niisama.

</details>

<details>
<summary><b>🐧 Linux samm-sammult</b></summary>

- **AppImage** (iga distributsioon): paremklõps failil → **Properties** →
  **Permissions** → märgi **Allow executing file as program**, siis tee topeltklõps.
  Terminalis: `chmod +x Varu-Linux-x86_64.AppImage && ./Varu-Linux-x86_64.AppImage`
- **Debian, Ubuntu, Mint**: laadi alla `varu_<versioon>_amd64.deb` ja ava see
  või käivita `sudo apt install ./varu_*_amd64.deb`. Varu ilmub rakenduste menüüsse.
- **Raspberry Pi 4 või 5** töölaua jaoks kasuta `arm64`-faile.

</details>

---

## 🔑 Tee perele Varu mälupulk

Varu mälupulk töötab **igas** Windowsi, Maci ja Linuxi arvutis ilma midagi
paigaldamata. Hoia üks sahtlis, teine autos või kingi üks vanematele.

1. **Ühenda mälupulk.** Kõik sellel olev jääb alles, kui viisard ei pea pulka
   ümber vormindama (selle kohta küsib ta alati enne luba).
2. **Ava Varu.** Esimesel korral käivitub viisard ise. Hiljem leiad selle
   menüüst **Mine → Paigalda või uuenda…**.
3. Läbi neli sammu:

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/et/wizard-1.jpg" alt="1. samm: kuhu Varu panna"><br><b>1. Kuhu Varu panna.</b> Vali oma mälupulk. Kui see pole vormingus, mida loeb iga arvuti, pakub Varu selle kustutamist ja vormindamist. Enne küsib ta alati luba, sest kustutamine eemaldab pulgalt kõik.</td>
    <td width="50%" valign="top"><img src="docs/images/et/wizard-2.jpg" alt="2. samm: sinu kodu"><br><b>2. Sinu kodu.</b> Märgi oma riik või mitu riiki. Siis kirjuta oma linna või küla nimi, vajuta <b>Otsi</b> ja vali, kui kaugele kodust soovid tänavate täpsust: 10, 25, 50 või 100 km või kogu riik. Riik, kus on sinu kodu, on koduriik: selle juhend on esimesena.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/et/wizard-3.jpg" alt="3. samm: kohad ja raamatud"><br><b>3. Kohad ja raamatud.</b> Kõik kohad on valitud, sest need on väikesed. Märgi raamatukogu raamatud, mida soovid; iga raamat on suur.</td>
    <td valign="top"><img src="docs/images/et/wizard-4.jpg" alt="4. samm: ülevaade"><br><b>4. Ülevaade.</b> Kontrolli allalaadimise suurust ja vaba ruumi ning vajuta <b>Paigalda</b>.</td>
  </tr>
</table>

4. **Oota, kuni ilmub „Varu on valmis”.** Kui ühendus katkeb, ava Varu
   uuesti: see jätkab sealt, kus pooleli jäi.
5. **Väljuta pulk** enne eemaldamist: Macis Finderi ⏏ nupuga, Windowsis
   *Riistvara ohutu eemaldamine*.

Pulka avades näed ainult nelja faili: igale süsteemile oma Varu ja juhend
README. Kaardid ja raamatud on samuti pulgal, aga peidetud, et keegi neid
kogemata ära ei kustutaks.

---

## 📱 Paigalda Android-telefoni

1. Ava see leht telefonis ja laadi alla
   **[Varu.apk](https://github.com/renereose/varu/releases/latest/download/Varu.apk)**.
2. Ava allalaaditud fail. Android küsib luba brauserist äppe paigaldada:
   puuduta **Seaded**, lülita sisse **Luba sellest allikast**, mine tagasi ja puuduta **Installi**.
3. Kui *Play Protect* hoiatab tundmatu äpi eest, puuduta **Rohkem üksikasju →
   Installi ikkagi**. Varu ei ole veel Play poes.
4. Ava **Varu**. Käivitub sama paigaldusviisard. Vali **See telefon** (või
   mälukaart, kui telefonis see on), oma riik või mitu, kodu ja mida soovid, siis **Paigalda**.
5. Hoia allalaadimise ajal telefon WiFi-võrgus. Varu küsib luba teavitusi näidata:
   luba see, et edenemist seal näha. Vahepeal võid telefoni lukustada või teisi
   rakendusi kasutada, allalaadimine jätkub. Pärast seda töötab Varu ka lennukirežiimis.

Et hiljem telefonis olevat muuta või uuendada, puuduta **Seaded → Uuenda kaarte ja andmeid**.

---

## 🌐 Paigalda brauserist

iPhone'ile ja iPadile, millele App Store'is Varut pole, ja kõigile, kes ei
taha midagi paigaldada. Varu töötab brauseris ja hoiab oma andmeid seal.

Enne paigaldamist ringi vaatamiseks ava **[Varu veebis](https://varuapp.eu/live/)**:
sama Varu otse veebilehelt, ilma midagi salvestamata. See avab Eesti; igal
riigil on oma aadress:
[Eesti](https://varuapp.eu/live/ee/),
[Läti](https://varuapp.eu/live/lv/),
[Leedu](https://varuapp.eu/live/lt/),
[Soome](https://varuapp.eu/live/fi/). Varu veebis näitab
korraga üht riiki. See vajab kogu aeg internetti; paigalda see, et see
töötaks ka ilma.

1. Ava **[varuapp.eu/install](https://varuapp.eu/install/)**
   (või vali [veebilehel](https://varuapp.eu/) **Kasuta brauseris**).
   - **iPhone või iPad:** puuduta Safaris kõigepealt **Jaga → Lisa
     avakuvale**, siis ava Varu avakuvalt ja jätka seal. Safari hoiab
     avakuvarakenduse andmeid brauserist eraldi.
   - **Chrome või Edge** (arvuti või Android): jätka lehel.
     **Paigalda rakendusena** lisab ikooni.
2. Märgi oma riik või mitu (esimene märgitud on koduriik: Varu avaneb selle
   kaardi ja juhendiga), siis see, mida kaasa võtta. **Rakendus ja
   hädaolukorra juhend** (umbes 26 MB) on alati kaasas; tänavakaart,
   aadressiotsing ja teejuhised teevad kokku umbes 0,4 GB Eesti, 0,6 GB Läti,
   0,7 GB Leedu ja 2,0 GB Soome puhul. Iga riik salvestatakse tervikuna.
3. Puuduta **Paigalda** ja püsi WiFi-s. Leht näitab kiirust ja järelejäänud aega.
4. Puuduta **Ava Varu**. Edaspidi töötab see ka ilma internetita.

Kui avad Varu internetiühendusega, kontrollib see uuendusi: väikesed
laaditakse alla ise, suuremate puhul küsitakse enne. Et hiljem riik lisada,
ava paigaldusleht uuesti ja märgi ka see: alla laaditakse ainult uus riik.

Veebirakenduses on kaart, otsing, teejuhised ja hädaolukorra juhend, aga mitte
raamatukogu, ja see ei saa Varut teistele telefonidele jagada. Veebirakendus on
uus ega ole veel päris iPhone'is proovitud. Mitu riiki võtavad telefonis kokku
palju ruumi (Eesti ja Läti umbes 0,95 GB, kõik neli umbes 3,7 GB) ja Soome
teedevõrk on suur (0,27 GB fail, mälus rohkem), nii et Soome koos teiste
riikidega võib vanema telefoni brauserile liiga palju olla.

---

## 🧭 Varu kasutamine

### Avaleht

Varu avaneb avalehega. Arvutis viib ülemine riba **Kaardile**,
**Raamatukokku** ja **Hädaolukorra juhendisse**, telefonis on need all
vahekaartidena. Paneelil **Hädaolukorras** on **Helista 112**, **Lähim
varjumiskoht** (kaart koos teekonnaga lähimasse avalikku varjumiskohta;
Soomes paneelil nuppu Lähim varjumiskoht pole, sest kaardil on ainult
Helsingi ja Kauniaineni varjumiskohad, kuid **Sinu lähedal** kaardil töötab
iga kihiga) ja
**Mida teha kohe** (hädaolukorra juhend). Allpool on näha, mis selles seadmes
on, ja kaardiandmete kuupäev, et teaksid, kui värsked need on. Otsingukast
otsib kõigist raamatukogu raamatutest.

Keelevaliku kõrval saab valida heleda või tumeda teema või jätta selle
seadme seadistuse järgi. Varu jätab mõlemad selles seadmes meelde.

Kaardi, hädaolukorra juhendi ja raamatukogu lehed on inglise keeles ja iga
seadmes oleva riigi keeles: eesti, läti, leedu või soome keeles.
Paigaldusviisard ning Androidi ja arvutiäpi ekraanid on ainult eesti ja
inglise keeles. Läti-, leedu- ja soomekeelset teksti pole emakeelena
kõnelejad veel üle vaadanud.

### Hädaolukorra juhend

**Hädaolukorra juhendis** on neli osa. Arvutis on olukorrad loendis ja
valitud olukord avaneb selle kõrval; telefonis on need kaartidena ja 112 on
üleval punasel ribal.

- **Kui juhtub**: lühikesed sammud elektri-, vee-, kütte- ja sidekatkestuse,
  sireeni ja ohuteate, varjumise, evakueerimise, tulekahju, vingugaasi, tormi,
  üleujutuse, metsas eksimise ja 112 helistamise korral (Eestis ja Soomes on
  need kõik; Läti juhendis pole vingugaasi kaarti, Leedu juhendis pole kütte,
  tulekahju, vingugaasi ega metsas eksimise kaarte). Igalt kaardilt saab
  lähima koha kaardile ja raamatukogu artiklitesse ning iga kaart nimetab
  ametliku allika, millel see põhineb. Igal riigil on oma juhend, mis on
  kirjutatud selle riigi ametlike juhiste põhjal: Eestis kriis.ee,
  Päästeamet, Siseministeerium, Terviseamet ja Häirekeskus; Lätis
  kaitseministeerium ja riiklik tuletõrje- ja päästeteenistus (VUGD); Leedus
  tuletõrje- ja päästeamet (PAGD) ja kaitseministeerium (KAM); Soomes
  Suomi.fi, häirekeskus (Hätäkeskuslaitos) ja päästeteenistused. Juhiste tekst on Varu enda
  kokkuvõte igal kaardil nimetatud ametlikust juhisest; kui need erinevad, on
  õige ametlik allikas.
- **Raadio**: millise sageduse peale keerata patarei- või autoraadio, kui
  elekter või side kaob, iga saatja sagedusega. Eestis Vikerraadio (eesti
  keeles) ja Raadio 4 (vene keeles) ERR-i enda andmetest, Lätis Latvijas
  Radio 1 LVRTC nimekirjast, Leedus LRT Radijas LRT nimekirjast ja Soomes Yle
  Radio Suomi Traficomi lubade registrist. Prinditakse koos sinu plaaniga.
- **Kodune varu**: kontrollnimekiri, et nädal aega ise hakkama saada.
  Linnukesed jäävad sellesse seadmesse.
- **Minu plaan**: kontaktid, kokkusaamiskohad, kus on dokumendid ja ravimid.
  Jääb ainult sellesse seadmesse: vajuta **Prindi** ja hoia ka
  paberkoopiat. Plaani kõrval on leht täpselt sellisena, nagu see prinditakse,
  koos raadiolehel valitud saatjatega.

Kui seadmes on mitu riiki, on igal oma juhend: juhendi lehel valib lüliti
**Riik**, millise riigi juhendit näed.

### Kaart

<p align="center"><img src="docs/images/et/map.jpg" width="720" alt="Kaart ja kaardikihtide nimekiri"></p>

- **Kihid** (nupp üleval paremal) avab nimekirja sellest, mida kaardil kuvada
  saab: varjumiskohad, haiglad, joogivesi ja muu. Lülita kiht sisse, et see
  nähtavale tuua. Lähedalt vaadates on iga koht värviline ketas sümboliga;
  puuduta seda, et näha koha nime, aadressi ja teejuhiseid. Avalikud
  varjumiskohad on Eesti (Päästeameti nimekiri), Läti (tuletõrje- ja
  päästeteenistuse nimekiri, sama mis 112.lv-s) ja Leedu (tuletõrje- ja
  päästeameti varjumiskohad ja kollektiivse kaitse ehitised) kaardil. Soome
  üleriigilist nimekirja ei avalda, nii et seal on kaardil ainult Helsingi ja
  Kauniaineni avalikud varjendid ning vaikimisi välja lülitatud kiht
  vabatahtlike poolt OpenStreetMapi kantud varjenditega, mis võivad olla
  vanad või suletud. Kaardil olev varjumiskoht võib olla lukus või
  pole veel kasutusvalmis. Ametiasutused teatavad, millised on avatud.
- **Sinu lähedal** (otsingukasti all) näitab lähimat varjumiskohta, haiglat,
  joogivett ja apteeki koos vahemaa ja jalgsi kuluva ajaga, ka siis, kui kõik
  kihid on peidetud. Iga sisse lülitatud kiht saab sinna ka oma rea. Puuduta
  rida, et näha teed sinna; aeg on mööda teid, mitte linnulennult.
- **◎ nupp** (paremal) näitab, kus sa oled. Telefon kasutab GPS-i, mis töötab
  ilma internetita. Enamikus arvutites GPS-i pole.
- Soome kaart on teistest veidi vähem detailne (see lõpeb ühe
  suurendusastme võrra varem), et fail jääks alla 2 GB.

### Otsing

<img src="docs/images/et/search.jpg" width="240" align="right" alt="Kaardilt Tartu otsimine">

Kirjuta kihtide kohal olevasse kasti: linn või küla (**Otepää**), tänav,
majaaadress (**Rüütli 12 Pärnu**) või koht kaardikihtidelt, näiteks haigla või
varjumiskoht (**Tartu Ülikooli Kliinikum**).

- Tähed õ, ä, ö ja ü võib kirjutada ilma täppideta: **otepaa** leiab Otepää.
- Puuduta tulemust ja kaart liigub sinna. Selle nööpnõela juures on **Tee siia** ja **Alusta siit**.
- Otsida saab igast seadmes olevast riigist tervikuna, ka väljaspool sinu
  kodukanti. Eesti aadressid on Maa- ja Ruumiameti aadressiregistrist; Läti,
  Leedu ja Soome omad OpenStreetMapi aadressidest ja kohanimedest, kus mõni
  võib puududa.

<br clear="right">

### Teejuhised

- **Telefonis:** vajuta kaardil kohale ja hoia sõrme all. **Arvutis:** tee sellel paremklõps.
  Seejärel vali **Tee siia** või **Alusta siit**, et alustada mujalt.
- Vali **Jalgsi** või **Autoga**. Paneel näitab vahemaad ja aega.
- Teekond ületab piiri seal, kus riikide teed kokku saavad: Eesti–Läti,
  Läti–Leedu ja Tallinna–Helsingi praam. Kõik riigid, millest teekond läbi
  läheb, peavad seadmes olemas olema (Eestist Leetu on vaja ka Lätit); muidu
  ütleb Varu, et neid kohti ühendavat teed pole.
- **Alusta** käivitab **juhised teel**: üleval näed järgmist pööret ja
  tänava nime, kaart pöörab koos sinuga ning valesti keerates leiab Varu uue
  tee. **Lõpeta** lõpetab.

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/images/et/nearest.jpg" width="260" alt="Lähim varjumiskoht"><br><sub><b>Leia lähim</b> varjumiskoht: 392 m, jalgsi 5 minutit</sub></td>
    <td align="center" width="50%"><img src="docs/images/et/navigate.jpg" width="260" alt="Juhised teel"><br><sub><b>Alusta</b>: „85 m, pööra paremale, Vana turg”</sub></td>
  </tr>
</table>

> ⚠️ Teejuhised on OpenStreetMapi põhjal tehtud hinnang. Varu ei tea suletud
> teedest ega liiklusest. Järgi alati liiklusmärke ja ametiasutuste juhiseid.

### Raamatukogu

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/images/et/library.jpg" width="260" alt="Otsing Vikipeediast"><br><sub>Vikipeedia avaneb otsinguga</sub></td>
    <td align="center" width="50%"><img src="docs/images/et/article.jpg" width="260" alt="Artikkel Varu ribaga"><br><sub>Vikipeedia lugemine: <b>← Tagasi</b>, <b>🔍 Otsi</b>, <b>Raamatukogu</b></sub></td>
  </tr>
</table>

- **Raamatukogu** leheküljel saab otsida kõigist raamatutest korraga; **Kõik
  raamatud** (telefonis kasti all olevad nupud) piirab otsingu ühe raamatuga.
  Esmalt tulevad sobivad **pealkirjad**, siis **artiklid, milles su sõnad
  esinevad**, ja sõnad on rasvases kirjas.
- **Raamatud selles seadmes**, tulemuste kõrval, avab raamatu esilehe.
- Raamatu sees on all rohelisel ribal **Tagasi**, **🔍 Otsi** (otsi sellest
  raamatust) ja **Raamatukogu**.
- **Ellujäämine ja tee-ise** raamatukogu leheküljel koondab valitud artiklid
  teemade kaupa: esmaabi, vesi, toit, soojus ja tuli, peavari, elekter ja
  valgus, side, hügieen, tööriistad ja parandamine, orienteerumine, ohud ning
  elanikkonnakaitse. Otsides tulevad sobivad neist esimesena, tähisega ★.
- Pikemad sõnad leiavad ka teisi vorme: *tallinn* leiab *Tallinnas*.
- Meditsiinientsüklopeedia ei asenda arsti. Hädaolukorras helista 112.

### Jagamine teiste telefonidega

Arvuti või Android-telefon, milles Varu töötab, saab seda jagada kõigile
samas WiFi-võrgus olevatele telefonidele, tahvelarvutitele ja sülearvutitele,
ka iPhone'idele. Neil pole vaja internetti ega äppi.

1. Ava avalehe allosas **Jaga teiste seadmetega** ja vajuta **Lülita jagamine
   sisse**. Arvuti võib küsida, kas Varu tohib võrguühendusi vastu võtta:
   luba see.
2. Ühenda teine telefon samasse WiFi-võrku (või selle arvuti või telefoni
   kuumkohta), skanni kood kaameraga või sisesta näidatud aadress.
3. **Lõpeta jagamine** või Varu sulgemine lõpetab jagamise.

Teistes seadmetes töötavad kaart, kohad, **Leia lähim**, teejuhised ja
raamatukogu. **Näita minu asukohta** ja **juhised teel** ei tööta: brauserid
jagavad asukohta ainult sama seadme äppidega või turvaliste (https)
lehtedega. Vajuta kaardil ja hoia sõrme all → **Alusta siit**, et öelda, kus
oled.

---

## 🔌 Mälupulga avamine teises arvutis

| Arvuti | Mida teha |
|---|---|
| 🪟 Windows | Ava pulk ja tee topeltklõps failil **Varu-Windows.exe**. Kui ilmub *„Windows protected your PC”*: **More info → Run anyway**. |
| 🍎 Mac | Ava pulk, tee topeltklõps failil **Varu-macOS.dmg** ja avanenud aknas **Varu** peal. Paigaldada pole vaja. |
| 🐧 Linux | Tee topeltklõps failil **Varu-Linux-x86_64.AppImage**. Ubuntu ja Fedora võivad pakkuda Varu käivitamist kohe, kui pulk ühendatakse. |

Varu leiab pulgalt oma kaardid ja raamatud ise. Arvutisse ei paigaldata midagi
ega jäeta maha.

---

## 🔄 Varu uuendamine

Värsked kaardid, kohad ja raamatud jõuavad sinuni ilma äppi uuendamata. Kui
avad Varu internetiga, kontrollib ta neid kõige rohkem kord päevas.

1. Kui midagi uut on, küsib Varu **„Uuenda kaarte ja andmeid?”** Puuduta
   **Uuenda** või **Hiljem**: Varu töötab vahepeal edasi, ka ilma internetita.
2. Viisard avaneb viimasel sammul sinu varasemate valikutega ja nimetab uued
   raamatud. Vajuta **Paigalda**.
   Muutumata faile uuesti alla ei laadita. Kui raamatust on uuem väljaanne,
   kustutatakse vana alles siis, kui uus on täielikult alla laaditud, nii et vanad
   koopiad ei võta ruumi.

Mälupulga uuendamiseks ühenda see ja vali **Mine → Paigalda või uuenda…**.
Telefonis puuduta **Seaded → Uuenda kaarte ja andmeid**. Mõlemat saab teha igal ajal.

Vahel uueneb ka äpp ise ja Varu annab sellest teada. Laadi uus versioon alla ja
paigalda, nagu eespool, ning uuenda siis samamoodi ka kaardid ja andmed.

> 💡 Uuenda pulka iga paari kuu tagant: poed suletakse, teed muutuvad ja
> lisandub uusi varjumiskohti.

---

## 🍓 Raspberry Pi

### Varu-kast koduse WiFi jaoks

Väike Raspberry Pi võib Varut pidevalt käigus hoida ja jagada seda kõigile
koduse WiFi telefonidele, tablettidele ja sülearvutitele, ka iPhone'idele.
Akupangaga töötab see ka voolukatkestuse ajal.

> 🧪 See töötab failidega, mis Varuga juba kaasas on, kuid päris Raspberry
> Pi peal pole seda veel proovitud. Kui proovid, anna palun teada, kuidas läks.

**Vaja läheb:**
- **Raspberry Pi Zero 2 W**, 3, 4 või 5. Algne Pi Zero ja Zero W on Varu
  jaoks liiga vanad.
- **microSD-kaarti** (16 GB+), Pi toiteplokki või akupanka.
- Viisardiga tehtud **Varu mälupulka** ja Zero 2 W jaoks **micro-USB → USB-A
  adapterit** (OTG).

**Seadistamine:**

1. Paigalda arvutisse **[Raspberry Pi Imager](https://www.raspberrypi.com/software/)**.
   Vali oma Pi, siis **Raspberry Pi OS Lite (64-bit)** ja oma kaart. Kui
   küsitakse, **muuda seadeid**: vali kasutajanimi ja parool, sisesta oma
   WiFi andmed ja lülita sisse **SSH**.
2. Pane kaart Pi sisse, ühenda Varu pulk (Zero 2 W puhul pessa **USB**, mitte
   PWR) ja ühenda toide. Oota kaks minutit.
3. Ava arvutis **Terminal** (Mac, Linux) või **PowerShell** (Windows) ja
   ühendu oma valitud nime ja kasutajaga:
   ```sh
   ssh mari@raspberrypi.local
   ```
4. Seadista pulk igal käivitusel samasse kohta:
   ```sh
   sudo mkdir -p /mnt/varu
   echo "LABEL=VARU /mnt/varu exfat defaults,nofail,uid=$(id -u),gid=$(id -g) 0 0" | sudo tee -a /etc/fstab
   sudo systemctl daemon-reload && sudo mount -a && ls /mnt/varu
   ```
   Peaksid nägema faili `Varu-Windows.exe` ja teisi. Kui ei, käivita
   `lsblk -f` ja kasuta `VARU` asemel oma pulga nime (Varu nimetab enda
   vormindatud pulgad nimega `VARU`).
5. Käivita Varu iga kord, kui Pi käivitub:
   ```sh
   sudo tee /etc/systemd/system/varu.service >/dev/null <<EOF
   [Unit]
   Description=Varu
   RequiresMountsFor=/mnt/varu
   Wants=network-online.target
   After=network-online.target
   [Service]
   User=$USER
   ExecStart=/mnt/varu/bin/linux-arm64/varu -root /mnt/varu -lan -no-browser
   Restart=on-failure
   [Install]
   WantedBy=multi-user.target
   EOF
   sudo systemctl enable --now varu
   journalctl -u varu -n 20
   ```
   Viimane käsk näitab aadressi, näiteks `Network: http://192.168.1.23:8480/`.
6. **Ava see aadress mis tahes samas WiFi-võrgus olevas telefonis või
   sülearvutis.** Lisa see avaekraanile, et see kergesti uuesti üles leida.

**Ruuterit pole?** Pi saab teha oma WiFi-võrgu nimega *Varu*:
```sh
sudo nmcli device wifi hotspot ssid Varu password "vali-parool"
sudo nmcli connection modify Hotspot connection.autoconnect yes
```
Ühendu võrguga *Varu* ja ava `http://10.42.0.1:8480/`.

> ℹ️ WiFi kaudu töötavad kaart, kohad, **Leia lähim**, teejuhised ja raamatukogu.
> **Näita minu asukohta** ja **juhised teel** ei tööta: brauserid jagavad
> asukohta ainult sama seadme äppidega või turvaliste (https) lehtedega.
> Vajuta kaardil ja hoia sõrme all → **Alusta siit**, et öelda, kus oled.

**Ekraani, klaviatuuri ja hiirega Pi 4 või 5:** paigalda töölauaga
*Raspberry Pi OS (64-bit)*, siis väljalaske lehelt Linuxi `arm64` Varu
(`varu_<versioon>_arm64.deb`) ja kasuta seda nagu igas arvutis.

### Kavas: taskuseade

Kavas on taskusuurune Varu e-tindi ekraani ja GPS-iga. See veel ei tööta;
kui hakkab, kirjutame siia lähemalt.

---

## 🆘 Hädaolukorras

- **Ohu korral helista 112.** Varu on varu, mitte päästeteenistus.
- Telefon leiab oma asukoha **GPS-iga ilma interneti ja mobiilsideta**.
  Lae telefon ja akupank aegsasti täis ning hoia telefon energiasäästurežiimis.
- Varu andmed on **hetkeseis**: avalehel on näha nende kuupäev. Kohad
  võivad olla suletud või kolinud. Kontrolli kohapeal. Kaardil olev
  varjumiskoht võib olla lukus või pole veel kasutusvalmis: ametiasutused
  teatavad, millised on avatud. Varu ei anna garantiid, et selle teave on
  täielik või õige.
- **Järgi ametiasutuste juhiseid.** Kui need on kättesaadavad, on nende
  juhised esikohal: raadios (jaamad on hädaolukorra juhendi osas **Raadio**)
  ja Eestis interneti olemasolul aadressil [kriis.ee](https://www.kriis.ee).
- Hoia mälupulka kohas, mida kogu pere teab, ja näita neile, kuidas seda
  avada ([vaata eespool](#-mälupulga-avamine-teises-arvutis)).

---

## ❓ Küsimused ja mured

<details>
<summary><b>Mac ütleb, et Varut ei saa avada.</b></summary>

Varu pole Apple'i juures registreeritud. Ava **System Settings → Privacy &
Security**, keri alla ja klõpsa Varu juures **Open Anyway**. Seda on vaja teha
vaid üks kord. Mälupulgalt avades seda teadet tavaliselt ei tule.

</details>

<details>
<summary><b>Windows ütleb „Windows protected your PC”.</b></summary>

Klõpsa **More info** ja siis **Run anyway**. Windows näitab seda teadet
programmide puhul, millel pole tasulist sertifikaati.

</details>

<details>
<summary><b>Pulgal on näha ainult neli faili. Kus kaardid on?</b></summary>

Need on olemas, kuid meelega peidetud, et keegi neid kogemata ei kustutaks.
Ära kustuta pulgalt peidetud faile. Kui tahad neid siiski näha: Macis vajuta
Finderis <kbd>⌘</kbd><kbd>⇧</kbd><kbd>.</kbd>, Windowsi Exploreris vali
**View → Show → Hidden items** (eesti keeles „Kuva → Peidetud üksused”).

</details>

<details>
<summary><b>„Ruumi pole piisavalt”.</b></summary>

Vali vähem raamatuid, vähem riike või väiksem ala kodu ümber või kasuta
suuremat pulka.
Kui pulgal on teisi faile, võib viisard selle sinu loal tühjaks teha.

</details>

<details>
<summary><b>„Näita minu asukohta” ei tööta arvutis.</b></summary>

Enamikus arvutites GPS-i pole. Kasuta Varut telefonis või tee kaardil
paremklõps → **Alusta siit**, et öelda, kus oled.

</details>

<details>
<summary><b>Pärast telefoni äpi uuendamist puudub kaardiotsing, juhised teel või raamatukogu otsing.</b></summary>

Need on allalaaditud andmetes, mitte äpis. Ava Varu ja vali küsimise peale
**Uuenda** või puuduta **Uuenda kaarte ja andmeid** → **Paigalda**.

</details>

<details>
<summary><b>Telefon ütleb uuendamisel „Rakendus pole installitud”.</b></summary>

Laadi `Varu.apk` alla ainult selle projekti
[väljalaskete lehelt](https://github.com/renereose/varu/releases). Mujalt
pärit koopia ei saa äppi asendada.

</details>

### Anna probleemist teada või võta ühendust

Varu ei saa abi saata. **Hädaolukorras helista 112.**

- **Midagi ei tööta** (äpp, paigaldaja, teejuhised, otsing, tõlge):
  [ava GitHubis teema](https://github.com/renereose/varu/issues/new) ja kirjuta:
  - riik ning seade ja süsteem (näiteks „Eesti, Android 15” või
    „Läti, iPhone, Safari”);
  - Varu versioon, mis on avalehe allosas;
  - mida tegid, mida ootasid ja mis juhtus hoopis;
  - võimalusel ekraanipilt.
- **Koht kaardil on vale või puudu** (pood, tee, veevõtukoht): paranda see
  kõigi jaoks [openstreetmap.org](https://www.openstreetmap.org)-is. Varu saab
  muudatuse järgmise andmeuuendusega.
- **Varjumiskoht on vale**: varjumiskohtade nimekirjad tulevad ametiasutustelt
  (vaata [Kust andmed pärinevad](#-kust-andmed-pärinevad)). Anna teada neile
  ja ava ka GitHubis teema, et Varu saaks sellega arvestada.
- **GitHubi kontot pole või tahad mulle otse kirjutada**: saada e-kiri
  aadressile [rene@nodeswat.com](mailto:rene@nodeswat.com) või kirjuta mulle
  [LinkedInis](https://www.linkedin.com/in/rene-reose-4952712a/).
- **Turvaprobleem**: palun ära postita seda avalikult. Anna sellest privaatselt
  teada, nagu kirjeldatud failis [SECURITY.md](SECURITY.md).

---

## 📖 Kust andmed pärinevad

| Mis | Kust | Litsents |
|---|---|---|
| Kaart, kohad, teed | © [OpenStreetMapi](https://www.openstreetmap.org/copyright) kaastöötajad, aluskaart [Protomaps](https://protomaps.com) | ODbL |
| Avalikud varjumiskohad (Eesti) | Päästeamet, Maa- ja Ruumiameti kaudu | Maa- ja Ruumiameti avaandmed |
| Varjumiskohad (Läti) | VUGD (Läti tuletõrje- ja päästeteenistus), [112.lv](https://www.112.lv) varjumiskohtade kaart | litsentsi pole märgitud |
| Avalikud varjendid (Helsingi, Kauniainen) | [Helsingi piirkonna teenuskaardi liidesed](https://hri.fi/data/en/dataset/paakaupunkiseudun-palvelukartan-rest-rajapinta) | CC BY 4.0 |
| Varjumiskohad ja kollektiivse kaitse ehitised (Leedu) | PAGD (Leedu tuletõrje- ja päästeamet) ja Valstybės duomenų agentūra, [open.geodata.gov.lt](https://open.geodata.gov.lt) kaudu | CC BY 4.0 |
| Aadressid, tänavad, asulad (Eesti) | Maa- ja Ruumiamet, [aadressiandmete süsteem (ADS)](https://geoportaal.maaamet.ee/est/ruumiandmed/aadressiandmed-p112.html) | avaandmed |
| Aadressid, tänavad, asulad (Läti, Leedu, Soome) | © [OpenStreetMapi](https://www.openstreetmap.org/copyright) kaastöötajad | ODbL |
| Vikipeedia iga riigi keeles, WikiMed | Vikipeedia, pakendanud [Kiwix](https://kiwix.org) | CC BY-SA |
| Post Disaster Resource Library | [Kiwix](https://library.kiwix.org) | iga dokumendi enda oma |
| Varu käsiraamatud: esmaabi (TC 4-02.1), ellujäämine (ATP 3-50.21) | USA armee (Headquarters, Department of the Army), kohandatud telefonis lugemiseks ja tõlgitud | USA föderaalvalitsuse teos, avalik omand |
| Varu käsiraamatud: talvine ellujäämine | USA merejalaväe mägisõja koolituskeskus, kohandatud ja tõlgitud | USA föderaalvalitsuse teos, avalik omand |
| Varu käsiraamatud: „Kas oled valmis?“ | FEMA, kohandatud ja tõlgitud | USA föderaalvalitsuse teos, avalik omand |
| Varu käsiraamatud: ohutu vesi (Safe Water School Training Manual) | SODIS (Eawag) ja Antenna Technologies Foundation, kohandatud ja tõlgitud | võib kopeerida, tõlkida ja kohandada, kui allikas on nimetatud |
| Varu ise | see repositoorium | [MIT](LICENSE) |

Varu teisendab need nimekirjad oma vormingusse ja jätab alles ainult need
väljad, mida ta näitab. Varus sisalduva tarkvara litsentsitekstid on pulgal
kaustas `licenses` ja avalehe allosas lingitud kui „Litsentsid”.

Kohtade andmeid hoiavad korras vabatahtlikud ning need võivad olla valed või
puudulikud. Kui kaardil on midagi puudu või valesti, saad selle kõigi jaoks
parandada aadressil [openstreetmap.org](https://www.openstreetmap.org).

---

<p align="center">
  <b>Arendajatele:</b> kuidas Varu ehitatakse, testitakse ja välja lastakse, on kirjas
  failis <a href="docs/DEVELOPMENT.md">docs/DEVELOPMENT.md</a> (inglise keeles),
  edasised plaanid failis <a href="docs/ROADMAP.md">docs/ROADMAP.md</a>.
</p>
