/** A Solscan link; `path` is `tx/<signature>` or `account/<address>`. */
export function explorerUrl(path: string, cluster: string): string {
  const suffix = cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`;
  return `https://solscan.io/${path}${suffix}`;
}
