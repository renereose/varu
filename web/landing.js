// The website's strings (English, Estonian, Latvian, Lithuanian, Finnish), the
// download button for the visitor's system, and the sizes in the visitor's
// language. The language comes from site.js.
"use strict";

const STRINGS = {
  en: {
    eyebrow: "Free and open source",
    title: "Ready when the network isn’t.",
    lead: "Maps, shelters, directions and emergency guidance, saved on your computer or phone. The internet is needed only once, to download.",
    dlGeneric: "Download Varu", dlFor: "Download for {os}", dlIos: "Install in this browser",
    fileLine: "{file} · {size} · from the latest GitHub release", fileLineV: "{file} · {size} · from GitHub release {v}",
    chooseBelow: "For Mac, Windows, Linux and Android",
    iosLine: "For iPhone and iPad: nothing to download",
    other: "Other platforms", browser: "Use it in the browser", online: "Open Varu online",
    chip: "No internet. Still works.", nearest: "Nearest shelter", publicShelter: "Public shelter",
    meta: "404 m · 5 min on foot", chipMeta: "404 m · 5 min on foot", directions: "Directions", allShelters: "All 303 shelters",
    mapAlt: "An example from Varu’s map: the nearest public shelter, 404 m away, 5 minutes on foot.",
    insideTitle: "Everything, before you need it.",
    tMapTitle: "Street map and directions", tMapBody: "The whole country down to street level, with shelters, hospitals, pharmacies, water and fuel. On foot or by car.",
    tLibTitle: "Library", tLibBody: "Wikipedia in your country’s language and a medical encyclopedia, searchable without a connection. In the apps and on USB sticks.",
    tGuideTitle: "Emergency guide", tGuideBody: "What to do in a power cut, a siren, a flood or a fire and more, the radio stations to tune to, supplies to keep and your own family plan.",
    altBooks: "Three reference books stacked on a leather chair: a survival guide, Wikipedia and WikiMed.",
    altFridge: "A printed family emergency plan held on a fridge door by a magnet.",
    altUsb: "A USB stick marked Varu on a wooden surface.",
    availableFor: "Available for",
    countryNote: "Each country includes its map, places and directions. Choose yours when you set Varu up, or pick more than one to take the neighbours along. Sizes are for installing in the browser.",
    getTitle: "Get Varu.", getSub: "Straight from the latest release on GitHub.", allReleases: "All releases",
    fDmg: "Disk image", fInstaller: "Installer", fPortable: "Portable, no install", fPi: "Raspberry Pi 4 and 5", fAndroid: "Android phones and tablets",
    get: "Download",
    macNote: "First time: if macOS says it cannot check Varu, open System Settings → Privacy & Security and click Open Anyway.",
    winNote: "If Windows protects your PC, click More info → Run anyway.",
    androidNote: "The app downloads maps for your country after you open it.",
    iosTitle: "iPhone, iPad, any browser",
    iosBody: "Install Varu into the browser and add it to the Home Screen. Maps, directions and the guide work offline; the library is too large for a browser for now.",
    installBrowser: "Install in this browser",
    usbEyebrow: "For someone without a computer", usbTitle: "Put it on a USB stick.\nHand it over.",
    usbBody: "The desktop app can write Varu to a USB stick, the library included. Give it to a parent, a neighbour or the village hall.",
    metaTitle: "Varu: maps, shelters and a library that work without the internet",
    metaDesc: "Maps, shelters, directions and emergency guidance, saved on your computer or phone. Free and open source. The internet is needed only once, to download.",
    ogDesc: "Maps, shelters and a library that keep working when the internet doesn’t.",
    ogAlt: "Varu: maps, shelters and a library that keep working when the internet doesn’t. Estonia, Latvia, Lithuania, Finland.",
    faqTitle: "Questions and answers",
    faq1q: "What is Varu?",
    faq1a: "Varu is a free, open source map and emergency guide that works without the internet. It keeps maps, shelters, directions, a library and emergency guidance on your computer or phone.",
    faq2q: "Does Varu work without the internet?",
    faq2a: "Yes. The internet is needed only once, to download. After that the maps, shelters, directions and the emergency guide work offline.",
    faq3q: "Is Varu free?",
    faq3a: "Yes. Varu is free and open source. It has no ads or accounts and doesn’t track you.",
    faq4q: "Which countries does Varu cover?",
    faq4a: "Estonia, Latvia, Lithuania and Finland. Each country includes its map, places and directions, and you can choose more than one.",
    faq5q: "Which devices does Varu run on?",
    faq5a: "There are apps for Mac, Windows, Linux and Android, including Raspberry Pi 4 and 5. On an iPhone, iPad or any browser you can install Varu in the browser and add it to the Home Screen.",
    faq6q: "Where do the maps and shelter data come from?",
    faq6a: "Map data is from OpenStreetMap contributors, with the basemap by Protomaps. Public shelters come from the official lists of Estonia, Latvia and Lithuania. Finland has no national list, so Varu has the public shelters of Helsinki and Kauniainen.",
  },
  et: {
    eyebrow: "Vaba ja avatud lähtekoodiga",
    title: "Valmis, kui võrk ei tööta.",
    lead: "Kaardid, varjumiskohad, teejuhised ja hädaolukorra juhend, salvestatud sinu arvutisse või telefoni. Internetti on vaja üks kord, allalaadimiseks.",
    dlGeneric: "Laadi Varu alla", dlFor: "Laadi alla: {os}", dlIos: "Paigalda sellesse brauserisse",
    fileLine: "{file} · {size} · GitHubi viimasest versioonist", fileLineV: "{file} · {size} · GitHubi versioonist {v}",
    chooseBelow: "Macile, Windowsile, Linuxile ja Androidile",
    iosLine: "iPhone’ile ja iPadile: alla laadida pole midagi",
    other: "Muud platvormid", browser: "Kasuta brauseris", online: "Ava Varu veebis",
    chip: "Internetti pole. Töötab ikka.", nearest: "Lähim varjumiskoht", publicShelter: "Avalik varjumiskoht",
    meta: "404 m · 5 min jalgsi", chipMeta: "404 m · 5 min jalgsi", directions: "Juhised", allShelters: "Kõik 303 varjumiskohta",
    mapAlt: "Näide Varu kaardist: lähim avalik varjumiskoht, 404 m eemal, 5 minutit jalgsi.",
    insideTitle: "Kõik olemas, enne kui seda vaja on.",
    tMapTitle: "Tänavakaart ja teejuhised", tMapBody: "Kogu riik tänavate tasemeni, koos varjumiskohtade, haiglate, apteekide, vee ja kütusega. Jala või autoga.",
    tLibTitle: "Raamatukogu", tLibBody: "Sinu riigi keeles Vikipeedia ja meditsiinientsüklopeedia, otsitav ilma ühenduseta. Rakendustes ja mälupulgal.",
    tGuideTitle: "Hädaolukorra juhend", tGuideBody: "Mida teha elektrikatkestuse, sireeni, üleujutuse või tulekahju korral ja muud, millistele raadiojaamadele häälestuda, millised varud hoida ja sinu oma pere plaan.",
    altBooks: "Kolm teatmeteost nahktoolil virna laotud: ellujäämisjuhend, Vikipeedia ja WikiMed.",
    altFridge: "Trükitud pere hädaolukorra plaan, mis hoiab külmikuukse küljes magneti abil.",
    altUsb: "Puupinnal lebav mälupulk, millel on kiri Varu.",
    availableFor: "Saadaval riikidele",
    countryNote: "Iga riik sisaldab oma kaarti, kohti ja teejuhiseid. Vali oma riik Varu seadistamisel või märgi mitu, et võtta kaasa ka naabrid. Suurused on brauserisse paigaldamise kohta.",
    getTitle: "Hangi Varu.", getSub: "Otse GitHubi viimasest versioonist.", allReleases: "Kõik versioonid",
    fDmg: "Kettakujutis", fInstaller: "Paigaldaja", fPortable: "Kaasaskantav, paigaldamata", fPi: "Raspberry Pi 4 ja 5", fAndroid: "Androidi telefonid ja tahvelarvutid",
    get: "Laadi alla",
    macNote: "Esimene kord: kui macOS ütleb, et ei saa Varut kontrollida, ava Süsteemiseaded → Privaatsus ja turvalisus ning klõpsa Ava ikkagi.",
    winNote: "Kui Windows kaitseb sinu arvutit, klõpsa Veel teavet → Käivita ikkagi.",
    androidNote: "Rakendus laadib sinu riigi kaardid alla pärast avamist.",
    iosTitle: "iPhone, iPad, mis tahes brauser",
    iosBody: "Paigalda Varu brauserisse ja lisa see avakuvale. Kaardid, teejuhised ja juhend töötavad ilma internetita; raamatukogu on brauseri jaoks praegu liiga suur.",
    installBrowser: "Paigalda sellesse brauserisse",
    usbEyebrow: "Neile, kellel pole arvutit", usbTitle: "Pane see mälupulgale.\nUlata see edasi.",
    usbBody: "Töölauarakendus saab Varu mälupulgale kirjutada, raamatukogu kaasa arvatud. Anna see vanemale, naabrile või külakeskusele.",
    metaTitle: "Varu: kaardid, varjumiskohad ja raamatukogu, mis töötavad ilma internetita",
    metaDesc: "Kaardid, varjumiskohad, teejuhised ja hädaolukorra juhend, salvestatud sinu arvutisse või telefoni. Tasuta ja avatud lähtekoodiga. Internetti on vaja ainult üks kord, allalaadimiseks.",
    ogDesc: "Kaardid, varjumiskohad ja raamatukogu, mis töötavad edasi ka siis, kui internet kaob.",
    ogAlt: "Varu: kaardid, varjumiskohad ja raamatukogu, mis töötavad edasi ka siis, kui internet kaob. Eesti, Läti, Leedu, Soome.",
    faqTitle: "Küsimused ja vastused",
    faq1q: "Mis on Varu?",
    faq1a: "Varu on tasuta ja avatud lähtekoodiga kaart ja hädaolukorra juhend, mis töötab ilma internetita. See hoiab kaarte, varjumiskohti, teejuhiseid, raamatukogu ja hädaolukorra juhiseid sinu arvutis või telefonis.",
    faq2q: "Kas Varu töötab ilma internetita?",
    faq2a: "Jah. Internetti on vaja ainult üks kord, allalaadimiseks. Pärast seda töötavad kaardid, varjumiskohad, teejuhised ja hädaolukorra juhend ka ilma võrguta.",
    faq3q: "Kas Varu on tasuta?",
    faq3a: "Jah. Varu on tasuta ja avatud lähtekoodiga. Selles pole reklaami ega kontosid ning see ei jälgi sind.",
    faq4q: "Milliseid riike Varu hõlmab?",
    faq4a: "Eestit, Lätit, Leedut ja Soomet. Iga riigiga on kaasas selle kaart, kohad ja teejuhised ning valida võib mitu riiki.",
    faq5q: "Millistel seadmetel Varu töötab?",
    faq5a: "Rakendused on Macile, Windowsile, Linuxile ja Androidile, sealhulgas Raspberry Pi 4 ja 5 jaoks. iPhone’is, iPadis või mis tahes brauseris saab Varu paigaldada brauserisse ja lisada avakuvale.",
    faq6q: "Kust pärinevad kaardi- ja varjumiskohtade andmed?",
    faq6a: "Kaardiandmed pärinevad OpenStreetMapi kaastöölistelt, aluskaart on Protomapsilt. Avalikud varjumiskohad pärinevad Eesti, Läti ja Leedu ametlikest nimekirjadest. Soomel üleriigilist nimekirja pole, seepärast on Varus Helsingi ja Kauniaise avalikud varjumiskohad.",
  },
  lv: {
    eyebrow: "Bezmaksas ar atvērtu pirmkodu",
    title: "Gatavs, kad tīkla nav.",
    lead: "Kartes, patvertnes, norādes un rīcība ārkārtas situācijā, saglabāti jūsu datorā vai tālrunī. Internets vajadzīgs tikai vienreiz, lai lejupielādētu.",
    dlGeneric: "Lejupielādēt Varu", dlFor: "Lejupielādēt: {os}", dlIos: "Instalēt šajā pārlūkā",
    fileLine: "{file} · {size} · no jaunākā GitHub izlaiduma", fileLineV: "{file} · {size} · no GitHub izlaiduma {v}",
    chooseBelow: "Mac, Windows, Linux un Android",
    iosLine: "iPhone un iPad: nekas nav jālejupielādē",
    other: "Citas platformas", browser: "Lietot pārlūkā", online: "Atvērt Varu tiešsaistē",
    chip: "Nav interneta. Joprojām darbojas.", nearest: "Tuvākā patvertne", publicShelter: "Publiska patvertne",
    meta: "421 m · 5 min kājām", chipMeta: "421 m · 5 min kājām", directions: "Norādes", allShelters: "Visas 786 patvertnes",
    mapAlt: "Piemērs no Varu kartes: tuvākā publiskā patvertne, 421 m attālumā, 5 minūtes kājām.",
    insideTitle: "Viss, pirms tas ir vajadzīgs.",
    tMapTitle: "Ielu karte un norādes", tMapBody: "Visa valsts līdz ielu līmenim, ar patvertnēm, slimnīcām, aptiekām, ūdeni un degvielu. Kājām vai ar auto.",
    tLibTitle: "Bibliotēka", tLibBody: "Vikipēdija jūsu valsts valodā un medicīnas enciklopēdija, meklējamas bez savienojuma. Lietotnēs un USB atmiņās.",
    tGuideTitle: "Rokasgrāmata ārkārtas situācijām", tGuideBody: "Ko darīt strāvas padeves pārtraukuma, sirēnas, plūdu vai ugunsgrēka gadījumā un citās situācijās, kādas radiostacijas uztvert, kādus krājumus turēt un jūsu ģimenes plāns.",
    altBooks: "Trīs uzziņu grāmatas kaudzē uz ādas krēsla: izdzīvošanas rokasgrāmata, Vikipēdija un WikiMed.",
    altFridge: "Izdrukāts ģimenes ārkārtas situāciju plāns, kas ar magnētu piestiprināts pie ledusskapja durvīm.",
    altUsb: "USB atmiņa ar uzrakstu Varu uz koka virsmas.",
    availableFor: "Pieejams",
    countryNote: "Katra valsts ietver savu karti, vietas un norādes. Izvēlieties savu, kad iestatāt Varu, vai atzīmējiet vairākas, lai paņemtu līdzi arī kaimiņus. Izmēri norādīti instalēšanai pārlūkā.",
    getTitle: "Iegūstiet Varu.", getSub: "Tieši no jaunākā izlaiduma GitHub.", allReleases: "Visi izlaidumi",
    fDmg: "Diska attēls", fInstaller: "Instalētājs", fPortable: "Pārnēsājams, bez instalēšanas", fPi: "Raspberry Pi 4 un 5", fAndroid: "Android tālruņiem un planšetdatoriem",
    get: "Lejupielādēt",
    macNote: "Pirmoreiz: ja macOS saka, ka nevar pārbaudīt Varu, atveriet System Settings → Privacy & Security un noklikšķiniet uz Open Anyway.",
    winNote: "Ja Windows aizsargā jūsu datoru, noklikšķiniet uz More info → Run anyway.",
    androidNote: "Lietotne pēc atvēršanas lejupielādē jūsu valsts kartes.",
    iosTitle: "iPhone, iPad, jebkurš pārlūks",
    iosBody: "Instalējiet Varu pārlūkā un pievienojiet sākuma ekrānam. Kartes, norādes un rokasgrāmata darbojas bez interneta; bibliotēka pārlūkam pagaidām ir pārāk liela.",
    installBrowser: "Instalēt šajā pārlūkā",
    usbEyebrow: "Tiem, kam nav datora", usbTitle: "Ieliec to USB atmiņā.\nNodod tālāk.",
    usbBody: "Datora lietotne var ierakstīt Varu USB atmiņā, ieskaitot bibliotēku. Atdodiet to vecākiem, kaimiņam vai pagasta namam.",
    metaTitle: "Varu: kartes, patvertnes un bibliotēka, kas darbojas bez interneta",
    metaDesc: "Kartes, patvertnes, norādes un rīcība ārkārtas situācijā, saglabāti jūsu datorā vai tālrunī. Bezmaksas, ar atvērtu pirmkodu. Internets vajadzīgs tikai vienreiz, lai lejupielādētu.",
    ogDesc: "Kartes, patvertnes un bibliotēka, kas darbojas arī tad, kad interneta nav.",
    ogAlt: "Varu: kartes, patvertnes un bibliotēka, kas darbojas arī tad, kad interneta nav. Igaunija, Latvija, Lietuva, Somija.",
    faqTitle: "Jautājumi un atbildes",
    faq1q: "Kas ir Varu?",
    faq1a: "Varu ir bezmaksas karte un rokasgrāmata ārkārtas situācijām ar atvērtu pirmkodu, kas darbojas bez interneta. Tas glabā kartes, patvertnes, norādes, bibliotēku un norādījumus ārkārtas situācijām jūsu datorā vai tālrunī.",
    faq2q: "Vai Varu darbojas bez interneta?",
    faq2a: "Jā. Internets vajadzīgs tikai vienreiz, lai lejupielādētu. Pēc tam kartes, patvertnes, norādes un rokasgrāmata ārkārtas situācijām darbojas bez interneta.",
    faq3q: "Vai Varu ir bezmaksas?",
    faq3a: "Jā. Varu ir bezmaksas un ar atvērtu pirmkodu. Tajā nav reklāmu un kontu, un tas jūs neizseko.",
    faq4q: "Kurām valstīm Varu ir pieejams?",
    faq4a: "Igaunijai, Latvijai, Lietuvai un Somijai. Katra valsts ietver savu karti, vietas un norādes, un var izvēlēties vairākas.",
    faq5q: "Kādās ierīcēs Varu darbojas?",
    faq5a: "Lietotnes ir pieejamas Mac, Windows, Linux un Android, arī Raspberry Pi 4 un 5. iPhone, iPad vai jebkurā pārlūkā Varu var instalēt pārlūkā un pievienot sākuma ekrānam.",
    faq6q: "No kurienes ir kartes un patvertņu dati?",
    faq6a: "Kartes dati ir no OpenStreetMap veidotājiem, pamatkarte no Protomaps. Publiskās patvertnes ir no Igaunijas, Latvijas un Lietuvas oficiālajiem sarakstiem. Somijai valsts mēroga saraksta nav, tāpēc Varu ir Helsinku un Kauniainen publiskās patvertnes.",
  },
  lt: {
    eyebrow: "Nemokama, atviro kodo",
    title: "Pasiruošusi, kai tinklo nėra.",
    lead: "Žemėlapiai, priedangos, nuorodos ir veiksmai ekstremaliosios situacijos metu, išsaugoti jūsų kompiuteryje ar telefone. Internetas reikalingas tik vieną kartą, atsisiuntimui.",
    dlGeneric: "Atsisiųsti Varu", dlFor: "Atsisiųsti: {os}", dlIos: "Įdiegti šioje naršyklėje",
    fileLine: "{file} · {size} · iš naujausios GitHub versijos", fileLineV: "{file} · {size} · iš GitHub versijos {v}",
    chooseBelow: "Mac, Windows, Linux ir Android",
    iosLine: "iPhone ir iPad: nieko nereikia atsisiųsti",
    other: "Kitos platformos", browser: "Naudoti naršyklėje", online: "Atidaryti Varu internete",
    chip: "Interneto nėra. Vis tiek veikia.", nearest: "Artimiausia priedanga", publicShelter: "Vieša priedanga",
    meta: "399 m · 5 min. pėsčiomis", chipMeta: "399 m · 5 min. pėsčiomis", directions: "Nuorodos", allShelters: "Visos 6 593 priedangos",
    mapAlt: "Varu žemėlapio pavyzdys: artimiausia vieša priedanga, 399 m atstumu, 5 minutės pėsčiomis.",
    insideTitle: "Viskas, kol dar nereikia.",
    tMapTitle: "Gatvių žemėlapis ir nuorodos", tMapBody: "Visa šalis iki gatvių lygio, su priedangomis, ligoninėmis, vaistinėmis, vandeniu ir degalais. Pėsčiomis arba automobiliu.",
    tLibTitle: "Biblioteka", tLibBody: "Vikipedija jūsų šalies kalba ir medicinos enciklopedija, ieškoma be ryšio. Programose ir USB atmintinėse.",
    tGuideTitle: "Veiksmų ekstremaliosios situacijos metu vadovas", tGuideBody: "Ką daryti nutrūkus elektrai, nuskambėjus sirenai, kilus potvyniui ar gaisrui ir kitais atvejais, kokias radijo stotis rinktis, kokias atsargas turėti ir jūsų šeimos planas.",
    altBooks: "Trys žinynai krūvoje ant odinės kėdės: išgyvenimo vadovas, Vikipedija ir WikiMed.",
    altFridge: "Atspausdintas šeimos ekstremaliųjų situacijų planas, magnetu pritvirtintas prie šaldytuvo durų.",
    altUsb: "USB atmintinė su užrašu Varu ant medinio paviršiaus.",
    availableFor: "Prieinama šalims",
    countryNote: "Kiekviena šalis apima savo žemėlapį, vietas ir nuorodas. Pasirinkite savo nustatydami Varu arba pažymėkite kelias, kad pasiimtumėte ir kaimynes. Dydžiai nurodyti diegimui naršyklėje.",
    getTitle: "Gaukite Varu.", getSub: "Tiesiai iš naujausios versijos GitHub.", allReleases: "Visos versijos",
    fDmg: "Disko vaizdas", fInstaller: "Diegimo programa", fPortable: "Nešiojama, be diegimo", fPi: "Raspberry Pi 4 ir 5", fAndroid: "Android telefonams ir planšetėms",
    get: "Atsisiųsti",
    macNote: "Pirmą kartą: jei macOS sako, kad negali patikrinti Varu, atidarykite System Settings → Privacy & Security ir spustelėkite Open Anyway.",
    winNote: "Jei Windows saugo jūsų kompiuterį, spustelėkite More info → Run anyway.",
    androidNote: "Programa atsisiunčia jūsų šalies žemėlapius jums ją atidarius.",
    iosTitle: "iPhone, iPad, bet kuri naršyklė",
    iosBody: "Įdiekite Varu naršyklėje ir pridėkite prie pagrindinio ekrano. Žemėlapiai, nuorodos ir vadovas veikia be interneto; biblioteka naršyklei kol kas per didelė.",
    installBrowser: "Įdiegti šioje naršyklėje",
    usbEyebrow: "Tam, kas neturi kompiuterio", usbTitle: "Įdėkite į USB atmintinę.\nPadovanokite.",
    usbBody: "Kompiuterio programa gali įrašyti Varu į USB atmintinę, įskaitant biblioteką. Atiduokite tėvams, kaimynui ar kaimo bendruomenės namams.",
    metaTitle: "Varu: žemėlapiai, priedangos ir biblioteka, veikiantys be interneto",
    metaDesc: "Žemėlapiai, priedangos, nuorodos ir veiksmai ekstremaliosios situacijos metu, išsaugoti jūsų kompiuteryje ar telefone. Nemokama, atviro kodo. Internetas reikalingas tik vieną kartą, atsisiuntimui.",
    ogDesc: "Žemėlapiai, priedangos ir biblioteka, kurie veikia ir tada, kai interneto nėra.",
    ogAlt: "Varu: žemėlapiai, priedangos ir biblioteka, kurie veikia ir tada, kai interneto nėra. Estija, Latvija, Lietuva, Suomija.",
    faqTitle: "Klausimai ir atsakymai",
    faq1q: "Kas yra Varu?",
    faq1a: "Varu yra nemokamas atviro kodo žemėlapis ir veiksmų ekstremaliosios situacijos metu vadovas, veikiantis be interneto. Žemėlapiai, priedangos, nuorodos, biblioteka ir ekstremaliųjų situacijų patarimai saugomi jūsų kompiuteryje ar telefone.",
    faq2q: "Ar Varu veikia be interneto?",
    faq2a: "Taip. Internetas reikalingas tik vieną kartą, atsisiuntimui. Po to žemėlapiai, priedangos, nuorodos ir vadovas veikia be interneto.",
    faq3q: "Ar Varu nemokama?",
    faq3a: "Taip. Varu yra nemokama ir atviro kodo. Joje nėra reklamos ir paskyrų, ji jūsų nestebi.",
    faq4q: "Kokioms šalims skirta Varu?",
    faq4a: "Estijai, Latvijai, Lietuvai ir Suomijai. Kiekviena šalis apima savo žemėlapį, vietas ir nuorodas, galima pasirinkti kelias.",
    faq5q: "Kuriuose įrenginiuose veikia Varu?",
    faq5a: "Programos skirtos Mac, Windows, Linux ir Android, taip pat Raspberry Pi 4 ir 5. iPhone, iPad ar bet kurioje naršyklėje Varu galima įdiegti naršyklėje ir pridėti prie pagrindinio ekrano.",
    faq6q: "Iš kur gaunami žemėlapio ir priedangų duomenys?",
    faq6a: "Žemėlapio duomenys yra iš OpenStreetMap bendraautorių, pagrindinis žemėlapis iš Protomaps. Viešos priedangos imamos iš oficialių Estijos, Latvijos ir Lietuvos sąrašų. Suomijoje šalies mastu sąrašo nėra, todėl Varu turi Helsinkio ir Kauniainen viešas priedangas.",
  },
  fi: {
    eyebrow: "Ilmainen ja avoin lähdekoodi",
    title: "Valmiina, kun verkkoa ei ole.",
    lead: "Kartat, suojat, reittiohjeet ja hätätilanteiden ohjeet tallennettuna tietokoneellesi tai puhelimeesi. Internetiä tarvitaan vain kerran, lataamiseen.",
    dlGeneric: "Lataa Varu", dlFor: "Lataa: {os}", dlIos: "Asenna tähän selaimeen",
    fileLine: "{file} · {size} · GitHubin uusimmasta julkaisusta", fileLineV: "{file} · {size} · GitHubin julkaisusta {v}",
    chooseBelow: "Macille, Windowsille, Linuxille ja Androidille",
    iosLine: "iPhonelle ja iPadille: ei ladattavaa",
    other: "Muut alustat", browser: "Käytä selaimessa", online: "Avaa Varu verkossa",
    chip: "Ei internetiä. Toimii silti.", nearest: "Lähin suoja", publicShelter: "Yleinen suoja",
    meta: "376 m · 5 min kävellen", chipMeta: "376 m · 5 min kävellen", directions: "Reittiohje", allShelters: "Kaikki 57 suojaa",
    mapAlt: "Esimerkki Varun kartasta: lähin yleinen suoja, 376 m päässä, 5 minuuttia kävellen.",
    insideTitle: "Kaikki valmiina ennen kuin sitä tarvitaan.",
    tMapTitle: "Katukartta ja reittiohjeet", tMapBody: "Koko maa katutasolle asti, suojineen, sairaaloineen, apteekkeineen, vesipisteineen ja polttoaineineen. Kävellen tai autolla.",
    tLibTitle: "Kirjasto", tLibBody: "Wikipedia maasi kielellä ja lääketieteen tietosanakirja, haettavissa ilman yhteyttä. Sovelluksissa ja USB-tikuilla.",
    tGuideTitle: "Hätätilanteiden ohje", tGuideBody: "Mitä tehdä sähkökatkossa, hälytyssireenin soidessa, tulvassa tai tulipalossa ja muissa tilanteissa, mitä radioasemia kuunnella, mitä varastoja pitää ja oma perhesuunnitelmasi.",
    altBooks: "Kolme hakuteosta pinossa nahkatuolilla: selviytymisopas, Wikipedia ja WikiMed.",
    altFridge: "Tulostettu perheen hätäsuunnitelma kiinnitettynä magneetilla jääkaapin oveen.",
    altUsb: "USB-tikku, jossa lukee Varu, puupinnalla.",
    availableFor: "Saatavilla maille",
    countryNote: "Jokainen maa sisältää oman karttansa, paikkansa ja reittiohjeensa. Valitse omasi, kun otat Varun käyttöön, tai valitse useampi, niin saat naapurit mukaan. Koot koskevat asennusta selaimeen.",
    getTitle: "Hanki Varu.", getSub: "Suoraan GitHubin uusimmasta julkaisusta.", allReleases: "Kaikki julkaisut",
    fDmg: "Levykuva", fInstaller: "Asennusohjelma", fPortable: "Kannettava, ei asennusta", fPi: "Raspberry Pi 4 ja 5", fAndroid: "Android-puhelimet ja -tabletit",
    get: "Lataa",
    macNote: "Ensimmäisellä kerralla: jos macOS sanoo, ettei se voi tarkistaa Varua, avaa System Settings → Privacy & Security ja napsauta Open Anyway.",
    winNote: "Jos Windows suojaa tietokonettasi, napsauta More info → Run anyway.",
    androidNote: "Sovellus lataa maasi kartat, kun avaat sen.",
    iosTitle: "iPhone, iPad, mikä tahansa selain",
    iosBody: "Asenna Varu selaimeen ja lisää se Koti-valikkoon. Kartat, reittiohjeet ja ohje toimivat ilman internetiä; kirjasto on selaimelle toistaiseksi liian suuri.",
    installBrowser: "Asenna tähän selaimeen",
    usbEyebrow: "Jollekulle, jolla ei ole tietokonetta", usbTitle: "Laita se USB-tikulle.\nAnna eteenpäin.",
    usbBody: "Työpöytäsovellus voi kirjoittaa Varun USB-tikulle kirjasto mukaan lukien. Anna se vanhemmalle, naapurille tai kylätalolle.",
    metaTitle: "Varu: kartat, suojat ja kirjasto, jotka toimivat ilman internetiä",
    metaDesc: "Kartat, suojat, reittiohjeet ja hätätilanteiden ohjeet tallennettuna tietokoneellesi tai puhelimeesi. Ilmainen ja avoimen lähdekoodin. Internetiä tarvitaan vain kerran, lataamiseen.",
    ogDesc: "Kartat, suojat ja kirjasto, jotka toimivat myös silloin, kun internet ei toimi.",
    ogAlt: "Varu: kartat, suojat ja kirjasto, jotka toimivat myös silloin, kun internet ei toimi. Viro, Latvia, Liettua, Suomi.",
    faqTitle: "Kysymyksiä ja vastauksia",
    faq1q: "Mikä Varu on?",
    faq1a: "Varu on ilmainen ja avoimen lähdekoodin kartta ja hätätilanteiden ohje, joka toimii ilman internetiä. Se pitää kartat, suojat, reittiohjeet, kirjaston ja hätäohjeet tietokoneellasi tai puhelimessasi.",
    faq2q: "Toimiiko Varu ilman internetiä?",
    faq2a: "Kyllä. Internetiä tarvitaan vain kerran, lataamiseen. Sen jälkeen kartat, suojat, reittiohjeet ja hätätilanteiden ohje toimivat ilman verkkoyhteyttä.",
    faq3q: "Onko Varu ilmainen?",
    faq3a: "Kyllä. Varu on ilmainen ja avoimen lähdekoodin. Siinä ei ole mainoksia tai tilejä, eikä se seuraa sinua.",
    faq4q: "Mitä maita Varu kattaa?",
    faq4a: "Viroa, Latviaa, Liettuaa ja Suomea. Jokainen maa sisältää oman karttansa, paikkansa ja reittiohjeensa, ja voit valita useamman.",
    faq5q: "Millä laitteilla Varu toimii?",
    faq5a: "Sovellukset ovat Macille, Windowsille, Linuxille ja Androidille, myös Raspberry Pi 4:lle ja 5:lle. iPhonessa, iPadissa tai missä tahansa selaimessa Varun voi asentaa selaimeen ja lisätä Koti-valikkoon.",
    faq6q: "Mistä kartan ja suojien tiedot tulevat?",
    faq6a: "Karttatiedot ovat OpenStreetMapin tekijöiltä, pohjakartta Protomapsilta. Yleiset suojat ovat Viron, Latvian ja Liettuan viranomaisten listoilta. Suomessa ei ole valtakunnallista listaa, joten Varussa ovat Helsingin ja Kauniaisten yleiset suojat.",
  },
};
const OS_NAMES = { mac: "Mac", windows: "Windows", linux: "Linux", android: "Android" };
// The file for each system: the release assets that exist (web/build.sh).
const PRIMARY = { mac: "Varu-macOS.dmg", windows: "Varu-Setup-Windows.exe", linux: "Varu-Linux-x86_64.AppImage", android: "Varu.apk" };

(() => {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const ua = navigator.userAgent;
  // Which system this is. An iPad can say it is a Mac; a Chromebook cannot run the Linux file.
  const os = /Android/.test(ua) ? "android"
    : /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ios"
    : /Windows/.test(ua) ? "windows"
    : /CrOS/.test(ua) ? "other"
    : /Mac/.test(ua) ? "mac"
    : /Linux|X11/.test(ua) ? "linux" : "other";

  const lang = () => VaruSite.lang;
  const t = (key, vars = {}) => STRINGS[lang()][key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const size = (bytes) => bytes < 1e9
    ? `${new Intl.NumberFormat(lang(), { maximumFractionDigits: bytes < 1e7 ? 1 : 0 }).format(Math.max(1, bytes / 1e6))} MB`
    : `${new Intl.NumberFormat(lang(), { maximumFractionDigits: 1 }).format(bytes / 1e9)} GB`;

  function draw() {
    for (const node of document.querySelectorAll("[data-t]")) node.textContent = t(node.dataset.t);
    for (const node of document.querySelectorAll("[data-tl]")) node.setAttribute("aria-label", t(node.dataset.tl));
    for (const node of document.querySelectorAll("[data-ta]")) node.alt = t(node.dataset.ta);
    document.title = t("metaTitle");
    const release = root.dataset.release;
    $("eyebrow").textContent = release ? `${t("eyebrow")} · ${release}` : t("eyebrow");
    if (release && root.dataset.built) {
      $("dl-version").textContent = `${release} · ${new Date(root.dataset.built).toLocaleDateString(lang() === "en" ? "en-GB" : lang(), { dateStyle: "long", timeZone: "UTC" })}`;
    }
    for (const node of document.querySelectorAll("[data-bytes]")) {
      const bytes = Number(node.dataset.bytes);
      if (bytes > 0 && !node.matches("a")) node.textContent = size(bytes);
    }
    for (const node of document.querySelectorAll("[data-code]")) {
      node.textContent = new Intl.DisplayNames([lang()], { type: "region" }).of(node.dataset.code) ?? node.textContent;
    }
    primary();
  }

  // The big button: this system's file, with its name and size under it.
  function primary() {
    const button = $("primary");
    const label = $("primary-label");
    const note = $("primary-note");
    const link = PRIMARY[os] && document.querySelector(`a[data-file="${PRIMARY[os]}"]`);
    if (link) {
      button.href = link.href;
      label.textContent = t("dlFor", { os: OS_NAMES[os] });
      const bytes = Number(link.dataset.bytes);
      const release = root.dataset.release;
      const vars = { file: PRIMARY[os], size: size(bytes), v: release };
      note.textContent = bytes > 0 ? t(release ? "fileLineV" : "fileLine", vars) : PRIMARY[os];
    } else if (os === "ios") {
      button.href = `${root.dataset.root}install/`;
      label.textContent = t("dlIos");
      note.textContent = t("iosLine");
    } else {
      button.href = "#download";
      label.textContent = t("dlGeneric");
      note.textContent = t("chooseBelow");
    }
  }

  // The map pictures follow the system's colours by themselves; a Light or
  // Dark chosen on this device (data-theme) decides which one is used instead.
  function mapTheme() {
    const chosen = root.dataset.theme;
    for (const source of document.querySelectorAll("picture.map-pic source")) {
      const dark = source.dataset.scheme === "dark";
      const size = source.dataset.media;
      let media = size ?? "";
      if (chosen ? (chosen === "dark") !== dark : dark) media = chosen ? "not all" : `${size ? `${size} and ` : ""}(prefers-color-scheme: dark)`;
      if (media) source.media = media; else source.removeAttribute("media");
    }
  }

  VaruSite.onLang(draw);
  draw();
  mapTheme();
  new MutationObserver(mapTheme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
})();
