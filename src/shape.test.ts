// Keeps the code free of copies: a repeated block, a second home for something shared, or an unused
// export fails here, so a fix is always made in one place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const files = (dir: string, ext: string) => readdirSync(dir, { recursive: true }).map((f) => `${dir}/${f}`).filter((f) => f.endsWith(ext));
const read = (list: string[]) => list.map((name) => ({ name, text: readFileSync(name, 'utf8') }));
const all = read([...files('src', '.ts'), ...files('tools', '.mjs'), ...files('e2e', '.mjs')]), code = all.filter((f) => !f.name.endsWith('.test.ts'));

/** Pairs of neighbouring lines (comments, imports and mere brackets aside) that stand in more than one place. */
function copies(list: { name: string; text: string }[]): string[] {
  const seen = new Map<string, string>(), out: string[] = [];
  for (const { name, text } of list) {
    const lines = text.split('\n').map((l, i) => ({ at: `${name}:${i + 1}`, l: l.replace(/\s+\/\/.*$/, '').replace(/\s+/g, ' ').trim() })).filter(({ l }) => l.length > 12 && !/^(\/\/|\/?\*|import )/.test(l));
    for (let i = 0; i + 1 < lines.length; i++) {
      const pair = lines[i].l + '\n' + lines[i + 1].l, first = seen.get(pair);
      if (pair.length > 50 && first) out.push(`${first} = ${lines[i].at}: ${lines[i].l.slice(0, 80)}`);
      else seen.set(pair, lines[i].at);
    }
  }
  return out;
}

test('no block of code stands in two places', () => {
  const block = 'const first = compute(input);\nreturn first.map((x) => x.value);\n';
  assert.equal(copies([{ name: 'a', text: block }, { name: 'b', text: 'const other = 1;\n' + block }]).length, 1, 'the check itself works');
  assert.deepEqual(copies(code), []);
});

test('everything shared has one home', () => {
  const HOMES: [string, RegExp, string][] = [
    ['requests', /new XMLHttpRequest|\bfetch\(/, 'src/net.ts'],
    ['key events and key codes', /new KeyboardEvent|\b(?:10009|461|457|403)\b/, 'src/bridge/keys.ts'],
    ['wrapping AquaPlay and names in storage', /__webos\b|'webos\.(?:info|adult)/, 'src/aquaplay.ts'],
    ['words of a language', /[\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Han}\p{Script=Kana}\p{Script=Hangul}]/u, 'src/languages.ts'],
  ];
  for (const [what, pattern, home] of HOMES) assert.deepEqual(code.filter((f) => f.name.startsWith('src/') && pattern.test(f.text)).map((f) => f.name), [home], what);
});

test('every export is used somewhere else', () => {
  const unused = code.filter((f) => f.name.startsWith('src/')).flatMap((f) => [...f.text.matchAll(/^export (?:async )?(?:function\*?|const|interface|type|class) (\w+)/gm)]
    .map((m) => m[1]).filter((name) => !all.some((o) => o !== f && new RegExp(`\\b${name}\\b`).test(o.text))).map((name) => `${f.name}: ${name}`));
  assert.deepEqual(unused, []);
});
