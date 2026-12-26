// index.html + 모든 JS 모듈을 하나의 HTML 파일(dist/game.html)로 합칩니다.
// 서버 없이 파일을 더블클릭해서 열거나, 한 파일로 공유할 때 사용합니다.
// 사용법: node tools/build-single.mjs
//
// 단순 합치기 방식이라 모듈끼리 같은 최상위 이름을 쓰면 안 됩니다. 겹치면 멈추고 알려줍니다.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const order = [];
const seen = new Set();
const names = new Map();
const LINKS = /^(?:import|export)\s[^;]*?from\s+['"](.+?)['"];?/gms;

function visit(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const src = readFileSync(file, 'utf8');
  // import … from 과 export … from (index.js 의 창구) 을 따라가고, 합친 뒤에는 필요 없으므로 지움
  for (const m of src.matchAll(LINKS)) visit(resolve(dirname(file), m[1]));
  const body = src.replace(LINKS, '').replace(/^export\s+/gm, '').trim();
  for (const [, name] of body.matchAll(/^(?:async )?(?:const|let|function|class)\s+(\w+)/gm)) {
    if (names.has(name)) throw new Error(`최상위 이름이 겹침: ${name} (${names.get(name)}, ${relative(root, file)})`);
    names.set(name, relative(root, file));
  }
  order.push(`// ---- ${relative(root, file)} ----\n${body}`);
}

visit(resolve(root, 'src/main.js'));

let html = readFileSync(resolve(root, 'index.html'), 'utf8');
html = html.replace(
  /<script type="module" src="src\/main.js"><\/script>/,
  () => `<script type="module">\n${order.join('\n')}\n</script>`,
);

mkdirSync(resolve(root, 'dist'), { recursive: true });
writeFileSync(resolve(root, 'dist/game.html'), html);
// 연출 방식별 시험판
for (const [style, name] of [['war', '워 게임형'], ['limbus', '림버스 컴퍼니형']]) {
  const page = html.replace('name="battle-style" content="war"', `name="battle-style" content="${style}"`)
    .replace('<title>헥사 택틱스</title>', `<title>헥사 택틱스 · ${name} 연출</title>`);
  writeFileSync(resolve(root, `dist/${style}.html`), page);
}
console.log('dist/game.html, dist/war.html, dist/limbus.html 생성 완료');
