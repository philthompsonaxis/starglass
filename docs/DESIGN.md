# Page design

This covers the pages around the touch screens and the pages for paired devices. The screens themselves have their own look and are not covered.

The pages look like the menu of a game, and take their theme from it: the colours, the font of the titles and the corners come from the maker of the ship you are in, or from the theme the player picked. Sit in a Drake and the menu is orange and plated; sit in an Aegis and it is teal. Use the parts in `public/ui.css`. Add a part there only when two pages need it.

## The look

- `public/menu-look.js` sets the variables of `ui.css` (`--ui-bg`, `--ui-ink`, `--ui-pick`, `--ui-display`, `--ui-cut` and the rest) from the makers in `public/makers/`. Never write a colour, a title font or a corner into a page. A new maker needs nothing here.
- With no ship, the look of the last one stays. Star Glass's own blue is for when there was none, and for a maker we do not know.
- Titles, the menu and large numbers use the font of the maker. Everything else is Barlow Condensed. It has one weight, so size and colour set things apart, not bold.
- The page itself is the ground. Parts are divided by space and thin lines, never by boxes with a border and round corners. No cards.
- What is chosen is filled or has a bar in the accent colour. The one main button is solid, with the corners of the maker.
- Good, warning and bad keep the same green, yellow and red in every look, always with a word.
- No game artwork, logos, sounds or fonts. The ship on the first page is a wire drawing in the style of its maker, not a model of the ship.

## Where the ideas come from

| Idea | Seen in |
|---|---|
| Pages in groups, status always in view | [Buffer](https://mobbin.com/screens/79315ae7-1468-487a-ac2f-6691b937f3d2), [Toggl Track](https://mobbin.com/screens/4d85096e-2ae9-433a-b34b-1ec04a8ce4ee) |
| Events as sentences, grouped under a date | [Vercel](https://mobbin.com/screens/a111dca7-48a2-4456-bba7-acec68ff70f0) |
| Small activity strip above the list | [Gumloop](https://mobbin.com/screens/200aea49-95f5-44c3-872d-13ee256af405) |
| Totals in one strip that follow the filters, category changed in the row, Undo afterwards | [Origin](https://mobbin.com/screens/c1ebe916-c8fc-4678-a9df-50ec757a5034) |
| Day headings with a daily total, list beside detail | [Copilot](https://mobbin.com/screens/a5f89ec8-46be-4cb5-b3ce-3b11f3faec6c), [Monarch](https://mobbin.com/screens/6d2ad031-aa5e-48a4-82a4-0eb9aa68e459) |
| Checklist with a count, where only the next step is open | [Better Stack](https://mobbin.com/screens/280299a6-26a7-4c8d-8c4e-1bd6429bca80), [HoneyBook](https://mobbin.com/screens/d345c7a0-0468-49fc-ad35-82b66fe1e7a5) |
| QR code beside short numbered steps, with a way to type the code | [Telegram](https://mobbin.com/screens/8b6bb588-c12b-4915-b0c8-a39292edfd24), [GitLab](https://mobbin.com/screens/3e991df8-5345-40c2-b58b-c1cccc60a2b1) |

| Tabs in place of one long page | Dropbox Dash |
| A list of parts that stays open beside what is being made, with search | Shopify, Twenty |
| Search for everything with Ctrl+K | Vapi |
| Plain groups for technical settings | Notion, Linear |
| Icons and colour on a timeline, quick date choices | Render |

Only the ideas are used. Nothing is copied from these products.

## Rules for every page

1. Start with `ui-head`: the page name, its one main action, and at most one sentence.
2. One main button (`ui-main`) per page. Everything else is plain or quiet.
3. Totals go in one `ui-totals` strip, not a row of cards. Do not put a panel inside a panel.
4. Lists are rows with thin lines. The whole name is readable; numbers line up on the right.
5. State is a word plus a mark (`ui-state`), never colour alone. The accent means picked. Green, yellow and red mean good, needs attention and bad, and nothing else.
6. An action that can be undone happens at once and offers Undo in a `ui-toast`. One that cannot be undone asks first and says what will be lost.
7. An empty page says what will appear there and what to do next. A reading the game did not send shows nothing.
8. Filters stay visible above the list. "No matches" offers to clear them.
9. Plain words, sentence case, no icons without a name. Icons are in `page-icons.js`, one drawing style. Say "Shields", not "SHLD".
10. Everything works by keyboard, keeps focus in place after a redraw, and has a name for screen readers. Touch targets are 44 px on narrow screens. No sideways scrolling at 390 px.
11. The glow behind the page and the cut corners are the only decoration. A drawing shows something real: the pieces of a view, the colours of a maker. Movement is short and respects reduced motion.
12. Show one thing at a time. A long list of ready-made things goes behind a drop-down with a search, and what the player made comes first.

## Navigation

A bar at the top with six parts. **Q** and **E** go to the part before and after, unless you are typing. A part with more pages has a second row.

- **Flight**: Overview, Live readings
- **Screens**: Screens, Phones and tablets, Look and effects, Artwork
- **Logbook**, **Checklists**, **Alerts**
- **Game**: Controls, Connection, Backup

On the right: Search (also Ctrl+K), **Theme**, which is for these pages only, and the state of the game. The bar at the bottom has Previous, Next and Search with their keys (every key that is drawn is also a button: nobody has to use the keyboard), a short tip where a page needs one, Something's wrong, Speak alerts, the version and Check for updates. Under 1100 px the menu is behind a button, and the bottom bar shows no keys.

Alerts take no room when there are none. The page name is in the address (`#logbook`), so Back works and a reload stays put.

## Pages

- **Logbook**: totals strip that follows the filters; filters; sessions grouped by day on the left; the picked session on the right with its totals, ships, places and a timeline written as sentences, each with an icon in the colour of its kind. Quick choices such as 7 days fill in the date filter. Earnings use the same strip and rows, with the category as a menu in the row and Undo. Export is in the header. Deleting is quiet and at the end. **Customize** chooses what the list, a session and the timeline show; the usual choice is short, and hidden lines are counted.
- **Overview**: the ship you are in, a short menu to go on with (up, down, Enter), the wire drawing, and its levels.
- **Alerts and voice**: short named groups, label left and control right. **Set each alert** opens a list with everything else, recordings included.
- **Checklists**: one list at a time, the one for now first. Its name opens a drop-down with search, your own lists on top. It reads as plain lines with what ticks each one in quiet text; Edit brings the fields.
- **Artwork**: pick Backgrounds or Frames. Each maker is a row with a preview, what is in use (Built in or Yours) and its action. Sizes and templates sit beside the upload area, before a picture is chosen.
- **Screens**: everything about what your screens show, in one place. Cockpits and views on the left with your own first, all your screens as they stand on the desk in the middle, and the chosen screen on the right with its pieces.
- **Phones and tablets**: the web address to type, with the QR panel only while adding.
- **Look and effects**: the look of the screens, and the living cockpit.
- **Controls**: plain groups on the left, actions as rows with plain names. The game's own names only when asked for. A second press is needed where the rules say so.
- **Backup**: saving a file is the main action. What is in a file is shown before anything is replaced, and the question comes last.
- **Connection**: a checklist with a count. Finished steps are one line; only the next step is open.
- **Live**: same data, calmer: fewer borders and the most urgent reading first.
