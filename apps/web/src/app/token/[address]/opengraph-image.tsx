import { getToken } from '@/lib/api';
import { GRADE_HEX, gradeTone } from '@/lib/grades';
import { imageSize } from '@/lib/image-size';
import { shareImage, shareText } from '@/lib/share-image';

export const alt = 'NotchX risk grade';

export const contentType = 'image/png';

/** Formats the share image renderer reads; anything else is skipped rather than failing it. */
const LOGO_TYPES = new Set(['image/png', 'image/jpeg']);
const LOGO_MAX_BYTES = 512 * 1024;
/** Logos are drawn at 104 px; a larger declared size only costs memory to decode. */
const LOGO_MAX_SIDE = 1024;

/** The body, or undefined once it passes `limit` bytes; stops reading there. */
async function readAtMost(response: Response, limit: number): Promise<Buffer | undefined> {
  if (response.body === null) {
    return undefined;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) {
      // Leaving the loop cancels the stream, so the rest is never downloaded.
      return undefined;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

/**
 * The logo as a data URL, or null unless it arrives quickly as a small PNG or JPEG whose header
 * declares at most LOGO_MAX_SIDE pixels a side, so the renderer never decodes a huge bitmap.
 */
async function logoDataUrl(url: string | null): Promise<string | null> {
  if (url === null) {
    return null;
  }
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const type = response.headers.get('content-type')?.split(';', 1)[0] ?? '';
    if (!response.ok || !LOGO_TYPES.has(type)) {
      return null;
    }
    const bytes = await readAtMost(response, LOGO_MAX_BYTES);
    const size = bytes === undefined ? undefined : imageSize(bytes, type);
    if (bytes === undefined || size === undefined) {
      return null;
    }
    return size.width > LOGO_MAX_SIDE || size.height > LOGO_MAX_SIDE
      ? null
      : `data:${type};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { readonly params: Promise<{ address: string }> }) {
  const { address } = await params;
  const data = await getToken(address);
  if (data === undefined) {
    return shareImage(<div style={{ display: 'flex', fontSize: 64 }}>Token not rated</div>);
  }
  const { symbol, name, grade, score, runId, metadata } = data.rating;
  // NR (not rated): a token that left the universe has no current grade to show.
  const shown = data.current ? grade : 'NR';
  const color = data.current ? GRADE_HEX[gradeTone(grade)] : '#71717a';
  const detail = data.current
    ? `Score ${score.toFixed(1)} / 100`
    : `Not rated since run ${String(runId)}`;
  const logo = await logoDataUrl(metadata?.largeImageUrl ?? metadata?.imageUrl ?? null);

  return shareImage(
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 680 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          {logo !== null && (
            // eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain img.
            <img src={logo} width={104} height={104} alt="" style={{ borderRadius: 52 }} />
          )}
          <div style={{ fontSize: 88, fontWeight: 700 }}>{shareText(symbol)}</div>
        </div>
        <div style={{ fontSize: 34, color: '#a1a1aa' }}>{shareText(name)}</div>
        <div style={{ fontSize: 30, color: '#a1a1aa' }}>{detail}</div>
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 300,
          height: 300,
          borderRadius: 36,
          border: `4px solid ${color}`,
          color,
          fontSize: 132,
          fontWeight: 800,
        }}
      >
        {shown}
      </div>
    </div>,
  );
}

export { SHARE_IMAGE_SIZE as size } from '@/lib/share-image';
