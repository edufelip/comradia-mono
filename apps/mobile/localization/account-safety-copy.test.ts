import assert from 'node:assert/strict';
import { it } from 'node:test';
import { DICTIONARIES, type SupportedLocale } from './core';

const wording = {
  'en-US': [/unblock/i, /reports may be kept/i, /may already have been deleted/i],
  'pt-BR': [/desbloquear/i, /denúncias podem ser mantidas/i, /já podem ter sido excluídos/i],
  'es-ES': [/desbloquear/i, /denuncias pueden conservarse/i, /puede que ya se hayan eliminado/i],
  'fr-FR': [
    /débloquer/i,
    /signalements peuvent être conservés/i,
    /ont peut-être déjà été supprimées/i,
  ],
  'it-IT': [
    /sbloccare/i,
    /segnalazioni possono essere conservate/i,
    /potrebbero essere già stati eliminati/i,
  ],
  'de-DE': [
    /entblocken/i,
    /meldungen können gespeichert bleiben/i,
    /möglicherweise schon gelöscht/i,
  ],
} satisfies Record<SupportedLocale, RegExp[]>;

for (const locale of Object.keys(wording) as SupportedLocale[]) {
  const copy = DICTIONARIES[locale];
  const [unblock, reports, partial] = wording[locale];

  it(`${locale} explains where to unblock the named person`, () => {
    const prompt = copy['safety.block.confirm_text'];
    assert.match(prompt, /\{name\}/);
    assert.match(prompt, unblock);
    assert.ok(prompt.includes(copy['profile.blocked']));
  });

  it(`${locale} limits deletion to the account and warns about retained reports and partial failure`, () => {
    assert.equal(copy['profile.delete.confirm'], copy['profile.delete_account']);
    assert.match(copy['profile.delete.body'], reports);
    assert.match(copy['profile.delete.error'], partial);
  });
}
