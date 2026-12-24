#!/usr/bin/env python3
"""이 컴퓨터의 Chrome 에서 '다운로드 표시(툴바의 다운로드 아이콘 · 말풍선)'를 끌 수 있는 확장을 찾는다. 읽기만 한다.

Chrome 은 downloads.ui(옛 downloads.shelf) 권한을 가진 확장이 chrome.downloads.setUiOptions({enabled:false})
(옛 setShelfEnabled(false))를 부르면 그 프로필 전체에서 다운로드 아이콘과 말풍선을 숨긴다. 파일은 그대로 받아진다.
그 확장을 끄면(또는 지우면) 곧바로 돌아온다. 다있쌤에는 이 권한이 없다(npm run check 가 막는다).
사용자 보고(2026-12-16 '다운로드는 되는데 아이콘이 안 뜬다')의 원인 확장을 이름으로 찾으려고 만들었다.

읽지 못한 곳이 하나라도 있으면 '없다' 고 결론 내지 않는다(종료 코드 2). Claude 앱 안의 명령 창은 Chrome 폴더를 읽지 못한다
(2026-12-16 실측: 폴더는 있는데 목록 · 파일 읽기가 'Operation not permitted') — macOS '터미널' 앱에서 돌리거나, 파일을 읽지 않는
방법(Chrome 주소창의 chrome://extensions-internals 에서 downloads.ui 찾기)을 쓴다.

사용: python3 -I tools/download-ui-check.py      (다른 Chrome 폴더는 CHROME_DIR=<폴더>)
"""
import json
import os
import sys

BASE = os.environ.get('CHROME_DIR') or os.path.expanduser('~/Library/Application Support/Google/Chrome')
HIDING = {'downloads.ui', 'downloads.shelf'}
INTERNALS = ('파일을 읽지 않고 확인하는 방법: 아이콘이 안 뜨는 그 Chrome 창의 주소창에 chrome://extensions-internals 를 열고 '
             '⌘F 로 downloads.ui 를 찾으세요(없으면 downloads.shelf). 찾은 자리 몇 줄 위의 "name" 이 그 확장이고, '
             '그보다 위의 "disable_reasons" 가 비어 있으면([ ]) 켜져 있는 것입니다. 둘 다 없으면 확장 때문이 아닙니다.')


def read_json(path):
    """(값, 문제). 문제: None 정상 · 'missing' 없음 · 'denied' 읽을 수 없음 · 'broken' 내용이 깨짐."""
    try:
        with open(path, encoding='utf-8-sig') as f:
            return json.load(f), None
    except FileNotFoundError:
        return None, 'missing'
    except ValueError:          # 깨진 JSON · 글자 코드(UnicodeDecodeError 도 ValueError)
        return None, 'broken'
    except OSError:             # 권한 없음 등
        return None, 'denied'


def list_dir(path):
    try:
        return sorted(os.listdir(path)), None
    except FileNotFoundError:
        return [], 'missing'
    except OSError:
        return [], 'denied'


def display_name(folder, manifest):
    """__MSG_이름__ 꼴이면 _locales 에서 찾는다(Chrome 처럼 키의 대소문자는 가리지 않는다)."""
    name = str(manifest.get('name') or '?')
    if not (name.startswith('__MSG_') and name.endswith('__')):
        return name
    key = name[6:-2].lower()
    for locale in (manifest.get('default_locale'), 'ko', 'en'):
        messages = read_json(os.path.join(folder, '_locales', locale, 'messages.json'))[0] if locale else None
        if isinstance(messages, dict):
            for k, v in messages.items():
                if k.lower() == key and isinstance(v, dict) and v.get('message'):
                    return str(v['message'])
    return name


def hiding_permissions(manifest):
    asked = list(manifest.get('permissions') or []) + list(manifest.get('optional_permissions') or [])
    return sorted(HIDING & {p for p in asked if isinstance(p, str)})


def state(entry):
    """disable_reasons 가 비어 있지 않으면 꺼짐(옛 판은 숫자, 새 판은 목록). 옛 판의 state 0 도 꺼짐."""
    if not isinstance(entry, dict):
        return '켜짐/꺼짐 모름'
    if entry.get('disable_reasons') or entry.get('state') == 0:
        return '꺼짐'
    return '켜짐'


def version_key(name):
    return [int(piece) if piece.isdigit() else -1 for piece in name.replace('_', '.').split('.')]


def main():
    entries, problem = list_dir(BASE)
    if problem == 'missing':
        print('Chrome 폴더가 없습니다:', BASE)
        print(INTERNALS)
        return 2
    if problem:
        print('확인하지 못했습니다 — Chrome 폴더를 읽을 권한이 없습니다:', BASE)
        print('Claude 앱 안의 명령 창(! 명령 포함)은 이 폴더를 읽을 수 없습니다. macOS 의 "터미널" 앱에서 다시 실행하거나 아래 방법을 쓰세요.')
        print(INTERNALS)
        return 2
    names = ((read_json(os.path.join(BASE, 'Local State'))[0] or {}).get('profile') or {}).get('info_cache') or {}
    unread, hits, read_profiles = [], [], []
    for folder in entries:
        profile = os.path.join(BASE, folder)
        if not os.path.isdir(profile):
            continue                                     # Local State 같은 파일
        try:
            os.stat(os.path.join(profile, 'Preferences'))
        except (FileNotFoundError, NotADirectoryError):
            continue                                     # 프로필 폴더가 아니다
        except OSError:
            unread.append(folder)
            continue
        shown = (names.get(folder) or {}).get('name') or folder
        settings, complete = {}, True
        for file in ('Preferences', 'Secure Preferences'):
            data, issue = read_json(os.path.join(profile, file))
            if issue in ('denied', 'broken') or (issue == 'missing' and file == 'Preferences'):
                unread.append(f'{shown}/{file}')
                complete = False
            settings.update((((data or {}).get('extensions') or {}).get('settings')) or {})
        places = {}
        # 웹 스토어에서 설치한 것: <프로필>/Extensions/<ID>/<판>/ — 판이 여럿이면 manifest 를 읽을 수 있는 가장 새 판
        ids, issue = list_dir(os.path.join(profile, 'Extensions'))
        if issue == 'denied':
            unread.append(f'{shown}/Extensions')
            complete = False
        for ext_id in ids:
            versions, issue = list_dir(os.path.join(profile, 'Extensions', ext_id))
            if issue == 'denied':
                unread.append(f'{shown}/Extensions/{ext_id}')
                complete = False
            for version in sorted(versions, key=version_key, reverse=True):
                if os.path.isfile(os.path.join(profile, 'Extensions', ext_id, version, 'manifest.json')):
                    places[ext_id] = os.path.join(profile, 'Extensions', ext_id, version)
                    break
        # 개발자 모드로 불러온 것(압축해제된 확장): 설정의 path 가 절대 경로
        for ext_id, entry in settings.items():
            where = entry.get('path') if isinstance(entry, dict) else None
            if isinstance(where, str) and os.path.isabs(where):
                places[ext_id] = where
        for ext_id, place in sorted(places.items()):
            manifest, issue = read_json(os.path.join(place, 'manifest.json'))
            if issue == 'denied':
                unread.append(f'{shown}/{ext_id}')
                complete = False
            if not isinstance(manifest, dict):
                continue                                 # 없거나 깨진 manifest 는 Chrome 도 켜지 못한다
            hit = hiding_permissions(manifest)
            if hit:
                hits.append(f'  [프로필: {shown}] {display_name(place, manifest)} — {state(settings.get(ext_id))} — 권한 {", ".join(hit)} — ID {ext_id}')
        if complete:
            read_profiles.append(shown)
    print(f'Chrome 폴더: {BASE}  (다 읽은 프로필 {len(read_profiles)}개: {", ".join(read_profiles) or "없음"})')
    found = len(hits)
    for line in hits:
        print(line)
    if found:
        print('위 확장 중 "켜짐" 인 것이 다운로드 아이콘을 숨길 수 있습니다. chrome://extensions 에서 그 확장만 끄고 파일을 내려받아 보세요.')
    if unread:
        print(f'확인하지 못한 곳이 {len(unread)}개 있어 이 결과는 완전하지 않습니다: {", ".join(unread[:6])}{" …" if len(unread) > 6 else ""}')
        print(INTERNALS)
        return 2
    if not read_profiles:
        print('확인하지 못했습니다 — Chrome 프로필을 찾지 못했습니다(Chrome Beta · Canary 는 폴더가 다릅니다: CHROME_DIR 로 주세요).')
        print(INTERNALS)
        return 2
    if not found:
        print('모든 프로필을 읽었고, 다운로드 표시를 끌 수 있는 확장은 없습니다. 확장 때문이 아닙니다 — '
              'Chrome 이 전체 화면인지, 다른 창 · 다른 프로필에서 내려받았는지 확인하세요.')
    print('(다있쌤에는 이 권한이 없습니다.)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
