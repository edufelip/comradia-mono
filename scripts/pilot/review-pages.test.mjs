import assert from 'node:assert/strict';
import test from 'node:test';
import { renderReviewPages } from './review-pages.mjs';

const pages = renderReviewPages();

test('review pages have a single heading, a draft notice and only offline navigation', () => {
  assert.deepEqual(Object.keys(pages).sort(), [
    'child-safety',
    'delete-account',
    'privacy',
    'support',
    'terms',
  ]);
  for (const html of Object.values(pages)) {
    assert.equal(html.match(/<h1>/g)?.length, 1);
    assert.match(html, /Rascunho para revisão/);
    assert.match(html, /noindex,nofollow/);
    assert.doesNotMatch(html, /<(?:form|script|iframe)\b/i);
    for (const [, href] of html.matchAll(/<a href="([^"]+)"/g)) {
      assert.ok(
        Object.keys(pages).some((slug) => href === slug + '.html'),
        href,
      );
    }
  }
});

test('deletion, safety and help explain both the user action and unconfirmed channel', () => {
  assert.match(pages['delete-account'], /Excluir minha conta/);
  assert.match(pages['delete-account'], /Denúncias podem ser mantidas/);
  assert.match(pages['child-safety'], /Pessoa menor de idade/);
  assert.match(pages['child-safety'], /Enviar denúncia/);
  assert.match(pages.support, /Pessoas bloqueadas/);
  for (const slug of ['delete-account', 'child-safety', 'support'])
    assert.match(pages[slug], /canal.*confirmad/i);
  assert.match(pages.privacy, /RASCUNHO/);
  assert.match(pages.terms, /RASCUNHO/);
});
