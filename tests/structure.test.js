// 구조 시험: 파일끼리 정해진 방향으로만 불러 쓰는지 (규칙이 화면을 모르고, 연출을 통째로 바꿀 수 있게)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
const files = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => f.replaceAll('\\', '/'));
const code = Object.fromEntries(files.map((f) => [f, readFileSync(resolve(src, f), 'utf8')]));
const uses = (f) => [...code[f].matchAll(/^(?:import|export)\s[^;]*?from\s+'(\..+?)';/gms)]
  .map((m) => relative(src, resolve(src, dirname(f), m[1])).replaceAll('\\', '/'));
const folder = (f) => (f.includes('/') && !f.startsWith('..') ? f.split('/')[0] : f);

test('파일끼리 서로 물고 물리지 않는다', () => {
  const done = new Set();
  const visit = (f, path) => {
    assert.ok(!path.includes(f), `순환: ${[...path.slice(path.indexOf(f)), f].join(' → ')}`);
    if (done.has(f) || !code[f]) return;
    for (const g of uses(f)) visit(g, [...path, f]);
    done.add(f);
  };
  for (const f of files) visit(f, []);
});

// 폴더별로 불러 써도 되는 곳 (자기 폴더와 data/ 는 언제나)
const ALLOWED = {
  rules: ['hex.js'],
  ui: [],
  app: ['hex.js', 'rules', 'sound.js'],
  board: ['hex.js', 'rules', 'ui', 'app'],
  screens: ['rules', 'ui', 'app', 'board'],
  stage: ['hex.js', 'rules', 'ui', 'app', 'board', 'sound.js'],
};

test('폴더는 정해진 방향으로만 불러 쓴다: 규칙은 화면을, 진행·전장·화면은 연출을 모른다', () => {
  for (const f of files) {
    const from = folder(f);
    if (!ALLOWED[from]) continue;
    for (const to of uses(f).map(folder)) {
      if (to === from || to.startsWith('..')) continue;
      assert.ok(ALLOWED[from].includes(to), `${f} → ${to}`);
    }
  }
});

test('규칙 폴더 밖에서는 rules/index.js 로만 불러 쓴다', () => {
  for (const f of files.filter((x) => folder(x) !== 'rules')) {
    for (const g of uses(f)) assert.ok(!g.startsWith('rules/') || g === 'rules/index.js', `${f} → ${g}`);
  }
});

test('한 파일 버전으로 합칠 수 있게 최상위 이름이 겹치지 않는다', () => {
  const owner = {};
  for (const f of files) {
    for (const [, n] of code[f].matchAll(/^(?:export )?(?:async )?(?:const|let|function|class)\s+(\w+)/gm)) {
      assert.ok(!owner[n], `${n}: ${owner[n]} · ${f}`);
      owner[n] = f;
    }
  }
});
