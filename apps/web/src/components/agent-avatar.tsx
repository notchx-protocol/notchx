import { agentIdentity } from '@/lib/agent-name';

import type { Character } from '@/lib/agent-name';
import type { ReactElement } from 'react';

/** Points of a star around the centre of the 64-unit box, its first tip straight up. */
function star(tips: number, outer: number, inner: number): string {
  return Array.from({ length: tips * 2 }, (_, index) => {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = (index / tips - 0.5) * Math.PI;
    return `${(32 + radius * Math.cos(angle)).toFixed(1)},${(32 + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

/** Circles evenly around the centre, for petals and puffs. */
function ring(count: number, distance: number, radius: number, turn = 0): ReactElement[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = ((index / count) * 360 + turn - 90) * (Math.PI / 180);
    return (
      <circle
        key={index}
        cx={(32 + distance * Math.cos(angle)).toFixed(1)}
        cy={(32 + distance * Math.sin(angle)).toFixed(1)}
        r={radius}
      />
    );
  });
}

/** Each character's body in a 64-unit box; a stroke in the body colour rounds sharp corners. */
const BODIES: Readonly<Record<Character, ReactElement>> = {
  Twinkle: <polygon points={star(4, 26, 10)} strokeWidth={8} />,
  Blaze: <polygon points={star(16, 30, 22)} strokeWidth={2} />,
  Pixel: (
    <polygon points="20,4 44,4 44,12 52,12 52,20 60,20 60,44 52,44 52,52 44,52 44,60 20,60 20,52 12,52 12,44 4,44 4,20 12,20 12,12 20,12" />
  ),
  Boxy: (
    <>
      <rect x="10" y="10" width="44" height="44" rx="9" />
      <rect x="3" y="22" width="10" height="20" rx="3" />
      <rect x="51" y="22" width="10" height="20" rx="3" />
    </>
  ),
  Nacho: <polygon points="9,12 55,12 32,55" strokeWidth={10} />,
  Splat: <polygon points={star(5, 23, 14)} strokeWidth={15} />,
  Petal: (
    <>
      {ring(5, 16, 12)}
      <circle cx="32" cy="32" r="16" />
    </>
  ),
  Puff: (
    <>
      {ring(7, 17, 11)}
      <circle cx="32" cy="32" r="19" />
    </>
  ),
  Bulb: (
    <>
      <circle cx="32" cy="37" r="25" />
      <rect x="25" y="3" width="14" height="11" rx="4" />
    </>
  ),
  Wobble: <rect x="8" y="9" width="48" height="46" rx="15" transform="rotate(-8 32 32)" />,
  Cupid: <path d="M32 57C9 43 4 27 13 17c7-7 15-5 19 2 4-7 12-9 19-2 9 10 4 26-19 40Z" />,
  Clover: (
    <>
      {ring(4, 14, 14, 45)}
      <circle cx="32" cy="32" r="14" />
    </>
  ),
  Gem: <polygon points="32,5 59,32 32,59 5,32" strokeWidth={8} />,
  Cog: <polygon points={star(9, 30, 22)} strokeWidth={4} />,
  Capsule: <rect x="3" y="15" width="58" height="34" rx="17" />,
};

/** Where the face sits, for bodies whose middle is not the box's. */
const FACE_Y: Partial<Record<Character, number>> = { Nacho: 25, Bulb: 37, Cupid: 33 };

const SIZES = { sm: 'size-6', md: 'size-9', lg: 'size-14', xl: 'size-24' } as const;

/** The wallet's character: decorative, since its name is always beside it. */
export function AgentAvatar({
  address,
  size = 'sm',
}: {
  readonly address: string;
  readonly size?: keyof typeof SIZES;
}) {
  const { character, color, face } = agentIdentity(address);
  const y = FACE_Y[character] ?? 32;
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={`shrink-0 ${SIZES[size]}`}>
      <g fill={color} stroke={color} strokeWidth={0} strokeLinejoin="round">
        {BODIES[character]}
      </g>
      {face === 'round' ? (
        <ellipse cx="32" cy={y} rx="12.5" ry="9.5" fill="#111113" />
      ) : (
        <rect x="19" y={y - 8} width="26" height="16" rx="5" fill="#111113" />
      )}
      <ellipse cx="27.5" cy={y} rx="2.6" ry="4" fill="#fff" />
      <ellipse cx="36.5" cy={y} rx="2.6" ry="4" fill="#fff" />
    </svg>
  );
}
