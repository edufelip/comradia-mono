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

test('the Android navigation check covers every tab pair and returns to Discover', () => {
  assert.deepEqual(commands('onboarding').at(-1).runFlow, {
    when: { platform: 'Android' },
    file: 'subflows/android-navigation.yaml',
  });
  const steps = commands('subflows/android-navigation');
  const tabs = ['Discover', 'Matches', 'Profile'];
  const remaining = new Set(tabs.flatMap((a) => tabs.filter((b) => b !== a).map((b) => a + b)));
  let current = 'Discover';
  for (const { tapOn } of steps) {
    if (!tabs.includes(tapOn)) continue;
    remaining.delete(current + tapOn);
    current = tapOn;
  }
  assert.equal(current, 'Discover');
  assert.deepEqual([...remaining], []);
  assert.equal(steps.filter((step) => step === 'back').length, 2);
});

test('both sign-out paths bring the action into view on smaller displays', () => {
  const restart = commands('subflows/launch').find(
    (step) => step.runFlow?.when.visible.id === 'discover-screen',
  ).runFlow.commands;
  for (const steps of [restart, commands('discover')]) {
    const scroll = steps.findIndex((s) => s.scrollUntilVisible?.element.id === 'profile-sign-out');
    const press = steps.findIndex((s) => s.tapOn?.id === 'profile-sign-out');
    assert.ok(scroll >= 0 && press > scroll);
  }
});

test('remaining profiles are detected by their card even when Pass is below the fold', () => {
  const { repeat } = commands('discover').find((step) => step.repeat?.while?.visible);
  assert.equal(repeat.while.visible.id, 'discover-card-motion');
  assert.equal(repeat.commands[0].scrollUntilVisible.element.id, 'discover-pass');
  assert.equal(repeat.commands[1].tapOn.id, 'discover-pass');
});

test('only the seeded peer responds to a persisted message in the local profile namespace', () => {
  const uid = 'fixture';
  const phoneNumber = phones[0];
  const root = 'http://127.0.0.1:8089/v1/projects/demo-comradia/databases/(default)/documents';
  const writes = [];
  const messages = [];
  const run = (ACTION) =>
    runInNewContext(read('scripts/peer.js'), {
      ACTION,
      http: {
        post(url, { body }) {
          if (
            url ===
            'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-comradia/accounts:lookup'
          ) {
            assert.deepEqual(JSON.parse(body), { phoneNumber: [phoneNumber] });
            return {
              status: 200,
              body: JSON.stringify({ users: [{ phoneNumber, localId: uid }] }),
            };
          }
          assert.equal(url, root + ':commit');
          writes.push(...JSON.parse(body).writes);
          return { status: 200 };
        },
        get(url) {
          if (url.endsWith('/profiles/fixture')) {
            return { status: url === root + '/profiles/fixture' ? 200 : 404 };
          }
          assert.equal(url, root + '/matches/fixture_seed-lucas/messages');
          return { status: 200, body: JSON.stringify({ documents: messages }) };
        },
      },
    });
  run('like');
  assert.throws(() => run('reply'), /not persisted/);
  messages.push({
    fields: { from: { stringValue: uid }, text: { stringValue: 'Coffee on Saturday?' } },
  });
  run('reply');
  assert.deepEqual(
    writes.map((w) => w.update.name.split('/documents/')[1]),
    [
      'likes/fixture/from/seed-lucas',
      'users/seed-lucas/swipes/fixture',
      'matches/fixture_seed-lucas/messages/fixture-reply',
    ],
  );
  assert.ok(writes.every((w) => w.currentDocument.exists === false));
  assert.equal(writes[2].update.fields.from.stringValue, 'seed-lucas');
  assert.equal(
    commands('match-chat').filter((step) => step.runScript?.file === 'scripts/peer.js').length,
    2,
  );
});

test('the returning journey reuses the first grant and checks both messages after restart', () => {
  const { flows, executionOrder } = yaml.load(read('config.yaml'));
  assert.deepEqual(
    flows.map((file) => yaml.loadAll(read(file))[0].name),
    executionOrder.flowsOrder,
  );
  assert.equal(flows.at(-1), 'match-chat.yaml');
  assert.equal(executionOrder.continueOnFailure, false);
  const steps = commands('match-chat');
  const code = steps.find((s) => s.runScript?.file === 'scripts/sms-code.js');
  assert.equal(code.runScript.env.PHONE_NUMBER, phones[0]);
  assert.ok(!steps.some((s) => s.runFlow?.file === 'subflows/admit.yaml'));
  const restart = steps.indexOf('stopApp');
  assert.ok(restart > 0);
  assert.equal(steps[restart + 1], 'launchApp');
  for (const part of [steps.slice(0, restart), steps.slice(restart + 1)]) {
    const texts = part.map((s) => s.assertVisible).filter((s) => typeof s === 'string');
    for (const message of ['Coffee on Saturday?', 'See you at the market']) {
      assert.ok(texts.some((pattern) => new RegExp(pattern).test(message)));
    }
  }
});
