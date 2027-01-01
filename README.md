# Cashwise

A personal budget tracker. Give each category a monthly budget, log each purchase, and the amount is subtracted from what is left in that category.

The page is `index.html`: HTML, CSS and plain JavaScript, with no build step. `plan.js` works out recurring costs and the daily pace, `moves.js` works out money moved between envelopes and savings goals, `cash.js` draws typed amounts and what is left in each envelope as euro notes and coins, `review.js` adds up the month in review, `sync.js` stores the budget and syncs it through Dropbox, and `sw.js` lets the app open without internet.

The rolling amounts use [NumberFlow](https://github.com/barvian/number-flow) 0.6.2 (MIT). It is pasted in minified, in the first `<script>` of the page, so the app needs nothing else to load. To update it, bundle `import NumberFlow from 'number-flow'` with esbuild (`--bundle --minify --format=iife`) and replace that script.

The card at the top shows what is left this month. Its moving metal is a small WebGL shader in `index.html`. It stops while the card is out of view, stays still when the device asks for reduced motion, and falls back to the still chrome texture without WebGL.

## Where it runs

**On the web:** https://kaspersebastian83-dot.github.io/cashwise/. GitHub Pages publishes `main`, so a merge updates the site. The budget is saved in the browser. After connecting Dropbox, every device shows the same one.

**In Claude:** the same `index.html` also runs as a private Claude artifact and then saves in the artifact's own database, without `sync.js` and without Dropbox. The two do not share entries. A push does not update the artifact; it has to be republished, with `plan.js`, `moves.js`, `cash.js` and `review.js` next to `index.html`.

## Dropbox sync

It works like the sync in [The Stacks](https://github.com/kaspersebastian83-dot/the_stacks) but signs in with its own Dropbox app, whose public key is at the top of `sync.js`. The budget is one file, `cashwise-budget.json`, in that app's folder.

- **Setup, once:** the [Dropbox App Console](https://www.dropbox.com/developers/apps) has to list `https://kaspersebastian83-dot.github.io/cashwise/` under the app's redirect URIs, and `files.content.read` and `files.content.write` have to be on under Permissions.
- **When it syncs:** a second after a change, when the app is opened or comes back into view, and every three minutes while it is visible.
- **How changes are combined:** every record carries the time of its last change (`t`), and the later one wins. Deleted records stay as `{gone, t}`, so a deletion reaches the other devices, while a device that lost its data deletes nothing. If two devices change the same envelope or purchase before syncing, only the later change is kept.
- **Unknown files:** a file the app cannot read is never overwritten.

Run the tests with `node --test`.

## Saved data

| In the browser and Dropbox | In Claude, under `data/users/<id>` | Contents |
| --- | --- | --- |
| `envelopes` | `lists/envelopes` | `name`, `budgets`, `order`, `tint`, and for a savings goal `goal` |
| `purchases` | `lists/purchases` | `cat` (envelope id), `cents`, `what`, `date`, `month`, `at` |
| `settings['recurring:<id>']` | `lists/recurring` | `what`, `terms`, `at` |
| `settings['move:<id>']` | `lists/moves` | `from`, `to` (envelope ids), `cents`, `month`, `at` |
| `settings.main` | `settings` | `currency` |

- Amounts are whole cents.
- `budgets` maps a month (`YYYY-MM`) to an amount. A budget applies from that month until a later month changes it.
- `terms` maps a month to `{cat, cents}`: the envelope a recurring cost comes out of and its amount, from that month until a later one. 0 cents means it has stopped.
- A recurring cost is never written as a purchase. Each month's amount is worked out from its one record, so syncing cannot subtract it twice.
- A move is one record that both envelopes work their amount out from. Syncing cannot apply it twice or to one envelope only. It stays when one of its envelopes is deleted and keeps counting for the other.
- `goal` is `{cents, since}`: the amount to reach and the first month. A goal has empty `budgets` and holds its money across months: all that was moved in, less what was moved out or spent from it as normal purchases.
- Recurring costs and moves sit among the settings because the first version of `sync.js` drops kinds it does not know, and a device may still be running it.
- Budgets restart every month, with no carry-over. Only savings goals keep their money.

Keep these names when editing, or existing entries will stop showing.

## Daily pace

In the current month every envelope shows what is left divided by the days left, today included. Recurring costs are set aside first. It warns when the days after today would get less than three quarters of an even day's amount (`ENOUGH` in `plan.js`).

## Month in review

`#review` shows what each envelope took in the month on screen, next to the month before. It only reads saved data. While a month is running, it is compared with the same number of days of the month before. Recurring costs count in full on both sides, as they do in the envelopes. The first month is shown without a comparison.
