// index.html + css + 모든 JS 모듈을 하나의 HTML 파일(dist/game.html)로 합칩니다.
// 서버 없이 파일을 더블클릭해서 열거나, 한 파일로 공유할 때 사용합니다.
// 사용법: node tools/build-single.mjs
//
// 단순 합치기 방식이라 모듈끼리 같은 최상위 이름을 쓰면 안 됩니다.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const order = [];
const seen = new Set();

function visit(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/import\s[^;]*?from\s+['"](.+?)['"];?/gs)) {
    visit(resolve(dirname(file), m[1]));
  }
  const body = src
    .replace(/import\s[^;]*?from\s+['"].+?['"];?/gs, '')
    .replace(/^export\s+/gm, '');
  order.push(`// ---- ${relative(root, file)} ----\n${body}`);
}

visit(resolve(root, 'src/main.js'));

let html = readFileSync(resolve(root, 'index.html'), 'utf8');
const css = readFileSync(resolve(root, 'css/style.css'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="css\/style.css"[^>]*>/, () => `<style>\n${css}</style>`);
html = html.replace(
  /<script type="module" src="src\/main.js"><\/script>/,
  () => `<script type="module">\n${order.join('\n')}\n</script>`,
);

mkdirSync(resolve(root, 'dist'), { recursive: true });
writeFileSync(resolve(root, 'dist/game.html'), html);
console.log('dist/game.html 생성 완료');
