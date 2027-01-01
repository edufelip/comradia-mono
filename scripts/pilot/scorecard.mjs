import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DAY = 86_400_000;
const WEEK = 7 * DAY;

function requireValid(condition) {
  if (!condition) throw new Error('Invalid or duplicate pilot record');
}

function only(record, fields) {
  requireValid(record && Object.keys(record).every((key) => fields.includes(key)));
}

const count = (value) => Number.isSafeInteger(value) && value >= 0;

/** One cohort in memory. Use disposable numeric keys and relative milliseconds only. */
export function scorecard(input) {
  only(input, ['accounts', 'pairs', 'asOf', 'reports', 'blocks', 'unresolved', 'exits']);
  const { accounts, pairs, asOf, reports, blocks, unresolved, exits } = input;
  requireValid(Array.isArray(accounts) && Array.isArray(pairs));
  requireValid([asOf, reports, blocks, unresolved, exits].every(count) && unresolved <= reports && exits <= accounts.length);
  const observed = (time, start) => count(time) && count(start) && time >= start && time <= asOf;
  const byKey = new Map();
  let completed = 0, observed24h = 0, firstCard24h = 0, matureAccounts = 0, returned7d = 0;
  for (const account of accounts) {
    only(account, ['key', 'signup', 'completed', 'firstCard', 'returned']);
    const { key, signup, completed: finish, firstCard, returned } = account;
    requireValid(count(key) && !byKey.has(key) && observed(signup, 0));
    byKey.set(key, account);
    if (finish != null) {
      requireValid(observed(finish, signup));
      completed++;
      if (asOf - finish >= DAY) {
        observed24h++;
        if (firstCard != null && firstCard - finish <= DAY) firstCard24h++;
      }
    }
    if (firstCard != null) requireValid(observed(firstCard, finish));
    if (returned != null) requireValid(observed(returned, signup) && returned > signup);
    if (asOf - signup >= WEEK) {
      matureAccounts++;
      if (returned != null && returned - signup <= WEEK) returned7d++;
    }
  }

  const firstTen = [...accounts].sort((a, b) => a.signup - b.signup || a.key - b.key).slice(0, 10);
  const observedTen = firstTen.filter(({ signup }) => asOf - signup >= DAY);
  const firstTenCards24h = observedTen.filter(({ signup, firstCard }) =>
    firstCard != null && firstCard - signup <= DAY).length;

  const seen = new Set();
  const withChat = new Set();
  let maturePairs = 0, reciprocal7d = 0, started = 0, observedReplies24h = 0, replies24h = 0;
  for (const pair of pairs) {
    only(pair, ['members', 'matched', 'firstSends']);
    const { members, matched, firstSends } = pair;
    requireValid(Array.isArray(members) && members.length === 2 && members[0] !== members[1]);
    requireValid(Array.isArray(firstSends) && firstSends.length === 2);
    requireValid([...members].every((key) => observed(matched, byKey.get(key)?.firstCard)));
    const id = [...members].sort((a, b) => a - b).join('/');
    requireValid(!seen.has(id));
    seen.add(id);
    const mature = asOf - matched >= WEEK;
    if (mature) maturePairs++;
    const sends = [...firstSends].filter((time) => time !== null);
    requireValid(sends.every((time) => observed(time, matched)));
    if (!sends.length) continue;
    started++;
    const first = Math.min(...sends);
    const reply = Math.max(...sends);
    if (asOf - first >= DAY) {
      observedReplies24h++;
      if (sends.length === 2 && reply - first <= DAY) replies24h++;
    }
    if (sends.length !== 2) continue;
    if (mature && reply - matched <= WEEK) reciprocal7d++;
    for (const key of members) {
      const { signup } = byKey.get(key);
      if (asOf - signup >= WEEK && reply - signup <= WEEK) withChat.add(key);
    }
  }

  return {
    starts: accounts.length, completed, observed24h, firstCard24h,
    firstTenObserved24h: observedTen.length, firstTenCards24h,
    pauseAdmissions: observedTen.length === 10 ? firstTenCards24h < 5 : null,
    pendingAccounts: accounts.length - matureAccounts, pendingReplies24h: started - observedReplies24h,
    matureAccounts, returned7d, accountsWithChat7d: withChat.size,
    maturePairs, pendingPairs: pairs.length - maturePairs, reciprocal7d,
    started, observedReplies24h, replies24h, reports, blocks, unresolved, exits,
    reportsPer100: started ? reports * 100 / started : null,
    blocksPer100: started ? blocks * 100 / started : null,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(scorecard(JSON.parse(readFileSync(0, 'utf8')))));
  } catch {
    console.error('Invalid input. Check the cohort fields, times and duplicates.');
    process.exitCode = 1;
  }
}
