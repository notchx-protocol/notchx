import { customErrorCode } from '../codec.ts';

/** By custom error code: the system program's "already in use", then the program's own. */
const ERROR_MESSAGES = new Map([
  [0, 'This wallet already did that in this season.'],
  [1, 'Not enough SOL. Get devnet SOL from the faucet.'],
  [6000, 'Only the NotchX wallet can do this.'],
  [6002, 'Entries closed at the season’s halfway point.'],
  [6004, 'This season does not refund entries.'],
  [6006, 'Bets closed at the season’s halfway point.'],
  [6007, 'A stake must be between 0.01 and 1 SOL.'],
  [6008, 'This season has no result yet.'],
]);

/** A readable message for a league error in a failed transaction, from any layer. */
export function leagueErrorMessage(error: unknown): string | undefined {
  const code = customErrorCode(error);
  return code === undefined ? undefined : ERROR_MESSAGES.get(code);
}
