import { agentName } from '@/lib/agent-name';
import { shortAddress } from '@/lib/format';

import { AgentAvatar } from './agent-avatar.tsx';

/** A wallet as its character and arena name, with the short address, since names can repeat. */
export function AgentName({ address }: { readonly address: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <AgentAvatar address={address} />
      <span className="truncate">{agentName(address)}</span>
      <span className="font-mono text-[11px] text-white/50">{shortAddress(address)}</span>
    </span>
  );
}
