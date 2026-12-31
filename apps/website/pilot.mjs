// Remain closed until the private destination and all disclosures are verified.
export const pilot = {
  verified: false,
  noticeVersion: '',
  endpoint: '',
  policyUrl: '',
  retentionDays: 0,
  withdrawalEmail: '',
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cityPattern = /^[\p{L}\p{M}]+(?:[ ’'.-]+[\p{L}\p{M}]+)*$/u;

export function canEnroll(config, origin) {
  try {
    if (!config.endpoint?.startsWith('/') || !/^(?:\/|https:\/\/)/.test(config.policyUrl))
      return false;
    const endpoint = new URL(config.endpoint, origin);
    const policy = new URL(config.policyUrl, origin);
    return (
      config.verified === true &&
      typeof config.noticeVersion === 'string' &&
      /^[a-zA-Z0-9._-]{1,64}$/.test(config.noticeVersion) &&
      endpoint.protocol === 'https:' &&
      endpoint.origin === origin &&
      endpoint.pathname !== '/' &&
      !endpoint.search &&
      !endpoint.hash &&
      policy.protocol === 'https:' &&
      policy.href !== origin + '/' &&
      !policy.username &&
      !policy.password &&
      Number.isSafeInteger(config.retentionDays) &&
      config.retentionDays > 0 &&
      config.retentionDays <= 30 &&
      emailPattern.test(config.withdrawalEmail)
    );
  } catch {
    return false;
  }
}

export async function requestInvite(config, origin, fields, send = fetch) {
  const city = fields.city.trim();
  const email = fields.email.trim();
  const { adult, consent } = fields;
  if (
    !canEnroll(config, origin) ||
    !cityPattern.test(city) ||
    city.length > 100 ||
    !emailPattern.test(email) ||
    email.length > 254 ||
    adult !== true ||
    consent !== true
  ) {
    throw new Error('Invalid request');
  }

  const response = await send(config.endpoint, {
    method: 'POST',
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      'X-Pilot-Notice': config.noticeVersion,
      'X-Pilot-Days': String(config.retentionDays),
    },
    body: JSON.stringify({ city, email, adult, consent }),
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 404) throw new Error('Intake closed');
  if (response.status === 409) throw new Error('Notice changed');
  if (!response.ok || (await response.json())?.accepted !== true) {
    throw new Error('Missing acknowledgment');
  }
}

function openEnrollment(section) {
  const container = document.createElement('div');
  container.innerHTML = `
    <p>Usamos sua cidade para escolher onde testar o app e seu e-mail só para enviar um possível convite.
      O pedido não cria um perfil nem garante uma vaga. O pedido vale por
      ${pilot.retentionDays} ${pilot.retentionDays === 1 ? 'dia' : 'dias'}. Depois, paramos de usar os dados e
      os encaminhamos para exclusão automática, que pode levar mais tempo. Para retirar o consentimento e pedir a exclusão, escreva para
      <span></span>. <a rel="noreferrer">Política de privacidade</a></p>
    <form method="post">
      <fieldset>
        <label>Cidade (sem bairro ou endereço)
          <input name="city" autocomplete="address-level2" maxlength="100" required />
        </label>
        <label>E-mail
          <input name="email" type="email" autocomplete="email" maxlength="254" required />
        </label>
        <label class="check"><input name="adult" type="checkbox" autocomplete="off" required />Tenho 18 anos ou mais.</label>
        <label class="check"><input name="consent" type="checkbox" autocomplete="off" required />Autorizo a Comradia a usar meus dados para me convidar para o piloto.</label>
        <button>Pedir convite</button>
      </fieldset>
    </form>
    <p role="status" tabindex="-1"></p>
    <button type="button" hidden>Recarregar página</button>`;
  container.querySelector('span').textContent = pilot.withdrawalEmail;
  container.querySelector('a').href = pilot.policyUrl;
  const form = container.querySelector('form');
  const reload = container.querySelector('button[type="button"]');
  reload.onclick = () => location.reload();
  bindInviteForm(form, container.querySelector('[role="status"]'), reload,
    (fields) => requestInvite(pilot, location.origin, fields));
  section.querySelector('.early-access').replaceWith(container);
}

export function bindInviteForm(form, status, reload, submit) {
  const controls = form.querySelector('fieldset');
  const { city, email, adult, consent } = form.elements;
  city.oninput = () => city.setCustomValidity('');
  email.oninput = () => email.setCustomValidity('');
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (controls.disabled) return;
    if (!cityPattern.test(city.value.trim()))
      city.setCustomValidity('Informe apenas o nome da cidade.');
    if (!emailPattern.test(email.value.trim()))
      email.setCustomValidity('Confira o endereço de e-mail.');
    if (!form.reportValidity()) return;

    controls.disabled = true;
    status.textContent = 'Enviando pedido…';
    try {
      await submit({
        city: city.value,
        email: email.value,
        adult: adult.checked,
        consent: consent.checked,
      });
      form.remove();
      status.textContent = 'Pedido recebido. Se houver convite para você, ele chegará por e-mail.';
      status.focus();
    } catch (error) {
      const closed = error?.message === 'Intake closed';
      if (closed || error?.message === 'Notice changed') {
        form.remove();
        reload.hidden = closed;
        status.textContent = closed
          ? 'Inscrições fechadas. Não foi possível confirmar seu pedido.'
          : 'As condições mudaram. Recarregue a página e leia o aviso atualizado.';
        status.focus();
        return;
      }
      controls.disabled = false;
      status.textContent = 'Não foi possível confirmar seu pedido. Tente novamente.';
      form.querySelector('button').focus();
    }
  };
}

if (typeof document !== 'undefined' && canEnroll(pilot, location.origin)) {
  openEnrollment(document.getElementById('pilot'));
}
