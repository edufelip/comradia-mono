import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scorecard } from './scorecard.mjs';

const day = 86_400_000;
const cohort = {
  asOf: 10 * day,
  accounts: [
    { key: 1, signup: 0, completed: day / 2, firstCard: day, returned: 3 * day },
    { key: 2, signup: 2 * day, completed: 2 * day, firstCard: 2 * day },
    { key: 3, signup: 3 * day, completed: 3 * day, firstCard: 5 * day },
    { key: 4, signup: 3 * day },
  ],
  pairs: [
    { members: [1, 2], matched: 3 * day, firstSends: [7 * day, 8 * day] },
    { members: [2, 3], matched: 5 * day, firstSends: [5 * day, 6 * day] },
  ],
  reports: 1, blocks: 2, unresolved: 0, exits: 0,
};

test('uses separate observation clocks for pairs and accounts, counting each account once', () => {
  assert.deepEqual(scorecard(cohort), {
    starts: 4, completed: 3, observed24h: 3, firstCard24h: 2,
    matureAccounts: 4, returned7d: 1, accountsWithChat7d: 2,
    maturePairs: 1, pendingPairs: 1, reciprocal7d: 1,
    started: 2, observedReplies24h: 2, replies24h: 2,
    reports: 1, blocks: 2, unresolved: 0, exits: 0,
    reportsPer100: 50, blocksPer100: 100,
  });
});

test('a late reply misses both deadlines, missing replies stay pending for a day', () => {
  const pairs = [
    { members: [1, 2], matched: 2 * day, firstSends: [5 * day, 9 * day + 1] },
    { members: [3, 2], matched: 6 * day, firstSends: [10 * day, null] },
  ];
  const row = scorecard({ ...cohort, pairs });
  assert.equal(row.reciprocal7d, 0);
  assert.equal(row.replies24h, 0);
  assert.equal(row.observedReplies24h, 1);
  assert.equal(scorecard({ ...cohort, pairs: [] }).reportsPer100, null);
});

test('rejects reversed duplicates, unrecognized fields, unknown members and impossible dates', () => {
  const pair = cohort.pairs[0];
  for (const extra of [
    { ...pair, members: [2, 1] },
    { ...pair, members: [1, 3], text: 'private' },
    { ...pair, members: [1, 99] },
    { ...pair, members: [1, 3], matched: day },
    { ...pair, members: [1, 3], matched: 5 * day, firstSends: [6 * day, 11 * day] },
  ]) assert.throws(() => scorecard({ ...cohort, pairs: [pair, extra] }));
  assert.throws(() => scorecard({ ...cohort, accounts: [{ key: 'name', signup: 0 }] }));
  assert.throws(() => scorecard({ ...cohort, reports: -1 }));
});

test('a match requires prior first-card reach by both members', () => {
  for (const firstCard of [null, 4 * day]) {
    const accounts = cohort.accounts.map((a) => a.key === 1 ? { ...a, firstCard } : a);
    assert.throws(() => scorecard({ ...cohort, accounts }));
  }
});
