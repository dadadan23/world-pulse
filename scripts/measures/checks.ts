/** Results of the CI jobs that make up the quality gate, read from GitHub. */

/** Job names in .github/workflows/ci.yml. */
export const GATE_CHECKS = [
  'Lint & Format Check',
  'TypeScript Type Check',
  'Test & Coverage',
  'E2E Tests (Playwright)',
  'Build',
];

export interface QualityGate {
  passed: string[];
  failed: string[];
  /** Not run, still running, skipped or cancelled. */
  missing: string[];
}

export interface CheckRun {
  name: string;
  conclusion: string | null;
}

export function summarizeChecks(runs: readonly CheckRun[]): QualityGate {
  const gate: QualityGate = { passed: [], failed: [], missing: [] };
  for (const name of GATE_CHECKS) {
    const conclusions = runs.filter((run) => run.name === name).map((run) => run.conclusion);
    if (conclusions.some((c) => c === 'failure' || c === 'timed_out')) gate.failed.push(name);
    else if (conclusions.length > 0 && conclusions.every((c) => c === 'success')) {
      gate.passed.push(name);
    } else gate.missing.push(name);
  }
  return gate;
}

export async function readQualityGate(
  repository: string,
  commit: string,
  token: string
): Promise<QualityGate> {
  const api = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const response = await fetch(
    `${api}/repos/${repository}/commits/${commit}/check-runs?filter=latest&per_page=100`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } }
  );
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for the check results`);
  const { check_runs } = (await response.json()) as { check_runs: CheckRun[] };
  return summarizeChecks(check_runs);
}
