/**
 * NotchX's seed wallets, one bet each per season, devnet only. The first six seed each season;
 * the top-up wallets keep its odds in standing order. apps/web labels them, and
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
]);
