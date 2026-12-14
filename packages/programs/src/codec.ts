import { getAddressEncoder, getBase64Encoder } from '@solana/kit';

import type { Address, ReadonlyUint8Array } from '@solana/kit';

export const SYSTEM_PROGRAM = '11111111111111111111111111111111' as Address;

export const addressBytes = (value: Address): ReadonlyUint8Array =>
  getAddressEncoder().encode(value);

/** Decodes a base64 account data field from a JSON-RPC response. */
export function accountBytes(base64: string): Uint8Array {
  return Uint8Array.from(getBase64Encoder().encode(base64));
}

/**
 * Decodes stored accounts, such as the rows apps/chain indexes, with one of this package's
 * decoders; the ones it doesn't recognise are left out.
 */
export function decodeAccounts<T>(
  accounts: readonly { readonly address: string; readonly data: Uint8Array }[],
  decode: (account: Address, data: Uint8Array) => T | undefined,
): T[] {
  return accounts.flatMap(({ address, data }) => decode(address as Address, data) ?? []);
}

/** Whether `data` starts with an Anchor account discriminator. */
export function hasDiscriminator(data: Uint8Array, discriminator: readonly number[]): boolean {
  return discriminator.every((byte, index) => data[index] === byte);
}

/** Everything an error says about itself: message, fields and causes. */
function errorText(error: unknown, depth = 0): string {
  if (!(error instanceof Error)) {
    return JSON.stringify(error, (_, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
  }
  const own = errorText(Object.fromEntries(Object.entries(error)), depth + 1);
  return depth < 3 ? `${error.message} ${own} ${errorText(error.cause, depth + 1)}` : own;
}

// Kit returns RPC numbers as bigints, which `errorText` writes as strings.
const CUSTOM_ERROR = /"Custom":"?(\d+)|custom program error: (0x[\da-f]+|#?\d+)/i;

/** The custom program error code in a failed transaction, from any layer of the error. */
export function customErrorCode(error: unknown): number | undefined {
  const match = CUSTOM_ERROR.exec(errorText(error));
  const code = match?.[1] ?? match?.[2];
  return code === undefined ? undefined : Number(code.replace('#', ''));
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Bytes of a lowercase hex string of exactly `length` bytes. */
export function fromHex(text: string, length: number): Uint8Array {
  if (text.length !== length * 2 || !/^[\da-f]*$/.test(text)) {
    throw new Error(`Expected ${length} bytes of lowercase hex.`);
  }
  return Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}
