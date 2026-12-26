// 전투 연출 방식 (비교 시험판). 한 판에서는 하나만 씀. 정하는 곳: index.html 의 battle-style (tools/build-single.mjs 가 방식별로 파일을 만듦)
//   war    워 게임형: 전장에는 문양이 새겨진 장기말. 명령할 때 캐릭터의 모습, 특수 연출은 다른 화면으로 넘어감
//   limbus 림버스 컴퍼니형: 캐릭터가 전장에 서 있고, 이동과 공격도 전장 안에서 그대로 보여줌

export const LOOK_STYLES = { war: '워 게임형', limbus: '림버스 컴퍼니형' };
export const look = { style: 'war' };
export const setLook = (style) => { if (LOOK_STYLES[style]) look.style = style; };
export const onField = () => look.style === 'limbus';
