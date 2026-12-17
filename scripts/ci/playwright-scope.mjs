import { execFileSync } from 'node:child_process';

const wallet = {
  suite: 'cravos',
  name: 'E2E (Cravos wallet)',
  args: 'tests/e2e/gamification.spec.ts --project=iphone-chromium --project=iphone-webkit --workers=1',
  gamification: '1',
};

// Keep the allowlist narrow. Shared code and new directories need all journeys.
const routes = [
  [/^(features\/welcome\/|app\/\(auth\)\/welcome\.tsx$)/, ['sign-in', 'a11y', 'gamification']],
  [/^(features\/discovery\/|app\/\(tabs\)\/discover\.tsx$)/, ['discover', 'match-chat', 'safety', 'photos', 'private-beta', 'a11y']],
  [/^(features\/chat\/|app\/chat\/)/, ['chat-history', 'match-chat', 'safety', 'photos', 'a11y']],
  [/^(features\/matches\/|app\/match\/|app\/\(tabs\)\/matches\.tsx$)/, ['match-chat', 'chat-history', 'safety', 'photos', 'gamification']],
  [/^(features\/profile\/|app\/\(tabs\)\/profile\.tsx$)/, ['photos', 'onboarding', 'discover', 'match-chat', 'private-beta', 'safety', 'a11y', 'gamification']],
  [/^(features\/gamification\/|app\/cravos\.tsx$|app\/conquista\/)/, ['match-chat', 'private-beta', 'gamification']],
];

function browserJobs(args, cravos) {
  const include = [{ suite: 'web', name: 'Browser journeys', args, gamification: '0' }];
  if (cravos) include.push(wallet);
  return { include };
}

export function matrixFor(files) {
  if (!files?.length) return browserJobs('', true);
  const specs = new Set(['welcome', 'two-account-smoke']);
  const areas = new Set();
  for (const file of files) {
    if (/^(docs\/|apps\/website\/|README\.md$)/.test(file)) continue;
    if (file.startsWith('apps/admin/')) {
      specs.add('gamification');
      continue;
    }
    const path = file.startsWith('apps/mobile/') && file.slice('apps/mobile/'.length);
    const route = path && routes.find(([pattern]) => pattern.test(path));
    if (!route) return browserJobs('', true);
    areas.add(route);
    if (areas.size > 2) return browserJobs('', true);
    for (const spec of route[1]) specs.add(spec);
  }
  const cravos = specs.delete('gamification');
  return browserJobs([...specs].map(name => 'tests/e2e/' + name + '.spec.ts').join(' '), cravos);
}

function changedFiles({ event, before, after }) {
  if (![before, after].every(sha => /^[a-f0-9]{40}$/.test(sha))) return null;
  const range = before + (event === 'pull_request' ? '...' : '..') + after;
  try {
    // Include both ends of renames. Never place repository filenames in the shell.
    return execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', range, '--'],
      { encoding: 'utf8' }).split('\0').filter(Boolean);
  } catch {
    console.warn('Cannot read the change set. Running all Playwright suites.');
    return null;
  }
}

export function planFor(context, diff = changedFiles) {
  const { event, base, head } = context;
  const ordinary = base === 'develop' &&
    (event === 'push' || (event === 'pull_request' && head && !/^(release|hotfix)\//.test(head)));
  return matrixFor(ordinary ? diff(context) : null);
}

if (import.meta.main) {
  const { GITHUB_EVENT_NAME: event, BASE: base, GITHUB_HEAD_REF: head, BEFORE: before, AFTER: after } = process.env;
  console.log('matrix=' + JSON.stringify(planFor({ event, base, head, before, after })));
}
