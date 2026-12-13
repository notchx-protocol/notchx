import {
  fetchMaybeCredential,
  fetchMaybeSchema,
  findAttestationPda,
  findCredentialPda,
  findSchemaPda,
  getCloseAttestationInstruction,
  getCreateAttestationInstruction,
  getCreateCredentialInstruction,
  getCreateSchemaInstruction,
  SchemaDataType,
  serializeAttestationData,
  SOLANA_ATTESTATION_SERVICE_PROGRAM_ADDRESS,
} from '@solana/attestation';
import { address, createSolanaRpc } from '@solana/kit';

import type { Grade } from '@notchx/grading';

import { errorFields, log } from './log.ts';

import type { Sender, SolanaConnection } from './commit.ts';
import type { Schema } from '@solana/attestation';
import type { Address, Base58EncodedBytes, Instruction } from '@solana/kit';

export const CREDENTIAL_NAME = 'NotchX';
export const SCHEMA_NAME = 'notchx-grade';
const SCHEMA_VERSION = 1;
const SCHEMA_DESCRIPTION =
  'NotchX risk grade of a Solana token, keyed by mint. Computed by NotchX; not investment advice.';
const SCHEMA_FIELDS = ['grade', 'score_x10', 'run_id', 'payload_sha256', 'methodology'];
const SCHEMA_LAYOUT = [
  SchemaDataType.String,
  SchemaDataType.U16,
  SchemaDataType.U32,
  SchemaDataType.VecU8,
  SchemaDataType.String,
];
/** Outlives the hourly run, so a stalled indexer shows up as expired grades, not stale ones. */
const EXPIRY_SECONDS = 3 * 60 * 60;
/** Five close-and-create pairs take about 1,190 of a transaction's 1,232 bytes. */
const OPERATIONS_PER_TRANSACTION = 5;
/** Attestation accounts start with a 1-byte discriminator and the 32-byte nonce. */
const CREDENTIAL_OFFSET = 33n;
const SCHEMA_OFFSET = 65n;

export interface GradeClaim {
  readonly address: string;
  readonly grade: Grade;
  readonly score: number;
}

export interface AttestedRun {
  readonly runId: number;
  readonly asOf: string;
  readonly sha256: string;
  readonly methodology: string;
}

export interface AttestationRecord {
  readonly tokenAddress: string;
  readonly address: string;
  readonly signature: string;
}

export interface AttestResult {
  readonly credential: string;
  readonly schema: string;
  readonly attested: AttestationRecord[];
  /** Attestations of tokens that left the universe. */
  readonly closed: number;
  /** Operations in transactions that failed; they are retried by the next run. */
  readonly failed: number;
}

/** Publishes each claim as the current attestation of its mint and closes all others. */
export type Attester = (run: AttestedRun, claims: readonly GradeClaim[]) => Promise<AttestResult>;

/** One claim's attestation data, in schema order. */
export function attestationFields(run: AttestedRun, claim: GradeClaim) {
  return {
    grade: claim.grade,
    score_x10: Math.round(claim.score * 10),
    run_id: run.runId,
    payload_sha256: [...Buffer.from(run.sha256, 'hex')],
    methodology: run.methodology,
  };
}

export function chunks<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

const base58 = (value: string) => value as Base58EncodedBytes;

interface Operation {
  readonly claim: GradeClaim | undefined;
  readonly attestation: Address;
  readonly instructions: readonly Instruction[];
}

export function createAttester(connection: SolanaConnection, send: Sender): Attester {
  const rpc = createSolanaRpc(connection.rpcUrl);
  const { signer } = connection;
  let ready: Promise<{ credential: Address; schema: Address; layout: Schema }> | undefined;

  /** Creates the credential and schema the first time; both are reused afterwards. */
  async function setUp() {
    const [credential] = await findCredentialPda({
      authority: signer.address,
      name: CREDENTIAL_NAME,
    });
    const [schema] = await findSchemaPda({
      credential,
      name: SCHEMA_NAME,
      version: SCHEMA_VERSION,
    });
    const layout: Schema = {
      discriminator: 1,
      credential,
      name: SCHEMA_NAME,
      description: SCHEMA_DESCRIPTION,
      layout: SCHEMA_LAYOUT,
      fieldNames: SCHEMA_FIELDS,
      isPaused: false,
      version: SCHEMA_VERSION,
    };
    const existingCredential = await fetchMaybeCredential(rpc, credential);
    if (!existingCredential.exists) {
      await send([
        getCreateCredentialInstruction({
          payer: signer,
          credential,
          authority: signer,
          name: CREDENTIAL_NAME,
          signers: [signer.address],
        }),
      ]);
    }
    const existing = await fetchMaybeSchema(rpc, schema);
    if (!existing.exists) {
      await send([
        getCreateSchemaInstruction({
          payer: signer,
          authority: signer,
          credential,
          schema,
          name: SCHEMA_NAME,
          description: SCHEMA_DESCRIPTION,
          layout: SCHEMA_LAYOUT,
          fieldNames: SCHEMA_FIELDS,
        }),
      ]);
    } else if (existing.data.fieldNames.join(',') !== SCHEMA_FIELDS.join(',')) {
      throw new Error(`Schema ${schema} has other fields; bump SCHEMA_VERSION.`);
    }
    return { credential, schema, layout };
  }

  return async (run, claims) => {
    ready ??= setUp();
    let setup: Awaited<typeof ready>;
    try {
      setup = await ready;
    } catch (error) {
      // Retry the setup next run instead of caching the failure.
      ready = undefined;
      throw error;
    }
    const { credential, schema, layout } = setup;
    const live = await rpc
      .getProgramAccounts(SOLANA_ATTESTATION_SERVICE_PROGRAM_ADDRESS, {
        commitment: 'confirmed',
        dataSlice: { offset: 0, length: 0 },
        encoding: 'base64',
        filters: [
          { memcmp: { offset: CREDENTIAL_OFFSET, bytes: base58(credential), encoding: 'base58' } },
          { memcmp: { offset: SCHEMA_OFFSET, bytes: base58(schema), encoding: 'base58' } },
        ],
      })
      .send();
    const existing = new Set(live.map(({ pubkey }) => pubkey));
    const expiry = BigInt(Math.floor(Date.parse(run.asOf) / 1000) + EXPIRY_SECONDS);
    const close = (attestation: Address) =>
      getCloseAttestationInstruction({ payer: signer, authority: signer, credential, attestation });

    const updates: Operation[] = await Promise.all(
      claims.map(async (claim) => {
        const nonce = address(claim.address);
        const [attestation] = await findAttestationPda({ credential, schema, nonce });
        const create = getCreateAttestationInstruction({
          payer: signer,
          authority: signer,
          credential,
          schema,
          attestation,
          nonce,
          expiry,
          data: serializeAttestationData(layout, attestationFields(run, claim)),
        });
        // Attestations are immutable: replacing one means closing it first, in the same transaction.
        const instructions = existing.has(attestation) ? [close(attestation), create] : [create];
        return { claim, attestation, instructions };
      }),
    );
    const current = new Set(updates.map(({ attestation }) => attestation));
    const closes: Operation[] = [...existing]
      .filter((attestation) => !current.has(attestation))
      .map((attestation) => ({
        claim: undefined,
        attestation,
        instructions: [close(attestation)],
      }));

    const batches = chunks([...updates, ...closes], OPERATIONS_PER_TRANSACTION);
    const results = await Promise.allSettled(
      batches.map((batch) => send(batch.flatMap(({ instructions }) => instructions))),
    );
    const attested: AttestationRecord[] = [];
    let closed = 0;
    let failed = 0;
    for (const [index, result] of results.entries()) {
      const batch = batches[index] ?? [];
      if (result.status === 'rejected') {
        failed += batch.length;
        log('warn', 'An attestation transaction failed', {
          runId: run.runId,
          ...errorFields(result.reason),
        });
        continue;
      }
      for (const { claim, attestation } of batch) {
        if (claim === undefined) {
          closed += 1;
        } else {
          attested.push({
            tokenAddress: claim.address,
            address: attestation,
            signature: result.value,
          });
        }
      }
    }
    return { credential, schema, attested, closed, failed };
  };
}
