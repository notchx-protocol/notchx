/**
 * NotchX's seed wallets, one bet each per season, devnet only. The first six seed each season;
 * the top-up wallets keep its odds in standing order; the crowd wallets bet small amounts
 * through the betting window. apps/web labels them, and
 * apps/engine/src/seed-book.ts refuses to sign with a wallet missing here.
 */
export const NOTCHX_SEEDS: ReadonlySet<string> = new Set([
  '3FPgFXX6tfbGyMcA9m9kJ2CFaF79z21SzroDMVJCvVGj',
  '6BSyRrXCpbfMeaU4fuZdisXSMSwRYG9rjsiXt7eR4qou',
  '7hgLJVeRPdaXQCExKAJ7QVqwVFpsHCfZCLVTBrFdw7v1',
  'GYkXArNmgtirtcwwcHXGjVw4JhQj2wZx3AMMB46NReoD',
  'Bj75rF28aT2ea1Ye7vyQGSH1abHV1KDg3VDhmfCtihze',
  '6KBrr37aJq9j46knzyy5GCTJGDU6ozekgQKbYcpNnGCV',
  // Top-up wallets.
  'Bqpg9Xi5LG9KQpEphuUPp5BSasZCeBEemQBVcLxw1LBm',
  '64Dy84i4C7Webip6Mp1Hsbuk4Wt9qU43dxM6cZ6cRd1p',
  'DL4URKEan7g7pd46xUBFvaQB91fGMHUaozBn1CRz8J7p',
  '9PtJ2PYb7vAKXaxGqMVbCP4LkMx811uG9XKrYTiAzcig',
  'GygMnu6X5RyoeE6nr8exRmjPVCY6a7RTFvhL2AWAQE18',
  '5kHvSshskrJhWMjdPnA6azvbCuvBv9xdcHwkR8yTfBo3',
  // Season 1's first top-ups, from before the wallets above.
  '7738JzKtWhJPgVHT2m9eRh69ETUtnz7PwCCXDUzyvoS9',
  '2GVeHhT43jP79LNC1Ut6UFp9uZDKrwAvedUmJvHMSiYb',
  // Crowd wallets, derived from and funded by MY_WALLET_PK: small bets through each season's
  // betting window.
  '6M7ZiiW38Kawc3KAM1XvThbcBDSRhKNukcEwtXX9zbJU',
  '26iHL4VyXNP48H6mDkHzYqRqmfUHhipqjVSeyGTDFvp7',
  'GoZLN1WQqvcwEEPeyRbHHkTNzrm2UhncubayJZnef7ky',
  '9ipvdjv2reoskyAuU6oLJu2JKa7o63mn3voT4tV7Shkn',
  'BfbSdrmP8PsfKmMNHCdT3S6vo7V2jGscfLMkdX6LQd6o',
  '2ZhX3UwzqqzKowGoFr4qRJBdyFGZQ4EpSxCDZgoG5f8d',
  '7G2xKc88iMMtoAdfSdfTAMcHSJ9XKJWUDNkxy7UFo2PD',
  '4HAjuVaDte2fooeBW4DTq2pzCFnNcWq2GHf1yH9RMWeF',
  '2sgRxQjXozmeoYDNjY9GgqBaM91fFQfnKy9dPvat9eKa',
  '7FoNfHxwqhnp81dRZhRTugFpWeGWEAXAhbazBo9kygjJ',
  '5gkzX3rpRWeEfhwqYgMZWR16vGpGpKa1hGv4VQpRgazr',
  '26TS7YWk3JZp9DMkUX6DixAFAvdR3RsMprADuHfXCdDf',
]);

/**
 * NotchX's six reference agents, agent-1 to agent-6 in compose.yaml. apps/engine/src/seed-book.ts
 * keeps them able to pay each season's entry fee; apps/web/src/lib/reference-agents.ts names them.
 */
export const NOTCHX_AGENTS: readonly string[] = [
  '9E3k2K4XAky9C4aN5QF3ncMmFHPSdio8bBm6XKAUEnnY',
  '3idBt6B1iPa1Gv7BvzxjZ3ANUffkcZkipHv6fPnya8ym',
  'Fvxonimv6BjvD9TrYxQAQxZp83dAxziuJsZ3Us55X7oq',
  '9dGi8DPC3BNdf31zN6AYwrKpNp7Ux8wWQkHyJnRrRdDm',
  'BPqF5iFvUMA3Z11BDq7atwm2KjFc5B6AKGJEj6uuk6Db',
  'GJHVWPkxvLSQimXRjvUV4N82KfGqiX7LoNrNtPSMgeas',
];
