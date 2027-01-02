# Cashwise

A personal budget tracker. Give each category a monthly budget, log each purchase, and the amount is subtracted from what is left in that category.

The page is `index.html`: HTML, CSS and plain JavaScript, with no build step. `plan.js` works out recurring costs and the daily pace, `moves.js` works out money moved between envelopes and savings goals, `carry.js` works out what is left at the end of a month and where it goes, `cash.js` draws typed amounts and what is left in each envelope as euro notes and coins, also while that money stands behind the purchase window, `review.js` adds up the month in review and its account statement, `invest.js` works out the investing plan and what money could become, `garden.js` draws the tree under the black card and the jars of the savings goals, `wallet.js` reads what Apple Pay brought and works out learned envelopes and favourites, `bank.js` reads bank statements and finds what is new on them, `sync.js` stores the budget and syncs it through Dropbox, and `sw.js` lets the app open at once and without internet.

The rolling amounts use [NumberFlow](https://github.com/barvian/number-flow) 0.6.2 (MIT). It is pasted in minified, in the first `<script>` of the page, so the app needs nothing else to load. To update it, bundle `import NumberFlow from 'number-flow'` with esbuild (`--bundle --minify --format=iife`) and replace that script.

## The cards

Three cards lie side by side at the top, and the page below belongs to the one in view (`data-kind` on `body`, `deal()` in the page): silver for spending with the envelopes, gold for savings with the goals, black for investing with the years ahead. A swipe or the small cards under it change between them. The app always opens on silver.

- **Pay:** dragged onto an envelope, the card opens its purchase window; the gold card puts money into a goal. Held for about half a second and let go, it opens "Log a purchase". The buttons stay as the other way to do all of this.
- **Scrolling:** sideways is the card's. Down is the card's only while the page is at its top; anywhere else the page scrolls, and the card is picked up by holding it first. Touches are read as touch events, as only those can keep the page from scrolling, and whether a touch is the card's is answered from its first movement on, because iOS decides then. Windows open within `touchend`, because iOS opens its keyboard only for a focus that comes from a touch.
- **The metal** is one small WebGL shader on a canvas that is never shown; each card gets a copy of its picture, the back upside down, and only while it can be seen. `rush` makes the silver one restless when what is left gives clearly less than an even pace, `dull` takes its shine when the month is used up. It stops while the card is out of view, stays still when the device asks for reduced motion, and falls back to the still chrome texture without WebGL.
- **The back** (`rear()`) has three lines that open what they name (a purchase, a move, the investing plan), two figures, and the stripe, which prints the account statement out from under the card. A tap anywhere else turns the card over.

## The tour and the check-in

- **Tour** (`dtour`): four gestures of the card, each drawn in CSS. It opens by itself once on a device, also where a budget already exists, and again from "Tour" at the foot of the page.
- **Evening check-in** (`dcheck`): today's purchases, and whether one is missing. It opens by itself once an evening, when the app is opened or brought back after 8 pm or the hour chosen in it, and at any time from "More". Only closing it in the evening counts as that evening's.
- **The reminder comes from the phone.** The app has no server, so it cannot notify. iOS offers no dependable way for a link or a shortcut to open an app from the Home Screen: `https` links land in Safari, which has its own storage, and reports on the undocumented `webapp://` contradict each other. So the reminder carries no link, and the check-in waits in the app.
- What was seen stays on the device (`cashwise:tour`, `cashwise:checkin-from`, `cashwise:checkin-seen`) and is not synced. `greet()` decides what opens: one window at a time, and never over another window or an address such as `#purchase`.
- `#chin` in the check-in is empty here. Purchases that still need an envelope can be listed in it; its heading shows as soon as it has rows.

## Where it runs

**On the web:** https://kaspersebastian83-dot.github.io/cashwise/. GitHub Pages publishes `main`, so a merge updates the site. The budget is saved in the browser. After connecting Dropbox, every device shows the same one.

**In Claude:** the same `index.html` also runs as a private Claude artifact and then saves in the artifact's own database, without `sync.js` and without Dropbox. The two do not share entries. A push does not update the artifact; it has to be republished, with `plan.js`, `moves.js`, `carry.js`, `invest.js`, `cash.js`, `review.js`, `wallet.js`, `bank.js`, `lang.js` and `fonts/courier-prime.woff2` next to `index.html`.

## Dropbox sync

It works like the sync in [The Stacks](https://github.com/kaspersebastian83-dot/the_stacks) but signs in with its own Dropbox app, whose public key is at the top of `sync.js`. The budget is one file, `cashwise-budget.json`, in that app's folder.

- **Setup, once:** the [Dropbox App Console](https://www.dropbox.com/developers/apps) has to list `https://kaspersebastian83-dot.github.io/cashwise/` under the app's redirect URIs, and `files.content.read` and `files.content.write` have to be on under Permissions.
- **When it syncs:** a second after a change, when the app is opened or comes back into view, and every three minutes while it is visible.
- **How changes are combined:** every record carries the time of its last change (`t`), and the later one wins. Deleted records stay as `{gone, t}`, so a deletion reaches the other devices, while a device that lost its data deletes nothing. Restoring a backup brings back what was deleted after it was made (`restore()`): those records count as changed at that moment, so the deletion is the older change on every device. Anything else that is newer here stays. If two devices change the same envelope or purchase before syncing, only the later change is kept.
- **Unknown files:** a file the app cannot read is never overwritten.

- **Backup:** "Backup" at the foot of the page saves the same file by hand, restores one, and saves the purchases as a CSV table. Restoring merges like a sync: it brings back what is missing and never overwrites a later change.

## Purchases from Apple Pay

An iPhone automation (Shortcuts, "Transaction") writes one small text file per payment into the app's Dropbox folder, next to `cashwise-budget.json`: the amount on the first line, the shop on the second. The file name only has to differ from payment to payment. The shortcut saves through the Dropbox app, so it holds no key.

- **Taking it in:** after each sync `takePaid()` in `sync.js` reads the small files that are not `.json`. Each becomes a tap, `settings['tap:pay-<file id>']`, and the file is deleted once the budget in Dropbox has it. This needs `files.metadata.read`; without it the budget still syncs, and the Dropbox window says what is missing.
- **Its envelope:** a shop that was sorted before goes where its last purchase went, under the name it was given. Digits in the shop's name are ignored, so two branches are one shop. Any other tap waits under "Paid with Apple Pay" and takes nothing out of an envelope.
- **Never twice:** the purchase takes the tap's id, and a tap's `t` is the time of the payment, so whatever was decided about it is later and wins on every device. A tap with the same amount and shop as another one within five minutes, or the same amount as a purchase typed in for that day, is never sorted by itself but asks. Typing in what the phone already brought asks too.
- **Left open:** a missing amount or another currency has to be typed in. Payments online or with the plastic card do not run the automation.

**Favourites** are purchases typed in three times for the same amount within 90 days, and those marked with the star in the edit window. A tap logs one. The star also takes one away for good.

## Bank statements

"Bank statement" under "More" reads one or several CSV files on the device (`bank.js`, `dbank` in the page) and lists what is not in the app yet. Nothing is saved before the button is pressed.

- **Files:** ING's "Umsatzanzeige" (Windows letters, nothing quoted, ten or so lines above the columns) and Trade Republic's "Transaktionsexport". Columns are found by name, so other banks' CSV files mostly work too. PDF, ZIP, CAMT and MT940 do not. The tests use made-up files only; never add a real statement, this repository is public.
- **Never twice:** a line's id comes from its day, amount, name and text, and its purchase takes that id, so an overlapping file changes nothing. Lines are also paired one to one with purchases typed in or brought by Apple Pay: same amount, booked from a day before to seven days after. With a similar name the line is only counted as known, otherwise it is listed as probably staying out. A waiting Apple Pay payment becomes the purchase itself, and gets its amount from the bank if the phone had none. Later Apple Pay payments and typed purchases are checked against what the bank brought.
- **Recurring costs** are taken out by the app already, so their bill stays out: by amount or name, from the second time on without asking.
- **Not spending:** transfers between one's own accounts (Trade Republic as recipient, the owner's name or account number from ING's file, or a pair across two files), and at Trade Republic everything but cards, transfers and fees. Money coming in is only listed as a refund if the shop is known. A purchase and its full refund in one file are both left out, unless the purchase is here already: then the refund is listed, too.
- **Stocks:** lines that say they are for securities are not listed. Any other line with the amount and about the day of a stock noted under Investing is listed as probably staying out, or only counted if it has the stock's name. When a stock is added whose amount a statement already brought as spending, the window says so first.
- **Left open:** a line without an envelope is not saved and comes up again with the next file. A line left out, or a purchase deleted later, also together with its envelope, stays away.

## Tests

`node --test` runs the calculations and the sync. `npm run test:browser` opens the page with a made-up budget (`tests/browser/sample.mjs`) on a phone-sized screen and walks through the main paths; it needs `npm install` once, for Playwright. GitHub runs both on every pull request and on `main` (`.github/workflows/test.yml`).

## Opening and updates

`sw.js` answers from its stored copy of the app, so it opens at once, also on a bad connection. Three seconds later it fetches every file again, and only if all of them arrived and one differs does it replace the stored copy as a whole. The page then offers to reload; otherwise the new version shows the next time the app is opened. A file added to the app has to be added to `FILES` in `sw.js`.

## Languages

Cashwise speaks English and German. It starts in the phone's language, and "Language" at the foot of the page changes it (kept on the device as `cashwise:lang`).

The English texts stay in the code. `lang.js` holds the German for each one, keyed by the English text with `{}` where a value goes. In `index.html`, wrap every text a person reads in `T('...')`, or in T`...` when it contains values; texts written straight into the HTML are translated when the page opens. `tests/lang.test.mjs` fails when a text has no German. `lang.js` must sit next to `index.html`, and `sw.js` lists it so it works offline.

## Saved data

| In the browser and Dropbox | In Claude, under `data/users/<id>` | Contents |
| --- | --- | --- |
| `envelopes` | `lists/envelopes` | `name`, `budgets`, `order`, `tint`, `rest` (the rule for its leftover), for a savings goal `goal`, and `closed` once it is closed |
| `purchases` | `lists/purchases` | `cat` (envelope id), `cents` (negative for a refund), `what`, `date`, `month`, `at`, and `shop` as Apple Pay named it |
| `settings['recurring:<id>']` | `lists/recurring` | `what`, `terms`, `at` |
| `settings['move:<id>']` | `lists/moves` | `from`, `to` (envelope ids), `cents`, `month`, `at`, and `what` when it was a purchase that was not made; for a stock also `date`, and `what` is its name |
| `settings['carry:<month>_<envelope id>']` | `lists/carry` | `cat`, `month`, `to`, `at`, `over` when the month ended over its budget, and `cents` once the envelope is deleted |
| `settings.main` | `settings` | `currency` |
| `settings.income` | `income` | `months`: what comes in each month, from that month until a later one |
| `settings.invest` | `invest` | `months`: what goes to the broker each month, from that month until a later one; `sent`: what was marked as sent for a month; `rate`, `years` and `waitFrom` |
| `settings['tap:<id>']` | `lists/taps` | `paid` (the amount as the phone wrote it), `what`, `at`, `ask` once it must not be sorted by itself |
| `settings['bank:<id>']` | `lists/banks` | a statement line that was left out: `what`, `at`, and `as`, the purchase or `cost:<id>:<month>` it belongs to. Ids with `own-` are fingerprints of the owner's name and account number |
| `settings['fav:<id>']` | `lists/favs` | `cat`, `what`, `cents`, `on`, `at` |
| `settings['wait:<id>']` | `lists/waits` | `cat`, `cents`, `what`, `at`: a purchase that waits a day |

- Amounts are whole cents.
- `closed` is the first month (`YYYY-MM`) an envelope is no longer used. From then on it has no budget and is not shown, unless it still has purchases or moved money in that month. Earlier months stay as they were. Reopening removes the field. A device on an older version ignores it and keeps showing the envelope.
- `budgets` maps a month (`YYYY-MM`) to an amount. A budget applies from that month until a later month changes it.
- `terms` maps a month to `{cat, cents}`: the envelope a recurring cost comes out of and its amount, from that month until a later one. 0 cents means it has stopped. A cost that is due every 3 or 12 months also has `every` and `total` in its term and is set aside in monthly parts that add up to the total; its `cents` is then the rounded-down part, which is what an older version takes out.
- A recurring cost is never written as a purchase. Each month's amount is worked out from its one record, so syncing cannot subtract it twice.
- A move is one record that both envelopes work their amount out from. Syncing cannot apply it twice or to one envelope only. It stays when one of its envelopes is deleted and keeps counting for the other.
- `goal` is `{cents, since}`: the amount to reach and the first month, with `by` (a month) when it has a date. A goal has empty `budgets` and holds its money across months: all that was moved in, less what was moved out or spent from it as normal purchases.
- A carry-over choice says where the money left in envelope `cat` at the end of `month` goes: `to` is the same envelope or a savings goal, and it arrives in the month after. There is one record per envelope and month, so two devices cannot carry it twice. The amount is not stored but worked out from that month, so a purchase added or changed there later still counts. Only when the envelope is deleted is the amount written down, as `cents`, so that the goal keeps it.
- `rest` maps a month (`YYYY-MM`) to where the leftover goes from that month until a later one: the envelope's own id, a savings goal, `invest`, or `ask` to ask every month. The first answer to the leftover question is saved as the rule, and "Left at month's end" in the envelope's window changes it. What a rule carries is worked out (`auto` in `carry.js`) and never written. A choice for a single month comes before the rule. When the goal it points to is deleted or closed, what it already put there is written down as choices, and the app asks again. A device on an older version ignores `rest` and keeps asking.
- A choice with `over` belongs to a month that ended over its budget. With `to` set to the envelope, the missing amount comes out of its next month; with an empty `to`, the next month starts fresh. This is asked every time and has no rule. An older version carries nothing for it.
- Income is only compared with the budgets. It fills no envelope.
- Recurring costs, moves and carry-over choices sit among the settings because the first version of `sync.js` drops kinds it does not know, and a device may still be running it.
- Budgets restart every month. Money left over, or missing, is carried only once there is a rule or a choice for it; until then the app asks. At the start of a month a note says once per device what the rules did (`cashwise:carried`).

Keep these names when editing, or existing entries will stop showing.

## Investing

The app moves no money and knows no broker. It holds a plan and counts what was marked as sent.

- The monthly amount is planned before the budgets: income is compared with the budgets and this amount together.
- What is invested on top is a move, or a carry-over choice, whose `to` is `invest` instead of an envelope. It leaves its envelope like any other move. A device on an older version shows it as going to a deleted envelope.
- "Sent" writes the month's whole amount, the monthly one and what came on top, into `sent`. "Invested so far" is the sum of `sent` and of the stocks bought now and then.
- **Stocks bought now and then** ("Add stock" under the black card, `dstock`) are moves whose `to` is `stock`, with the day as `date`. They count as invested at once, on top of the plan: they neither tick off a month nor change what it asks for, and the years ahead do not take them for something that comes every month. `from` is empty for extra money, which touches no envelope. It can also be an envelope or goal, never for more than it holds, or `invest` for money that was waiting to be invested, which then no longer waits. A device on an older version shows such a move as going to a deleted envelope and leaves it out of the invested total. In euros, the stock's own notes and coins fall from the card into the pot (`plant()` in `garden.js`), at most nine.
- A purchase that is not made can be saved or invested instead. "Not bought" stands next to "Log a purchase", and in the purchase window next to "Wait a day"; both lead to the purchase window with "Save it" and "Invest it" (`skipping` in the page). It writes a move from the envelope the purchase would have come out of, to a savings goal or to `invest`, with `what` when a description was typed. It can't be more than the envelope still holds. A move to `invest` can only be deleted.
- From the amount in `waitFrom` (100 unless changed) the purchase window offers to wait a day. A waiting purchase takes nothing out of its envelope. It is then bought, saved or invested instead, or dropped. If Apple Pay or a statement brought the same amount since it was put off, "Buy it" says so first.
- After a month with money left, the leftover window offers to lower that budget by half of what was left, in whole fives, and to raise the monthly amount by the same. Stopping a recurring cost with "Invest it instead" does the same with its monthly part, and a rise in income offers half of the rise.
- The Investing window draws the years ahead (`years()`): what is paid in and what it could grow to, from what was invested so far, the monthly amount and the average of what went in on top. It uses the same `rate` and `years`, and follows what is typed before it is saved.
- Under the black card the same numbers are a tree (`drawTree()`, drawn by `garden.js` on a canvas). Its wood is the money paid in, its leaves are the possible growth, so at "Today" it only has buds: the app does not know what the investments are really worth. The size of the wood follows the order of magnitude (`woodOf`), so that the first payment shows and twenty years still fit, and it does not depend on the plan. Without a plan there is a seed, and a tap on it opens the plan. Marking a month as sent lets coins fall from the card into the soil before the tree grows.
- A savings goal is a jar with up to 49 coins (`coinsOf`): a share of the goal, not real denominations. It is empty only without money and full only once the goal is reached.
- The purchase window says what the typed amount could become: it grows by `rate` percent a year for `years` years (5 and 20 unless changed). That is an assumption, and the app says so.

## Daily pace

In the current month every envelope shows what is left divided by the days left, today included. Recurring costs are set aside first. It warns when the days after today would get less than three quarters of an even day's amount (`ENOUGH` in `plan.js`).

## Month in review

`#review` is an account statement, as the printers at German banks type it. It only reads saved data.

- **Page 1** shows what each envelope took in the month on screen, next to the month before. While a month is running, it is compared with the same number of days of the month before. Recurring costs count in full on both sides, as they do in the envelopes. The first month is shown without a comparison. It also counts the days without a purchase, up to today while the month is running; a refund is not a purchase.
- **Page 2** lists every entry (`statement` in `review.js`). Its closing balance is what the card shows as left. Purchases dated ahead come after it, with what is left after them, and then that is what the card shows. Moves between two envelopes of the month change no balance and are left out. Purchases from a savings goal are listed apart, because that money was not in the balance.

The typewriter face is [Courier Prime](https://github.com/quoteunquoteapps/CourierPrime) (SIL Open Font License, `fonts/LICENSE.txt`), cut down to Latin letters. The page asks for it only when the statement is opened, so the first screen does not wait for it.
