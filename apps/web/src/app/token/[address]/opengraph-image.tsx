import { getToken } from '@/lib/api';
import { GRADE_HEX, gradeTone } from '@/lib/grades';
import { shareImage } from '@/lib/share-image';

export const alt = 'NotchX risk grade';

export const contentType = 'image/png';

export default async function Image({ params }: { readonly params: Promise<{ address: string }> }) {
  const { address } = await params;
  const data = await getToken(address);
  if (data === undefined) {
    return shareImage(<div style={{ display: 'flex', fontSize: 64 }}>Token not rated</div>);
  }
  const { symbol, name, grade, score } = data.rating;
  const color = GRADE_HEX[gradeTone(grade)];

  return shareImage(
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 680 }}>
        <div style={{ fontSize: 88, fontWeight: 700 }}>{symbol}</div>
        <div style={{ fontSize: 34, color: '#a1a1aa' }}>{name}</div>
        <div style={{ fontSize: 30, color: '#a1a1aa' }}>{`Score ${score.toFixed(1)} / 100`}</div>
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
        {grade}
      </div>
    </div>,
  );
}

export { SHARE_IMAGE_SIZE as size } from '@/lib/share-image';
