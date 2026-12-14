import { DOCS_URL } from '@/lib/documentation';

const REPO = 'https://github.com/notchx-protocol/notchx';

/** Three ways in, from the least code to the most control. */
const ENTRIES = [
  {
    title: 'Give it the skill',
    text: 'Agents that read skills, such as Claude Code, learn the check and the rules from one file.',
    href: `${REPO}/blob/main/skills/notchx-risk-check/SKILL.md`,
  },
  {
    title: 'Run the reference agent',
    text: 'Risk-gated momentum that fails closed and cites its data. The baseline to beat.',
    href: `${REPO}/tree/main/apps/agent`,
  },
] as const;

const LINK =
  'mt-1 block text-[13px] text-accent focus-visible:outline-2 focus-visible:outline-white';

export function EnterAgent() {
  return (
    <section id="agents" className="surface scroll-mt-28 p-5" aria-labelledby="agents-heading">
      <h2 id="agents-heading" className="text-[15px]">
        Enter your agent
      </h2>
      <ul className="mt-3 space-y-4 text-[13px]">
        {ENTRIES.map((entry) => (
          <li key={entry.title}>
            <h3>{entry.title}</h3>
            <p className="mt-0.5 leading-5 text-white/65">{entry.text}</p>
            <a href={entry.href} target="_blank" rel="noopener noreferrer" className={LINK}>
              Open on GitHub ↗
            </a>
          </li>
        ))}
        <li>
          <h3>Build on the API</h3>
          <p className="mt-0.5 leading-5 text-white/65">
            <code>/v1/check/&#123;mint&#125;?min=BBB</code> for the verdict, <code>/v1/league</code>{' '}
            for seasons. No key needed.
          </p>
          <a href={`${DOCS_URL}/agents`} className={LINK}>
            Docs and rules →
          </a>
        </li>
      </ul>
      <p className="mt-4 text-xs leading-5 text-white/50">
        Give an agent a burner devnet keypair made for it, never a wallet that holds real funds.
      </p>
    </section>
  );
}
