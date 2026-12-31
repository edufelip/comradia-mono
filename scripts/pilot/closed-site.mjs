import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const source = new URL('../../apps/website/', import.meta.url);

// Build an isolated Hosting directory. Never copy the invitation client,
// tests, private drafts, environment files or backend configuration.
export function buildClosedSite() {
  const html = readFileSync(new URL('index.html', source), 'utf8').replace(
    '    <script type="module" src="./pilot.mjs"></script>\n',
    '',
  );
  if (!html.includes('Inscrições fechadas.') || /<(?:script|form|input|iframe)\b/i.test(html)) {
    throw new Error('The public page must be static with enrollment closed.');
  }
  const root = mkdtempSync(join(tmpdir(), 'comradia-closed-'));
  const directory = join(root, 'public');
  mkdirSync(join(directory, 'fonts'), { recursive: true });
  writeFileSync(join(directory, 'index.html'), html);
  for (const name of [
    'styles.css',
    'robots.txt',
    'fonts/LICENSE.txt',
    'fonts/Geist_400Regular.ttf',
    'fonts/Geist_500Medium.ttf',
    'fonts/Geist_700Bold.ttf',
  ])
    copyFileSync(new URL(name, source), join(directory, name));
  const hosting = {
    public: 'public',
    headers: [
      {
        source: '**',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "default-src 'none'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Cache-Control', value: 'no-cache' },
        ],
      },
    ],
  };
  writeFileSync(join(root, 'firebase.json'), JSON.stringify({ hosting }, null, 2));
  return root;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(buildClosedSite());
}
