<p align="center">
  <img src="docs/images/icon.png" width="96" height="96" alt="">
</p>

<h1 align="center">Varu</h1>

<p align="center">
  <b>Maps, shelters and a library that keep working when the internet doesn't.</b><br>
  On your computer, your phone, and a USB stick in the drawer.
</p>

<p align="center">
  🇪🇪 <a href="README.et.md">Eesti keeles</a> &nbsp;·&nbsp; 🇬🇧 <b>English</b>
</p>

<p align="center">
  <a href="https://github.com/renereose/varu/releases/latest"><b>⬇&nbsp; Download Varu</b></a>
  &nbsp;·&nbsp; <a href="#-make-a-usb-stick-for-your-family">Make a USB stick</a>
  &nbsp;·&nbsp; <a href="#-install-on-an-android-phone">Android phone</a>
  &nbsp;·&nbsp; <a href="#-install-from-the-browser">iPhone / browser</a>
  &nbsp;·&nbsp; <a href="https://varuapp.eu/live/">Try it online</a>
  &nbsp;·&nbsp; <a href="#-questions-and-problems">Help</a>
</p>

<p align="center">
  <img src="docs/images/en/map.jpg" alt="Varu's map of central Tallinn: public shelters, hospitals and drinking water, with the list of map layers on the left">
</p>

> [!IMPORTANT]
> **Varu is new and still being tested.** Expect rough edges, and don't rely on
> it as your only source in an emergency. Found something wrong or missing?
> [Tell us on GitHub](https://github.com/renereose/varu/issues).

When the power or the mobile network goes down, the apps you rely on stop
working: online maps, search, the news. **Varu** keeps the essentials on your
own devices, so they work with no internet at all:

- 🗺️ **A map of your country, or of several**: Estonia, Latvia, Lithuania, Finland. Street level around your home, the whole of each country for travel.
- 🛡️ **Public shelters**: the official lists of Estonia, Latvia and Lithuania, and Helsinki's public shelters, plus hospitals, pharmacies, drinking water, fuel, food stores, police and more.
- 🔎 **Search**: towns, villages, streets and house addresses across every country you chose.
- 🧭 **Directions**: walking or driving, across borders too, and "take me to the nearest shelter, by road".
- 📍 **Live directions** on a phone: the next turn, the street name, how far is left.
- 📚 **A library**: your country's Wikipedia (each chosen country's), a medical encyclopedia, a post-disaster handbook collection and Varu's own handbooks (first aid, survival, winter survival, household preparedness and safe water, in English, Estonian, Latvian, Lithuanian and Finnish), searchable.

Varu is free and open source. It doesn't track you, has no ads or accounts,
and needs the internet only once, to download everything.

Varu is an independent project, not made by or connected to any government
or rescue service. Varu itself sends nothing anywhere. The downloads come
from GitHub (the apps and their data); the web app and Varu online get the
map and road data from Cloudflare. Like any website, these see your IP
address. The website, varuapp.eu, counts visits with Cloudflare Web
Analytics, without cookies or personal data.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/images/en/home.jpg" width="240" alt="Varu's start page"><br><sub>The start page</sub></td>
    <td align="center" width="33%"><img src="docs/images/en/nearest.jpg" width="240" alt="Route to the nearest shelter"><br><sub>Nearest shelter, by road</sub></td>
    <td align="center" width="33%"><img src="docs/images/en/navigate.jpg" width="240" alt="Live directions"><br><sub>Live directions</sub></td>
  </tr>
</table>

---

## Contents

1. [What you need](#-what-you-need)
2. [Install on a computer](#-install-on-a-computer) (Mac, Windows, Linux)
3. [Make a USB stick for your family](#-make-a-usb-stick-for-your-family)
4. [Install on an Android phone](#-install-on-an-android-phone)
5. [Install from the browser](#-install-from-the-browser) (iPhone, iPad, any browser)
6. [Using Varu](#-using-varu): the map, shelters, directions, the library
7. [Opening the stick on another computer](#-opening-the-stick-on-another-computer)
8. [Keeping Varu up to date](#-keeping-varu-up-to-date)
9. [Raspberry Pi](#-raspberry-pi)
10. [In an emergency](#-in-an-emergency)
11. [Questions and problems](#-questions-and-problems)
12. [Where the information comes from](#-where-the-information-comes-from)

---

## ✅ What you need

- **A computer** (Mac, Windows or Linux) or **an Android phone** (Android 7 or newer).
  On an iPhone or iPad, [install from the browser](#-install-from-the-browser).
- **An internet connection, once**, to download Varu. After that, none.
- **For a USB stick:** **16 GB** is a good size. Everything for one country fits on 8 GB (for Finland, with street detail around your home rather than the whole country), but updating a library book briefly needs room for the old and the new copy. Several countries need more: see below the table.
- **Time:** downloading takes from a few minutes (map only) to an hour or more (all library books on a slow connection).

| What you choose | Download, roughly |
|---|---|
| Map of your country and all places | Estonia 0.4 GB, Latvia 0.6 GB, Lithuania 0.7 GB, Finland 2.0 GB |
| Varu for Windows, Mac and Linux (put on every stick) | 0.5 GB |
| Your country's Wikipedia | Estonian (Vikipeedia) 3.1 GB, Latvian 1.9 GB, Lithuanian 2.6 GB, Finnish (without pictures) 2.8 GB |
| WikiMed medical encyclopedia (English) | 2.0 GB |
| Post Disaster Resource Library (English) | 0.6 GB |
| Varu handbooks (English, Estonian, Latvian, Lithuanian, Finnish): First Aid, Survival, Winter Survival, Are You Ready?, Safe Water. Picked by default | 5.2 MB |

With several countries, the drive has one map of them all: street level
around your home, the rest of each country down to town level. With a home
in Tartu and street detail around it, that map is about 80 MB for
Estonia alone, 160 MB for Estonia and Latvia and 0.8 GB for all four, since
Finland's town-level map alone is about 0.55 GB. Road networks and address
search always cover each whole country.

> 💡 An iPhone can also use the full Varu, library included, over Wi-Fi
> when a computer or Android phone [shares it](#sharing-with-other-phones),
> or from a [Raspberry Pi on your Wi-Fi](#-raspberry-pi).

---

## 💻 Install on a computer

Download the file for your computer from the
**[latest release](https://github.com/renereose/varu/releases/latest)**:

| Your computer | File to download |
|---|---|
| 🍎 **Mac** | [`Varu-macOS.dmg`](https://github.com/renereose/varu/releases/latest/download/Varu-macOS.dmg) |
| 🪟 **Windows** | [`Varu-Setup-Windows.exe`](https://github.com/renereose/varu/releases/latest/download/Varu-Setup-Windows.exe) |
| 🐧 **Linux** | [`Varu-Linux-x86_64.AppImage`](https://github.com/renereose/varu/releases/latest/download/Varu-Linux-x86_64.AppImage), or the `.deb` file from the [release page](https://github.com/renereose/varu/releases/latest) |

<details>
<summary><b>🍎 Mac, step by step</b></summary>

1. Open the downloaded **Varu-macOS.dmg**. A window opens with Varu and an Applications folder.
2. **Drag Varu onto the Applications folder.**
3. Open **Applications** and double-click **Varu**.
4. The first time, your Mac may say *"Apple could not verify Varu…"*. That's
   because Varu is a free project and isn't registered with Apple. To open it anyway:
   - Click **Done**.
   - Open **System Settings → Privacy & Security** and scroll down.
   - Next to *"Varu was blocked…"* click **Open Anyway**, then enter your password.
   - From then on Varu opens normally.
5. Varu starts the setup wizard: continue with
   [Make a USB stick](#-make-a-usb-stick-for-your-family). It's the same
   wizard whether you choose a stick or this computer.

</details>

<details>
<summary><b>🪟 Windows, step by step</b></summary>

1. Open the downloaded **Varu-Setup-Windows.exe**.
2. If Windows says *"Windows protected your PC"*, click **More info**, then
   **Run anyway**. (Varu is a free project without a paid Microsoft certificate.)
3. Varu installs itself and opens the setup wizard: continue with
   [Make a USB stick](#-make-a-usb-stick-for-your-family).

Prefer not to install anything? `Varu-Windows.exe` from the release page runs as is.

</details>

<details>
<summary><b>🐧 Linux, step by step</b></summary>

- **AppImage** (any distribution): right-click the file → **Properties** →
  **Permissions** → tick **Allow executing file as program**, then double-click it.
  In a terminal: `chmod +x Varu-Linux-x86_64.AppImage && ./Varu-Linux-x86_64.AppImage`
- **Debian, Ubuntu, Mint**: download `varu_<version>_amd64.deb` and open it,
  or run `sudo apt install ./varu_*_amd64.deb`. Varu appears in your applications menu.
- For a **Raspberry Pi 4 or 5** with a desktop, use the `arm64` files instead.

</details>

---

## 🔑 Make a USB stick for your family

A Varu stick works on **any** Windows, Mac or Linux computer, without
installing anything. Keep one in the drawer, one in the car, or give one to
your parents.

1. **Plug in the stick.** Everything on it will stay, unless the wizard has
   to reformat it (it always asks first).
2. **Open Varu.** The first time, the wizard starts by itself. Later you'll
   find it under **Go → Install or update…**.
3. Follow the four steps:

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/en/wizard-1.jpg" alt="Step 1: where Varu goes"><br><b>1. Where Varu goes.</b> Choose your stick. If it isn't in a format every computer can read, Varu offers to erase and format it. It always asks first, because erasing deletes everything on it.</td>
    <td width="50%" valign="top"><img src="docs/images/en/wizard-2.jpg" alt="Step 2: your home"><br><b>2. Your home.</b> Tick your country, or several. Then type your town or village and press <b>Find</b>, and choose how far around it you want street-level detail: 10, 25, 50 or 100 km, or the whole country. The country your home is in is the home country: its guide comes first.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/en/wizard-3.jpg" alt="Step 3: places and books"><br><b>3. Places and books.</b> All places are ticked: they're small. Tick the library books you want; each one is large.</td>
    <td valign="top"><img src="docs/images/en/wizard-4.jpg" alt="Step 4: review"><br><b>4. Review.</b> Check the download size and the free space, then press <b>Install</b>.</td>
  </tr>
</table>

4. **Wait for "Varu is ready".** If the connection breaks, open Varu again:
   it continues where it stopped.
5. **Eject the stick** before unplugging it: on a Mac, the ⏏ button in
   Finder; on Windows, *Safely Remove Hardware*.

When you open the stick, you'll see only four files: one Varu for each
system, and a README. The maps and books are there too, just hidden so
nobody deletes them by accident.

---

## 📱 Install on an Android phone

1. On the phone, open this page and download
   **[Varu.apk](https://github.com/renereose/varu/releases/latest/download/Varu.apk)**.
2. Open the downloaded file. Android will ask for permission to install apps
   from your browser: tap **Settings**, turn on **Allow from this source**,
   go back and tap **Install**.
3. If *Play Protect* warns about an unknown app, tap **More details →
   Install anyway**. Varu isn't in the Play Store yet.
4. Open **Varu**. The same setup wizard starts. Choose **This phone** (or
   the memory card, if your phone has one), your country or several, your home and what you want, then **Install**.
5. Stay on Wi-Fi while it downloads. Varu asks to show notifications: allow
   it to see the progress there. You can lock the phone or use other apps
   meanwhile; the download carries on. Afterwards Varu works in flight mode too.

To change or update what's on the phone later, tap **Settings → Update maps and data**.

---

## 🌐 Install from the browser

For iPhones and iPads, which have no App Store app, and for anyone who'd
rather not install anything. Varu runs in the browser and keeps its data there.

To look around first, open **[Varu online](https://varuapp.eu/live/)**:
the same Varu, straight from the web page, with nothing saved. It opens
Estonia; each country has its own address:
[Estonia](https://varuapp.eu/live/ee/),
[Latvia](https://varuapp.eu/live/lv/),
[Lithuania](https://varuapp.eu/live/lt/),
[Finland](https://varuapp.eu/live/fi/). Varu online shows one
country at a time. It needs the internet the whole time; install it to keep
it working without.

1. Open **[varuapp.eu/install](https://varuapp.eu/install/)**
   (or choose **Use it in the browser** on the [website](https://varuapp.eu/)).
   - **iPhone or iPad:** in Safari, first tap **Share → Add to Home Screen**,
     then open Varu from the Home Screen and continue there. Safari keeps a
     Home Screen app's storage separate from the browser's.
   - **Chrome or Edge** (computer or Android): continue on the page.
     **Install as an app** adds an icon.
2. Tick your country, or several (the first ticked is home: Varu opens on
   its map and guide), then what to include. **The app and the emergency
   guide** (about 26 MB) is always there; the street map, address search and
   directions add up to about 0.4 GB in all for Estonia, 0.6 GB for Latvia,
   0.7 GB for Lithuania and 2.0 GB for Finland. Each country is saved whole.
3. Tap **Install** and stay on Wi-Fi. The page shows the speed and the time left.
4. Tap **Open Varu**. From then on it works with no internet.

When you open Varu while online, it checks for updates: small ones download
by themselves, bigger ones ask first. To add a country later, open the
install page again and tick it as well: only the new country downloads.

The web app has the map, search, directions and the emergency guide, but not
the library, and it can't share Varu with other phones. It's new and not yet
tested on a real iPhone. Several countries add up in the phone's storage
(Estonia and Latvia about 0.95 GB, all four about 3.7 GB), and Finland's road
network is large (a 0.27 GB file, more once loaded), so Finland together with
other countries may be too much for an older phone's browser.

---

## 🧭 Using Varu

### The start page

Varu opens to its start page. On a computer the bar at the top leads to the
**Map**, the **Library** and the **Emergency guide**; on a phone they are tabs
at the bottom. The **In an emergency** panel has **Call 112**, **Nearest
shelter** (the map, with the route to the closest public shelter; in Finland
the panel has no Nearest shelter button, since the map only has Helsinki's and
Kauniainen's shelters, but **Nearest to you** on the map still works with any
layer) and **What
to do now** (the emergency guide). Below: what is on this device, and the date
of the map data, so you know how fresh it is. The search box looks through
every book in the library.

Next to the language switch, the theme switch picks light, dark or the
device's own setting. Varu remembers both on that device.

The map, emergency guide and library pages are in English and the language
of each country on the device: Estonian, Latvian, Lithuanian or Finnish. The
setup wizard and the Android and desktop app screens are in Estonian and
English only. The Latvian, Lithuanian and Finnish text has not yet been
checked by native speakers.

### The emergency guide

The **Emergency guide** has four sections. On a computer the situations are
listed down the side and the one you pick opens beside them; on a phone they
are cards, with 112 in a red banner on top.

- **When it happens**: short steps for a power cut, no tap water, no heating,
  phone and internet down, a siren or public warning, taking shelter,
  evacuation, fire, carbon monoxide, storm, flood, getting lost in the woods
  and calling 112 (Estonia and Finland have all of these; Latvia's guide has
  no carbon monoxide card, and Lithuania's has no heating, fire, carbon
  monoxide or lost-in-the-woods cards). Each card links to the nearest place
  on the map and to articles in the library, and names the official source it
  is based on. Each country's guide is its own, written from that country's
  official guidance: in Estonia kriis.ee, the Rescue Board, the Ministry of
  the Interior, the Health Board and the Emergency Response Centre; in Latvia
  the Ministry of Defence and the State Fire and Rescue Service (VUGD); in
  Lithuania the Fire and Rescue Department (PAGD) and the Ministry of National
  Defence (KAM); in Finland Suomi.fi, the Emergency Response Centre Agency and
  the rescue services. The cards are Varu's own summary of the official
  guidance named on each card; where they differ, the official source is right.
- **Radio**: where to tune a battery or car radio when power or phones are
  down, with each transmitter's frequency. In Estonia Vikerraadio (in
  Estonian) and Raadio 4 (in Russian), from ERR's own list; in Latvia
  Latvijas Radio 1, from LVRTC's list; in Lithuania LRT Radijas, from LRT's
  list; in Finland Yle Radio Suomi, from Traficom's licence register. Pick
  your nearest transmitter and it is printed with your plan.
- **Home supplies**: a checklist for managing a week on your own. Ticks are
  kept on that device.
- **My plan**: contacts, meeting places, where documents and medicines are.
  Kept only on that device: press **Print** and keep a paper copy as well.
  The page shows the sheet as it prints, with the transmitters you picked
  under Radio.

With several countries on the device, each has its own guide: the
**Country** switch on the guide page picks whose guide you see.

### The map

<p align="center"><img src="docs/images/en/map.jpg" width="720" alt="The map with its layer list"></p>

- **Layers** (the button at the top right) opens the list of what the map can
  show: shelters, hospitals, water and more. Switch one on to show it. Zoomed
  in, each place is a coloured disc with a symbol; tap one for its name,
  address and directions. Public shelters are on
  the maps of Estonia (the Rescue Board's list), Latvia (the State Fire and
  Rescue Service's list, as on 112.lv) and Lithuania (the Fire and Rescue
  Department's shelters and collective protection buildings). Finland
  publishes no national list, so its map has only the public shelters of
  Helsinki and Kauniainen, plus a layer that's off by default: shelters
  mapped by volunteers in OpenStreetMap, which may be old or closed.
  A shelter on the map may be locked or not ready. The authorities announce
  which ones are open.
- **Nearest to you** (under the search box) lists the closest shelter,
  hospital, water and pharmacy with how far and how long on foot, even with
  every layer hidden. A layer you switch on gets a row there too. Tap a row
  for the way there; the time is by road, not in a straight line.
- The **◎ button** (on the right) shows where you are. Phones use GPS, which
  works without internet. Most computers have no GPS.
- Finland's map has slightly less street detail than the others (it stops one
  zoom level earlier), to keep its file under 2 GB.

### Search

<img src="docs/images/en/search.jpg" width="240" align="right" alt="Searching the map for Tartu">

Type in the box above the layers: a town or village (**Otepää**), a street,
a house address (**Rüütli 12 Pärnu**), or a place from the map layers, such as
a hospital or shelter (**Tartu Ülikooli Kliinikum**).

- Letters like õ, ä, ö and ü can be typed without their marks: **otepaa** finds Otepää.
- Tap a result and the map goes there. Its pin offers **Route here** and **Start here**.
- Every country on the device can be searched in full, even outside your
  home area. Estonia's addresses come from the Land Board's address
  register; Latvia's, Lithuania's and Finland's from the addresses and place
  names in OpenStreetMap, which may miss some.

<br clear="right">

### Directions

- **On a phone:** press and hold a spot on the map. **On a computer:** right-click it.
  Then choose **Route here**, or **Start here** to begin somewhere else.
- Choose **Walk** or **Drive**. The panel shows the distance and time.
- Routes cross borders where the countries' roads meet: Estonia–Latvia,
  Latvia–Lithuania and the Tallinn–Helsinki ferry. Every country the route
  passes through must be on the device (Estonia to Lithuania needs Latvia
  too); otherwise Varu says no road links the two places.
- **Start** begins **live directions**: the next turn and its street are
  shown at the top, the map turns with you, and if you take a wrong turn
  Varu finds a new route. **End** stops it.

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/images/en/nearest.jpg" width="260" alt="Nearest shelter"><br><sub><b>Find nearest</b> shelter: 392 m, 5 minutes on foot</sub></td>
    <td align="center" width="50%"><img src="docs/images/en/navigate.jpg" width="260" alt="Live directions"><br><sub><b>Start</b>: "85 m, turn right, Vana turg"</sub></td>
  </tr>
</table>

> ⚠️ Directions are an estimate from OpenStreetMap. Varu doesn't know about
> closed roads or traffic. Always follow road signs and the authorities.

### The library

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/images/en/library.jpg" width="260" alt="Searching Vikipeedia"><br><sub>Opening Vikipeedia: search it straight away</sub></td>
    <td align="center" width="50%"><img src="docs/images/en/article.jpg" width="260" alt="An article with Varu's bar"><br><sub>Reading Vikipeedia: <b>← Back</b>, <b>🔍 Search</b>, <b>Library</b></sub></td>
  </tr>
</table>

- The **Library** page searches every book at once; **All books** (on a phone,
  the buttons under the box) narrows it to one. Matching **titles** come first,
  then **articles that mention your words**, with the words in bold.
- **Books on this device**, beside the results, opens a book's front page.
- Inside a book, the green bar at the bottom has **Back**, **🔍 Search** (search
  that book) and **Library**.
- **Survival and DIY** on the Library page lists hand-picked articles by topic:
  first aid, water, food, heat and fire, shelter, power and light,
  communication, hygiene, tools and repair, navigation, hazards and civil
  protection. When you search, matching ones come first, marked ★.
- Longer words also find their other forms: *tallinn* finds *Tallinnas*.
- The medical encyclopedia is not a substitute for a doctor. In an emergency,
  call 112.

### Sharing with other phones

A computer or Android phone running Varu can share it with every phone,
tablet and laptop on the same Wi-Fi, iPhones too, and none of them needs
the internet or an app.

1. At the bottom of the start page, open **Share with other devices** and
   press **Turn sharing on**. A computer may ask whether Varu may accept
   network connections: allow it.
2. On the other phone, join the same Wi-Fi (or this computer's or phone's
   hotspot), then scan the code with the camera or type the address shown.
3. **Stop sharing**, or closing Varu, ends it.

On the other devices the map, places, **Find nearest**, directions and the library
all work. **Show my location** and **live directions** don't: browsers only
share your location with apps on the device itself or with secure (https)
sites. On the map, press and hold → **Start here** to say where you are.

---

## 🔌 Opening the stick on another computer

| Computer | What to do |
|---|---|
| 🪟 Windows | Open the stick and double-click **Varu-Windows.exe**. If *"Windows protected your PC"* appears: **More info → Run anyway**. |
| 🍎 Mac | Open the stick, double-click **Varu-macOS.dmg**, then double-click **Varu** in the window that opens. No need to install it. |
| 🐧 Linux | Double-click **Varu-Linux-x86_64.AppImage**. On Ubuntu and Fedora, Varu may offer to start as soon as you plug the stick in. |

Varu finds its maps and books on the stick by itself. Nothing is installed or
left behind on the computer.

---

## 🔄 Keeping Varu up to date

Fresh maps, places and books reach the Varu you already have. When it opens
with internet, it checks for them at most once a day.

1. If there is something new, Varu asks **"Update the maps and data?"** Tap
   **Update**, or **Later**: Varu keeps working meanwhile, also offline.
2. The wizard opens on its last step with your earlier choices, and names any
   new books. Press **Install**.
   Files that haven't changed aren't downloaded again. When a book has a newer
   edition, the old one is deleted once the new one has fully downloaded, so old
   copies don't take up space.

To update a stick, plug it in and choose **Go → Install or update…**. On a
phone, tap **Settings → Update maps and data**. Both work at any time.

Now and then the app itself has a new version, and Varu tells you so. Download
and install it as above, then update the maps and data the same way.

> 💡 Update your stick every few months: shops close, roads change, and
> new shelters are added.

---

## 🍓 Raspberry Pi

### A Varu box for your home Wi-Fi

A small Raspberry Pi can run Varu all the time and share it with every phone,
tablet and laptop on your Wi-Fi, iPhones included. With a power bank it keeps
going during a power cut.

> 🧪 This works with the files Varu already ships, but hasn't been tried on a
> real Raspberry Pi yet. If you try it, please tell us how it went.

**You'll need:**
- A **Raspberry Pi Zero 2 W**, 3, 4 or 5. The original Pi Zero and Zero W
  are too old for Varu.
- A **microSD card** (16 GB+), the Pi's power supply or a power bank.
- A **Varu USB stick** made with the wizard, and for the Zero 2 W a
  **micro-USB to USB-A adapter** (OTG).

**Setting it up:**

1. On your computer, install **[Raspberry Pi Imager](https://www.raspberrypi.com/software/)**.
   Choose your Pi, then **Raspberry Pi OS Lite (64-bit)**, then your card.
   When asked, **edit the settings**: choose a user name and password, enter
   your Wi-Fi and turn on **SSH**.
2. Put the card in the Pi, plug in the Varu stick (on the Zero 2 W, use the
   port marked **USB**, not PWR) and connect the power. Wait two minutes.
3. On your computer, open **Terminal** (Mac, Linux) or **PowerShell**
   (Windows) and connect, using the name and user you chose:
   ```sh
   ssh mari@raspberrypi.local
   ```
4. Make the stick open at the same place on every start:
   ```sh
   sudo mkdir -p /mnt/varu
   echo "LABEL=VARU /mnt/varu exfat defaults,nofail,uid=$(id -u),gid=$(id -g) 0 0" | sudo tee -a /etc/fstab
   sudo systemctl daemon-reload && sudo mount -a && ls /mnt/varu
   ```
   You should see `Varu-Windows.exe` and the other files. If not, run
   `lsblk -f` and use your stick's name instead of `VARU` (Varu names the
   sticks it formats `VARU`).
5. Start Varu every time the Pi starts:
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
   The last command shows an address such as `Network: http://192.168.1.23:8480/`.
6. **On any phone or laptop on the same Wi-Fi, open that address.** Add it to
   your home screen to find it again easily.

**No router?** The Pi can make its own Wi-Fi network, called *Varu*:
```sh
sudo nmcli device wifi hotspot ssid Varu password "choose-a-password"
sudo nmcli connection modify Hotspot connection.autoconnect yes
```
Join the *Varu* network and open `http://10.42.0.1:8480/`.

> ℹ️ Shared over Wi-Fi, the map, places, **Find nearest**, directions and the
> library all work. **Show my location** and **live directions** don't:
> browsers only share your location with apps on the device itself or with
> secure (https) sites. On the map, press and hold → **Start here** to say where you are.

**A Pi 4 or 5 with a screen, keyboard and mouse:** install *Raspberry Pi OS
(64-bit)* with the desktop, then the Linux `arm64` Varu
(`varu_<version>_arm64.deb`) from the release page, and use it like on any computer.

### Planned: a pocket device

A pocket-sized Varu with an e-ink screen and GPS is planned. It doesn't work
yet; this section will grow when it does.

---

## 🆘 In an emergency

- **In danger, call 112.** Varu is a reserve, not a rescue service.
- Phones find their position by **GPS without internet or mobile network**.
  Charge your phone and a power bank in good time, and keep the phone on
  low power mode.
- Varu's information is a **snapshot**: the start page shows its date.
  Places may have closed or moved. Check on site. A shelter on the map may
  be locked or not ready: the authorities announce which ones are open.
  Varu comes with no guarantee that its information is complete or correct.
- **Follow the authorities.** When they can be reached, their instructions
  come first: on the radio (the stations under **Radio** in the emergency
  guide), and in Estonia at [kriis.ee](https://www.kriis.ee) when the
  internet works.
- Put a stick where the whole family knows to look, and tell them how to
  open it ([see above](#-opening-the-stick-on-another-computer)).

---

## ❓ Questions and problems

<details>
<summary><b>My Mac says Varu can't be opened.</b></summary>

Varu isn't registered with Apple. Open **System Settings → Privacy &
Security**, scroll down and click **Open Anyway** next to Varu. You only need
to do this once. When you open Varu from a stick, this usually doesn't appear.

</details>

<details>
<summary><b>Windows says "Windows protected your PC".</b></summary>

Click **More info**, then **Run anyway**. Windows shows this for programs
without a paid certificate.

</details>

<details>
<summary><b>The stick shows only four files. Where are the maps?</b></summary>

They're there, but hidden on purpose, so nobody deletes them by accident.
Don't delete hidden files from the stick. To see them anyway: on a Mac press
<kbd>⌘</kbd><kbd>⇧</kbd><kbd>.</kbd> in Finder; on Windows choose
**View → Show → Hidden items**.

</details>

<details>
<summary><b>"Not enough space".</b></summary>

Choose fewer library books, fewer countries or a smaller area around your
home, or use a bigger stick. If the stick holds other files, the wizard can erase it for
you, after asking.

</details>

<details>
<summary><b>"Show my location" doesn't work on my computer.</b></summary>

Most computers have no GPS. Use Varu on a phone, or on the map
right-click → **Start here** to say where you are.

</details>

<details>
<summary><b>Map search, live directions or library search are missing after updating the phone app.</b></summary>

These live in the downloaded data, not in the app. Open Varu and choose
**Update** when asked, or tap **Update maps and data** → **Install**.

</details>

<details>
<summary><b>The phone says "App not installed" when updating.</b></summary>

Download `Varu.apk` only from this project's
[releases page](https://github.com/renereose/varu/releases). A copy from
anywhere else can't replace the app.

</details>

### Report a problem or get in touch

Varu can't send help. **In an emergency, call 112.**

- **Something doesn't work** (the app, the installer, directions, search, a
  translation): [open an issue](https://github.com/renereose/varu/issues/new)
  and say:
  - the country and the device and system (for example "Finland, Android 15"
    or "Latvia, iPhone, Safari");
  - the Varu version, shown at the bottom of the start page;
  - what you did, what you expected and what happened instead;
  - a screenshot, if you can.
- **A place on the map is wrong or missing** (a shop, a road, a water point):
  fix it for everyone at [openstreetmap.org](https://www.openstreetmap.org).
  Varu picks it up with its next data update.
- **A shelter is wrong**: the shelter lists come from the authorities (see
  [Where the information comes from](#-where-the-information-comes-from)).
  Tell them, and open an issue so Varu can follow it.
- **No GitHub account, or something to tell me directly**: email
  [rene@nodeswat.com](mailto:rene@nodeswat.com) or message me on
  [LinkedIn](https://www.linkedin.com/in/rene-reose-4952712a/).
- **A security problem**: please don't post it publicly. Report it privately
  as described in [SECURITY.md](SECURITY.md).

---

## 📖 Where the information comes from

| What | From | Licence |
|---|---|---|
| Map, places, roads | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, basemap by [Protomaps](https://protomaps.com) | ODbL |
| Public shelters (Estonia) | Päästeamet (Estonian Rescue Board), via Maa- ja Ruumiamet | Land Board open data |
| Shelters (Latvia) | VUGD (State Fire and Rescue Service), the shelter map of [112.lv](https://www.112.lv) | no licence stated |
| Public shelters (Helsinki, Kauniainen) | [Helsinki metropolitan area Service Map APIs](https://hri.fi/data/en/dataset/paakaupunkiseudun-palvelukartan-rest-rajapinta) | CC BY 4.0 |
| Shelters and collective protection buildings (Lithuania) | PAGD (Fire and Rescue Department) and Valstybės duomenų agentūra, via [open.geodata.gov.lt](https://open.geodata.gov.lt) | CC BY 4.0 |
| Addresses, streets, towns (Estonia) | Maa- ja Ruumiamet (Land and Spatial Development Board), [address data system](https://geoportaal.maaamet.ee/eng/spatial-data/address-data-p313.html) | open data |
| Addresses, streets, towns (Latvia, Lithuania, Finland) | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | ODbL |
| Wikipedia in each country's language, WikiMed | Wikipedia, packaged by [Kiwix](https://kiwix.org) | CC BY-SA |
| Post Disaster Resource Library | [Kiwix](https://library.kiwix.org) | each document's own |
| Varu handbooks: First Aid (TC 4-02.1), Survival (ATP 3-50.21) | US Army, Headquarters, Department of the Army, reset for reading on a phone and translated | US federal government work, public domain |
| Varu handbooks: Winter Survival | US Marine Corps Mountain Warfare Training Center, reset and translated | US federal government work, public domain |
| Varu handbooks: Are You Ready? | FEMA, reset and translated | US federal government work, public domain |
| Varu handbooks: Safe Water (Safe Water School Training Manual) | SODIS (Eawag) and Antenna Technologies Foundation, reset and translated | may be copied, translated and adapted with the source named |
| Varu itself | this repository | [MIT](LICENSE) |

Varu converts these lists to its own format and keeps only the fields it
shows. The licence texts of the software Varu includes are in the `licenses`
folder on the drive, and linked as "Licences" at the bottom of the start page.

Place data is kept up by volunteers and can be wrong or incomplete. If
something on the map is missing or wrong, you can fix it for everyone at
[openstreetmap.org](https://www.openstreetmap.org).

---

<p align="center">
  <b>For developers:</b> how Varu is built, tested and released is in
  <a href="docs/DEVELOPMENT.md">docs/DEVELOPMENT.md</a>, and what's next in
  <a href="docs/ROADMAP.md">docs/ROADMAP.md</a>.
</p>
