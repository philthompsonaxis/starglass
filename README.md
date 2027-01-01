# Star Glass

Star Glass is a Windows app that turns your extra monitors, touchscreens, phones and tablets into cockpit instruments and buttons for Star Citizen. Use one or several at once. The look follows the maker of the ship you are in: all 19 makers have a cockpit of their own. It also keeps a logbook of where you went, what you flew and how your balance changed.

- [Install and connect](#install)
- [Your screens](#your-screens)
- [Phones and tablets](#phones-and-tablets)
- [Logbook](#logbook)
- [Artwork](#artwork)
- [Alerts and voice](#alerts-and-voice)
- [Backup](#backup)
- [Updating](#updating)
- [What the game does not send](#what-the-game-does-not-send)
- [Troubleshooting](#troubleshooting)
- [Privacy](#privacy)
- [Running from source](#running-from-source)

## Install

You need Windows on the PC that runs the game. Everything else is included.

1. Download `Star-Glass-Setup-<version>.exe` from the [latest release](https://github.com/philthompsonaxis/starglass/releases/latest).
2. Open it. Windows will probably warn you first. See below.
3. Read **Before you install**: what the app does, its limits and your data. Then go on.

It is installed for you only, so it does not ask for administrator rights.

### Why Windows warns you

The installer is not signed. A signature is a paid certificate that tells Windows who made a program. Without one, Windows says something like "Windows protected your PC", with an unknown publisher. This means that Windows does not know the file. It does not say whether the file is safe or harmful.

- Go on only if you downloaded the file from the releases page of this project. **More info** then shows the file name and the choice to run it.
- To be sure, compare its fingerprint with the SHA-256 on the releases page. In PowerShell: `Get-FileHash .\Star-Glass-Setup-<version>.exe`
- If you are not sure where the file came from, delete it and download it again.
- Leave your virus protection on. Star Glass does not need it turned off. If Windows blocks the file with no choice to run it, or says it found a threat, stop and write to starglass.support@proton.me.

### First run

1. The first window repeats what the app does, its limits and what it stores. Press **Start Star Glass**.
2. Your browser opens the main page at `http://127.0.0.1:4270`.
3. A Star Glass icon appears beside the Windows clock. It may be behind the small arrow.

The app has no window of its own. It runs behind that icon, and you can close the browser at any time. Click the icon to open the main page again. Right-click it for the menu:

| Menu | What it does |
|---|---|
| Open | Opens the main page |
| Open my screens | See [Open my screens](#open-my-screens) |
| Add a device | Connects a phone or tablet |
| Start with Windows | Starts Star Glass when you sign in, with only the icon and no browser. Off until you tick it. |
| Bring over an older copy... | See [Updating](#updating) |
| Check for updates | See [Updating](#updating) |
| About and privacy | Shows the first window again |
| Quit | Stops Star Glass. Every screen stops with it. |

### Connect to the game

You do this once. In Star Glass, open **Connection**. It is a checklist, and only the next step is open.

1. In Star Citizen, open **Options**, then **Comms, FOIP, VR & Head Tracking**, and scroll to the end.
2. Set **Game Telemetry** to Yes.
3. Set **Game Telemetry Actions** to Yes. Without this, the screens show readings but the buttons do nothing.
4. For frames per second and other performance figures, also set **Game Telemetry Debug Info** to Yes.
5. Leave **Local Services Access** on Local Only.
6. Click **Game Telemetry Passphrase** to copy it. Paste it into Star Glass and press **Connect**. **Reveal** shows what you pasted, so you can check it.

This is not your RSI account password. Never type that into Star Glass.

Keep **Remember it on this PC** ticked and Star Glass connects by itself from then on. It does not matter which one you start first. Load into the universe, and the page says **All 4 done**.

### The pages

| Page | What it is for |
|---|---|
| Overview | Your ship at a glance, and a short menu |
| Live readings | Everything the game sends right now |
| Screens | What all your screens show, edited together |
| Phones and tablets | Adding devices |
| Look and effects | The look of your screens, and how the screens react to the ship |
| Logbook | Your sessions and your money |
| Checklists | Lists that tick themselves |
| Alerts and voice | What you are warned about, how, and in which voice |
| Artwork | Your own pictures |
| Controls | Every command the game offers, as a list |
| Connection | The checklist above |
| Backup | Saving everything you made to a file, and putting it back |

The menu is at the top. **Q** and **E** go from part to part, and **Ctrl+K** searches for anything. The colours, letters and corners follow the maker of your ship. To keep one theme, pick it under **Theme** at the top. That changes only the app; your screens have their own look under **Screens**, **Look and effects**.

## Your screens

Open **Screens** and say how many you have. There are three kinds:

- **Screen 1 to Screen 9** show one view each and change by themselves with what you are doing. Use these for a monitor, a touch panel, a phone or a tablet.
- **Open one view**, under **More**, starts on the view you pick. It does not change by itself.
- **Open a whole cockpit**, under **More**, shows several displays in one window, for a large monitor.

Press **Open**, drag the window to the monitor you want, and press **Full** for full screen. [Open my screens](#open-my-screens) puts them back next time. A window opens on the view that the page **Screens** shows for it, and changes with the game from then on. A pinned view stays.

The views are Compass, Configuration, Power Management, Weapon Status, Self Status, Communications, Scanning, Quantum Travel, Mining, Salvage, Ship Systems, Crew and Exit, and Mobi-Glass. Mobi-Glass has your vitals, the contract you track, and your wallet.

### Several screens at once

Give each monitor its own numbered screen, for example power on one, weapons on another and quantum travel on a third.

1. Press **Open** for Screen 1, drag it to its monitor and press **Full**. Do the same for Screen 2, Screen 3 and so on, up to nine.
2. On the page **Screens**, drag a view onto each one. See [Change what they show](#change-what-they-show).
3. If a touch lands on the wrong monitor, open **Tablet PC Settings** in Windows and use **Setup** to tell Windows which panel is which.

The monitors can also be on another computer, such as a laptop. Add it once as a [device](#phones-and-tablets), then use the file under [Open my screens](#open-my-screens).

You can add up to 20 devices and use them together with the monitors. Two of them can show the same numbered screen. They then share its setup.

### Open my screens

In the Windows app, a numbered screen opens in a window of its own, without a browser's bars. Press **F11** or **Full** to fill the monitor. Star Glass remembers the monitor, the size and full screen of each one.

**Open my screens**, on the page **Screens** and in the menu of the icon, opens every screen on your desk in its place. Untick one under **More** to leave it out, for example because it is on a tablet. With the game, only screens that you opened here before open by themselves. If its monitor is not connected, the window opens on another one.

**On another Windows computer, such as a laptop,** nothing is installed. It needs Edge or Chrome:

1. Add the computer as a [device](#phones-and-tablets), in Edge or Chrome.
2. On its list of screens, tick the ones you want under **Open your screens without the browser bars**, and press **Download the file**. The browser or Windows may ask first, because the file is new.
3. Open the file. Drag each screen to its monitor, and press **F11** to fill it.
4. Open the file again while the screens are open. That saves their places. From then on, opening the file puts each screen back.

If the address of the gaming PC changes, download the file again. To remove it, delete the file and the folder `%LOCALAPPDATA%\Star Glass screens`.

### Using a screen

- On a screen with one view, the arrows at the bottom go to the next view. They skip views that your other open screens already show. Change the order on the page **Screens**, under **More**, where you can also take views off the arrows. **Tap the title** between them for the menu: every view, the look, and the options below.
- In a whole cockpit, the arrows change what that display shows. The tabs along the bottom change the page.
- **Match ship** follows the maker of what you are in. Pick a maker in the same list to keep that look for every ship, vehicle and screen, phones and tablets too. You can also pick it with pictures: **Screens**, then **Look and effects**.
- **Motion** turns the moving pictures on or off. **Sound** adds a tone to each press.
- Some buttons ask for a second press within 3 seconds: eject, self destruct, jettison, exit seat, all power off, the main power switch and IFCS core.

Small words on a button tell you why it does nothing:

| Words | Meaning |
|---|---|
| Display only | The game reports this but does not let apps change it |
| Not fitted | This vehicle does not have it |
| Check game options | The game offers no commands at all. Set **Game Telemetry Actions** to Yes. Buttons start working within a few seconds. |
| Not offered | The game does not offer this one command. |
| Not available now | The game does not accept it at this moment |
| Too fast | Wait a moment and press again |

### Change what they show

The page **Screens** shows all your screens at once, live, as they stand on your desk.

- **On the left** are your cockpits and the views, your own first.
- **In the middle** are the screens. The tabs above them are the situations, and the one you are in says **now**.
- **On the right** is the screen you picked, with every reading, button and checklist you can add.

1. Pick a situation. Drag a view from the left onto a screen, or drag one screen onto another to swap them.
2. Press **Edit screens** to change what is on them, all at once. **Focus** under a screen shows only that one, large; **All screens** in the same place goes back. Drag a piece to move it, also to another screen. Drag it off a screen to remove it. Drag new pieces in from the right, or click them. Hold the mouse over a piece to see whether it is an action, a feature or a reading.
   Buttons come in small, medium and large, and readings in small and medium. A feature is a picture and has one size. Sizes a piece does not have are greyed out.
3. Press **Save all**. Until then nothing changes on your screens. **Undo** goes back step by step, over all of them.

Each screen is drawn in the shape of its own window, once that window has been open. Views are arranged differently on a square or 4:3 window than on a wide one.

Changing a ready-made view makes a copy under **Mine**. The ready-made ones never change.

### Situations

A numbered screen changes its view when your situation changes. This is the setup it starts with:

| | Screen 1 | Screen 2 | Screen 3 | Screen 4 |
|---|---|---|---|---|
| On foot | Mobi-Glass | no change | no change | no change |
| Flying a ship | Compass | Self Status | Quantum Travel | Power Management |
| Ground vehicle | Compass | Weapon Status | Mobi-Glass | Communications |
| Hover vehicle | Compass | Power Management | Weapon Status | Self Status |
| Mining | Compass | Mining | Self Status | Scanning |
| Salvaging | Compass | Salvage | Self Status | Communications |
| Scanning | Compass | Scanning | Weapon Status | Quantum Travel |

In a ground or hover vehicle, the Compass view is called Driving or Hover, and has a layout for that vehicle. Screens 5 to 9 start empty and keep the view you give them.

- Change it on the page **Screens**. A screen with no view for a situation stays as it is.
- Or tap the title of a screen and press **Set up this screen**. Your own views are at the top of the list. This also works on a phone or tablet, for the screen it is showing.
- A view you pick by hand stays until your situation changes. **Pin this view**, in the same menu, holds it until you release the pin.
- **Edit gauges**, in the same menu of a numbered screen, lets you swap the marked readings and keys of a view for others. Nothing is sent to the game while you edit. **Reset** puts the view back as it was. Keys that ask for a second press are not offered.
- Very short changes are ignored, so a screen can wait up to 2 seconds.
- **Save to a file** and **Load from a file**, under **More**, move the table and your own views to another PC. The file never holds your passphrase, devices, pictures or logbook.

### Living cockpit
All your screens react together to the ship. They start one by one when the power comes on and go dim when it is off. They streak during quantum travel, turn red for a missile and jolt when you are hit. Boost, hard G, heat, landing, scanning and going down have smaller effects.

It is looks only: nothing is sent to the game, and numbers and buttons stay readable and in place. Choose Off, Calm or Full under **Look and effects**, switch off any kind you do not want, and press **Try it** to see it on your open screens. The **Motion** switch on a screen, or reduced motion in Windows, leaves only calm changes of light.

To see the large effects without the game: `node src/server.js --demo=living --open`.

### Cockpits

A cockpit is what all your screens show, in every situation. They are at the top left of the page **Screens**.

- **Arrange the desk** adds, moves and reshapes the screens. Screen 1 is the most important.
- **New cockpit** starts from a ready-made one, by number of screens or by what you do.

**A cockpit for each ship.** Sit in the ship, pick a cockpit and choose it for this ship under **Options**, or add a ship by name. "Cutlass" covers every Cutlass. It comes up when you take the controls. Every other ship uses the normal cockpit.

**Fewer screens than the cockpit fills?** The views of the missing screens come first when you press the arrows on a screen.

**Sharing.** Save to file writes one cockpit with the views and checklists of your own that it uses, never your desk, ships or logbook. Load from a file adds it beside yours and replaces nothing.

### What you can press

**Self Status** is only for reading: warnings, hull, shields on each side, fuel, decoys, gear, doors, locks and lights. **Quantum Travel** has two buttons, **Engage** and **Star map**, and a short list of what a jump still needs. Want other buttons there? Make a view of your own from it.

Every maker's cockpit uses the same signs:

| Kind | How it looks | What a press does |
|---|---|---|
| Reading | Plain text, no box | Nothing. It only shows a value |
| Switch | A raised button with a round light | Turns something on or off. The light is filled when it is on |
| Mode | A raised button with a bar. Modes side by side form one strip | Picks that mode. The active one is lit |
| Action | A raised button with no light | Does one thing. The game does not report its state |
| Warning light with a small corner | A light you can tap | Opens the view about it. Nothing is sent to the game |

Buttons with a red edge ask for a second press.

### Your own views

You can make views of your own from the same readings and buttons, on the page **Screens** as [above](#change-what-they-show), or start with **New empty view**. Any screen can show them.

On a touch screen or a device: tap the title of a numbered screen and press **Make my own view**. Tap a **+** or press **Add** for the list of pieces. Leave the tick on when you save to show it there at once.

- A view is a grid of 8 by 4 squares that fills any screen. Screens of other shapes have a grid of their own.
- Any button can be small (1 square), medium (2 by 1) or large (2 by 2). Readings are small or medium. Features have one size: most are 4 by 4, the compass is 4 by 3, the warning lights 4 by 1.
- The list has three parts: **Show** (readings and features), **Control** (what you press) and **Checklists**. On a touch screen, each piece is drawn as it looks, and **Pairs** adds two pieces that go well together, such as Shields and Shield power.
- The list marks what is already on this view or on another numbered screen.
- Nothing is sent to the game while you edit. Eject, Self destruct and the like ask for a second press at every size.
- Screens of another shape get their own grid: 4:3, square, ultrawide and long bars, lying or upright. A view made on one is arranged for the others by itself. Pick the shape above the view, or press **Edit this view** on such a screen, to change the places and sizes for that shape only. **Arrange for me** (**Automatic** on a screen) goes back to the arrangement Star Glass makes. Adding or removing a piece counts on every shape.
- If a screen has no room for everything, it says which pieces are missing. They stay in the view and come back when there is room.
- To change a view later, press **Edit screens** on the page **Screens**, or tap its title on the screen and press **Edit this view**. A change shows on every screen that has it.
- You can delete a view on the page **Screens**. Screens that showed it go back to their ready-made view.

Star Glass sends a command to the game only when you press a button. Changing a view never sends anything.

### Checklists

Show the view **Checklists** on any screen, or add a list to a view of your own. Star Glass picks the list for what you are doing: takeoff, quantum jump, landing, combat, mining, salvage, on foot or in a ground vehicle. Tap the name of the list to pick another one, such as Hauling and delivery.

Items with a round mark tick themselves when the game reports them. Tap the square ones. If the game does not report something, you tap that too. An item that was true and is not any more turns yellow. A checklist never presses anything in the game.

Ticks are the same on every screen. Each list says when it starts over: when you land, take off, finish a quantum jump or take a seat. All of those also start over when you take another model of ship, respawn or go back to the main menu. **Hauling and delivery** starts over only when you press **Start over**, because the game reports one contract at a time.

On the page **Checklists** you can change the ready-made lists and make up to 20 of your own. Save a list to a file to share it. Loading a file never replaces a list of yours.

### Screens that open with the game

In the Windows app, your screens open by themselves when the game starts, each on its own monitor. The game keeps the keyboard. A screen you close stays closed until the game starts again. If a monitor is off, its screen opens when you turn it on.

Two switches on the page **Screens**, under **More**, and in the menu of the icon:

- **Open my screens when the game starts**: on until you turn it off.
- **Close them when the game is closed**: off until you turn it on. It waits five minutes.

### Something's wrong

Press **Something's wrong** at the bottom of the menu, on the Connection page or in the menu of the icon. Star Glass checks the game, its options, your buttons, your devices and its own folder, and says what to do, the likeliest cause first. It changes nothing and presses nothing in the game.

**Readings work but every button is dead?** Set **Game Telemetry Actions** to Yes in the game options. **Game Telemetry** alone gives only readings.

Still stuck? Press **Make a report**, read it, then copy it or save it for whoever helps you. It has no passphrase, names, places, contracts, balance, addresses or folders. Star Glass sends it nowhere.

**Support log.** Star Glass also writes a plain text file each day: when it started and stopped, connections, presses, and errors, also those of your screens and devices. Words it does not know are taken out, so it holds no names, places or passphrase. **Save the support log**, on the same page, puts the last 14 days in one file. After a crash, this shows what happened.

### A button says "Too late" or "No game data"

A press only counts for three seconds. If a tablet loses its Wi-Fi for a moment, its press is dropped and not sent to the game later. Nothing is pressed either while the game has stopped sending readings. Press again when the screen is live.

## Phones and tablets

Use any phone, tablet or other computer on your home network as a screen. It is off until you turn it on.

1. Right-click the Star Glass icon beside the clock and choose **Add a device**.
2. Press **Turn on**. This question comes only the first time.
3. If Star Glass asks to allow devices through Windows Firewall, press **Allow devices** and say yes to Windows. This opens one port, 4271, only on private networks, only for devices on the same network.
4. You get an address and a code. Open the address on the device and type the code. Or press **Open Star Glass**, go to **Phones and tablets**, and scan the picture with the device's camera.
5. Pick a screen on the device.

You can also press **Add a device** on the page **Phones and tablets**. That way skips the firewall step, so use the icon the first time.

- To use the whole display, add the screen to the device's home screen from the browser's share or menu button, and open it from there.
- Set the device's own screen timeout to its longest. Star Glass cannot keep the display lit.
- **Screens**, in the menu of a screen, goes back to the list.

A code works for 10 minutes. A device you added stays connected after that, until you remove it on the page **Phones and tablets** or do not use it for 90 days. **Turn off** stops all of them and keeps the list.

A device can show the screens, press the buttons on them, change the setup of the screen it shows, and make or edit your own views. It cannot delete a view, or open the logbook, the passphrase, your files or the list of devices.

The connection is not encrypted. Use it only on a home network you trust, never on public Wi-Fi, and never open its port to the internet in your router.

## Logbook

There is nothing to switch on. Every session is recorded while Star Glass runs and is connected: time played, vehicles, places, contracts you tracked, deaths, and each change of your balance. A session ends when you go back to the main menu or close the game. If you are back within 10 minutes, the same session goes on.

You can search, filter by vehicle, place, contract and date, and write a note on a session or on a balance change. **Export** saves everything as JSON, or two lists for a spreadsheet. A deleted session stays under **Recently deleted** for 30 days. **Delete the whole logbook** cannot be undone.

### Choose what it shows

Much more is recorded than you see at first: the shard, the server and universe clocks, every quantum jump, landings, hits, CrimeStat, seats, top speed, fuel, health, frames per second and more. Press **Customize** to choose what the list, an opened session and its timeline show, or press **Show everything**. Sessions from before this version do not have the new facts.

Shard, universe clock and performance arrive only while **Game Telemetry Debug Info** is on in the game. These numbers are saved every five minutes, so a crash can lose the last ones.

### What the game does not say

The game sends your balance, and nothing about why it changed. It does not send purchases, payouts, cargo, or whether a contract succeeded. So Star Glass guesses:

- Your balance went down: **likely purchase**. It could also be a fine, a repair or a transfer.
- Your balance went up close to the end of a contract: **likely payout**.
- Your balance went up at any other time: **unknown**.

Every change is **unsorted** until you say what it was. Press **Confirm** if the guess is right, or pick Payout, Purchase, Sale, Transfer or Other. Your choice is never overwritten.

**Earnings** shows income per hour by contract, vehicle and activity. It needs five minutes of play for a rate. Money counts towards what you were doing when it arrived, and transfers are left out. Totals include unsorted changes, and say how many there are.

Star Glass cannot see what happened while it was not running.

## Artwork

Open **Artwork** on the gaming PC. You can add a picture for one maker or for all makers. Use original art, not artwork from the game.

| | Size in pixels | Keep in mind |
|---|---|---|
| Background, wide screens | 2560 x 1600 | Keep important detail 256 px from the left and right, 160 px from the top and bottom |
| Background, upright screens | 1600 x 2560 | Keep important detail 160 px from the left and right, 256 px from the top and bottom |
| Frame | 3072 x 2012 | Draw only within 168 px of the top, 120 px of the sides and 256 px of the bottom. The screen covers the rest. Rows 992 to 1020 stretch, so keep the sides plain there. |

Pictures are PNG, JPG or WebP, up to 10 MB, and exactly the size above. Moving pictures and SVG do not work. **Download template** gives you a blank picture with the margins marked. You see your picture on four screen shapes before you save it. Backgrounds are darkened on the screens so that text stays readable.

## Alerts and voice

Star Glass can warn you on your screens and out loud: missiles, shields, fuel, quantum travel, contracts and more. Open **Alerts and voice** and turn on **Speak alerts**.

- **How much:** Essential, Normal or Everything.
- **Voice:** made on your own PC by Windows, a female voice with a light robot sound by default. Nothing goes over the internet. Without a Windows voice, your browser's offline voice is used.
- **Speak on:** the gaming PC, or one of your screens, also on a tablet. Touch that screen once so its browser allows sound.
- **Set each alert:** its limit, the screens that show it, the words, your own recording, and how often it repeats. A limit you move also moves the red on the gauges.
- **Leave out what my ship already says:** some ships may speak a few warnings themselves.

A recording is an MP3, WAV, OGG or M4A file of up to 5 MB. A few seconds is best. Use your own, not sounds from the game. Alerts never press anything in the game.

## Backup

**Backup** in the menu keeps what you made in Star Glass safe, and moves it to another PC.

- **Save a backup** downloads one file, such as `star-glass-backup-2026-12-29.zip`. It is an ordinary zip. In it are your logbook (with what you deleted lately), cockpits, views, what each screen shows, checklists, alerts, the living cockpit, your pictures and voice clips, and where your screens were.
- **Not in it:** the telemetry passphrase, your paired devices, spoken lines, support logs, and what a browser remembers. The file is not locked, so whoever has it can read your logbook.
- **Automatic backup** is on. It makes one at most once a day, and only when something changed. The newest 5 are kept, in the `backups` folder of your data. A backup on the same drive does not help when that drive breaks, so choose a folder on another drive or in the cloud there (Windows app only). If that drive is not connected, the page says so and Star Glass tries again by itself.

To put one back, choose a file or press **Look inside** next to an automatic one. You see its date and what it holds, and nothing changes until you agree. Then press **Restart Star Glass**. A copy run from source has to be closed and started again.

Your data is replaced by what is in the backup. The passphrase, the game port, and home network access with its devices stay as they are on this PC. What you had is not deleted: it is moved to a folder such as `before-restore-2026-12-29-141502` beside your data. Delete that yourself when you are sure. If the PC stops halfway, the next start finishes the job or goes back, so you never end up with half of each.

Deleting the whole logbook does not delete it from backups.

## Updating

Star Glass never updates by itself and never checks by itself.

Press **Check for updates** at the bottom of the menu, or in the menu of the icon. It asks GitHub for the latest release and shows what changed. Nothing is downloaded until you press **Update now**. Then Star Glass:

1. Makes a backup, `star-glass-before-update-...zip` in the `backups` folder of your data.
2. Downloads the installer from GitHub. You can still press **Cancel**.
3. Checks that the file is exactly the one of the release. If not, nothing is installed.
4. Closes, installs the new version and opens again, usually within a minute. Pages that were open load it by themselves. Star Glass windows on your monitors close: press **Open my screens** to open them again.

Update between flights: your screens and buttons do not work meanwhile. Your settings, logbook, devices and files are kept.

You can also download the installer from the releases page and run it over the old version.

If you used an earlier copy from a folder, right-click the Star Glass icon, choose **Bring over an older copy...** and pick that folder (the one with `start.bat`). It copies the old logbook, and the pictures and voice clips you do not have here yet. It copies the old settings only if you have none here. Nothing is replaced, the old folder is not changed, and a window says what was copied and what was not. Devices have to be added again.

To remove Star Glass, uninstall it in Windows Settings. It asks whether to remove the firewall rule too. Your data stays in `%LOCALAPPDATA%\Star Glass`. Delete that folder yourself if you do not want it.

## What the game does not send

A reading the game does not send shows nothing, or a dash. Star Glass does not make up numbers.

- **Ground vehicles.** The game sends no speed, fuel, shields or hull for them. You get the place, your contract, your vitals and sometimes the guns. When a patch starts sending the rest, the full dash appears by itself. That dash has been tested only with made-up data.
- **What you are driving.** For a ground vehicle, Star Glass reads the maker from the name of the seat. If the name does not say, you see **What are you driving?** Your answer changes only the look, and each browser or device remembers it. **Change vehicle**, in the menu of a screen, asks again.
- **Not sent for any vehicle:** ammo counts, missiles left, weapon heat, power levels, damage to single parts, cargo, other players, targets, radar contacts, scan results, and mining readings such as mass, resistance and charge.
- **Hydrogen fuel** can read 0 while the engines are off. Star Glass then shows nothing instead of a false alarm.
- **Quantum travel** to a station may not show its name.
- **Door locks.** The game can accept the command and do nothing. The screen shows what the game reports.
- **Passenger seats.** The game sends no readings of a vehicle you do not control.

A game patch can change what is sent. Parts of Star Glass can then stop working until it is updated.

## Troubleshooting

| What you see | What to do |
|---|---|
| The address does not open, or **Star Glass stopped** | Start Star Glass from the Start menu and look for its icon beside the clock. |
| **Waiting for the game** | Start Star Citizen. If it is running, check that **Game Telemetry** is Yes. |
| **Passphrase refused** | Copy the passphrase from the game options again. In **Connection**, enter it and press **Connect**. |
| **No data from the game** | The game is connected but has sent nothing for a few seconds, so old numbers were taken down. If it lasts, restart the game. |
| **Waiting for the universe** | You are in the menus or loading. Readings start once you are in. |
| Readings work but buttons say **Check game options** | Set **Game Telemetry Actions** to Yes. Buttons start working within a few seconds. |
| **You are not at the controls** | You sit in a passenger seat or a turret. Mobi-Glass still works there. |
| A screen does not change by itself | Its view may be pinned, or that situation is not set. It must be a numbered screen. |
| The screens keep one look | Choose **Match my ship** under **Look and effects**. |
| **The browser blocked the new window** | Allow pop-ups for this address and press **Open** again. |
| No spoken alerts | Tick **Speak alerts** and keep the main page or one of your screens open. Click once anywhere on it. **Alerts and voice** says which one is speaking. |
| Touching a second Windows touch display brings the mouse pointer over the game | Windows does this, and Star Glass cannot stop it. Use a tablet instead. |
| **Port 4270 is in use by another program** | Close that program and start Star Glass again. |
| **Star Glass is already running** | A copy started from source is still open. Close its black window, then start the app again. |

If a phone or tablet cannot connect:

| Check | What to do |
|---|---|
| Firewall | Use **Add a device** in the menu of the icon and allow devices. |
| Private network | On your home network, Windows must treat the connection as private. The page **Phones and tablets** tells you when it does not, and where to change it. |
| Same network | The device must use the same home network. A guest network or a VPN gets in the way. |
| Address | If the page offers another address, try that one. Your PC's address can change, so an old bookmark may stop working. |
| Code | It works for 10 minutes. After ten wrong codes in a minute, wait a minute. Press **Add a device** for a new one. |

## Privacy

Star Glass is free. There is no account, no advertising and no tracking.

Stored on your PC, in `%LOCALAPPDATA%\Star Glass`:

| What | Where |
|---|---|
| Settings, your screens, your devices, and the telemetry passphrase if you let Star Glass remember it | `config.json` |
| Every session, and deleted ones for 30 days | the `logbook` folder |
| Your pictures and voice clips | the `art` and `voice` folders, and `uploads.json` |
| Your alerts, and the spoken lines made on this PC | `alerts.json` and the `speech` folder, which is safe to delete |
| Your checklists | `checklists.json` |
| The support log of the last 14 days | the `logs` folder, which is safe to delete |
| A copy of your cockpits and views, in case an older version of Star Glass saves without them | `setup.json` |
| That you have seen the first window | `app.json` |
| Which screens are yours, and where their windows were | `screens.json` |
| Automatic backups, and your choices about them | the `backups` folder, or the one you chose, and `backup.json` |
| What you had before you put a backup back | folders that start with `before-restore-` |

**The passphrase is saved as plain text.** Anyone who can open your files can read it, and any program on this PC that has it can read the game's telemetry. To avoid that, untick **Remember it on this PC** and enter it each time. **Forget the saved passphrase**, on the Connection page, deletes it. For each device, only a fingerprint of its key is saved.

Your browser also remembers a few choices, such as the look and the pin.

What is sent, and where:

| To | What | When |
|---|---|---|
| The game, on this PC | The passphrase and the buttons you press | While connected |
| Devices you added, on your home network | What the screens show. Your balance and player name go only to a device that is showing the wallet. | While home network access is on |
| GitHub | One request for the latest release, and the download of the new version. As with any website, GitHub sees your internet address. | Only when you press Check for updates, and Update now |

Star Glass sends nothing else. Alerts without a recording are read by a voice installed on your PC, never by an online one. If there is none, those alerts are silent.

## Running from source

You need [Node.js](https://nodejs.org) 20 or newer.

| Command | What it does |
|---|---|
| `npm ci --omit=dev` | Installs the two libraries the app uses |
| `npm start` | Starts Star Glass and opens the browser |
| `npm run demo` | The same with a made-up game, so you can look around without Star Citizen |
| `npm test` | Runs the tests |
| `npm run screens` | Takes pictures of the cockpits and lists faults. It needs Edge and `playwright-core`. The top of `tools/screens.js` explains how. |
| `npm run dist` | Builds the installer in `dist`. Run a plain `npm ci` first, because this needs Electron. |

- On Windows, `start.bat` and `start-demo.bat` install what is missing and start the app. Close the black window to stop it.
- `node src/server.js --demo=ground` shows a ground vehicle. Also `unknown-seat`, `ground-data`, `hover`, `passenger` and `faults`.
- The demo keeps nothing. Settings, the logbook, and pictures and clips you add are gone when you close it, and your own files are not touched.
- `KNEEBOARD_PORT` sets another port. Devices use the next one.
- For devices, run `allow-devices.bat` once. It adds the same firewall rule as the app. `allow-devices.bat remove` takes it away.
- Outside Windows, `npm start` works too, and your data is in the `data` folder.

Read these before you change something:

- [docs/RULES.md](docs/RULES.md): the rules that never bend, and what the game really sends
- [docs/CONTRACTS.md](docs/CONTRACTS.md): how the modules fit together
- [docs/READING.md](docs/READING.md): the readings, and what each can be missing
- [docs/COCKPITS.md](docs/COCKPITS.md): how to build a maker's cockpit
- [docs/DESIGN.md](docs/DESIGN.md): the design of the pages
- [docs/CHECKLIST.md](docs/CHECKLIST.md): what to check with the real game

## License

Star Glass's own code is under the [GNU General Public License, version 3](LICENSE), with [one exception](LICENSE-EXCEPTION.md) that lets it be shared together with the game's telemetry files. You may use, change and share it. If you share a changed version, share its code under the same license. See [CONTRIBUTING.md](CONTRIBUTING.md) to help.

The cockpit frames are under the same license. The logo, the banner and the name Star Glass are not: [a changed version that you share needs its own](LICENSE-EXCEPTION.md#name-logo-and-banner).

The files in `proto` are from the Star Citizen SDK, under the [Star Citizen Developer Terms](licenses/StarCitizen-Developer-Terms.txt). Those terms allow only free, non-commercial projects, so Star Glass as a whole cannot be sold, carry ads or have paid features. The fonts are under the SIL Open Font License, in `licenses/fonts`.

## Donations

Donations are voluntary and go to Phil Thompson, to develop and maintain Star Glass. Roberts Space Industries neither collects nor endorses them. Donors receive no benefits, and every feature is free for everyone.

[Donate on Ko-fi](https://ko-fi.com/starglass)

## Unofficial

Star Glass is an unofficial and independent project. It is neither endorsed nor supported by Roberts Space Industries or Cloud Imperium Games. The cockpits are original designs and use no artwork, logos or fonts from the game.
