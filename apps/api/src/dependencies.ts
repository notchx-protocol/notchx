import type { Store } from '@notchx/store';

/** What every route module needs, resolved once in createApp. */
export interface ApiDependencies {
  readonly store: Store;
  /** The first run the track record counts. */
  readonly trackRecordFromRun: number;
  /** Public origins of the web app and of this API, for links in responses. */
  readonly appUrl: string;
  readonly publicUrl: string;
}
