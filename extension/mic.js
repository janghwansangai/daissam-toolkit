// 사이드바는 Chrome 의 권한 묻는 창을 띄우지 못한다 — 아직 묻지 않은 상태면 getUserMedia 가 곧바로
// 'Permission dismissed' 로 끝난다(Chrome 159 실측). 이 작은 창(보통 확장 페이지)에서는 묻는 창이 뜬다.
// 여기서 한 번 ‘허용’ 하면 같은 확장인 사이드바도 마이크를 쓴다. 마이크는 허용을 확인하자마자 끈다.
(() => {
  const $ = id => document.getElementById(id);
  const STATES = ['asking', 'ok', 'dismissed', 'blocked', 'system', 'nodevice', 'busy', 'other'];
  // 시도마다 번호를 매긴다. 묻는 동안 다른 곳(설정 · 다시 확인)에서 허용되면 새 시도가 이기고, 늦게 끝난 옛 시도는 화면을 바꾸지 않는다.
  let attempt = 0, closing = 0;
  function show(state, why = '') {
    for (const name of STATES) $(name).hidden = name !== state;
    $('why').textContent = why;
    document.body.dataset.state = state;
  }
  async function permission() {
    try { return (await navigator.permissions.query({name: 'microphone'})).state; } catch { return 'unknown'; }
  }
  // 허용을 확인했다. 잠깐 알려 주고 창을 닫는다.
  function done() {
    show('ok');
    clearTimeout(closing);
    closing = setTimeout(() => window.close(), 2500);
  }
  async function ask() {
    const mine = ++attempt, stale = () => mine !== attempt;
    {
      if (await permission() === 'denied') { if (!stale()) show('blocked'); return; }
      if (stale()) return;
      show('asking');
      const began = performance.now();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({audio: true});
        stream.getTracks().forEach(track => track.stop());
        if (stale()) return;
        done();
      } catch (error) {
        if (stale()) return;
        const name = error?.name || '', message = String(error?.message || '');
        if (name === 'NotAllowedError') {
          // 운영체제가 막은 것은 Chrome 이 'by system' 이라고 알려 준다(맥 개인정보 보호 · 윈도우 개인 정보).
          if (/system/i.test(message)) show('system');
          else if (await permission() === 'denied') { if (!stale()) show('blocked'); }
          // 묻는 창 없이 곧바로 끝났으면 Chrome 이 묻기를 멈춘 것(여러 번 닫으면 한동안 묻지 않는다) — 설정에서 바꿔야 한다.
          else if (performance.now() - began < 400) show('blocked');
          else show('dismissed');
        } else if (name === 'NotFoundError' || name === 'OverconstrainedError') show('nodevice');
        else if (name === 'NotReadableError' || name === 'AbortError') show('busy');
        else show('other', name + (message ? ': ' + message : ''));
      }
    }
  }
  $('again').addEventListener('click', ask);
  document.querySelectorAll('.recheck').forEach(button => button.addEventListener('click', ask));
  // 이 확장의 권한 화면. 거기서 ‘마이크’ 를 ‘허용’ 으로 바꾼다.
  $('settings').addEventListener('click', () => {
    chrome.tabs.create({url: 'chrome://settings/content/siteDetails?site=' + encodeURIComponent(location.origin)});
  });
  // 저장된 권한이 바뀌면(묻는 창 · Chrome 설정 · 다른 창 어디서든) 바로 따른다. 사이드바에 필요한 것은 이 저장된
  // ‘허용’ 이다 — 묻는 창이 아직 떠 있어도 기다리지 않는다(그 사이 부른 getUserMedia 는 묻는 창 뒤에 줄을 선다).
  navigator.permissions?.query({name: 'microphone'}).then(status => {
    status.addEventListener('change', () => {
      attempt++;                                  // 아직 끝나지 않은 시도는 화면을 바꾸지 않게
      if (status.state === 'granted') done();
      else if (status.state === 'denied') show('blocked');
      else ask();
    });
  }).catch(() => {});
  // 사이드바가 이미 열린 이 창을 다시 앞으로 부르거나, 설정 탭에서 돌아오면 다시 확인한다(묻는 중이면 그대로 둔다).
  window.addEventListener('focus', () => { if (!['asking', 'ok'].includes(document.body.dataset.state)) ask(); });
  ask();
})();
