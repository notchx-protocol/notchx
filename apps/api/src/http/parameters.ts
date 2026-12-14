import { z } from 'zod';

import { GRADES } from '@notchx/grading';

/** Base58 Solana address. */
export const addressSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
export const LIMIT_MAX = 200;
export const limitSchema = z.coerce.number().int().min(1).max(LIMIT_MAX).default(50);
/** Run and season IDs start at 1; season IDs are u32 on Solana. */
export const idSchema = z.coerce.number().int().min(1).max(0xff_ff_ff_ff);
/** The worst grade a check still passes; investment grade by default. */
export const minimumSchema = z.enum(GRADES).default('BBB');
/** Hourly runs: 168 is a week, 720 a month. */
export const runsSchema = z.coerce.number().int().min(1).max(720).default(168);
