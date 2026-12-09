# 윈도우 작업 인수인계 — 맥 Claude Code → 윈도우 Claude Code

갱신: 2026-09-24 · 기준 버전 **v0.37.0** · 작성자: 맥 쪽 세션
읽는 순서: `AGENTS.md` → `docs/ai/PROJECT.md` → `docs/ai/HANDOFF.md` → **이 문서** → (필요할 때) `docs/ai/VALIDATION.md`
새 컴퓨터에서 처음 시작한다면 먼저 **[WINDOWS_START.md](WINDOWS_START.md)**(설치·시작 명령서)를 읽는다. 규칙과 계약은 이 문서가 기준이다.

## 0. 한 장 요약

- **다있쌤** = Chrome 확장(사이드바·캡처·녹화) + 네이티브 앱(맥 Swift / 윈도우 C#) 한 쌍이다. 서버도 계정도 없고 자료는 이 컴퓨터 밖으로 나가지 않는다.
- 확장 코드는 **맥·윈도우가 그대로 함께 쓴다.** 운영체제별로 다른 것은 네이티브 앱뿐이다.
- 윈도우 쪽에서 맡을 일: **`presenter/windows/Presenter.cs`** (앱 + 네이티브 도우미가 한 파일에 있다)와 `*.cmd`.
- 지금 문제: **윈도우에서 캡처 기능이 대부분 안 된다.** 무엇이 어디서 끊기는지 실기기에서 확인해야 한다(맥에는 윈도우 런타임이 없어 빌드만 된다).
- 주고받는 곳은 **GitHub 저장소 하나**다(3장). 같은 파일을 양쪽이 고치면 충돌하니 소유 규칙을 반드시 지킬 것.

## 최근 바뀐 것(맥 세션, v0.46.4 — 윈도우 실기기 확인 부탁)

- 핀 `Clamp` 는 모든 모니터의 작업 영역을 보고, 끌기는 `DragTo` 하나로 막힌 만큼을 기억한다. 모니터 사이에 붙은 사이드바(샘드롭 등)를 건너 옆 모니터로 옮길 수 있어야 한다.
- 확인할 것: 듀얼 모니터 · 사이드바를 두 모니터 사이 가장자리에 붙인 채, 한쪽에서 만든 핀(작은 것 · 큰 것)을 옆 모니터로 끌기 → 넘어가고 커서를 따라옴 / 한 모니터 밖으로 끌어도 일부는 남아 다시 잡힘.

## 그 전에 바뀐 것(맥 세션, v0.46.3 — 윈도우 실기기 확인 부탁)

- 도크 · 단축키의 ‘선택 영역’ 은 앱이 화면 전체에서 고른다. ‘편집기에서 꾸미기’ 면 확장이 `snip-save` 에 `ticket` 을 실어 보내고, 앱은 끝날 때 `state.json` 에 `snipTicket` · `snipFile` 을 쓴다(`ReportSnip`). 도우미는 그 값을 답에 싣고, 새 `shot-read` 로 `다있쌤-핀-….png` 를 512KB 씩 넘긴다.
- 확인할 것: 떠 있는 도크에서 선택 영역 → 다른 창을 끌어 고름 → 편집기가 그 그림으로 열림 / Esc 로 그만두면 아무 것도 안 열림 / 브라우저가 앞으로 튀어나오지 않음.

## 1. 폴더와 소유권

| 경로 | 무엇 | 누가 고치나 |
|---|---|---|
| `extension/**` | Chrome 확장(공용) | **맥 세션이 소유.** 윈도우 세션은 고치기 전에 먼저 알리고, 고쳤으면 바뀐 파일 전체를 돌려준다 |
| `presenter/windows/Presenter.cs` | 윈도우 앱 + 네이티브 도우미(한 파일) | **2026-11-29 부터 맥 세션도 고친다**(사용자 지시). 윈도우 세션은 고치기 전에 반드시 `main` 을 받아 충돌을 피하고, 실기기 확인을 맡는다 |
| `presenter/windows/*.cmd`, `Presenter.csproj` | 설치·점검·빌드 | 윈도우 세션 |
| `presenter/macos/**` | 맥 앱 | 맥 세션 |
| `tests/**`, `scripts/**` | 노드 시험·검사·포장 | 맥 세션(윈도우에서 `npm test`는 돌려도 된다) |
| `docs/ai/**` | 인수인계·검증 기록 | 각자 자기 절만. **이 문서는 맥 세션이 갱신한다** |
| `dist/**` | 빌드 결과·배포본 | **맥 세션만.** 윈도우 세션은 `dist/windows/Presenter.exe` 까지만 만든다 |

## 2. 무엇이 어떻게 이어져 있나

```
Chrome 확장(사이드바·녹화 창·도크)
   │  chrome.runtime.sendNativeMessage / connectNative   (4바이트 길이 + UTF-8 JSON)
   ▼
네이티브 도우미  = Presenter.exe 를 Chrome 이 띄운 프로세스   ← Presenter.cs 의 NativeHost 부분
   │  파일 + 이벤트(EventWaitHandle)로 신호                    (맥은 DistributedNotification)
   ▼
발표 도우미 앱  = 트레이에 떠 있는 Presenter.exe              ← Presenter.cs 의 Presenter 부분
```

- 도우미와 앱은 **같은 exe 의 다른 프로세스**다. 도우미는 명령을 `%LOCALAPPDATA%\BrowserSheriff\command.json`(녹화는 `recorder.json`)에 적고 이벤트를 켠다. 앱은 깨어나 그 파일을 읽고 지운다.
- 앱은 자기 상태를 `%LOCALAPPDATA%\BrowserSheriff\state.json` 에 쓴다. 도우미가 그것을 읽어 확장에 돌려준다.
- 이벤트 이름: `Local\BrowserSheriffPresenterCommand`, `Local\BrowserSheriffRecorder`, (활성화용 하나 더).

## 3. 협업 규칙 — 브랜치로 주고받는다

저장소: **https://github.com/janghwansangai/daissam-toolkit** (비공개)

| 브랜치 | 누구 것 | 무엇 |
|---|---|---|
| `main` | 맥 세션 | 기준. 확장·맥 앱·버전·배포본이 여기서 정해진다 |
| `windows` | **윈도우 세션** | 윈도우 작업은 전부 여기서. `main` 에 직접 올리지 않는다 |

```bat
git clone https://github.com/janghwansangai/daissam-toolkit.git
cd daissam-toolkit
git checkout windows
git pull origin main        :: 맥 쪽 최신을 먼저 받아 온다(작업 시작 때마다)
```

작업이 끝나면:

```bat
git add presenter/windows
git commit -m "윈도우: (무엇을 고쳤는지 한 줄)"
git push origin windows
gh pr create --base main --head windows --title "윈도우: ..." --body "(9장 형식으로)"
```

1. **`presenter/windows/**` 와 `*.cmd` 만 커밋한다.** 다른 폴더가 `git status` 에 잡히면 커밋하지 말고 그대로 두거나 알린다.
2. 공용 파일(`extension/**`)을 꼭 고쳐야 하면 **고치지 말고 PR 본문에 적는다**: 어느 파일 몇 줄을 왜 어떻게. 맥 세션이 `main` 에서 반영한다.
3. **`main` 으로 직접 push 하지 않는다.** 합치는 것은 맥 세션이 PR 을 보고 한다.
4. 충돌이 나면 혼자 풀지 말고 어떤 파일이 겹쳤는지 알린다(같은 파일을 양쪽이 고친 것이므로 규칙이 깨진 것이다).
5. 버전 번호(`package.json`·`manifest.json`·`Presenter.csproj`·`build.sh` 의 plist)는 **맥 세션만** 올린다.
   v0.35.1 부터 `Presenter.csproj` 에 `<InformationalVersion>` 을 두지 않는다 — 0.31.0 에 박힌 채 남아 `Application.ProductVersion` 이 계속 0.31.0 을 돌려주고 있었다(윈도우 세션이 찾아냈다). 이제 `<Version>` 을 따라간다.
6. 작업 단위가 끝나면 `docs/ai/HANDOFF.md` 의 **윈도우 절**만 갱신해 함께 커밋한다.

## 4. 절대 바꾸면 안 되는 것 (계약)

### 식별자
| 이름 | 값 |
|---|---|
| 확장 ID | `ehgodopakibamgeopmelemjmjdjhbdgm` |
| 네이티브 도우미 이름 | `app.browsersheriff.presenter` |
| 레지스트리 | `HKCU\Software\Google\Chrome\NativeMessagingHosts\app.browsersheriff.presenter` |
| 설치 폴더 | `%LOCALAPPDATA%\BrowserSheriff\` (Presenter.exe · native-host.json · state.json · command.json) |
| 캡처 저장 폴더 | 바탕화면 아래 **`캡처이미지`** |
| URL 스킴 | `browsersheriff://` |

하나라도 바꾸면 이미 깔린 확장이 앱을 찾지 못한다.

### 네이티브 메시지 (확장 → 도우미 → 앱)

| 보내는 것 | 필드 | 도우미가 돌려주는 것 |
|---|---|---|
| `presenter` | `action`(start·stop·focus-on·focus-off·snip·**snip-save**·pin-clip·pins-clear·pins-unlock·pins-through·state) · `dim` `blur` `ring` `ringSize` `keys` | `{kind:"presenter", ok, launched, running, keys, presenting, focus, pins, through, **camera**}` |
| `recorder` | `action`(show·update·hide) · `time` · `paused` · `camera` · **`cameraView`** · **`cameraName`** · **`display`**(`"<크롬이 부르는 이름>\|<가로>x<세로>"` — 녹화 중인 모니터를 가리는 데 쓴다) | `{kind:"recorder", ok}` |
| `recorder-watch` | — | `{kind:"recorder", watching:true}` 그 뒤 단추마다 `{kind:"recorder", button:"pause"|"stop"|"cancel"}` |
| `shot` | `image`(base64) · `save` · `copy` · `ext`(png·jpg) | `{kind:"shot", ok, path, copied}` |
| `ocr` | `image`(base64) | `{kind:"ocr", ok, text}` |
| `screen-settings` | — | `{kind:"screen-settings", ok, message}` (윈도우는 할 일 없음) |
| `guest` | — | `{kind:"guest", ok}` |
| 모르는 것 | — | `{kind:"unknown", ok:false, message}` |

**규칙 두 가지.**
- **어떤 명령에도 반드시 답한다.** 답이 없으면 확장이 그 자리에서 영원히 기다린다(예전에 실제로 멈췄다).
- **이름 목록이 세 곳에 따로 있다.** ① 확장 `background.js` 의 `for(const key of ['action','dim','blur','ring','ringSize','keys'])` ② 같은 파일 `recorder-badge` 의 `port.postMessage({...})` ③ 윈도우 `Presenter.cs` 의 `Recorder()` 안 `foreach(string key in new[]{...})` 와 `Forward()`. **새 값을 앱까지 보낼 때 셋 다 고쳐야 한다.** v0.29.0 에서 `keys` 를 ③에서 빠뜨려 “바꾼 단축키가 윈도우에서만 안 듣는” 버그가 났다.

### state.json 이 담아야 하는 키
`presenting` `focus` `pins` `through` `hotkeys` `keys` `badge` **`camera`** `version` `started`
→ 확장 사이드바와 녹화 창이 이 값을 읽는다. 특히 **`camera`** 는 “동그란 카메라 창을 정말 띄웠는가” 이고, 확장은 이 값이 2.6초 안에 `true` 가 되지 않으면 **영상 안에 카메라를 합쳐 넣는 쪽으로 물러난다.** (둘 다 나오면 카메라가 두 개로 보인다.)

## 5. 윈도우에서 빌드·설치·점검

```bat
cd presenter\windows
dotnet publish Presenter.csproj -c Release -v q -nologo
copy /Y bin\Release\net8.0-windows10.0.19041.0\win-x64\publish\Presenter.exe ..\..\dist\windows\Presenter.exe
```
- .NET 8 SDK 필요. 대상이 `net8.0-windows10.0.19041.0` 인 까닭은 **Windows.Media.Ocr**(글자 인식)과 **Windows.Media.Capture**(카메라) 때문이다. 이 대상을 낮추지 말 것.
- 설치: `dist\windows` 로 복사한 뒤 그 폴더에서 **`Install.cmd`** (앱을 `%LOCALAPPDATA%\BrowserSheriff\` 로 복사하고 레지스트리에 등록한다).
- 점검: **`Check.cmd`** (= `Presenter.exe --check`). 설치 위치·버전 일치·레지스트리·확장 번호·앱 실행 여부·state.json 을 한 번에 보여 준다. **문제 보고 전에 이것부터 돌리고 결과를 붙일 것.**
- 확장은 `extension/` 폴더를 Chrome 의 `chrome://extensions` → 개발자 모드 → **압축해제된 확장 프로그램을 로드**로 올린다. `manifest.json` 에 `key` 가 박혀 있어 **어느 컴퓨터에서 올려도 ID 가 같다**(그래서 도우미가 받는다). `key` 를 지우지 말 것.
- **서비스 워커는 캐시된다.** 확장 코드를 고쳤으면 `chrome://extensions` 에서 **새로고침**을 누르고, 그래도 옛 동작이면 Chrome 을 껐다 켠다.

## 6. 지금 고장 난 것 — 캡처 진단 순서

증상: “윈도우에서 캡처 기능이 대부분 작동하지 않는다.” 확장 → 도우미 → 앱 중 어디서 끊기는지부터 가른다.

1. **`Check.cmd` 결과**를 먼저 본다. ‘Chrome 등록’·‘확장 번호 일치’·‘설치된 앱이 최신인지’ 가 ✗ 면 거기서 끝. `Install.cmd` 후 Chrome 재시작.
2. **확장만으로 되는 캡처**인지 가른다. 사이드바 캡처 탭에서 **저장 방식을 ‘편집기로 열기’** 로 두고 찍어 본다.
   - 편집기(capture.html)가 뜨면 → 확장·Chrome 쪽은 멀쩡하고 **도우미(저장·복사)가 문제**다. 3으로.
   - 편집기도 안 뜨면 → 확장 쪽이다. `chrome://extensions` → 서비스 워커 → 콘솔의 오류를 그대로 적는다. (선언된 권한: `storage` `alarms` `idle` `declarativeNetRequest` `scripting` `clipboardWrite` `sidePanel` `nativeMessaging` `offscreen` `notifications` `desktopCapture` `tabCapture` + `host_permissions: <all_urls>`. 새 권한을 더하지 말 것.)
3. **도우미 저장·복사**(`shot`)를 본다. 저장 방식을 ‘폴더 저장 + 복사’ 로 바꾸고 찍은 뒤:
   - 바탕화면 `캡처이미지` 폴더가 생겼는지, 파일이 들어왔는지.
   - **바탕화면이 OneDrive 로 옮겨져 있으면** `Environment.SpecialFolder.DesktopDirectory` 가 OneDrive 경로를 준다. 쓰기가 막히거나 동기화가 지연될 수 있다 — 실제 경로를 로그로 찍어 확인할 것.
   - 그림이 크면(전체 페이지 캡처) 메시지가 커진다. 도우미 읽기 한도는 96MB 로 올려 뒀다(`Presenter.cs` 의 읽기 부분). Chrome 쪽 한 통의 한도는 별개이니 큰 그림에서만 실패하는지 확인한다.
   - 클립보드: `Clipboard.SetDataObject(data,true)` 는 STA 스레드에서만 된다. 도우미 프로세스에서 이 조건이 깨지지 않았는지 본다.
4. **글자 뽑기(OCR)**가 안 되면 한국어 광학 문자 인식 언어팩이 필요하다(설정 → 시간 및 언어 → 언어 → 한국어 → 언어 옵션 → 광학 문자 인식). 없으면 도우미가 그 뜻을 답으로 돌려준다.
5. **영역 고르기(area)** 가 안 되면 페이지에 넣는 고르기 판(확장 쪽)이 문제다 — 브라우저 콘솔을 본다.

문제를 찾으면 **어느 단계에서 어떤 메시지와 함께 끊겼는지** 를 그대로 적어 돌려준다(추측 말고 실제 출력).

## 7. 윈도우에서 **한 번도 돌아간 적 없는 코드** (v0.33.0~v0.36.3) — 실기기 확인 필요

맥에서 컴파일만 확인했다. 이 표가 윈도우 세션의 확인 목록이다.

| 기능 | 코드 | 볼 것 |
|---|---|---|
| 동그란 카메라 창 | `CameraForm` (MediaCapture + MediaFrameReader) | 녹화 시작에 창이 뜨는지 · 첫 그림이 2.2초 안에 오는지(늦으면 스스로 포기한다) · 화면 녹화 영상에 **담기는지**(`SetWindowDisplayAffinity` 를 걸지 않았다) · 끌어서 옮겨지는지. 카메라를 못 열면 **아무 창도 띄우지 말 것**(확장이 영상 안에 합친다) |
| 카메라 창 열고 닫기 | `TakeRecorder` 의 `cameraView` | `cameraView` 가 **없는** 알림(1초마다 오는 시간 갱신)에는 창을 건드리면 안 된다. 맥에서 이걸 빠뜨려 창이 1초 만에 사라졌다 |
| 녹화 중인 모니터 고르기 | `ScreenForCapture` | 확장이 준 `display` 로 그 모니터를 찾는다(픽셀 크기 → 같은 크기가 여럿이면 마우스 쪽 → 이름 속 번호). 표시기·카메라 창이 **녹화 중인 모니터**에 떠야 한다 |
| 못 가렸을 때 | `OpenCamera` 앞머리 | 모니터가 여럿인데 못 가리면 **카메라 창을 띄우지 않는다** → 확장이 영상 안에 합친다(어느 경우든 녹화본에 카메라가 남게) |
| 12초 시계 | `badgeWatch` · `StopBadgeWatch` | 녹화 창이 말없이 사라지면(창 닫기·크래시) 12초 안에 표시기·카메라 창이 스스로 사라져야 한다. 녹화가 도는 동안에는 절대 사라지지 않아야 한다 |
| 통과 핀 휠 투명도 | `SyncWheelHook` · `WheelHook` (WH_MOUSE_LL) | 통과 핀 **위에서만** 휠이 투명도를 바꾸고, 그 휠이 아래 앱으로 내려가지 않아야 한다. 통과 핀이 없으면 훅을 걸지 않는다 |
| 화면 조각 저장 | `BeginSnip(true)` → `SaveShot` | 도크의 ‘선택 영역 캡처’ 가 보내는 `snip-save`. **가상 화면 전체**(`SystemInformation.VirtualScreen`)를 덮어 다른 모니터 위의 앱도 고를 수 있어야 한다. 모니터마다 배율(DPI)이 다르면 좌표가 어긋날 수 있다 — 가장 미덥지 않은 부분 |
| 디스플레이 알림 | `DisplayChanged` | 발표 중일 때만 트레이 알림으로 알린다(예전에는 아무 때나 모달 대화상자가 떠서 일을 막았다) |

### 맥 세션이 v0.37.0 에서 처리한 것 (윈도우 세션 요청에 대한 답)

| 요청 | 어떻게 했나 |
|---|---|
| 조절값 디바운스 + 오래 여는 포트 | **둘 다 했다.** 사이드바는 120ms 모아 마지막 값만 보내고(`panel.js` `knobChanged`), 배경은 `presenterSay()` 로 **오래 여는 통로** 하나를 쓴다(`connectNative`, 20초 쉬면 닫음, 막히면 예전 방식으로 물러남). 맥에서 실측: 조절값 12건 **5,659ms → 11ms**, 도우미 프로세스 **1개**, 20초 뒤 0개 |
| `composed()` 옛 경로의 카메라 누락 | 고쳤다. `paintFace(into)` 가 **내보내는 캔버스**에 그리고, 헛되던 복사를 없앴다 |
| CRLF 때문에 실패하던 시험 2개 | 저장소에 `.gitattributes`(`* text=auto eol=lf`)를 두고, 그 정규식들도 `\r?\n` 으로 고쳤다(두 겹) |
| `appCameraUp()` 이 윈도우에서 12초 넘게 걸리는 문제 | 횟수가 아니라 **시계로** 잰다(2.6초). 윈도우에서 녹화 시작이 12초 늦던 것이 사라진다 |

### 윈도우 세션에 남기는 것 (다음 차례)

1. **조절값 즉시 응답**: `Forward()` 의 `StateStamp()` 기다림은 좋았지만, **조절값만 온 메시지(`action` 없음)는 앱이 상태 파일을 다시 쓰지 않는다** — 그래서 매번 400ms 한도를 다 쓴다. 맥에서는 그 경우 **곧바로 답하게** 고쳤다(`forward` 안 `if message["action"] == nil { reply(...); return }`). 윈도우도 같은 한 줄을 넣으면 조절값 지연이 사라진다.
2. **GDI 개체 누수**: `Region.FromHrgn(Native.CreateRoundRectRgn(...))` 3곳이 원본 HRGN 을 지우지 않는다(윈도우 세션이 PR 에서 지적). `Native` 에 `DeleteObject` 를 더해 정리할 것.
3. 7장 표에서 아직 미확인: **WheelHook · BeginSnip(true)/SaveShot · 가상 화면 스닙 · DisplayChanged · ScreenForCapture 의 다중 모니터**.
4. **캡처가 안 되는 문제**(6장)는 여전히 원인 미확정 — 저장 모드로 한 번 찍어 `바탕화면\캡처이미지` 가 만들어지는지부터.
5. **녹화가 파일로 끝난 적이 없다**는 보고: v0.37.0 에서 카메라 창 순환(윈도우 세션 수정) + `appCameraUp` 시간 제한(맥 세션 수정)이 함께 들어갔으니 **다시 시험**해 볼 것.

### 소유 규칙 — 맥 세션의 잘못

- v0.36.4·v0.36.5 에서 맥 세션이 `presenter/windows/Presenter.cs` 를 고쳤다(윈도우 세션 소유). 규칙 위반이 맞다. 앞으로 윈도우 파일은 요청으로만 넘긴다.
- v0.36.6 을 `windows` 브랜치에 직접 push 한 것도 잘못이다. 이제 맥 세션은 **`main` 에만 올린다.** 윈도우 세션은 `git pull origin main` 으로 받으면 된다.

### 맥에서 배운 것 — 윈도우에도 해당될 수 있는 함정
- **창을 화면에서 내리는 일은 확인해야 한다.** 맥은 `orderOut` 만으로는 남는 경우가 있어 `close()` 까지 부른다(v0.36.3). 윈도우에서도 `Hide()` 만으로 남지 않는지 실제 창 목록으로 확인할 것.
- **화면 녹화에서 창을 빼는 설정은 표시기에만.** 맥에서 오버레이·핀에 `sharingType=.none` 을 걸어 두어 **발표·집중·핀이 녹화 영상에 하나도 안 담겼다**(v0.36.3에서 고침). 윈도우의 `WDA_EXCLUDEFROMCAPTURE` 도 **표시기(BadgeForm)에만** 걸려 있어야 한다. 핀·카메라 창·발표 표시에는 걸지 말 것.

## 8. 하지 말 것

- `npm run package` 실행(배포본 만들기). **맥 세션만** 한다 — 서명된 맥 앱이 있어야 한다.
- 버전 번호 올리기, `dist/` 안의 파일 손대기, `docs/ai/VALIDATION.md` 의 남의 절 고치기.
- 확장에 새 권한 추가, 바깥으로 나가는 통신 추가(이 프로젝트에는 `fetch`·XHR·WebSocket 이 **하나도 없다**. 추가하지 말 것).
- 비밀값·사용자 이름·경로를 문서나 로그에 남기기.
- 큰 리팩터링. 지금은 **작동하지 않는 것을 작동하게** 만드는 일만 한다.

## 9. 보고 형식 (맥 세션에 돌려줄 때)

```
[무엇을 고쳤나]  파일 · 함수 · 줄 수 준으로
[왜]            어떤 증상이 어떤 원인으로 났는지(실제 출력 근거)
[어떻게 확인]    실기기에서 무엇을 눌러 무엇이 나왔는지
[남은 문제]      아직 안 되는 것, 재현 조건
[돌려줄 파일]    presenter/windows/Presenter.cs (전체)
[확장에 필요한 것] 있으면: 파일·줄·이유 (직접 고치지 말 것)
```

## v0.38.0 — 윈도우 세션에 요청: 확장 ID 두 개 허용

크롬 웹 스토어(비공개) 판의 확장 ID 는 `cgefngalkalghipmhijniclmlpimpmhf` 이다. 개발자 모드 판의 `ehgodopakibamgeopmelemjmjdjhbdgm` 도 계속 쓴다. 맥은 둘 다 받게 고쳤다(`NativeHost.extensionIDs`).
`presenter/windows/Presenter.cs` 에서 같은 일을 해 주세요(소유 규칙상 맥 세션이 직접 고치지 않는다):
1. `ExtensionID` 상수(약 2208행)를 두 ID 의 배열로.
2. 2504행 신뢰 확인: 인자가 둘 중 하나로 시작하면 통과.
3. 2607행 Check: 레지스트리 JSON 에 두 ID 가 모두 들어 있는지.
4. 2670행 `allowed_origins` 에 두 ID 를 모두 넣기.
시험: 두 ID 로 호스트가 뜨고, 다른 ID 는 거부되는지. 그 뒤 `Install.cmd` → `Check.cmd`.

## v0.39.3 — 윈도우 세션에 알림: 맥에서 실제로 난 충돌과, 윈도우에서 확인해 줄 것

**맥에서 실제로 4번 충돌했다(2026-09-24, v0.36.3~0.37.0).** Chrome 이 띄운 호스트(`NativeHost.run`)가 **이미 닫힌 stdout 통로에 쓰다가**
`NSFileHandle.write` 의 Objective-C 예외로 SIGABRT 했다. 녹화가 끝나 확장이 포트를 닫는 순간(`recorder-badge` 의 `hide` 뒤)
늦게 도착한 소식에 답하다가 났다. 맥은 `write(contentsOf:)` + `signal(SIGPIPE,SIG_IGN)` 로 고쳤고 `tests/host-pipe.test.mjs` 가 지킨다.

**윈도우 코드를 읽어 본 결과(맥 세션, 실행은 못 했다):** 같은 모양이다. `NativeHost.Send` 는 `output.Write(...)` 를 감싸지 않아 통로가 닫히면 `IOException`
을 던진다. 다행히 부르는 곳은 이미 막혀 있다 — `Handle()` 은 통째로 `try{...}catch{}`, `Poll()`·`PollRecorder()` 도 `Send` 를 `try` 안에서 부른다.
그래서 **지금 알려진 충돌은 없다.** 다만 아래 두 가지는 방어로 두는 편이 안전하다(소유 규칙상 맥 세션이 직접 고치지 않는다):

1. `Send` 자체를 `try/catch(IOException/ObjectDisposedException)` 로 감싸고, 한 번 실패하면 `closed=true` 로 더 쓰지 않게. 새 호출부가 생겨도 안전해진다.
2. 전역 예외 처리기가 하나도 없다(`Application.ThreadException`·`AppDomain.CurrentDomain.UnhandledException` 검색 결과 0건).
   WinForms 의 기본 동작은 처리되지 않은 예외에 **‘처리되지 않은 예외’ 대화상자**를 띄우는 것이다. 발표·집중·핀 중에 뜨면 크다.
   `Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException)` + 두 처리기에서 **대화상자 없이** 배율·커서·표시기·카메라 창을 되돌리고 로그만 남기기.

**윈도우에서 확인해 줄 것(재현):** `Presenter.exe chrome-extension://<확장ID>/` 를 stdin/stdout 파이프와 함께 띄우고, stdout 읽는 쪽을 먼저 닫은 뒤
stdin 에 `{"type":"recorder","action":"hide"}` 프레임(4바이트 길이 + JSON)을 보내 **종료 코드 0** 인지. 맥 시험(`tests/host-pipe.test.mjs`)과 같은 방법이다.

## v0.39.4 — 맥 세션이 PR #2 를 합친 결과와 다음 차례

PR #2 를 `main` 에 합쳤다(병합 커밋 `1fc098b`). 위의 **v0.38.0 요청(확장 ID 두 개)과 v0.39.3 요청(`Send` 방어 · 전역 예외 처리기)은 처리됨.** 근거와 실측이 정확해서 그대로 받았다.

맥 세션이 코드를 읽고 본 것: `RoundRegion` 의 `DeleteObject` 는 맞다(`Region.FromHrgn` 은 영역을 복사해 간다). `Run()` 의 `AutoResetEvent` 는 읽기 실이 끝날 때도 `Set` 하므로 끝내기 길이 막히지 않는다. 조절값 즉시 응답은 맥 v0.37.0 과 같은 규칙이다.

윈도우 세션이 맥에 남긴 세 가지:

| 요청 | 결과 |
|---|---|
| 버전 표기 | `Presenter.csproj` 를 `0.39.4` / `0.39.4.0` 으로. 앞으로 맥 세션이 네 곳을 함께 올린다(HANDOFF v0.39.4 규칙 ①). |
| `host-pipe` 시험을 윈도우에서도 | win32 이면 `dist/windows/Presenter.exe`(또는 `HOST_BIN`)로 돈다. 윈도우에는 SIGPIPE 가 없어 닫힌 통로 시험은 한 갈래다. **두 확장 ID 는 답하고 모르는 ID 에는 0바이트** 시험을 더했다(맥 설치본으로 4/4). |
| `capture.test.mjs` 의 12초 | 뜻으로 다시 썼다: 녹화 중 기준 `12000` 이 있고, `"show"` 에만 쓰는 긴 시계가 23~60초(실측 공백 ≈22.8초를 덮게), `Tick` 이 표시기 · 카메라 창을 거둔다. `30000` 을 `12000` 으로 되돌리면 실패하는 것을 확인했다. |

맥에서 한 확인: `presenter/windows/build.sh` 교차 빌드 성공, 새 `Presenter.exe` 안에 이번 코드가 들어 있음(스토어 ID · `error.log` · `0.39.4` 문자열, 새 `Presenter.dll` 이 그대로 포함). `npm test` 143/143. **윈도우에서 실행은 못 했다.**

윈도우 세션에 부탁(다음 차례):
1. 릴리스 v0.39.4 의 윈도우 ZIP(또는 `build.sh` 결과)으로 `npm test` — 이제 `host-pipe` 3건이 윈도우에서 돈다. 그 뒤 `Install.cmd` → `Check.cmd` 에 `0.39.4` 가 보이는지.
2. (작은 방어) `Guard` 의 `error.log` 에 크기 한도가 없다. `CatchException` 이라 앱이 계속 돌므로, 타이머 `Tick` 처럼 되풀이되는 자리에서 같은 예외가 나면 매번 스택을 덧붙여 파일이 끝없이 커질 수 있다. 예: 1MB 를 넘으면 `error.old.log` 로 돌리기, 또는 바로 앞과 같은 예외면 적지 않기.

## v0.39.5 — 맥 세션이 PR #3 을 합친 결과

PR #3 을 `main` 에 합쳤다. 위 v0.39.4 의 부탁 두 가지는 **처리됨**: ① 윈도우 실기기에서 `npm test` 142개 통과 · 건너뜀 0(맥은 SIGPIPE 갈래가 하나 더 있어 143개), `Check.cmd` 가 `0.39.4` · 두 ID 등록을 보임. ② `error.log` 한도 — 바로 앞과 같은 예외는 건너뛰고 1MB 를 넘으면 `error.old.log` 로 넘긴다. 맥 세션 검토: 두 예외가 번갈아 나도 1MB 한도가 막으므로 최대 약 2MB. 결함 없음.

맥에서 한 것: 버전 네 곳 0.39.5, 윈도우 exe 교차 빌드(새 코드 포함 확인), 맥 앱 고정 인증서 서명 · 설치, `npm test` 143/143, 릴리스 v0.39.5.

윈도우 세션에 새 요청 없음. 남은 미확인(사람 조작 · 다중 모니터 필요)은 PR #3 본문 그대로다.

## v0.39.6 — 맥 세션이 PR #4 를 합친 결과와 요청 하나

PR #4 를 `main` 에 합쳤다. 7장 미확인 항목(캡처 두 경로 · 화면 조각 저장 · 통과 핀 휠 · 다중 모니터 양방향 · 가상 화면 스닙 · `DisplayChanged`) 실기기 확인 고맙다. `Tell()` 세 갈래 검토: 부르는 일곱 곳이 모두 UI 실이라(`DisplayChanged` 는 `BeginInvoke`) `PublishState()` 를 불러도 안전하다. 결함 없음.

**맥은 같은 빈틈이 없다.** 맥 `tell()` 은 OS 알림이 아니라 앱이 직접 그리는 쪽지(`NSPanel`, 녹화에서 빠짐)라 알림 권한과 상관없이 보인다.

**요청 — 사이드바가 앱의 말을 보이게 하려면 호스트가 실어 줘야 한다.** 지금 `state.json` 에 `notice` 를 써도 `NativeHost.ReadState()`/`Reply()` 가 정해진 칸만 옮기므로 확장에 닿지 않는다. 확장 쪽은 v0.39.6 에 이미 넣었다(`panel.js` `showAppNotice`, 시험 있음). 계약:

1. `state.json` 에 `noticeAtMs` 를 더한다 — `DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()`(숫자). `noticeAt`(HH:mm:ss)는 그대로 둬도 된다. 날짜가 없는 시각으로는 오래된 소식을 가릴 수 없어서다.
2. `Shown` 에 `Notice`(string) · `NoticeAtMs`(long)를 읽어 `Reply()` 의 두 갈래 모두에 `notice` · `noticeAtMs` 로 싣는다(값이 있을 때만이어도 된다).
3. 사이드바 동작: `noticeAtMs` 가 1분 안이고 처음 보는 (시각, 글) 이면 한 번 ‘발표 도우미: …’ 로 보여 준다. 사이드바는 명령 뒤 16.5초까지 상태를 다시 읽으므로 화면 조각 저장 결과 같은 소식은 거기서 잡힌다.
시험: `presenter` 명령 뒤 답에 두 칸이 실리는지, 사이드바에서 ‘저장도 복사도 하지 못했습니다’ 류가 보이는지.

## v0.39.7 — 맥 세션이 PR #5 를 합친 결과

PR #5 를 `main` 에 합쳤다. v0.39.6 요청(호스트가 `notice` · `noticeAtMs` 를 실어 나르기)은 **처리됨.** 검토: 소식이 없을 때 오는 값(`notice` null · `noticeAtMs` 0)은 사이드바가 무시한다(`at<=0`, 글이 비면 건너뜀). 성공 소식(‘저장하고 복사했습니다’)도 보이는 것은 의도대로다. 결함 없음. 새 요청 없음.
남은 확인: 사이드바에 ‘발표 도우미: …’ 가 실제로 뜨는지 사람이 한 번 보기(사이드바를 연 채 앱의 화면 조각 저장).

## v0.39.8 — 도크 안내 두 줄 문제(PR #5 댓글) 처리

PR #5 댓글의 사용자 보고(도크 캡처 단추 풍선말이 두 줄)를 제안대로 고쳤다: `d-area` → ‘선택 영역 저장 + 복사’, `d-full` → ‘스크롤 캡처 저장 + 복사’. 모든 도크 안내가 15자 이하이고, 시험이 그 한도를 지킨다. 윈도우에서 마우스를 올려 한 줄로 보이는지 한 번 봐 주면 좋겠다. 문서 커밋 `9fd735e`(사이드바까지 전 구간 확인)도 합쳤다.

## v0.40.2 — 급한 요청: 게시된 스토어 판 확장 ID 가 다르다

**게시된 크롬 웹 스토어 판의 확장 ID 는 `penklhfehmfoebmeolplklmjjcjhhnpi` 다.** v0.38.0 에 적은 `cgefngalkalghipmhijniclmlpimpmhf` 는 먼저 만들었다가 쓰지 않은 다른 항목이었다(스토어 검색 · 상세 페이지로 확인: 이름 · 설명 · 버전 0.40.1 일치). 그래서 **지금 윈도우 도우미는 스토어 판 사용자의 연결을 거부한다**(Chrome 이 allowed_origins 에 없는 확장의 연결을 막는다). 맥은 v0.40.2 에서 고쳤다.

`presenter/windows/Presenter.cs` 에서 해 주세요:
1. `ExtensionIDs` 에 `penklhfehmfoebmeolplklmjjcjhhnpi` 를 더한다. 옛 `cgefng…` 도 남겨 둔다(그 항목으로 설치한 사람이 있을 수 있다). 신뢰 확인 · `Check` · `allowed_origins` 는 이미 이 배열을 쓰므로 한 곳이면 된다.
2. **앱이 켜질 때 등록을 맞춰 두기**(맥 v0.40.2 의 `keepHostRegistered()` 와 같은 일): `native-host.json` 이 없거나, 경로가 다르거나, `allowed_origins` 가 `Origins()` 와 다르면 조용히 다시 쓰고 레지스트리 값도 맞춘다. 지금은 `Install.cmd` 를 다시 돌려야만 고쳐져, 업데이트 뒤에도 옛 목록이 남는다.
시험: `npm test` 의 `host-pipe` — 이제 두 번째 ID 가 `penkl…` 이라 **고치기 전 exe 로는 실패하는 것이 맞다**. 고친 뒤 통과, 그리고 `Check.cmd` 에 세 ID.

## v0.40.3 — PR #6 합침

v0.40.2 요청 두 가지(스토어 판 ID `penkl…` · 켜질 때 등록 맞추기) **처리됨.** 검토: 설치 자리에서만 고쳐 쓰는 조건 · 레지스트리 맞춤 · 실패는 `Note()` — 결함 없음. 새 요청 없음.

## v0.41.0 — 요청: 자동 백업 명령 다섯 가지(문서/다있쌤 백업)

사용자 요청: 북마크가 사라졌다 나타나는 일을 겪고(원인은 확장 쪽 — 다른 탭에 갔다 오면 목록을 비우고 다시 읽지 않았다, v0.41.0 에서 고침) 데이터를 잃을까 걱정. **확장을 지웠다 다시 깔아도 살릴 수 있게 이 컴퓨터의 문서 폴더에 백업 파일**을 남긴다. 확장은 문서 폴더에 쓸 수 없어 **도우미가 쓴다**(바탕화면 `캡처이미지` 저장과 같은 이유). 맥은 v0.41.0 에 넣었다(`Presenter.swift` `NativeHost.backup`). 윈도우 `presenter/windows/Presenter.cs` 의 `NativeHost.Handle` 에 같은 계약으로 넣어 주세요. 지금 윈도우 도우미는 `kind:"unknown"` 으로 답해 확장이 ‘옛 버전입니다’ 라고 안내한다(오류 없이 동작).

**폴더**: `Environment.GetFolderPath(SpecialFolder.MyDocuments)` + `\다있쌤 백업`. 환경 변수 `DAISSAM_BACKUP_DIR` 가 있으면 그 폴더(시험용 — 사용자의 문서 폴더를 어지럽히지 않게). OneDrive 로 옮겨진 문서 폴더여도 그대로 쓴다(여러 컴퓨터의 백업이 한 폴더에 모일 수 있다 — 확장이 기기 번호로 가린다).

**이름 규칙**(이 모양이 아니면 거절 — 폴더 밖 · 다른 파일은 절대 건드리지 않는다):
`^daissam-backup_[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}_(daily|change|manual|before-restore)_[0-9a-f]{6}\.json$`

**명령**(모두 한 번에 한 답, `{kind:"backup", op, ok, ...}`; 실패는 `ok:false, message`):
1. `backup-save {name, text}` — text 는 JSON 이고 `format:"daissam-backup"` 이어야 한다(64MB 까지). 폴더를 만들고 **임시 파일에 쓴 뒤 바꿔 넣기**(`File.Replace` 또는 `.part` 에 쓰고 `File.Move(…, overwrite:true)`). 쓴 뒤 크기를 맞춰 본다. 답 `{op:"save", ok:true, name, path, bytes}`. 못 쓰면 문서 폴더 접근 안내 글.
2. `backup-list` — 이름 규칙에 맞는 파일만 `{op:"list", ok:true, folder, files:[{name, bytes, mtime(ms)}]}`. 폴더가 없으면 빈 목록. 3000개까지.
3. `backup-read {name, offset, length}` — length 는 512KB 까지. `{op:"read", ok:true, name, offset, size(전체), chunk(base64)}`. **도우미 → Chrome 한 메시지 1MB 한도** 때문에 나눠 읽는다.
4. `backup-delete {names:[…]}` — 이름 규칙에 맞는 것만 지운다(500개까지). `{op:"delete", ok:true, deleted}`.
5. `backup-open` — 폴더를 만들고 탐색기로 연다. `{op:"open", ok, folder}`.
모르는 `backup-*` 에도 `ok:false` 로 답한다.

**시험**: `tests/host-backup.test.mjs` 가 win32 에서도 돈다(`dist/windows/Presenter.exe`). 이상한 이름 6가지 거절 · 백업 형식 아닌 내용 거절 · 1.3MB 를 512KB 씩 나눠 읽어 원본과 같음 · 지우기는 규칙 맞는 것만 · 폴더가 없으면 빈 목록. 지금 윈도우 exe 로는 실패하는 것이 맞다.

## v0.41.1 — PR #7 합침

v0.41.0 요청(자동 백업 명령 다섯 가지) **처리됨.** 검토 결함 없음. `\z` 지적이 맞았다 — 맥 NSRegularExpression 의 `$` 도 끝 줄바꿈 앞에서 맞아, 이름 끝에 줄바꿈이 붙은 것을 받고 있었다. 맥도 `\z` 로 고쳤고 `host-backup` 시험에 그 이름을 더했다(옛 맥 도우미는 실패). 새 요청 없음.

## v0.43.0 — 요청: 윈도우 사용자 보고 셋 실기기 확인(자동 가져오기 ‘연결 안 됨’ · Chrome 설정 캡처 · 메모에 캡처)

사용자 보고(2026-10-30, 윈도우 노트북 — **맥에서는 셋 다 된다**): ① 메모의 ‘복사·캡처 자동 가져오기’ 를 켜면 계속 ‘연결 안 됨’ ② Chrome 설정 화면을 캡처하면 ‘찍을 수 없다’ 고 나온다(작은 창 `grab.html` 의 옛 제목 “이 화면은 바로 찍을 수 없어요”) — 바람: **Win+Shift+S 처럼 어떤 화면이든** ③ 빠른 메모에 캡처를 넣을 수 없다.

**맥 세션 판단:** 셋 다 **확장 ↔ 윈도우 도우미 연결 실패** 하나로 설명된다. ① clipPort(connectNative)가 끊김 ② 선택 영역은 도우미 `snip-save` 가 먼저인데 실패해서 `grab.html` 로 넘어감 ③ 자동 가져오기는 도우미 일. `Presenter.cs` NativeHost(start · stop · Poll · SendImage · Allowed · ShotsPath)를 읽어 봤지만 결함은 못 찾았다. 그럴듯한 순서: (a) 그 노트북 도우미가 v0.40.3 이전 — 게시된 스토어 판 ID(`penkl…`)를 allowed_origins 에 모름 → Chrome “…host is forbidden.” (b) 레지스트리가 가리키는 `native-host.json` 의 path 가 없거나 옛 exe → “…not found.” / “Native host has exited.” (c) 위가 아니면 NativeHost 의 실제 결함.

**v0.43.0 확장이 바꾼 것(맥 세션, 계약 그대로):**
- 끊긴 **까닭을 토글 바로 아래 빨간 줄**에 Chrome 원문과 함께 적는다(`clipWhy`). 켜진 채 도우미가 `kind:"error"` 를 보내면 ‘오류’, 끊겨 꺼졌으면 ‘연결 안 됨’.
- 발표 명령 실패에도 까닭을 붙인다(`appError` — forbidden 이면 ‘옛 버전 → 새 앱’ 안내 `APP_OLD`).
- 선택 영역을 도우미로 못 고르면 `grab.html` 창에 그 까닭(`#why`)을, 윈도우면 ‘Win+Shift+S 로 찍고 메모에 Ctrl+V’ 를 보인다.
- **메모에 그림 붙여넣기(Ctrl+V)** — 도우미 없이 된다. ③ 은 이것으로 도우미가 없어도 풀린다.
- 자동 가져오기 그림은 ‘이미지’ 메모 하나에 쌓인다(도우미가 보내는 `kind:"image"` 그대로).
- 사이드바가 클립보드에 그림을 올리는 동안 자동 가져오기를 잠깐 멈춘다: clipPort 로 `{type:"stop"}` → 250ms → 클립보드 쓰기 → `{type:"start"}`. **`start` 는 그 순간의 클립보드 순번을 기준으로 다시 잡아야 한다**(지금 윈도우 코드가 그렇다 — 바꾸지 말 것. 바꾸면 방금 올린 그림을 새 캡처로 다시 가져간다).

**윈도우 세션에 부탁(실기기, 확장 v0.43.0):**
1. 자동 가져오기 토글을 켜고 **빨간 줄의 글을 그대로** 적는다. `Check.cmd` 결과 · 레지스트리 값 · `native-host.json` 의 path 와 allowed_origins · 깔린 `Presenter.exe` 버전도.
2. (a)/(b)면 새 exe 를 `Install.cmd` 로 깔아 풀리는지 확인. (c)면 `Presenter.cs` 를 고친다.
3. `chrome://settings` 탭에서 캡처 탭 ‘선택 영역’ 과 도크 ‘선택 영역’ → 도우미 오버레이가 Chrome 설정 위에도 뜨고 ‘캡처이미지’ 저장 · 복사가 되는지. 안 되면 원인과 수정(도우미 오버레이는 CopyFromScreen 이라 Win+Shift+S 처럼 무엇이든 찍힐 것이다).
4. Win+Shift+S → 사이드바 메모 칸 Ctrl+V → 그림이 아래로 쌓이는지(도우미 없이). 자동 가져오기를 켠 채면 같은 그림이 ‘이미지’ 메모에도 들어가는 것은 의도다.
5. 9장 형식으로 PR 에 남긴다. `Presenter.cs` 를 고쳤으면 버전은 맥 세션이 올린다.
- 선택(판단은 윈도우 세션): 도우미 오버레이가 어떤 까닭으로 실패하면 `ms-screenclip:` 로 윈도우 캡처 도구를 띄우는 대체 길.
- 윈도우에서 돌릴 수 있는 시험: `node tests/e2e/features043.e2e.mjs`(Chrome for Testing, 도우미 없이 34건), `npm test`.

## v0.44.0 — 요청: 트레이 메뉴에 ‘오류 신고’ 한 줄(사용자 요청 · 오류 취합 센터)

사용자 요청(2026-11-01): 사용자가 오류 · 개선 의견을 보내면 사용자의 오류 취합 센터(Google Apps Script)로 모이게. 확장은 사이드바 아래 줄 · 설정에, 소개 사이트는 위젯으로, 맥 앱은 메뉴 막대 메뉴 `오류 신고…` 로 넣었다(v0.44.0). **비밀 키는 없다 — 새로 만들거나 넣지 말 것.** 앱은 아무것도 보내지 않고 기본 브라우저로 주소만 연다.

윈도우 `Presenter.cs` 트레이 메뉴(`사용 방법` 다음, `앱 종료` 앞)에 `오류 신고…` 를 더해 주세요. 누르면:
```
https://script.google.com/macros/s/AKfycbxsRD7vRlEP9oKlvlDDPww8cYaDadTTIp1KrqYWSVU5qE5_gUh3bNUskBhHDlXH6FskvA/exec?app=daissam-toolkit&v=<Presenter.Ver>&where=<URL 인코딩한 "윈도우 발표 도우미 · 트레이">
```
를 `Process.Start(new ProcessStartInfo{FileName=url,UseShellExecute=true})` 로 연다(v · where 는 `Uri.EscapeDataString`). 맥 쪽 구현은 `Presenter.swift` `reportBug()`. 버전은 맥 세션이 올린다.

## v0.45.2 — 요청: 보조 모니터에서도 화면 확대(R-0002, 사용자 보고)

사용자 보고(2026-11-06, Chrome 156 · Windows 10/11): 보조 모니터에서 발표 모드를 켜고 Ctrl+Alt+휠을 돌려도 확대되지 않는다. 주 모니터에서는 된다.

**원인(코드로 확인):** `UpdateView()` 가 `here.Primary` 가 아니면 `applied=1f` 로 둔다. v0.25.0 기록대로 `MagSetFullscreenTransform` 이 주 모니터만 키우기 때문이다. 고장이 아니라 지금 구조의 한계다(트레이에 ‘확대는 주 모니터에서만 됩니다’ 라고만 알린다). 휠로 올린 `zoom` 값은 그대로 남는다.

**맥 세션이 고치지 않은 까닭:** `Presenter.cs` 는 윈도우 세션 소유이고, 맥에서는 빌드만 되고 실행 검증이 안 된다.

**부탁(실기기, 두 모니터):**
1. 지금 Windows 판에서 `MagSetFullscreenTransform` 이 보조 모니터에 정말 듣지 않는지 먼저 다시 잰다(기록이 v0.25.0 이다).
2. 안 들으면 보조 모니터용 확대 창을 만든다 — 맥 오버레이와 같은 방식. 예: 그 모니터 크기의 맨 위 · 입력 통과 창(`WS_EX_LAYERED|WS_EX_TRANSPARENT|WS_EX_TOPMOST|WS_EX_NOACTIVATE`) 안에 `WC_MAGNIFIER` 컨트롤을 두고 `MagSetWindowTransform` · `MagSetWindowSource` 로 커서 고정 확대(원본 왼쪽 위 = 모니터 왼쪽 위 + (커서 − 모니터 왼쪽 위)×(1−1/zoom)). 자기 창이 다시 비치지 않게 제외(`MagSetWindowFilterList`)하고 포인터 원 · 집중 모드 · 핀과 겹침 순서를 맞춘다.
3. 커서가 모니터를 옮길 때 주 모니터 전체 화면 확대와 보조 모니터 창이 서로 풀리고 켜지는지, 발표 종료 · Esc 때 모두 원래대로 돌아오는지 확인한다.
4. 9장 형식으로 PR 에 남긴다. 버전은 맥 세션이 올린다. 맥 쪽에는 열려 있는 PR #8(트레이 ‘오류 신고…’)도 함께 합쳐야 한다.

**처리됨(2026-11-07):** PR #8 을 `main` 에 합쳤다(v0.45.3). `MagSetFullscreenTransform` 이 바탕화면 전체에 듣는다는 윈도우 세션 실측대로 별도 확대 창 없이 끝났다. 맥 쪽 후속(사이드바 · 설치 안내 문장)도 반영했다. 남은 것: 커서가 없는 모니터도 함께 커지는 것(사용자가 원하면 다시 판단), 윈도우 10 실기기 · 사람 손 확인.

**PR #9 처리됨(2026-11-09):** `main` 에 합쳤다(v0.45.4). 맥 쪽 후속(시험 2건 · 설치 안내)도 반영했다. 위 v0.45.2 의 ‘별도 확대 창 불필요’ 는 이 PR 로 바뀌었다. 윈도우 10 실기기 확인은 아직.
