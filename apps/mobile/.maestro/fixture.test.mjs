import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import yaml from 'js-yaml';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const commands = (flow) => yaml.loadAll(read(flow + '.yaml'))[1];
const phones = ['+5511987654321', '+5511912345678'];

function fixture(phone, users, statuses = [200, 200, 200]) {
  const calls = [];
  const run = () =>
    runInNewContext(read('scripts/grant-pilot.js'), {
      PHONE_NUMBER: phone,
      FIRESTORE_EMULATOR_HOST: 'outside.invalid',
      FIREBASE_AUTH_EMULATOR_HOST: 'outside.invalid',
      GCLOUD_PROJECT: 'outside',
      http: {
        post(url, { headers, body }) {
          calls.push({ url, auth: headers.Authorization, body: JSON.parse(body) });
          return { status: statuses[calls.length - 1], body: JSON.stringify({ users }) };
        },
      },
    });
  return { calls, run };
}

for (const phoneNumber of phones) {
  test('only the matching UID gets an expiring native grant for ' + phoneNumber, () => {
    const { calls, run } = fixture(phoneNumber, [
      { phoneNumber: 'other', localId: 'wrong' },
      { phoneNumber, localId: 'test_UID-1' },
    ]);
    const before = Date.now();
    run();
    assert.equal(calls.length, 3);
    assert.equal(
      calls[0].url,
      'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-comradia/accounts:lookup',
    );
    assert.deepEqual(calls[0].body, { phoneNumber: [phoneNumber] });
    assert.ok(calls.every((call) => call.auth === 'Bearer owner'));
    for (const [i, project] of ['comradia-dev', 'demo-comradia'].entries()) {
      assert.equal(
        calls[i + 1].url,
        `http://127.0.0.1:8089/v1/projects/${project}/databases/(default)/documents:commit`,
      );
      const { writes } = calls[i + 1].body;
      assert.equal(writes.length, 1);
      const { name, fields } = writes[0].update;
      assert.equal(
        name,
        `projects/${project}/databases/(default)/documents/pilotAccess/test_UID-1`,
      );
      assert.equal(fields.active.booleanValue, true);
      const issued = Date.parse(fields.expiresAt.timestampValue) - 3600000;
      assert.ok(issued >= before && issued <= Date.now());
    }
  });
}

test('reject unknown phones before lookup and unsafe or ambiguous results before writing', () => {
  const unknown = fixture('+5511000000000', []);
  assert.throws(unknown.run, /fixture phone/);
  assert.equal(unknown.calls.length, 0);
  const user = { phoneNumber: phones[0], localId: 'ok' };
  for (const users of [
    [],
    [user, user],
    [{ ...user, phoneNumber: phones[1] }],
    [{ ...user, localId: '../other' }],
  ]) {
    const { calls, run } = fixture(phones[0], users);
    assert.throws(run, /UID/);
    assert.equal(calls.length, 1);
  }
  const failed = fixture(phones[0], [user], [403]);
  assert.throws(failed.run, /lookup failed/);
  assert.equal(failed.calls.length, 1);
  assert.throws(fixture(phones[0], [user], [200, 503]).run, /grant failed/);
  assert.throws(fixture(phones[0], [user], [200, 200, 503]).run, /grant failed/);
});

test('each SMS submission waits for restriction, grants its own phone and waits for onboarding', () => {
  for (const flow of ['sign-in', 'onboarding', 'discover']) {
    const steps = commands(flow).flatMap((step) => step.runFlow?.commands ?? [step]);
    const submit = steps.findIndex((step) => step.inputText === '${output.code}');
    const phone = steps[submit - 1].runScript.env.PHONE_NUMBER;
    assert.ok(phones.includes(phone));
    assert.deepEqual(steps[submit + 1].runFlow, {
      file: 'subflows/admit.yaml',
      env: { FIXTURE_PHONE: phone },
    });
    const context = {
      PHONE_NUMBER: phone,
      output: {},
      http: {
        get(url) {
          assert.equal(
            url,
            'http://127.0.0.1:9099/emulator/v1/projects/demo-comradia/verificationCodes',
          );
          return {
            body: JSON.stringify({ verificationCodes: [{ phoneNumber: phone, code: '123456' }] }),
          };
        },
      },
    };
    runInNewContext(read(steps[submit - 1].runScript.file), context);
    assert.equal(context.output.code, '123456');
  }
  const [gate, blocked, grant, admitted] = commands('subflows/admit');
  assert.equal(gate.extendedWaitUntil.visible.id, 'pilot-restricted');
  assert.equal(blocked.assertNotVisible.id, 'onboarding-progress');
  assert.deepEqual(grant.runScript, {
    file: '../scripts/grant-pilot.js',
    env: { PHONE_NUMBER: '${FIXTURE_PHONE}' },
  });
  assert.equal(admitted.extendedWaitUntil.visible.id, 'onboarding-progress');
});

test('restart signs out a restricted session and waits for welcome', () => {
  const steps = commands('subflows/launch');
  assert.match(
    'pilot-restricted',
    new RegExp(steps.find((step) => step.extendedWaitUntil).extendedWaitUntil.visible.id),
  );
  const recovery = steps.find((step) => step.runFlow?.when.visible.id === 'pilot-restricted')
    .runFlow.commands;
  assert.equal(recovery[0].tapOn.id, 'pilot-sign-out');
  assert.equal(recovery[1].extendedWaitUntil.visible.id, 'welcome-cta-start');
});
