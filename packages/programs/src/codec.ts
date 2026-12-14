import { getAddressEncoder, getBase64Encoder } from '@solana/kit';

import type { Address, ReadonlyUint8Array } from '@solana/kit';

export const SYSTEM_PROGRAM = '11111111111111111111111111111111' as Address;

export const addressBytes = (value: Address): ReadonlyUint8Array =>
  getAddressEncoder().encode(value);

/** Decodes a base64 account data field from a JSON-RPC response. */
export function accountBytes(base64: string): Uint8Array {
  return Uint8Array.from(getBase64Encoder().encode(base64));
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
