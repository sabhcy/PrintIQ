# PrintIQ

Two-screen 3D-print quoting workbench: **New Quote** for editable what-if pricing, **Data & Settings** for the Materials, Equipment, Print Jobs and Settings tables. Approved internal quotes write protected snapshots to Print Jobs. Nothing is sent to customers.

## Source structure
- `web/`: browser UI and cost calculator
- `worker/`: authenticated storage, quote calculations and persistence
- `drizzle/`: D1 schema setup
- `scripts/`: build and test commands
- `data/`: synthetic CSV examples only

The hosted build target is a Cloudflare-compatible Worker ESM with a D1 binding and a trusted identity provider at the edge. Do not expose an origin accepting client-supplied identity headers. For an owner-private OpenAI Sites deployment, configure its project ID, D1 binding and server-only `PRINTIQ_OWNER_EMAIL`. Set `PRINTIQ_APP_ORIGIN` to the HTTPS origin that serves the app. Do not commit personal values or the generated hosting manifest.

## Local build and automated checks
Use Node 24 and Bash. Test code uses in-memory SQLite and synthetic inputs; it does not deploy a site.

```sh
cp .openai/hosting.example.json .openai/hosting.json
bash scripts/build.sh
node scripts/validate-artifact.mjs
node scripts/test-worker.mjs
node scripts/test-import.mjs
node scripts/test-table-layout.mjs
node scripts/test-power.mjs
```

No Drive access is required. CSV imports populate the private workspace; exports are separate copies. Supported statuses: in use, new, and used fully. The Started template contains example prices and must not be used as actual business data. Google Drive, personal data and production quotes are excluded from this bundle.

### Print Jobs export
The on-screen columns match the exported `print_jobs.csv`. Pricing columns show CHF per order or per unit, with and without shipping. No-shipping quotes leave shipped amounts and postage blank. Older CSVs are accepted and upgraded on import, with retired fields omitted. `snapshot_json` holds the approved calculation inputs, rates, overrides and quote history. Save quotes in New Quote; do not edit approved records in the CSV.
