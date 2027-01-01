# Cashwise

A personal budget tracker. Give each category a monthly budget, log each purchase, and the amount is subtracted from what is left in that category.

The whole app is one file, `index.html`: HTML, CSS and plain JavaScript, with no build step.

The rolling amounts use [NumberFlow](https://github.com/barvian/number-flow) 0.6.2 (MIT). It is pasted in minified, in the first `<script>` of the page, so the app needs nothing else to load. To update it, bundle `import NumberFlow from 'number-flow'` with esbuild (`--bundle --minify --format=iife`) and replace that script.

## Where it runs

The app runs as a private Claude artifact. It saves through two features that claude.ai gives the page: `user` (who is signed in) and `db` (the artifact's database).

Opened anywhere else, such as from disk or GitHub Pages, the page loads but shows "Your budget can only be saved when you are signed in to Claude" and cannot create envelopes or log purchases. Running it elsewhere needs a different place to store data; that code is in `connect()` and `watchBuys()`, and in the `set`, `delete` and `get` calls in the save handlers.

Pushing to this repository does not update the live app. The artifact has to be republished with the new `index.html`. That replaces the page and keeps the saved data.

## Saved data

Each person's data is stored under `data/users/<id>`:

| Path | Contents |
| --- | --- |
| `lists/envelopes` | `name`, `budgets`, `order`, `tint` |
| `lists/purchases` | `cat` (envelope id), `cents`, `what`, `date`, `month`, `at` |
| `settings` | `currency` |

- Amounts are whole cents.
- `budgets` maps a month (`YYYY-MM`) to an amount. A budget applies from that month until a later month changes it.
- Budgets restart every month, with no carry-over.

Keep these names when editing, or existing entries will stop showing.
