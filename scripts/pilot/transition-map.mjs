// Run from any directory after installing apps/mobile dependencies.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const mobile = fileURLToPath(new URL('../../apps/mobile/', import.meta.url));
const ts = createRequire(join(mobile, 'package.json'))('typescript');
const map = new URL('../../docs/qa/transition-map.md', import.meta.url);
const marker = '<!-- generated transition inventory -->';
const rows = [];
const compact = (node) => node.getText().replace(/\s+/g, ' ');

function scan(file) {
  const source = ts.createSourceFile(
    file,
    readFileSync(join(mobile, file), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  if (source.parseDiagnostics.length) throw Error('Cannot parse ' + file);
  const add = (value) => rows.push(file + '  ' + value);
  if (file.startsWith('app/')) add('entry');
  let screenIndex = 0;
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = compact(node.tagName);
      const props = node.attributes.properties.filter(ts.isJsxAttribute);
      const name = (prop) => compact(prop.name);
      const events = props.filter((prop) =>
        /^(on[A-Z]|href$|action$|tabBarButton$|screenLayout$|transitionKey$|stateKey$|scrollResetKey$|animationType$)/.test(
          name(prop),
        ),
      );
      const motion = /^(DsStateFade|DsMotionView|DsSheet)$/.test(tag);
      if (events.length || motion || /^(Stack|Tabs)\.(Screen|Protected)$/.test(tag)) {
        const keys = props.filter(
          (prop) =>
            /^(testID|name|guard|disabled|loading|editable)$/.test(name(prop)) ||
            (motion && /^(enter|variant|visible|active|delay)$/.test(name(prop))),
        );
        const label = tag.endsWith('.Screen') ? tag + '#' + screenIndex++ : tag;
        add([label, ...keys.map(compact), ...events.map(compact)].join(' '));
      }
    }
    if (
      ts.isPropertyAssignment(node) &&
      /^(on[A-Z]|tabBarButton$|presentation$|animation$|animationTypeForReplace$|animationDuration$|sceneStyleInterpolator$|transitionSpec$)/.test(
        compact(node.name),
      )
    )
      add(compact(node));
    if (
      ts.isCallExpression(node) &&
      /^(useStateOpacity$|router\.|navigation\.|Linking\.|openBrowserAsync$|launchImageLibraryAsync$|Notifications\.requestPermissionsAsync$|backend\.(signInWith|startPhone|confirmPhone))/.test(
        compact(node.expression),
      )
    ) {
      add(compact(node));
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

function walk(dir) {
  for (const entry of readdirSync(join(mobile, dir), { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== '__tests__') walk(file);
    if (entry.isFile() && /\.[jt]sx?$/.test(file) && !/\.(test|spec|d)\.[jt]sx?$/.test(file))
      scan(file);
  }
}
for (const dir of ['app', 'features', 'components', 'hooks', 'services']) walk(dir);
const [body, previous, extra] = readFileSync(map, 'utf8').split(marker);
if (!body.trim() || previous === undefined || extra !== undefined)
  throw Error('Expected one inventory marker');
const inventory = '\n\n```text\n' + rows.sort().join('\n') + '\n```\n\n</details>\n';
if (process.argv[2] === '--write') {
  writeFileSync(map, body + marker + inventory);
} else if (inventory !== previous) {
  const remaining = previous.split('\n');
  for (const row of inventory.split('\n')) {
    const index = remaining.indexOf(row);
    if (index < 0) console.error('+', row);
    else remaining.splice(index, 1);
  }
  for (const row of remaining) console.error('-', row);
  process.exitCode = 1;
}
console.log(
  rows.length +
    ' source records across ' +
    new Set(rows.map((row) => row.split('  ')[0])).size +
    ' files',
);
