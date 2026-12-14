import { METHODOLOGY_VERSION } from '@notchx/grading';

/** Attribution and disclaimer, sent with every data response. */
export const META = {
  source:
    'Onchain market data from GeckoTerminal via the Coingecko API (https://www.coingecko.com/en/api)',
  disclaimer: `Grades, scores and rating actions are computed by NotchX (methodology ${METHODOLOGY_VERSION}). They are not Coingecko data and not investment advice.`,
} as const;
