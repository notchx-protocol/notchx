import { methodology } from '@notchx/grading';

/** The methodology tables, rendered from the grading code so the docs cannot drift from it. */

const FACTOR_LABELS: Readonly<Record<string, string>> = {
  liquidity: 'Liquidity',
  activity: 'Trading activity',
  stability: 'Price stability',
  holders: 'Holder distribution',
  controls: 'Token controls',
  age: 'Market age',
};

const humanize = (id: string) => {
  const words = id.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function Grade({ grade }: { readonly grade: string }) {
  return (
    <span className="rounded-full bg-fd-primary/15 px-2 py-0.5 font-mono text-xs text-fd-primary">
      {grade}
    </span>
  );
}

const INVESTMENT_FLOOR = methodology.scale.findIndex(
  (step) => step.grade === methodology.investmentGradeFloor,
);

export function GradeScale() {
  return (
    <table>
      <thead>
        <tr>
          <th>Grade</th>
          <th>Lowest score</th>
          <th>Band</th>
        </tr>
      </thead>
      <tbody>
        {methodology.scale.map((step, index) => (
          <tr key={step.grade}>
            <td>
              <Grade grade={step.grade} />
            </td>
            <td>{step.minScore}</td>
            <td>{index <= INVESTMENT_FLOOR ? 'Investment grade' : 'Speculative'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Factors() {
  return (
    <table>
      <thead>
        <tr>
          <th>Factor</th>
          <th>Weight</th>
          <th>How it scores</th>
        </tr>
      </thead>
      <tbody>
        {methodology.factors.map((factor) => (
          <tr key={factor.id}>
            <td>{FACTOR_LABELS[factor.id] ?? factor.id}</td>
            <td>{Math.round(factor.weight * 100)}%</td>
            <td>{factor.description}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Caps() {
  return (
    <table>
      <thead>
        <tr>
          <th>Cap</th>
          <th>Best grade</th>
          <th>When it applies</th>
        </tr>
      </thead>
      <tbody>
        {methodology.caps.map((cap) => (
          <tr key={cap.id}>
            <td>{humanize(cap.id)}</td>
            <td>
              <Grade grade={cap.maxGrade} />
            </td>
            <td>{cap.description}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One sentence from the methodology, by key. */
export function Rule({ name }: { readonly name: 'scoring' | 'pools' | 'missingData' }) {
  return <>{methodology[name]}</>;
}
