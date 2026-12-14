# PrintIQ

**A quoting workbench for small-batch 3D printing, built for WishKindle.**

## Why I built it

How much should I quote for 20 personalised keyrings? Knowing the filament cost is a start, but the price also needs to cover machine time, electricity, labour, packaging and the possibility of reprints. If the customer wants delivery, I also need to see what postage changes.

I built PrintIQ for that decision. It turns the details of one order into a cost breakdown and a suggested selling price in CHF. I can try a different quantity, filament mix or target margin on the same screen, then save the version I’ve reviewed. This was my Week 1, Path C project for The Gen Academy’s *Mastering Agentic AI* course.

## What the app does

- **New Quote:** Four columns take an order from product details to material and effort estimates, cost breakdown and selling price. Choose eligible filaments, enter expected weight and print time, and see electricity separately from other machine costs. Compare order totals and per-unit prices with and without shipping. Shipped totals stay pending until you enter postage. You can also enter an agreed selling price.
- **Data & Settings:** Manage materials, equipment, print jobs and calculation settings. Import or download CSVs and mark filaments as **In use**, **New** or **Used fully**. Only the first two appear in the quote picker.
- **Review before saving:** Approving a quote saves a read-only snapshot in Print Jobs, including the inputs and rates used. Later edits to the material list won’t change an approved quote. Saving doesn’t send anything to the customer.

**Example:** For 20 keyrings at 5 g each, a 70/30 split gives 70 g and 30 g of the two filaments. Enter the estimated print hours to factor in machine and electricity costs. Add postage only if you want a shipped option. PrintIQ doesn’t estimate purge waste or look up carrier rates.

## Where to start in this repository

| Folder | What’s inside |
| --- | --- |
| [`data/`](data/) | Start here to understand the inputs: four sample CSVs for Materials, Equipment Costs, Print Jobs and Settings. These are example values, not live business records. |
| [`web/`](web/) | The two screens, styling and the calculation code that runs in your browser. |
| [`worker/`](worker/) | The server code that controls access, checks calculations and saves approved quotes. |
| [`drizzle/`](drizzle/) | Two SQL setup files that create the database tables in Cloudflare D1: one for saved workspace data and one for access roles. It’s setup code, not a folder of actual quotes or CSVs. Leave it alone unless you’re changing database setup. |
| [`scripts/`](scripts/) | Commands to build the app and test imports, pricing, table layout and quote saving. |
| [`.openai/`](.openai/) | An example hosting configuration. The live site’s settings and secrets are not in this repo. |

The four CSVs are the import and export format. The hosted app saves its working copy in D1. It does not need Google Drive access or write changes back to Drive.

## Build and run the automated checks

Use Node.js 24 and Bash. The checks use sample data and an in-memory database; these commands do not start or publish a website.

```sh
cp .openai/hosting.example.json .openai/hosting.json
bash scripts/build.sh
node scripts/validate-artifact.mjs
node scripts/test-worker.mjs ./data
node scripts/test-import.mjs
node scripts/test-table-layout.mjs
node scripts/test-power.mjs
```

For hosting, the app uses a Cloudflare-compatible Worker with a D1 binding and trusted sign-in at the hosting layer. On OpenAI Sites, configure the project ID and D1 binding, set `PRINTIQ_OWNER_EMAIL` as a server-only setting, and set `PRINTIQ_APP_ORIGIN` to the deployed HTTPS origin. Don’t expose the Worker through an origin that trusts sign-in headers supplied by visitors. Keep deployment settings and secrets out of Git.
