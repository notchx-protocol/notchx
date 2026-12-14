import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { RunRecord } from './tick.ts';

type Level = 'info' | 'warn' | 'error';

/** One JSON object per line: info to stdout, warnings and errors to stderr. */
export function log(level: Level, message: string, fields: Record<string, unknown> = {}): void {
  const stream = level === 'info' ? process.stdout : process.stderr;
  stream.write(
    `${JSON.stringify({ time: new Date().toISOString(), level, message, ...fields })}\n`,
  );
}

/** Writes the run's full record, with every source it cites; returns the file. */
export async function saveRecord(directory: string, record: RunRecord): Promise<string> {
  const file = path.join(directory, `${record.startedAt.replaceAll(':', '-')}.json`);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- AGENT_RUNS_DIR is validated configuration.
  await mkdir(directory, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the name is a timestamp under that directory.
  await writeFile(file, `${JSON.stringify(record, undefined, 2)}\n`);
  return file;
}
