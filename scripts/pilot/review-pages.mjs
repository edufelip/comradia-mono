// Private review only. Keep these drafts out of the static website and store submissions.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// Reuse the Markdown parser in the locked Firebase tools installation.
const { marked } = createRequire(new URL('../../apps/firebase/package.json', import.meta.url))(
  'marked',
);
const draft = (doc) =>
  readFileSync(new URL('../../docs/legal/' + doc + '.pt-BR.md', import.meta.url), 'utf8');
const pages = {
  support: [
    'Ajuda',
    `# Como podemos ajudar?

## Entrar na conta

Confira o DDD e o número do celular antes de pedir outro código. Nunca compartilhe o código de acesso nem a sua senha.

## Bloquear ou denunciar

Abra as opções de segurança do perfil ou da conversa. Escolha **Bloquear** para interromper o contato. Para desfazer o bloqueio, abra **Perfil → Pessoas bloqueadas**.

Use **Denunciar** para enviar um caso à equipe. Escolha o motivo e toque em **Enviar denúncia**. Uma denúncia também bloqueia a pessoa. [Veja como denunciar suspeitas envolvendo menores](child-safety.html).

## Conta e dados

[Veja como excluir a conta](delete-account.html) ou leia a [política de privacidade](privacy.html).

## Falar com a equipe

O canal de atendimento ainda não foi confirmado. Não envie dados pessoais durante os testes.`,
  ],
  'delete-account': [
    'Excluir conta',
    `# Excluir minha conta

1. Entre na Comradia e abra **Perfil**.
2. Toque em **Excluir minha conta**. Se o app pedir, saia e entre de novo antes de continuar.
3. Leia o aviso. Para desistir, escolha manter a conta. Para confirmar, toque novamente em **Excluir minha conta**.

## O que muda

A exclusão é irreversível. Ela remove o perfil, as fotos, as curtidas, os matches, os bloqueios e as mensagens que você enviou. Desinstalar o app não exclui a conta.

Denúncias podem ser mantidas para análise e proteção de outras pessoas. Veja a seção 10 da [política de privacidade](privacy.html).

## Não consigo entrar

O canal externo para solicitar exclusão ainda precisa ser confirmado. Se uma tentativa falhar, parte dos dados já pode ter sido excluída. Não envie documentos nem códigos de acesso.`,
  ],
  'child-safety': [
    'Segurança infantil',
    `# Proteção de crianças e adolescentes

A Comradia é exclusiva para pessoas com 18 anos ou mais. Proibimos o abuso e a exploração sexual de crianças e adolescentes, incluindo aliciamento, chantagem sexual e a produção, solicitação ou circulação de imagens de abuso.

## Como denunciar

No perfil ou na conversa, abra as opções de segurança e escolha **Denunciar**. Se suspeitar que a pessoa tem menos de 18 anos, selecione **Pessoa menor de idade**. Para outros casos, selecione **Outro motivo** e descreva a preocupação em texto. Toque em **Enviar denúncia**.

Não baixe, copie nem encaminhe imagens de abuso. Não inclua imagens ou links para esse material na denúncia.

## Resposta da equipe

A equipe deve interromper o acesso de contas de menores, remover o conteúdo e encaminhar casos às autoridades competentes quando exigido. O responsável pelo atendimento e o canal externo de segurança ainda precisam ser confirmados.`,
  ],
  privacy: ['Privacidade', draft('privacy-policy')],
  terms: ['Termos', draft('terms').replaceAll('privacy-policy.pt-BR.md', 'privacy.html')],
};

// Do not turn the proposed contact in the draft into an active mail link.
function renderDocument(source) {
  const renderer = new marked.Renderer();
  renderer.link = ({ href, text }) => {
    if (!Object.keys(pages).some((slug) => href === slug + '.html')) return text;
    return '<a href="' + href + '">' + text + '</a>';
  };
  return marked.parse(source, { renderer });
}

export function renderReviewPages() {
  const nav = Object.entries(pages)
    .map(([slug, [title]]) => '<a href="' + slug + '.html">' + title + '</a>')
    .join('');
  return Object.fromEntries(
    Object.entries(pages).map(([slug, [title, source]]) => [
      slug,
      `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'self' 'unsafe-inline';font-src 'self';base-uri 'none';form-action 'none'">
<title>${title} · Comradia · Revisão</title><link rel="stylesheet" href="styles.css">
<style>
main.container {max-width: 46rem;min-width:0;grid-template-columns:minmax(0,1fr)}
nav {display:flex;flex-wrap:wrap;column-gap:1rem}
a {color:var(--accent-text);text-underline-offset:.18em}
nav a {display:inline-flex;align-items:center;min-height:44px}
h1 {font-size:clamp(1.85rem,6vw,2.5rem)}
h2,h3 {margin-block:1.8rem .75rem}
ol,ul {padding-inline-start:1.4rem}
li {margin-block:.65rem}
table {table-layout:fixed;width:100%;border-collapse:collapse}
th,td {border:1px solid var(--border-strong);padding:.5rem;text-align:left;vertical-align:top}
strong.notice {display:block;border-inline-start:4px solid var(--accent);padding-inline-start:1rem}
</style></head><body><main class="container">
<strong class="notice">Comradia · Rascunho para revisão. Sem vigência.</strong>
<article>${renderDocument(source)}</article>
<nav aria-label="Ajuda e documentos">${nav}</nav></main></body></html>`,
    ]),
  );
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const dir = new URL('../../outputs/comradia-review/', import.meta.url);
  mkdirSync(new URL('fonts/', dir), { recursive: true });
  for (const asset of [
    'styles.css',
    ...['400Regular', '500Medium', '700Bold'].map((w) => 'fonts/Geist_' + w + '.ttf'),
  ]) {
    copyFileSync(new URL('../../apps/website/' + asset, import.meta.url), new URL(asset, dir));
  }
  for (const [slug, html] of Object.entries(renderReviewPages())) {
    writeFileSync(new URL(slug + '.html', dir), html);
  }
}
