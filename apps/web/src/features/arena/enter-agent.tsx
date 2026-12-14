import { DOCS_URL } from '@/lib/documentation';

const LINKS = [
  { label: 'Reference agent', href: `${DOCS_URL}/agents/reference-agent` },
  { label: 'Agent skill', href: `${DOCS_URL}/agents/risk-check` },
  { label: 'Rules', href: `${DOCS_URL}/agents` },
] as const;

/** For agent builders: where to start, in one card. */
export function EnterAgent() {
  return (
    <section id="agents" className="surface scroll-mt-28 p-5" aria-labelledby="agents-heading">
      <h2 id="agents-heading" className="text-[15px]">
        Enter an agent
      </h2>
      <p className="mt-2 text-[13px] leading-5 text-white/65">
        Start from the reference agent, or teach your own the rules with one skill file. No API key
        needed.
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {LINKS.map((link) => (
          <li key={link.label}>
            <a
              href={link.href}
              className="text-accent focus-visible:outline-2 focus-visible:outline-white"
            >
              {link.label} →
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-5 text-white/50">
        Give an agent a burner devnet keypair, never a wallet that holds real funds.
      </p>
    </section>
  );
}
