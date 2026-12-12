# Security policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Report them privately through GitHub: **Security → Report a vulnerability** on this repository. We aim to acknowledge reports within 72 hours.

## Secrets

- API keys live only in the server environment (`.env` locally, the hosting provider's secret store in production).
- `.env` files are gitignored; `.env.example` lists the variables without values.
- Commits are scanned for secrets locally (gitleaks pre-commit hook) and in CI (TruffleHog, no live verification).
- If a key is ever committed, rotate it first, then remove it from history.
