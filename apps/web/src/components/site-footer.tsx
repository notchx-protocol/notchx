export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-white/10">
      <div className="mx-auto grid max-w-6xl gap-3 px-6 py-8 text-xs text-zinc-500">
        <p>
          Onchain market data via GeckoTerminal.{' '}
          <a
            href="https://www.coingecko.com/en/api/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-zinc-300 underline-offset-4 hover:underline"
          >
            Powered by Coingecko API
          </a>
          .
        </p>
        <p>
          Grades, scores and rating actions are computed by NotchX (methodology notchx-v1). They are
          not Coingecko data and not investment advice.
        </p>
      </div>
    </footer>
  );
}
