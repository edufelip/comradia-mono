import { createRoot } from 'react-dom/client';
import { OpsConsole } from '../src/ops';
import type { AdminClient } from '../src/firebase';
import '../src/style.css';

// Bundle only the operator component. This entry point has no Firebase runtime or credentials.
const replay = { events: 32, cravos: 210, awards: 7 };
const draft = {
  version: 2,
  status: 'draft',
  earnRules: [{ id: 'start', event: 'conversation.started', award: { amount: 30 } }],
  quests: [],
  achievements: [],
  streakRules: {},
  campaigns: [],
  levels: [],
};
const results: Record<string, unknown> = {
  gamListRuleSets: { ruleSets: [{ id: 'two', version: 2, status: 'draft' }], active: null },
  gamGetRuleSet: { ruleSet: draft },
  gamSimulate: { active: replay, draft: replay, truncated: false, source: 'fixture' },
  gamLedgerLookup: { displayId: 'demo-a', entries: [], adjustments: [] },
  gamGetFlags: { gam_redemption: false },
  gamLiabilityReport: { outstanding: 123 },
  gamAuditList: { events: ['fixture-event'] },
};
const client = {
  async call<T>(name: string, input?: Record<string, unknown>) {
    if (name === 'gamLedgerLookup' && input?.uid === 'waiting') {
      // Keep the request pending for the duration of this isolated page.
      return new Promise<T>(() => {});
    }
    if (!(name in results)) throw new Error('Unexpected operation in test fixture');
    return results[name] as T;
  },
} as AdminClient;
createRoot(document.getElementById('root')!).render(
  <main>
    <OpsConsole client={client} />
  </main>,
);
