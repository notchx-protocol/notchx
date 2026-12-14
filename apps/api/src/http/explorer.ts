/** A Solana Explorer link; `path` is `tx/<signature>` or `address/<address>`. */
export function explorerUrl(path: string, cluster: string): string {
  const suffix = cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`;
  return `https://explorer.solana.com/${path}${suffix}`;
}
