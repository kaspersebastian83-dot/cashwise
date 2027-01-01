# Cashwise

A personal budget tracker. Give each category a monthly budget, log each purchase, and the amount is subtracted from what is left in that category.

The page is `index.html`: HTML, CSS and plain JavaScript, with no build step. `sync.js` stores the budget and syncs it through Dropbox, and `sw.js` lets the app open without internet.

The rolling amounts use [NumberFlow](https://github.com/barvian/number-flow) 0.6.2 (MIT). It is pasted in minified, in the first `<script>` of the page, so the app needs nothing else to load. To update it, bundle `import NumberFlow from 'number-flow'` with esbuild (`--bundle --minify --format=iife`) and replace that script.

The card at the top shows what is left this month. Its moving metal is a small WebGL shader in `index.html`. It stops while the card is out of view, stays still when the device asks for reduced motion, and falls back to the still chrome texture without WebGL.

## Where it runs

**On the web:** https://kaspersebastian83-dot.github.io/cashwise/. GitHub Pages publishes `main`, so a merge updates the site. The budget is saved in the browser. After connecting Dropbox, every device shows the same one.

**In Claude:** the same `index.html` also runs as a private Claude artifact and then saves in the artifact's own database, without `sync.js` and without Dropbox. The two do not share entries. A push does not update the artifact; it has to be republished.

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
| `envelopes` | `lists/envelopes` | `name`, `budgets`, `order`, `tint` |
| `purchases` | `lists/purchases` | `cat` (envelope id), `cents`, `what`, `date`, `month`, `at` |
| `settings.main` | `settings` | `currency` |

- Amounts are whole cents.
- `budgets` maps a month (`YYYY-MM`) to an amount. A budget applies from that month until a later month changes it.
- Budgets restart every month, with no carry-over.

Keep these names when editing, or existing entries will stop showing.
