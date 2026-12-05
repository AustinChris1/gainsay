# Gainsay site

The landing page, live console and docs for Gainsay. Live at https://gainsay-three.vercel.app. See the [root README](../README.md) for the project.

```bash
pnpm install
pnpm dev          # syncs ../deployments into src/data, then starts Next.js
```

`OPERATOR_PRIVATE_KEY` in `.env.local` (a testnet key) enables the live console's replay buttons. Without it the site is read-only.
