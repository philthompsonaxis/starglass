# Rules of Star Glass

Star Glass makes your extra screens, one or several, feel like part of the vehicle you are in. Controls and instruments are part of that. The logbook is the second pillar and must be dependable.

## Rules that never bend

1. **Nothing is sent to the game without a deliberate press.** Changing views, situations, alerts and reconnects must never send a command. CIG's terms, section 4.
2. **Nothing leaves the PC,** except to the user's own paired devices and, only when pressed, the update check and the download of a new version.
3. **No game artwork, logos or fonts.** Uploads belong to the user and are never bundled or shared with an exported setup.
4. **Free, with no advertising or paid perks.** CIG's terms, section 2.
5. **An old number never looks live.** Missing shows nothing; stale is marked as stale.
6. **User data survives updates.** Settings, logbook, uploads and voice clips live in `%LOCALAPPDATA%\Star Glass`.

CIG's terms are in [licenses/StarCitizen-Developer-Terms.txt](../licenses/StarCitizen-Developer-Terms.txt).

## What the game really sends

The files in `proto/` match SDK 5.0.5. These points come from the official SDK issue tracker, `github.com/cig-oss/starcitizen-sdk/issues`. They are player reports, not confirmed by CIG.

| Behaviour | Issue | What Star Glass does |
|---|---|---|
| Ground vehicles send no `vehicle` data, even in the pilot seat. Reported for Ursa, MXC, MDC, Auxilia and ATLS. Seen with the MULE too. | #21 | Recognise them as described in `READING.md` |
| Hover vehicles do send it, as `VEHICLE_TYPE_GRAVLEV` | #21 | Hover layout |
| `weapons` is sent in some ground vehicles | #21 | Show guns on the ground dash |
| Hydrogen can read 0 with engines off | #25 | Treat 0 with engines off as missing. No alert. |
| `radar_altitude` is about 3.4e38 in space | #24 | `format.js` already hides it. Move the rule into the reader so logic is protected too. |
| Weapon names can be internal, such as `KLWE_LaserRepeater_S2_1003628226818` | #15 | Turn into a readable name |
| Objective text can contain an unfilled `%ls` | #29 | Remove the placeholder |
| Weapons can read as powered after the ship is off | #16 | Treat as off when the power plant is off |
| Door lock command can succeed and do nothing | #17 | Show the reported lock state, never the assumed one |
| Station destinations are not named in quantum travel | #33 | Show nothing for the name |
| `transformation` never arrives; `vtol` is missing on some ships | #20 | Show nothing |
| Touching a second Windows touch display can bring up the cursor over the game | #11 | Cannot fix. Document it and suggest a tablet. |

The game does not send individual purchases, payouts, cargo, or whether a contract succeeded.

## Pictures people add

| | Background | Frame |
|---|---|---|
| Size | 2560 x 1600 | 3072 x 2012 |
| Margins | Important detail stays 256 px from left and right, 160 px from top and bottom | Artwork stays within: top 168 px, sides 120 px, bottom 256 px |
| Special rule | Optional 1600 x 2560 upright version | Rows 992 to 1020 are plain, straight sides, because that strip stretches |
| File | PNG, JPG or WebP, up to 10 MB | Same |

- Assign an upload to one maker or to all.
- Provide a downloadable template with the margins marked for each kind.
- Check type by content, not file name. Check size and dimensions. Refuse SVG. Store under a generated name.
- Preview at 16:9, 4:3, 1024 x 600 and upright before saving. Say exactly what is wrong when refusing a file.
- Built-in frames are 1536 x 1006 and keep their own margins in the maker definition.
- Uploading works only on the gaming PC.
