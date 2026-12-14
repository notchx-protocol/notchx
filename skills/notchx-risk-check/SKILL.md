---
name: notchx-risk-check
description: Check a Solana token's NotchX risk grade (AAA to D) before buying, swapping into, listing or recommending it. Use whenever an agent is about to act on a Solana mint address, especially a long-tail or newly launched token. Read-only, no API key, no wallet and no private key needed.
---

# NotchX risk check

NotchX grades actively traded Solana long-tail tokens from **AAA to D** every hour, from Coingecko
API market data, and commits every rating run on Solana. This skill asks NotchX for one verdict before
you act on a token. It never needs a key, a wallet or a signature.

## When to use

Before any action that puts money or trust into a Solana token: a buy, a swap into it, a listing, an
airdrop claim that needs a deposit, or a recommendation to a user. Use the token's **mint address**,
never its ticker: tickers are not unique and copycats reuse them.

## The check

```sh
curl -fsS "https://api.notchx.site/v1/check/MINT_ADDRESS?min=BBB"
```

`min` is the worst grade you accept, from `AAA` to `D`. The default is `BBB`, the lowest investment
grade. Ask your user for their own threshold once and keep it.

The response:

```json
{
  "verdict": "pass",
  "reasons": [],
  "minimum": "BBB",
  "rating": {
    "symbol": "EXAMPLE",
    "grade": "A",
    "score": 74.2,
    "caps": [],
    "flags": [],
    "runId": 812,
    "asOf": "2026-12-14T06:00:00.000Z"
  },
  "attestation": { "address": "...", "explorerUrl": "https://explorer.solana.com/address/..." },
  "links": { "token": "https://app.notchx.site/token/MINT_ADDRESS" },
  "meta": { "source": "...", "disclaimer": "..." }
}
```

## Rules

1. **Act only on `"verdict": "pass"`.** Anything else means stop and tell the user why.
2. **Fail closed.** A network error, a timeout, a non-200 status or a body you cannot parse is a
   `fail`. Never fall back to buying without a grade.
3. Explain a `fail` with its `reasons`:
   - `not_rated`: NotchX has never graded this mint. Unknown is not safe.
   - `not_in_latest_run`: the token left the rated universe (its volume or liquidity fell, or it was
     dropped as a copycat), so its last grade is stale.
   - `below_minimum`: the grade is worse than `min`. Name the `caps` (for example `honeypot`,
     `freeze_authority_active`, `thin_liquidity`) and `flags`: they say what the risk is.
4. Show the user the grade, the token link (`links.token`) and `meta.disclaimer`. Keep the
   attribution in `meta.source` when you repeat the data.
5. A grade describes market and contract risk from on-chain data. It is **not investment advice** and
   not a promise about the price. Never present a `pass` as a reason to buy, only as the absence of
   the red flags NotchX checks.
6. Re-check before every action. Grades change every hour.

## Verify without trusting the API

Every graded token also holds a Solana Attestation Service attestation of its grade, valid for three
hours after its run. `attestation.explorerUrl` opens it on Solana Explorer. To read it straight from
Solana, see "Read a grade on Solana" at https://app.notchx.site/developers.

## Errors

- `400 {"error":"invalid_address"}`: the mint is not a base58 Solana address. Do not retry with a
  ticker.
- `400 {"error":"invalid_min"}`: `min` must be one of `AAA AA A BBB BB B CCC CC C D`.
- Responses are cached for 60 seconds. There is no API key during the beta; be polite and check once
  per decision, not in a loop.
