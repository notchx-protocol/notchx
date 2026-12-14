/**
 * Cyrillic and Greek capitals that render like Latin ones, the letters copycat tickers borrow.
 * Applied after upper-casing, so lower-case look-alikes are covered too.
 */
const LOOK_ALIKES: Readonly<Record<string, string>> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  З: '3',
  І: 'I',
  Ј: 'J',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Ѕ: 'S',
  Т: 'T',
  У: 'Y',
  Х: 'X',
  Ү: 'Y',
  Ԁ: 'D',
  Ԛ: 'Q',
  Ԝ: 'W',
  Α: 'A',
  Β: 'B',
  Ε: 'E',
  Ζ: 'Z',
  Η: 'H',
  Ι: 'I',
  Κ: 'K',
  Μ: 'M',
  Ν: 'N',
  Ο: 'O',
  Ρ: 'P',
  Τ: 'T',
  Υ: 'Y',
  Χ: 'X',
};

/** Characters that render as nothing or as blank space. */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{White_Space}]/gu;

/**
 * The ticker as a reader sees it: compatibility forms folded (fullwidth letters), invisible
 * and space characters removed, upper case, and Cyrillic or Greek look-alikes read as Latin.
 * Two symbols with the same key look the same, so they claim the same ticker.
 */
export function tickerKey(symbol: string): string {
  const upper = symbol.normalize('NFKC').replaceAll(INVISIBLE, '').toUpperCase();
  return Array.from(upper, (char) => LOOK_ALIKES[char] ?? char).join('');
}
