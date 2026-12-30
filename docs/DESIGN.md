# Page design

This covers the pages around the touch screens: navigation, Live, Logbook, Touch screens, Cockpit builder, Situations, Checklists, Alerts and voice, Artwork, Controls, Connection, and the pages for paired devices. Cockpit screens have their own look and are not covered.

The pages should feel like the calm back office of the cockpit: warm near-black, warm white, one font, thin lines. The screens are the show. Use the parts in `public/ui.css`. Add a part there only when two pages need it.

## Where the ideas come from

| Idea | Seen in |
|---|---|
| Grouped sidebar with short headings, status at the bottom | [Buffer](https://mobbin.com/screens/79315ae7-1468-487a-ac2f-6691b937f3d2), [Toggl Track](https://mobbin.com/screens/4d85096e-2ae9-433a-b34b-1ec04a8ce4ee) |
| Events as sentences, grouped under a date | [Vercel](https://mobbin.com/screens/a111dca7-48a2-4456-bba7-acec68ff70f0) |
| Small activity strip above the list | [Gumloop](https://mobbin.com/screens/200aea49-95f5-44c3-872d-13ee256af405) |
| Totals in one strip that follow the filters, category changed in the row, Undo afterwards | [Origin](https://mobbin.com/screens/c1ebe916-c8fc-4678-a9df-50ec757a5034) |
| Day headings with a daily total, list beside detail | [Copilot](https://mobbin.com/screens/a5f89ec8-46be-4cb5-b3ce-3b11f3faec6c), [Monarch](https://mobbin.com/screens/6d2ad031-aa5e-48a4-82a4-0eb9aa68e459) |
| Checklist with a count, where only the next step is open | [Better Stack](https://mobbin.com/screens/280299a6-26a7-4c8d-8c4e-1bd6429bca80), [HoneyBook](https://mobbin.com/screens/d345c7a0-0468-49fc-ad35-82b66fe1e7a5) |
| QR code beside short numbered steps, with a way to type the code | [Telegram](https://mobbin.com/screens/8b6bb588-c12b-4915-b0c8-a39292edfd24), [GitLab](https://mobbin.com/screens/3e991df8-5345-40c2-b58b-c1cccc60a2b1) |

Only the ideas are used. Nothing is copied from these products.

## Rules for every page

1. Start with `ui-head`: the page name, its one main action, and at most one sentence.
2. One main button (`ui-main`) per page. Everything else is plain or quiet.
3. Totals go in one `ui-totals` strip, not a row of cards. Do not put a panel inside a panel.
4. Lists are rows with thin lines. The whole name is readable; numbers line up on the right.
5. State is a word plus a mark (`ui-state`), never colour alone. Blue means picked. Green, yellow and red mean good, needs attention and bad, and nothing else.
6. An action that can be undone happens at once and offers Undo in a `ui-toast`. One that cannot be undone asks first and says what will be lost.
7. An empty page says what will appear there and what to do next. A reading the game did not send shows nothing.
8. Filters stay visible above the list. "No matches" offers to clear them.
9. Plain words, sentence case, no icons without a name. Say "Shields", not "SHLD".
10. Everything works by keyboard, keeps focus in place after a redraw, and has a name for screen readers. Touch targets are 44 px on narrow screens. No sideways scrolling at 390 px.
11. No gradients, glow, blur or decoration. Movement only shows a change, under 200 ms, and respects reduced motion.

## Navigation

A sidebar 13.5rem wide. Under 1100 px it becomes a menu button in a top bar.

- **Play**: Live, Logbook
- **Screens**: Touch screens, Cockpit builder, Situations, Checklists, Alerts and voice, Artwork
- **Game**: Controls, Connection, Backup
- At the bottom: game connection as a word and mark, Speak alerts, version and Check for updates.

Alerts take no room when there are none. The page name is in the address (`#logbook`), so Back works and a reload stays put.

## Pages

- **Logbook**: totals strip that follows the filters; filters; sessions grouped by day on the left; the picked session on the right with its totals, ships, places and a timeline written as sentences. Earnings use the same strip and rows, with the category as a menu in the row and Undo. Export is in the header. Deleting is quiet and at the end.
- **Situations**: one row per situation, one column per screen, with the current situation marked "Now". Below 900 px, pick a screen first and see its situations as rows. Changes save at once with Undo.
- **Alerts and voice**: the basics in one panel; **Set each alert** opens a list with everything else, recordings included.
- **Artwork**: pick Backgrounds or Frames. Each maker is a row with a preview, what is in use (Built in or Yours) and its action. Sizes and templates sit beside the upload area, before a picture is chosen.
- **Touch screens**: Your screens first, each showing where it is open. Then devices, with the QR panel only while adding.
- **Controls**: filter and groups on the left, actions as rows. A second press is needed where the rules say so.
- **Backup**: saving a file is the main action. What is in a file is shown before anything is replaced, and the question comes last.
- **Connection**: a checklist with a count. Finished steps are one line; only the next step is open.
- **Live**: same data, calmer: fewer borders and the most urgent reading first.
