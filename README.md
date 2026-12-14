# PrintIQ

**A quoting workbench for small-batch 3D printing, built for WishKindle.**

## Background

WishKindle is a design studio in Zug that makes personalised gifts and small-batch products. With 3D printing, a customer’s idea can become anything from a single keepsake to a batch of custom keyrings. Even similar-looking orders can differ in how much material, machine time and hands-on work they need.

## The need and challenge

WishKindle needs a consistent way to turn a custom request into a quote. Pricing from filament alone misses electricity, printer costs, labour, packaging and potential reprints. Delivery adds a separate cost. The challenge is to account for those costs without making each quote a spreadsheet exercise, and to keep a record of the assumptions behind the price.

## The solution

PrintIQ takes an order from product details to an estimated cost and suggested selling price in CHF. It has two screens:

- **New Quote:** Choose available filaments, estimate material usage and print time, and see an itemised cost breakdown with electricity shown separately. Compare order totals and per-unit prices for pickup and shipping. Try a different quantity, material mix or margin before saving, or enter an agreed selling price.
- **Data & Settings:** Maintain materials, equipment, print jobs and costing settings through CSV import and export. Only filaments marked **In use** or **New** appear in the quote picker.

Once reviewed, a quote can be approved and saved as a read-only record in Print Jobs, including the inputs and rates used. Nothing is sent to the customer.

**Example:** For 20 keyrings at 5 g each, a 70/30 mix needs 70 g of one filament and 30 g of the other. Enter print hours to estimate machine and electricity costs. If delivery is needed, enter postage to see the shipped price alongside the pickup price.

## How it can help WishKindle grow

Using the same costing method for a one-off gift and a larger batch makes it easier to compare options, spot costs that would otherwise be missed, and explain why prices differ. Saved quotes give WishKindle a reference when customers reorder or material prices change. Over time, those records could help the studio refine its estimates by comparing quoted costs with actual production costs. That comparison is a future opportunity, not a feature in the current app.

*Course context: The Gen Academy’s Mastering Agentic AI, Week 1 (Path C).*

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
