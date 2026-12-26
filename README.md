<p align="center">
  <img src="addon/chrome/content/icons/favicon.svg" width="96" height="96" alt="Zotero Translation Reader" />
</p>

# Zotero Translation Reader

[한국어](README.md) · [English](README.en.md)

Zotero에서 논문을 읽다가 필요한 페이지를 번역할 수 있습니다. 로컬 추출로 인식한 수식·그림·표는 PDF 원본으로 보여줍니다.

<p align="center">
  <a href="https://github.com/Kinetic27/zotero_paper_translate/releases/latest"><img src="https://img.shields.io/github/v/release/Kinetic27/zotero_paper_translate?label=latest%20release&color=blue" alt="Latest release" /></a>
  <a href="https://github.com/Kinetic27/zotero_paper_translate/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/Kinetic27/zotero_paper_translate/test.yml?label=tests" alt="Test workflow status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-blue" alt="AGPL-3.0-or-later" /></a>
</p>

<p align="center">
  <a href="https://github.com/Kinetic27/zotero_paper_translate/releases/latest/download/zotero-translation-reader.xpi"><strong>최신 XPI 다운로드</strong></a>
  ·
  <a href="https://github.com/Kinetic27/zotero_paper_translate/releases/latest">Releases</a>
  ·
  <a href="https://github.com/Kinetic27/zotero_paper_translate/issues">Issues</a>
</p>

## 주요 기능

- 현재 페이지를 번역하거나, 페이지를 넘길 때 자동으로 번역합니다.
- 인식한 수식·그림·표는 PDF 원본으로 보여줍니다. 문장 안의 인라인 수식도 번역문 사이에 표시합니다.
- 페이지 끝에서 문단이 끊기면 다음 페이지로 이어지는 내용을 참고해 번역합니다.
- 성공한 번역은 로컬에 저장합니다. 같은 페이지를 다시 열면 저장본을 재사용합니다.
- 번역문만 읽거나 원문을 함께 표시할 수 있습니다. 별도 읽기 창도 있습니다.
- 문서 전체를 페이지 순서대로 번역합니다. 도중에 취소할 수 있습니다.
- ChatGPT 계정은 브라우저 OAuth로 연결합니다. 로그인 후 모델과 reasoning effort를 고릅니다.

## 설치

1. 위의 **[최신 XPI 다운로드](https://github.com/Kinetic27/zotero_paper_translate/releases/latest/download/zotero-translation-reader.xpi)** 링크로
   `zotero-translation-reader.xpi`를 받습니다. 이 주소는 항상 최신 안정 릴리스의 파일을 가리킵니다.
   릴리스 페이지에는 `SHA256SUMS.txt`도 함께 게시되므로 내려받은 파일의 무결성을 확인할 수 있습니다.
   직접 빌드한 경우 `build/zotero-translation-reader.xpi`를 사용합니다.
2. Zotero에서 **도구 → 플러그인 → 톱니바퀴 → 파일에서 플러그인 설치**를 선택합니다.
3. `.xpi` 파일을 설치한 뒤 PDF를 열기 전에 **Zotero 설정 → Zotero Translation Reader**에서 아래 설정을 확인합니다.
4. 이후 새 버전은 게시된 업데이트 피드로 안내됩니다. 설치된 플러그인은 매니페스트의 업데이트 주소를 통해
   현재 빌드의 채널에 맞는 피드(안정판은 `update.json`, 베타판은 `update-beta.json`)를 확인하며, Zotero의
   **도구 → 플러그인 → 톱니바퀴 → 업데이트 확인**으로 즉시 확인할 수 있습니다.

## 사용하기

**페이지 자동 번역(Auto)은 처음 설치할 때와 2.4.43 이하에서 업그레이드할 때 기본으로 켜집니다.** 이미 저장한 Auto 설정은 바뀌지 않습니다. 선택한 텍스트의 자동 번역과는 별개입니다.

1. 설정의 **Service**에서 번역 서비스와 원문·번역 언어(예: **English → Korean**)를 선택합니다. 키나 로그인이 필요한 서비스는 아래 [번역 서비스](#번역-서비스)를 참고하세요.
2. **Reading**에서 페이지 자동 번역과 OpenAI Auth의 논문 제목 전송 여부를 정합니다. **민감한 PDF는 열기 전에 여기서 Auto를 끄세요.** 글자 크기와 줄간격도 조절할 수 있습니다.
3. PDF를 열고 오른쪽 사이드바에서 **Zotero Translation Reader** 패널을 엽니다. 패널이 보이면 선택한 탭의 현재 페이지에 맞는 로컬 저장본을 먼저 표시합니다. 저장본이 없고 Auto가 켜져 있으면 새 번역을 요청합니다. **Image**가 켜져 있으면 페이지 이미지도 전송합니다. 요금이 발생하거나 사용량 한도가 적용될 수 있습니다.

Auto를 끄면 페이지를 열거나 넘길 때 저장본만 표시합니다. 설정, 사이드바, 별도 읽기 창은 같은 Auto 값을 공유하며 Zotero를 재시작해도 유지됩니다.

| 기능                            | 동작                                                                                                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Translate** / **Retranslate** | 항상 새 번역을 요청하며 성공해야 저장본을 교체합니다. 성공한 번역이 표시되면 버튼 이름이 **Retranslate**로 바뀝니다.                                       |
| **Image**                       | 새 번역에 사용할 원문 추출 방식을 로컬 추출(기본값)과 AI 이미지 전사 사이에서 전환합니다.                                                                   |
| **Translate all**               | 저장본이 있는 페이지는 건너뛰고 순서대로 번역하며 진행 상황을 표시합니다. Auto를 바꿔도 작업은 계속됩니다. **Cancel**로 중단하면 완료된 페이지는 남습니다. |
| **Original**                    | 원문을 표시하거나 숨깁니다.                                                                                                                                |
| **Copy**                        | 드롭다운 메뉴에서 원문, 번역문 또는 둘 다 복사합니다.                                                                                                      |
| 글자 크기                       | 설정과 같은 값을 변경합니다. 번역을 다시 요청하지 않습니다.                                                                                                |
| **Open in standalone window**   | 별도 읽기 창을 엽니다.                                                                                                                                     |

**하단 상태줄:** `Page 1/16 · Google(API) · saved`에서 `saved`는 방금 저장한 번역, `saved copy`는 불러온 저장본입니다. OpenAI Auth는 요청한 모델(**Automatic**이면 실제 선택한 모델)과 직접 지정한 추론 강도를 표시합니다. **Default**일 때 서버가 적용한 강도는 추정하지 않습니다.

상태줄을 펼치면 번역 당시의 서비스·모델·언어·시각과 원문 추출 방식(로컬 또는 AI)을 확인할 수 있습니다. 예전 저장본도 재사용하며 기록이 없는 정보는 추정하지 않습니다.

**번역이 일부만 보일 때:** 번역하지 못한 문단은 표시를 붙여 원문으로 남깁니다. 같은 페이지에서 **Retry**를 누르면 미완료 문단의 텍스트만 보내며 페이지 이미지는 다시 보내지 않습니다. 일부만 번역된 페이지는 저장하지 않으며, 페이지를 떠나거나 설정을 바꾸면 다시 요청할 수 있습니다. 재번역에 실패해도 기존 성공본은 유지됩니다.

**저장본 재사용:** **Auto**와 **Translate all**은 원문 추출 방식과 관계없이 PDF 내용, 번역 서비스, 언어, 번역 모델 등이 일치하는 저장본을 재사용합니다. 다른 방식으로 저장본을 교체하려면 **Image**를 켜거나 끈 뒤 **Retranslate**를 누르세요.

PDF 수정 시각과 API 키·로그인 상태도 저장본을 구분하는 데 쓰입니다.
따라서 내용이 같아도 예전 번역을 찾지 못할 수 있습니다. 기존 저장 파일을 지우는 것은 아닙니다.

### 스캔 PDF 등에서 이미지로 원문 읽기

1. 설정의 **Reading**에서 이미지 서비스와 전사 전용 모델·추론 강도를 선택합니다. 해당 서비스의 기존 로그인이나 API 키를 사용합니다. 모델을 따로 지정하지 않으면 **OpenAI Auth**는 계정 목록에서 이미지 입력을 명시적으로 지원하는 첫 모델을, **ChatGPT**(API)·**Claude**·**Gemini**는 각 서비스에 설정한 모델을 사용합니다. 전사한 텍스트는 **Service**에서 선택한 번역 서비스로 보냅니다.
2. 도구 모음에서 **Image**(기본값 꺼짐)를 켜고 전송에 동의합니다. **끄기 전까지 Auto와 Translate all을 포함한 새 페이지 번역 요청마다 해당 페이지의 전체 이미지를 이미지 서비스로 보냅니다.** 이미지 서비스를 바꾸면 Image가 꺼집니다.

**원문 매칭:** PDF에서 글을 드래그하면 해당 번역 문단이 강조됩니다. 번역 문단이나 연결된 페이지 번호를 클릭하면 원문으로 이동합니다. PDF 글자 위치를 우선 사용하고, 텍스트가 없는 스캔본에서는 이미지 모델이 제공한 문단 위치로 영역 드래그를 매칭합니다. 모델이 위치를 생략하거나 잘못 짚으면 매칭이 안 되거나 부정확할 수 있습니다. 선택과 이동 자체는 번역 요청을 보내지 않습니다.

**페이지 사이에서 끊긴 문단:** 일반 PDF와 같은 기준으로 앞뒤 원문을 합쳐 번역합니다(최대 3쪽·1,200자). 인접 페이지의 PDF 본문이나 기존 전사문을 쓸 수 없으면 추가 이미지 전송 여부를 묻습니다. 거절하면 확보한 내용만 사용합니다. 예전 이미지 저장본은 가능한 경우 로컬에서 위치만 다시 연결합니다. 새 문맥이나 스캔 위치를 반영하려면 **Image**를 켜고 **Retranslate**를 누르세요.

이미지 전사는 추가 비용이 들거나 글자를 잘못 읽을 수 있습니다. 전사에 실패해도 로컬 추출로 자동 전환하지 않으며, 수식·표를 원본 이미지로 보존하지 않습니다.

## 번역 서비스

문장 번역 서비스는 아래 여덟 가지입니다. 단어 사전 기능은 별도로 유지됩니다.

| 서비스          | 연결 방식                                                   |
| --------------- | ----------------------------------------------------------- |
| **Google**      | 별도 API 키 없이 사용                                       |
| **Google(API)** | 별도 API 키 없이 사용                                       |
| **Bing**        | 별도 API 키 없이 사용                                       |
| **DeepLX**      | Config에서 요청 주소 설정                                   |
| **ChatGPT**     | API 키와 주소·모델 설정. OpenAI 호환 및 Anthropic 형식 지원 |
| **Claude**      | API 키와 Messages API 주소·모델 설정                        |
| **Gemini**      | API 키와 기본 API 주소·모델 설정                            |
| **OpenAI Auth** | 브라우저에서 ChatGPT 계정으로 로그인                        |

**Google**과 **Google(API)**의 기본 주소 입력란은 비워 두면 됩니다. 직접 주소를 입력하면 그 서버로 번역할 텍스트를 보냅니다. 값을 지우고 입력란을 벗어나면 해당 서비스의 기본 주소로 돌아갑니다.

**ChatGPT**는 API 키로 연결합니다. **OpenAI Auth**는 ChatGPT 계정의 Codex 이용 권한과 한도를 사용합니다.
ChatGPT 구독이 일반 OpenAI API 크레딧을 제공하는 것은 아닙니다.

### ChatGPT 계정으로 연결

1. 서비스를 **OpenAI Auth**로 선택하고 **Config**를 엽니다.
2. **Sign in with ChatGPT**를 눌러 브라우저에서 로그인합니다.
3. 로그인 완료 후 설정 창에 모델 목록이 자동으로 표시됩니다.
4. **Model**과 **Reasoning effort**를 선택하고 **Save**를 누릅니다.

Model을 **Automatic**으로 두면 계정 카탈로그에서 사용 가능한 텍스트 모델 중 우선순위가 가장 높은 모델을 고릅니다.
Reasoning effort의 **Default**는 추론 강도를 따로 지정하지 않고 모델·서버 기본값을 따릅니다.

서버 응답에 한도 정보가 있을 때만 마지막으로 확인한 잔여율과 한도 재설정 시각을 표시합니다. 이 정보는 메모리에만 남으며 실시간 잔액이나 남은 토큰 수·구독 크레딧이 아닙니다.

effort 목록에는 선택한 모델이 지원한다고 알린 값만 나옵니다. 지원 정보가 없으면 Default만 표시합니다.
모델을 바꾼 뒤 기존 effort를 사용할 수 없으면 선택값을 Default로 돌립니다.
목록은 **Check account and models**로 다시 불러올 수 있습니다.
로그인 도중에는 **Cancel sign-in**으로 취소하고, 로그인한 뒤에는 **Sign out**으로 연결을 해제합니다.

별도 Codex 실행 파일이나 Node 설치는 필요하지 않습니다.
로그인에는 일시적으로 `localhost:1455`를 사용합니다. 포트가 사용 중이면 다른 로그인 작업을 종료한 뒤 다시 시도하세요.
비밀번호·토큰을 플러그인에 붙여 넣거나 다른 프로그램의 로그인 파일을 가져오지 않습니다.

### API 키로 연결

**ChatGPT · Claude · Gemini**는 설정의 **API key** 입력란에 키를 입력합니다. 입력란을 벗어나면 키가 저장됩니다.
요청 주소와 모델은 **Config**에서 설정한 뒤 **Save**를 누릅니다.

- **ChatGPT:** 사용하는 서버에 맞춰 API 형식을 선택합니다. OpenAI Chat Completions·Responses 또는 Anthropic 호환 형식을 사용할 수 있습니다.
- **Claude:** Messages API를 지원하는 기본 주소 또는 전체 요청 주소와 모델 ID를 설정합니다.
- **Gemini:** 기본 API 주소와 모델 ID를 각각 입력합니다. 기존에 모델까지 포함한 주소를 사용했다면 두 필드를 직접 확인하세요.

서비스별 이용 요금·호출 제한·호환성은 해당 제공자의 정책과 서버 구현에 따릅니다.

## 데이터와 주의사항

- 저장본을 여는 것만으로는 원문이나 이미지를 전송하지 않습니다. Auto를 꺼도 수동으로 새 번역을 요청하거나 선택한 텍스트를 자동 번역하면 해당 텍스트가 번역 서비스로 전송됩니다. Image가 켜져 있으면 새 페이지 번역 시 이미지 서비스에도 페이지를 전송합니다. 문서의 전송 제한을 먼저 확인하세요.
- OpenAI Auth로 PDF를 새로 번역할 때 기본적으로 Zotero 상위 항목의 제목만 추가 문맥으로 보냅니다. 항목의 초록은 보내지 않습니다. 제목 전송은 **Reading**에서 끌 수 있습니다. 저장본은 자동으로 다시 번역하지 않으므로 새 프롬프트를 적용하려면 **Retranslate**를 누르세요.
- OpenAI Auth 자격 증명은 Zotero의 **암호화된 로그인 관리자**에 저장합니다. 일반 API 키는 플러그인 설정에 저장하므로 같은 방식으로 보호하지는 않습니다.
- **Sign out**은 이 플러그인의 OAuth 자격 증명만 지웁니다. 다른 프로그램의 로그인은 변경하지 않습니다.
- OpenAI Auth는 로컬 에이전트를 실행하거나 모델에 파일 읽기·셸 도구를 제공하지 않습니다.
- 로컬 추출은 수식·그림·표에 해당하는 PDF 영역을 렌더링합니다. OCR이나 LaTeX 복원은 하지 않습니다.
- 복잡한 레이아웃·스캔 PDF·캡션·참고문헌은 정확히 인식되지 않을 수 있습니다. 번역과 읽기 순서는 원문과 함께 확인하세요.
- 계정·서비스 변경으로 연결이 중단될 수 있습니다. 실제 ChatGPT 계정으로 인증 번역·한도 표시·이미지 읽기를 검증하지 않았습니다.

## 개발

Node와 npm은 개발·빌드할 때만 필요합니다. XPI로 설치할 때는 둘 다 필요 없습니다.

```bash
npm ci
npm run build
```

빌드 결과는 `build/zotero-translation-reader.xpi`입니다.

### 릴리스

1. `package.json`과 `package-lock.json`의 버전을 함께 올려 커밋하고 `main`에 푸시합니다.
2. 같은 버전의 태그를 만들어 푸시합니다(예: `v2.4.38`).
3. GitHub Actions가 네이티브 검증을 실행하고, 통과하면 XPI와 `SHA256SUMS.txt`를 포함한 GitHub 릴리스와
   안정/베타 업데이트 피드를 자동으로 게시합니다.

### 테스트

네이티브 회귀는 별도 테스트 프로필과 가상 계정·응답을 사용합니다.
데스크톱 환경에서 Zotero 실행 파일 경로를 지정해 실행합니다.

```bash
env -u CI -u GITHUB_ACTIONS ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/path/to/zotero npm test -- --no-watch
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/path/to/zotero npm run test:codex-quit
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/path/to/zotero npm run test:reader-restart
```

Linux headless 환경에서 메뉴를 검증하려면 Xvfb와 창 관리자가 필요합니다.
scaffold는 `CI=1`이면 창 관리자 없이 Xvfb를 띄웁니다. 이때 GTK 메뉴가 표시되기도 전에 닫힐 수 있습니다.
GitHub Actions에서도 아래처럼 자식 테스트 프로세스의 `CI`와 `GITHUB_ACTIONS`를 해제해야,
scaffold가 두 번째 Xvfb를 띄우지 않고 이미 준비한 디스플레이를 사용합니다.

```bash
xvfb-run -a sh -c 'xfwm4 --compositor=off & env -u CI -u GITHUB_ACTIONS ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/path/to/zotero npm test -- --no-watch'
```

`test:codex-quit`는 암호화 저장·로그아웃 도중 앱을 종료합니다. 종료 후 외부에 남긴 완료 기록으로 결과를 확인합니다.
일반 테스트의 통과 개수에는 포함하지 않습니다.

`test:reader-restart`는 같은 테스트 프로필로 Zotero를 두 번 실행합니다.
첫 실행에서 저장한 번역을 두 번째 프로세스가 추가 번역 요청 없이 불러오는지 확인하는 테스트입니다.
scaffold가 디렉터리를 초기화하므로 첫 실행의 테스트 데이터와 설정을 복원해서 사용합니다. 실제 사용자 프로필은 건드리지 않습니다.

버그는 [Issues](https://github.com/Kinetic27/zotero_paper_translate/issues)에 Zotero 버전·운영체제·재현 방법과 함께 남겨 주세요.
API 키, 토큰, 개인정보가 포함된 문서나 로그는 첨부하지 마세요.

## 라이선스

[AGPL-3.0-or-later](LICENSE)
