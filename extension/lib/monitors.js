// 다른 모니터 찾기(v0.48.1). 새 권한(system.display) 없이 한다.
// Chrome 은 반 넘게 화면 밖으로 나가는 창을 만들거나 옮기기를 거절한다(“Bounds must be at least 50% within visible screen space”,
// 127 · 150 · 156 실측). 그래서 지금 모니터의 네 변 바로 바깥에 창을 놓아 보아, 처음으로 받아 주는 곳이 옆 모니터다.
// 모니터의 크기는 그 창이 가서 스스로 본다(screen). 서비스 워커에는 screen 이 없으므로 부르는 쪽이 자기 모니터(room)를 함께 보낸다.
// edge: 작업 표시줄 · 메뉴 막대 · 맥 독이 가져간 두께. 쓸 수 있는 자리(avail) 바로 바깥은 아직 같은 모니터일 수 있다.
export const roomHere = () => ({left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight, edge: Math.max(0, screen.width - screen.availWidth, screen.height - screen.availHeight)});
export function cleanRoom(value) {
  const room = {};
  for (const key of ['left', 'top', 'width', 'height', 'edge']) {
    const n = Math.round(Number(value?.[key] ?? (key === 'edge' ? 0 : NaN)));
    if (!Number.isFinite(n) || Math.abs(n) > 100000) throw new Error('모니터 자리가 맞지 않습니다.');
    room[key] = n;
  }
  if (room.width < 200 || room.height < 200 || room.edge < 0) throw new Error('모니터 자리가 맞지 않습니다.');
  return room;
}
// 작업 표시줄 자리까지 그 모니터로 친다. 쓸 수 있는 자리만 보면, 거기 걸친 창을 새 모니터로 잘못 알고 제자리를 맴돈다.
const inside = ({left, top, width, height, edge = 0}, x, y) => x >= left - edge && x < left + width + edge && y >= top - edge && y < top + height + edge;
// 작업 표시줄을 숨기거나 옮기면 같은 모니터도 크기가 달라진다. 가운데가 들어 있으면 같은 모니터로 본다.
const same = (a, b) => inside(a, b.left + b.width / 2, b.top + b.height / 2);
export const middle = (room, size) => ({left: Math.round(room.left + (room.width - size.width) / 2), top: Math.round(room.top + (room.height - size.height) / 2)});
export function beside(room, size, seen = []) {
  // 도크처럼 납작한 창이 작업 표시줄 자리에 걸치면 같은 모니터인데도 받아 준다. 그 두께보다 더 띄운다.
  const gap = Math.max(60, room.edge + 20), mid = middle(room, size), xs = [mid.left, room.left, room.left + room.width - size.width], ys = [mid.top, room.top, room.top + room.height - size.height];
  const spots = [
    ...ys.map(top => ({left: room.left + room.width + gap, top})), ...ys.map(top => ({left: room.left - size.width - gap, top})),
    ...xs.map(left => ({left, top: room.top + room.height + gap})), ...xs.map(left => ({left, top: room.top - size.height - gap}))
  ];
  return spots.filter(spot => !seen.some(one => inside(one, spot.left + size.width / 2, spot.top + size.height / 2)));
}
// put(자리) 은 창을 거기 놓아 보고, Chrome 이 거절하면 null 을 준다. 모니터가 셋 이상이면 들렀던 곳(trail)을 빼고 찾다가,
// 새로 갈 곳이 없으면 들렀던 순서대로 처음부터 다시 돈다. 다른 모니터가 없으면 null.
export async function nextMonitor(room, size, trail, put) {
  const seen = [...trail.filter(one => !same(one, room)), room];
  // 지금 모니터의 옆부터 보고, 없으면 들렀던 모니터의 옆도 본다(가운데 모니터의 왼쪽과 오른쪽처럼 서로 닿지 않는 모니터가 있다).
  for (const from of [...seen].reverse()) for (const spot of beside(from, size, seen)) { const made = await put(spot); if (made) return {made, trail: seen}; }
  for (const one of seen.slice(0, -1)) { const made = await put(middle(one, size)); if (made) return {made, trail: []}; }
  return null;
}
// 창이 옮겨진 뒤 그 창에서 부른다. screen 은 창보다 조금 늦게 새 모니터를 가리키므로, 창의 가운데가 그 안에 들 때까지 기다린다.
// 1초가 지나도 맞지 않으면 null — 옛 모니터의 크기로 창을 되돌려 놓지 않게 그대로 둔다.
export async function settled() {
  for (let i = 0; i < 20; i++) {
    const me = await chrome.windows.getCurrent(), room = roomHere();
    if (inside(room, me.left + me.width / 2, me.top + me.height / 2)) return {me, room};
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return null;
}
