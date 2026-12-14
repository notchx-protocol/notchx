import { loadReceipts, priceReceipts } from '@/features/receipts/load';
import { callerRecord } from '@/features/receipts/track-record';
import { agentName } from '@/lib/agent-name';
import { SOLANA_ADDRESS } from '@/lib/api';
import { formatPercent, formatShare, shortAddress } from '@/lib/format';
import { GRADE_HEX, gradeTone } from '@/lib/grades';
import { shareImage, shareText } from '@/lib/share-image';
import type { Grade } from '@notchx/grading';

export const alt = 'A caller’s receipts on NotchX';

export const contentType = 'image/png';

const MUTED = '#a1a1aa';
const RECENT_CALLS = 3;

/** Green up, red down, as the pages color a change (rounded to 0.1 points first). */
function changeColor(value: number | undefined): string {
  const shown = value === undefined ? 0 : Math.round(value * 10) / 10;
  if (shown > 0) {
    return '#6ee7b7';
  }
  return shown < 0 ? '#fca5a5' : '#e4e4e7';
}

function Stat({
  value,
  label,
  color,
}: {
  readonly value: string;
  readonly label: string;
  readonly color?: string;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontSize: 76, fontWeight: 700, color }}>{value}</div>
      <div style={{ fontSize: 26, color: MUTED }}>{label}</div>
    </div>
  );
}

function GradeTag({ grade }: { readonly grade: Grade }) {
  const color = GRADE_HEX[gradeTone(grade)];
  return (
    <div
      style={{
        display: 'flex',
        padding: '2px 14px',
        borderRadius: 10,
        border: `2px solid ${color}`,
        color,
        fontSize: 26,
        fontWeight: 700,
      }}
    >
      {grade}
    </div>
  );
}

export default async function Image({ params }: { readonly params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  if (!SOLANA_ADDRESS.test(wallet)) {
    return shareImage(<div style={{ display: 'flex', fontSize: 64 }}>Wallet not found</div>);
  }
  const receipts = await priceReceipts((await loadReceipts({ caller: wallet })) ?? []);
  const heading = (
    <div style={{ display: 'flex', fontSize: 40, color: MUTED }}>
      {`Receipts of ${agentName(wallet)} · ${shortAddress(wallet)}`}
    </div>
  );
  if (receipts.length === 0) {
    return shareImage(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {heading}
        <div style={{ display: 'flex', fontSize: 56, fontWeight: 700, maxWidth: 1000 }}>
          Token calls on Solana, stamped with the NotchX grade. No edits, no deletes.
        </div>
      </div>,
    );
  }
  const record = callerRecord(wallet, receipts);

  return shareImage(
    <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
      {heading}
      <div style={{ display: 'flex', gap: 96 }}>
        <Stat value={String(record.calls)} label={record.calls === 1 ? 'call' : 'calls'} />
        <Stat value={formatShare(record.hitRate ?? null)} label="went up" />
        <Stat
          value={formatPercent(record.average ?? null)}
          label="average change"
          color={changeColor(record.average)}
        />
      </div>
      <div style={{ display: 'flex', gap: 40 }}>
        {receipts.slice(0, RECENT_CALLS).map((receipt) => (
          <div key={receipt.address} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ display: 'flex', fontSize: 30, fontWeight: 700 }}>
              {receipt.token === undefined
                ? shortAddress(receipt.mint)
                : shareText(receipt.token.symbol)}
            </div>
            <GradeTag grade={receipt.grade} />
            <div style={{ display: 'flex', fontSize: 30, color: changeColor(receipt.change) }}>
              {receipt.change === undefined ? 'next run' : formatPercent(receipt.change)}
            </div>
          </div>
        ))}
      </div>
    </div>,
  );
}

export { SHARE_IMAGE_SIZE as size } from '@/lib/share-image';
