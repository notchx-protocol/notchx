import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { TokenLogo } from './token-logo.tsx';

describe('TokenLogo', () => {
  it.each([
    ['wXMR', 'WX'],
    ['$WIF', 'WI'],
    ['善绵绵', '善绵'],
    ['X', 'X'],
    ['🚀', '?'],
  ])('shows %s as %s when there is no logo', (symbol, letters) => {
    expect(renderToStaticMarkup(<TokenLogo src={null} symbol={symbol} />)).toContain(
      `>${letters}</text>`,
    );
  });

  it('shows the logo when there is one', () => {
    const markup = renderToStaticMarkup(
      <TokenLogo src="https://assets.geckoterminal.com/logo" symbol="CATE" />,
    );

    expect(markup).toContain('src="https://assets.geckoterminal.com/logo"');
    expect(markup).not.toContain('<text');
  });
});
