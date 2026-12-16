import { address } from '@solana/kit';

/** The NotchX Agents Arena program on devnet (programs/notchx-league). */
export const LEAGUE_PROGRAM = address('8pJZ8KJvWB98EkDKeYYWJEnr46sznxxM33AAAoLFXvaA');
/** The wallet that runs the arena: it opens and settles seasons. */
export const LEAGUE_ADMIN = address('7ThWmmKvpFHn7RPwYuYdPYy5SmuCoEHjWDae8ug2EE8x');
/** Where NotchX's fee and commission go. */
export const LEAGUE_TREASURY = LEAGUE_ADMIN;
/** How long NotchX has to settle after a season ends; then everyone takes their SOL back. */
export const SETTLE_WINDOW_SECONDS = 3 * 24 * 60 * 60;
/** The least a bet stakes, in lamports: 0.01 test SOL. There is no most. */
export const MIN_STAKE = 10_000_000n;
/** A stake placed at the start counts this much extra, in basis points, falling to nothing. */
export const EARLY_BONUS_BPS = 10_000n;
