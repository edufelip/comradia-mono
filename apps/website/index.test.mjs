import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bindInviteForm, canEnroll, pilot, requestInvite } from './pilot.mjs';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const origin = 'https://pilot.example';
const approved = {
  verified: true,
  noticeVersion: 'test-1',
  endpoint: '/requests',
  policyUrl: '/privacy',
  retentionDays: 30,
  withdrawalEmail: 'help@pilot.example',
};
const entry = { city: 'São Paulo', email: 'person@pilot.example', adult: true, consent: true };

test('the closed PT-BR page offers a fictional choice without signup fields', () => {
  assert.match(html, /lang="pt-BR"/);
  assert.match(html, /Inscrições encerradas|Inscrições fechadas/);
  assert.match(html, /fictíci[oa]/i);
  assert.equal(html.match(/<details name="resposta">/g)?.length, 2);
  assert.doesNotMatch(html, /<form\b|<input\b/i);
  assert.equal(canEnroll(pilot, origin), false);
});

test('opening requires complete, verified settings and a same-origin HTTPS endpoint', () => {
  assert.ok(canEnroll(approved, origin));
  for (const key of Object.keys(approved)) {
    assert.equal(canEnroll({ ...approved, [key]: undefined }, origin), false, key);
  }
  for (const changes of [
    { verified: false },
    { noticeVersion: '   ' },
    { endpoint: '//example.org' },
    { endpoint: '/\\example.org' },
    { policyUrl: 'javascript:void(0)' },
    { policyUrl: '#' },
    { policyUrl: 'pending' },
    { retentionDays: 0 },
    { retentionDays: 31 },
    { withdrawalEmail: 'help' },
  ])
    assert.equal(canEnroll({ ...approved, ...changes }, origin), false);
  assert.equal(canEnroll(approved, 'http://pilot.example'), false);
});

test('invalid data or closed settings never reach the endpoint', async () => {
  let calls = 0;
  const send = () => {
    calls++;
  };
  for (const changes of [
    { city: '   ' },
    { city: 'Av. Central, 123' },
    { email: 'abc' },
    { adult: false },
    { consent: false },
  ]) {
    await assert.rejects(requestInvite(approved, origin, { ...entry, ...changes }, send));
  }
  await assert.rejects(requestInvite(pilot, origin, entry, send));
  assert.equal(calls, 0);
});

test('new and duplicate requests send only the four fields and receive the same acknowledgment', async () => {
  const payloads = [];
  const send = async (url, options) => {
    assert.equal(url, '/requests');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers['X-Pilot-Notice'], 'test-1');
    assert.equal(options.headers['X-Pilot-Days'], '30');
    payloads.push(JSON.parse(options.body));
    return Response.json({ accepted: true });
  };
  for (const answer of ['A', 'B']) {
    await requestInvite(approved, origin, { ...entry, city: ' São Paulo ', answer }, send);
  }
  assert.deepEqual(payloads, [entry, entry]);
});

test('network errors, server failures, or missing acknowledgment never count as success', async () => {
  for (const send of [
    async () => {
      throw new TypeError('offline');
    },
    async () => Response.json({ accepted: true }, { status: 500 }),
    async () => new Response('<html>fallback</html>'),
    async () => Response.json({ accepted: false }),
    async () => Response.json({ accepted: 'true' }),
  ])
    await assert.rejects(requestInvite(approved, origin, entry, send));
});

test('a stale consent notice requires a reload', async () => {
  await assert.rejects(
    requestInvite(approved, origin, entry, async () => new Response(null, { status: 409 })),
    /Notice changed/,
  );
});

test('pilot availability precedes the demo and explains choice privacy', () => {
  assert.match(html, /Inscrições fechadas[\s\S]*Conversa fictícia[\s\S]*Sua escolha fica só nesta página/);
});

function inviteFixture(submit) {
  let focus;
  const controls = { disabled: false };
  const button = { focus: () => { focus = 'submit'; } };
  const status = { focus: () => { focus = 'status'; } };
  const reload = { hidden: true };
  const form = {
    elements: {
      city: { value: entry.city }, email: { value: entry.email },
      adult: { checked: true }, consent: { checked: true },
    },
    querySelector: (selector) => selector === 'fieldset' ? controls : button,
    reportValidity: () => true,
    remove() { this.removed = true; },
  };
  bindInviteForm(form, status, reload, submit);
  return { form, controls, status, reload, focus: () => focus,
    send: () => form.onsubmit({ preventDefault() {} }) };
}

test('changed notice retires the old form and offers reload without resubmitting', async () => {
  let calls = 0;
  const ui = inviteFixture(async () => {
    calls++;
    throw new Error('Notice changed');
  });
  await ui.send();
  await ui.send();
  assert.equal(calls, 1);
  assert.equal(ui.form.removed, true);
  assert.equal(ui.reload.hidden, false);
  assert.match(ui.status.textContent, /Recarregue/);
  assert.equal(ui.focus(), 'status');
});

test('double submit is ignored, failure allows retry and success focuses confirmation', async () => {
  let calls = 0;
  const ui = inviteFixture(async (fields) => {
    assert.deepEqual(fields, entry);
    if (++calls === 1) throw new Error('offline');
  });
  await Promise.all([ui.send(), ui.send()]);
  assert.equal(calls, 1);
  assert.equal(ui.controls.disabled, false);
  assert.equal(ui.focus(), 'submit');
  assert.match(ui.status.textContent, /Tente novamente/);
  await ui.send();
  assert.equal(calls, 2);
  assert.equal(ui.form.removed, true);
  assert.equal(ui.reload.hidden, true);
  assert.equal(ui.focus(), 'status');
  assert.match(ui.status.textContent, /Pedido recebido/);
});

test('closing intake while the form is open stops retries and never confirms a request', async () => {
  let calls = 0;
  const ui = inviteFixture((fields) =>
    requestInvite(approved, origin, fields, async () => {
      calls++;
      return new Response('Not Found', { status: 404 });
    }),
  );
  await ui.send();
  await ui.send();
  assert.equal(calls, 1);
  assert.equal(ui.form.removed, true);
  assert.equal(ui.reload.hidden, true);
  assert.match(ui.status.textContent, /Inscrições fechadas/);
  assert.doesNotMatch(ui.status.textContent, /Pedido recebido|Tente novamente/);
  assert.equal(ui.focus(), 'status');
});
