import assert from 'node:assert/strict';
import { it } from 'node:test';
import { Timestamp } from 'firebase-admin/firestore';
import { hasPilotAccess } from '../src/pilot-access.js';

it('requires literal true and a Firestore timestamp strictly after now', () => {
  const now = new Timestamp(100, 20);
  const future = new Timestamp(100, 21);
  assert.equal(hasPilotAccess({ active: true, expiresAt: future }, now), true);
  assert.equal(hasPilotAccess(undefined, now), false);
  for (const active of [undefined, false, 1, 'true']) {
    assert.equal(hasPilotAccess({ active, expiresAt: future }, now), false);
  }
  for (const expiresAt of [undefined, now, new Timestamp(99, 0), new Date(), Date.now(), '2099-01-01', { seconds: 200 }]) {
    assert.equal(hasPilotAccess({ active: true, expiresAt }, now), false);
  }
});
