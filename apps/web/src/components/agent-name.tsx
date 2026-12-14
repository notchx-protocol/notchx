import { agentName } from '@/lib/agent-name';
import { shortAddress } from '@/lib/format';

/** A wallet as its arena name, with the short address beside it, since names can repeat. */
export function AgentName({ address }: { readonly address: string }) {
  return (
    <>
      {agentName(address)}{' '}
      <span className="font-mono text-[11px] text-white/50">{shortAddress(address)}</span>
    </>
  );
}
