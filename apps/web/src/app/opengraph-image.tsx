import { shareImage } from '@/lib/share-image';

export const alt = 'NotchX: risk grades for Solana’s long tail';

export const contentType = 'image/png';

export default async function Image() {
  return shareImage(
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}>
        Risk grades for Solana’s long tail
      </div>
      <div style={{ fontSize: 32, color: '#a1a1aa' }}>
        AAA to D, from onchain data. Every run committed on Solana.
      </div>
    </div>,
  );
}

export { SHARE_IMAGE_SIZE as size } from '@/lib/share-image';
