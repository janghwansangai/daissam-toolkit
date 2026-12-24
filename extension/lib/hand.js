// 마우스 누르기 손(이미지 편집기). 핀 · 판서의 ‘클릭 표시’ 와 같은 그림이라 숫자도 발표 도우미 앱(InkShape)과 같다.
// 100 단위 칸에 위에서 아래로 적은 좌표이고, 손끝 TIP 이 누르는 자리다.
export const TIP = [40, 34];
export const HAND = [[32,70],[32,40],[32,29,48,29,48,40],[48,62],[48,56,61,56,61,63],[61,66],[61,60,73,60,73,67],[73,70],[73,64,85,65,85,73],[85,92],[85,108,76,116,62,116],[52,116],[42,116,37,110,32,102],[17,82],[12,75,20,68,27,74],[32,79]];
export const FOLDS = [[48,62,48,76],[61,66,61,76],[73,70,73,78]];
export const RAYS = [[23,34,9,34],[28,22,18,12],[40,17,40,3],[52,22,62,12],[57,34,71,34]];
const BADGE = [76, 99, 25];   // 번호가 앉는 자리: 손등 오른쪽 아래. 누르는 자리(손끝)를 가리지 않는다.
const DARK = '#171717';
// 굵기 단추(2 · 4 · 8)에 따른 크기. 100 단위의 몇 배로 그릴지다.
export const handScale = size => .33 + size * .072;
// 손과 번호가 차지하는 네모
export function handBox(x, y, k, numbered) {
  const right = numbered ? BADGE[0] + BADGE[2] + 3 : 88, low = numbered ? BADGE[1] + BADGE[2] + 3 : 119;
  return {x: x + (6 - TIP[0]) * k, y: y - TIP[1] * k, w: (right - 6) * k, h: low * k};
}
export function paintHand(c, x, y, k, ink, n = 0, inkOn = '#fff', face = 'sans-serif') {
  c.save(); c.translate(x - TIP[0] * k, y - TIP[1] * k); c.scale(k, k); c.lineCap = c.lineJoin = 'round';
  // 밝은 색을 골라도 흰 화면에서 보이도록 진한 바탕선을 먼저 긋는다.
  c.beginPath(); for (const [a, b, d, e] of RAYS) { c.moveTo(a, b); c.lineTo(d, e); }
  c.strokeStyle = 'rgba(23,23,23,.45)'; c.lineWidth = 9; c.stroke(); c.strokeStyle = ink; c.lineWidth = 6; c.stroke();
  c.beginPath(); c.moveTo(...HAND[0]); for (const step of HAND.slice(1)) step.length === 2 ? c.lineTo(...step) : c.bezierCurveTo(...step); c.closePath();
  c.fillStyle = '#fff'; c.fill(); c.strokeStyle = DARK; c.lineWidth = 5; c.stroke();
  c.beginPath(); for (const [a, b, d, e] of FOLDS) { c.moveTo(a, b); c.lineTo(d, e); } c.lineWidth = 3.5; c.stroke();
  if (n) {
    const [bx, by, r] = BADGE;
    c.beginPath(); c.arc(bx, by, r, 0, Math.PI * 2); c.fillStyle = ink; c.fill(); c.lineWidth = 4; c.stroke();
    c.fillStyle = inkOn; c.font = `800 ${n > 99 ? 20 : n > 9 ? 27 : 33}px ${face}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), bx, by + 1.5);
  }
  c.restore();
}
