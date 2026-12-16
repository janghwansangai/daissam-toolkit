// 스톱워치 · 타이머의 시간 계산(v0.47.0). 사이드바(panel.js)와 떠 있는 시계(clock.js)가 같은 값을 같은 글자로 그리게 한 곳에 둔다.
// 여기에는 chrome.* 호출이 없다 — 저장된 값과 ‘지금’ 을 받아 보여 줄 것만 돌려준다(브라우저 없이 시험).
//
// 저장 모양(chrome.storage.local, 이 컴퓨터에만 · 백업에 담지 않음):
//  · watch        {from, held, laps} — from: 흐르기 시작한 시각(멈춰 있으면 0), held: 그 전까지 쌓인 ms
//  · timerEndsAt  흐르는 타이머가 끝나는 시각(흐르지 않으면 0)
//  · timerLeft    멈춰 둔 타이머의 남은 ms(멈춰 있지 않으면 0)
//  · timerSet     정해 둔 시간(초). 초기화하면 이 시간으로 돌아간다
//  · timerDoneAt  타이머가 끝난 시각(새로 정하거나 시작 · 초기화하면 0)
// 화면은 늘 ‘기준 시각 + 지금’ 으로 다시 계산한다. 사이드바를 닫거나 탭을 옮겨 그리기가 멈춰도 시간이 틀어지지 않는다.

export const TIMER_KEYS = ['timerEndsAt', 'timerLeft', 'timerSet', 'timerDoneAt'];
export const TIMER_MAX = 10800;            // 3시간(초) — 서비스 워커의 tool-timer 와 같은 상한
export const TIMER_DEFAULT = 300;          // 사이드바 입력칸의 처음 값(5분)과 같다
export const PRESETS = [60, 180, 300, 600];
export const WARN_MS = 10000;              // 마지막 10초는 빨간 숫자
export const FLASH_MS = 10000;             // 끝나고 10초 동안 바탕이 깜빡인다(그 뒤로는 빨간 채로)
export const DONE_KEEP_MS = 10 * 60000;    // 끝난 지 10분이 지나면 정해 둔 시간으로 돌아가 보인다
const num = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
const pad = n => String(n).padStart(2, '0');

export function clampSeconds(value) {
  return Math.max(1, Math.min(TIMER_MAX, Math.round(num(value)) || 0));
}
export function watchState(raw) {
  const w = raw && typeof raw === 'object' ? raw : {};
  return {from: Math.max(0, num(w.from)), held: Math.max(0, num(w.held)), laps: Array.isArray(w.laps) ? w.laps.filter(n => Number.isFinite(n)).slice(0, 40) : []};
}
export function watchElapsed(raw, now) {
  const w = watchState(raw);
  return w.held + (w.from ? Math.max(0, now - w.from) : 0);
}
// 0.1초까지. 한 시간이 넘으면 시를 앞에 붙인다(예전 사이드바는 75:00.0 처럼 분만 늘었다).
export function watchText(ms) {
  const tenths = Math.floor(Math.max(0, num(ms)) / 100);
  const s = Math.floor(tenths / 10), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
  return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(sec) + '.' + (tenths % 10);
}
// 남은 시간은 올림으로 보인다 — 시작하면 05:00, 끝나는 바로 그 순간에 00:00.
export function timerText(ms) {
  const s = Math.ceil(Math.max(0, num(ms)) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
  return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(sec);
}
// phase: idle(정해 둠) · run(흐름) · pause(멈춤) · done(끝남). run 인데 지금이 끝 시각을 지났으면 done 으로 본다
// (서비스 워커의 알람은 늦을 수 있다 — 화면은 기다리지 않는다). due 는 그때 끝났다고 알려야 하는지.
export function timerView(raw, now) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const set = s.timerSet ? clampSeconds(s.timerSet) : TIMER_DEFAULT;
  const endsAt = num(s.timerEndsAt), paused = num(s.timerLeft), doneAt = num(s.timerDoneAt);
  if (endsAt > 0) {
    const left = Math.max(0, endsAt - now);
    return left > 0 ? {phase: 'run', left, set, endsAt} : {phase: 'done', left: 0, set, endsAt, due: true};
  }
  if (paused > 0) return {phase: 'pause', left: paused, set};
  // 오래전에 끝난 것은 ‘끝’ 으로 붙잡아 두지 않는다 — 한참 뒤에 시계를 열었을 때 빨간 화면이 반기지 않게.
  if (doneAt > 0 && now - doneAt < DONE_KEEP_MS) return {phase: 'done', left: 0, set};
  return {phase: 'idle', left: set * 1000, set};
}
// 막대(남은 비율). 멈춘 시간까지 정한 시간보다 길 수는 없지만 옛 값이 섞여도 0~1 을 넘지 않게.
export function timerFraction(view) {
  const total = view.set * 1000;
  return total > 0 ? Math.max(0, Math.min(1, view.left / total)) : 0;
}
