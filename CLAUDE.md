# 작업 메모 (Claude용)

- 사용자는 한국어로 소통하고, 로컬 설치 없이 클라우드에서만 작업합니다. 테스트는 브라우저(GitHub Pages 또는 미리보기 링크)로 합니다.
- 빌드 도구 없음: 순수 ES 모듈. `index.html`을 정적 서버로 열면 됩니다.
- 밸런스/콘텐츠는 `data/`, 규칙은 `src/game.js`(DOM 사용 금지), 화면은 `src/main.js`.
- 변경 후 `npm test` 실행. 새 규칙을 추가하면 `tests/game.test.js`에 테스트도 추가.
- 플레이 버전을 공유할 때는 `npm run build:single` 로 `dist/game.html`을 만들어 아티팩트로 게시.
- `tools/build-single.mjs`는 모듈을 단순히 이어 붙이므로, 모듈끼리 최상위 이름이 겹치면 안 됩니다.
