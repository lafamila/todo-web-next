# todo-web-next

Next.js 16 frontend for the standalone todo service. This repo owns the todo user interface that used to live inside `ted-yee-beer-house-web-next`.

> 이 파일이 본 레포의 canonical 가이드입니다. `AGENTS.md` 는 codex 호환용 stub 입니다.

- **Lifecycle**: DEPLOY
- **Status**: active
- **Port**: 3034
- **Auth**: via todo-api-fastapi 세션 — 자체 OIDC client 없음

## 워크스페이스 대원칙 (canonical)

이 레포는 `../CLAUDE.md` 의 **DEVELOPMENT PRINCIPLES** 섹션을 따른다. 핵심 재진술:

1. **인증** — `auth-api-nest` 와 통합된 `todo-api-fastapi` session API 를 사용한다. 브라우저는 access token/refresh token 을 직접 저장하지 않는다.
2. **기능 단위 커밋** — 한 기능이 계획-구현-검토를 통과하면 즉시 1개의 커밋. 여러 기능을 묶지 않는다.
3. **Agent co-author 제외** — Codex, Claude, OmX 등 agent/tool 저자를 `Co-authored-by` trailer 로 추가하지 않는다. 사용자가 명시적으로 요청한 경우만 예외.
4. **계획 → 구현 → 검토** — 계획 단계에서 검토 통과 기준(어떤 테스트/명령이 통과해야 "done"인지)을 명시한다.
5. **Docker 빌드 가능** — DEPLOY. 이 레포는 독립 배포 frontend 이며 Dockerfile 과 public env/build arg 문서를 repo 안에서 유지한다. root `docker-compose.yml` 의 앱 서비스로 배포하지 않는다.
6. **Cross-repo 영향 보고** — 이 레포의 변경이 다른 repo, 공통 API 계약, auth claim/permission, env var, Docker/deploy 설정, 공통 문서에 영향을 준다고 판단되면 현재 orchestrator 에게 반드시 보고한다. 직접 보고할 수 없으면 워크스페이스 루트 `../.idea/` 에 `TODO_WEB_NEXT_CROSS_REPO_IMPACT_{YYYYMMDD}.md` 형식의 handoff 문서를 남긴다.
7. **사용자 결정 필요사항 에스컬레이션** — 사용자가 결정해야 하는 주요 사안은 임의로 판단하지 않고 작업을 중단한 뒤 현재 orchestrator 에게 전달하여 결정받고 진행한다. orchestrator 에 보고할 수 없으면 workspace root `../.idea/` 에 handoff 문서를 남긴다.

## Feature Workflow

1. `.idea/` 의 repo-specific execution plan 을 선택
2. root canonical plan 을 확인해 전체 그림과 repo 간 계약을 이해
3. 계획서의 Work Items 를 구현
4. Acceptance Criteria 를 직접 실행/검증
5. cross-repo 영향이나 사용자 결정 필요사항을 orchestrator 에 보고
6. 통과 시 1개의 커밋으로 마무리

## Project Direction

- 기존 `ted-yee-beer-house-web-next/src/app/todo` 디자인과 UX를 우선 보존한다.
- **디자인 원형**: `~/Desktop/lafamila/todo-next` (로컬 :3030, docker 컨테이너 `todo-front`) — todo UI 의 원조.
  폰트(Arial/Helvetica)와 `todo/global.css` 의 레이아웃 치수(80px 타이틀 행, `.main` 그리드 리듬, task 좌측 인셋 20px 등)는
  이 원형을 기준으로 맞춘다. 주의: Tailwind v4 유틸리티는 cascade layer 안에 있어 **unlayered 인 `todo/global.css` 규칙이
  body 의 Tailwind 클래스(`bg-black` 등)를 이긴다** — body 배경은 실제로 global.css 의 `--white` 가 적용된다.
- API 호출은 `todo-api-fastapi` 를 직접 대상으로 한다.
- session은 `todo-api-fastapi` 의 HttpOnly cookie 기반 endpoint를 사용한다.
- realtime은 `todo-api-fastapi` 의 Python Socket.IO endpoint를 사용한다.
- LiveKit viewer/publisher UI는 유지하되 token 발급 endpoint는 `todo-api-fastapi` 로 바꾼다.

## Memo Editor (인라인 라이브 렌더링)

### 프로젝트 계층과 개인 백로그

- 프로젝트는 root/직접 sub-project 두 단계다. `isGroup` root 클릭은 아코디언만 토글하고 문서 화면을 선택하지 않는다.
  첫 자식 생성 시 기존 메모(백로그 포함)와 멤버 역할이 첫 자식으로 보존 이동/복사된다. 이후 자식 멤버는 수동 초대다.
- `ProjectTree`는 pointer long press(550ms), 우클릭, 키보드 메뉴와 ⋯ 버튼을 제공한다. 실제 이동/scroll/pointer cancel은
  long press를 취소한다. 자식은 24px 들여쓰기하고 아이콘-only 폭에서는 숨긴다.
- root 멤버 관리는 선택된 leaf와 독립된 메뉴 대상이다. 현재 자식 전체/명시 선택 범위를 서버로 보내며 미래 자식에 상속하지 않는다.
  탐색용 부모(`navigationOnly`)가 표시되어도 본문/멤버 권한을 가진 것으로 간주하지 않는다.
- 프로젝트 삭제는 서버의 `canDelete`와 정확한 이름 확인을 사용한다. 메모 이동은 기존 ID·버전·본문을 재생성하지 않으며
  선택 메모의 위치만 바뀌면 미저장 버퍼는 유지한다.
- 프로젝트 이름 수정은 owner 전용 PATCH를 사용한다. 트리 제목/생성 버튼은 좌측, 메뉴는 부모·자식 모두 같은 우측 선에
  정렬하며 접힌 그룹에만 메뉴 앞 ▼를 표시한다. 메뉴가 열린 동안 `menu-open`이 hover 밖에서도 사이드바를 펼쳐둔다.
- 다중 선택 이동은 양쪽 root의 실제 소유자가 관리하는 leaf 사이에서 가능하다. 출발·도착 프로젝트 이름을 각각 정확히
  입력해야 하며 API가 전체를 한 트랜잭션으로 검증/이동한다. 선택 중인 dirty 편집기를 유지하고 이동 후 같은 메모 ID로
  대상 프로젝트를 따른다. 메모 행별 이동 버튼과 단일 이동 모달은 두지 않는다.
  실패·제목 충돌은 전체 취소, 늦은 응답은 기존 selection epoch gate를 따른다.
- 선택 메모 이동/삭제/취소는 Tasks 헤더가 아니라 우측 메모 내용 영역에 표시한다. `selectionActions` slot으로
  MemoSection 부모 상태/초안/소켓을 유지하고 전역 편집 단축키만 중지한다. 취소하면 미저장 본문을 복원한다.
- `BacklogPanel`은 선택된 leaf 프로젝트+로그인 계정별 비공개 백로그를 불러오며 일반 목록에 섞지 않는다.
  다른 멤버·프로젝트 owner에게 공유하지 않으며 viewer도 자기 백로그는 생성·편집할 수 있다. `MemoSection`의 문서 override로
  동일한 InlineEditor/Monaco/Raw/IME/CAS/lease/기기 초안 기능을 재사용하고 기존 메모와 별도 버퍼·소켓을 가진다.
- `TaskRollupPanel`은 그 위의 별도 생성 목록이다. 기존 백로그 본문에 원문을 붙여넣거나 숨은 ID를 삽입하지 않는다.
  현재 leaf의 최신 저장 일반 메모만 서버에서 집계한다. 체크된 부모/`- 설명`은 문맥으로 남기고 미완료 자식을 보존하며,
  동일 문구+상위 문맥의 복사본과 순서가 다른 자식을 합산한다. 긴 문장의 후보는 확인한 표현만 함께 보고 원문 전체를 체크한다.
- 생성 목록은 프로젝트 전체의 저장된 일반 메모를 집계하며 범위 선택 UI를 두지 않는다. 최근30개는 테스트 코퍼스 조건일 뿐이다.
  actor/project/epoch로 비동기 응답을 격리하고, 생성 목록 갱신이 개인 백로그 본문을 remount하지 않게 유지한다.
- 생성 목록 체크는 공유 원문들을 즉시 반영한다. 별도 소켓이 원문별 lease를 얻고 전부 확보한 뒤 요청하며,
  main 편집기의 dirty/pending/conflict를 잠금 획득 전후 모두 확인한다. 같은 계정의 다른 편집기 잠금도 빼앗지 않는다.
  응답이 유실되면 operation UUID를 유지하고, 같은 UUID의 서버 receipt가 확인되면 대기를 해소한다. 확인되지 않으면 재시도 UI를 유지한다.
- 오늘 완료 trail과 ancestor breadcrumb는 계정별이다. 서버가 준 KST 다음 자정에 재조회 실패 중에도 로컬 표시를 만료한다.
  원문 `v--`는 유지되며 새로운 미체크 복사본/하위 작업은 다시 보인다. undo는 해당 operation이 바꾼 접두사만 되돌린다.
  source/완료 기록의 원자성은 한 API DB까지이며 아직 내려오지 않은 오프라인 복사본은 대상이 아니다.
- 생성 목록의 Space/Enter/후보 입력은 메모의 `focusLastLine`에 전달하지 않는다. 명시적 Cmd/Ctrl+S는 기존 활성 백로그 수동 저장으로
  넘겨 browser Save As를 막고 패널을 닫지 않는다. Cmd/Ctrl+Shift+S/두 Esc/resize/모바일 전환은 기존 경로를 유지한다.
  `normalMemoEditorRegistry`는 normal 편집기만 epoch/등록 토큰으로 추적하며 source refresh가 private editor를 remount하지 않는다.
- HTTP DTO와 sync v5 양쪽 API 갱신 순서는 `../todo-api-fastapi/docs/task-rollup-contract.md`를 따른다. 새 Web env/의존성은 없다.
- Cmd/Ctrl+Shift+S는 백로그 열기/닫기 토글, Cmd/Ctrl+S는 마지막으로 포커스한 편집기 저장이다. 백로그 열기는 focus를 이동하고
  닫기는 기존 focus를 복원한다. Cmd/Ctrl+S·모바일 저장·체크박스 저장은 패널을 닫지 않고 저장만 한다.
  저장 실패·대기·충돌은 유지하며 수동 닫기에도 debounce 전 초안을 flush한다.

### 외부 서비스 메모 연결 관리

- canonical Todo 서버가 `/api/session/me.features.externalMemoLinks=true`를 내려준 경우에만, 쓰기 가능한 일반 메모의 현재 버전에
  `외부 서비스와 연결` 액션을 표시한다. `*-local`·개인 백로그·과거 버전·viewer에는 키 발급 UI를 표시하지 않는다.
- 모달은 대상 `serviceKey`를 명시해 15분짜리 일회성 키를 발급하고, pending/active/expired/revoked 연결을 나열하며 연결을 해제한다.
  키는 응답 직후 한 번만 표시하고 React state 외 browser storage·URL·로그에 저장하지 않는다. 닫을 때 재확인하며 이후에는 재조회할 수 없다.
- GET/POST/DELETE 응답은 account+memo+epoch로 검사한다. 메모·계정 전환이나 닫힘 뒤 늦은 응답/clipboard 완료는 새 화면을 바꾸지 않는다.
  응답 유실 시 키를 추측하지 않고 서버 목록만 다시 읽으며, 사용자는 pending 행을 해제한 뒤 새 키를 발급할 수 있다.
- HTTP 계약과 다른 서비스 BFF의 redeem/content 호출법은 `../todo-api-fastapi/docs/external-memo-links.md`를 따른다. 연결 credential은
  consumer 서버 전용이며 브라우저 bundle/localStorage에 두지 않는다. 재사용 가능한 편집기는
  [`packages/todo-memo-editor/README.md`](packages/todo-memo-editor/README.md)의 adapter 계약을 따른다.
- `@lafamila/todo-memo-editor`는 컴파일된 ESM·`.d.ts`·CSS를 `npm pack ./packages/todo-memo-editor`로 배포한다.
  Todo 자체도 같은 workspace package를 사용한다. 기존 editor 복제본은 없고, app의 core import 호환 경로만 package re-export shim이다. `predev`·`prebuild`·
  `pretest`·`prelint`가 안전한 staged build를 직렬화하고, 실패 시 직전 `dist`를 보존한다. registry publish는 하지 않는다.
- 데스크톱 백로그는 절반 폭으로 시작하는 우측 overlay, pointer/keyboard resize, edge-hover 손잡이를 제공한다.
  모바일은 전체 폭과 항상 접근 가능한 손잡이. z-index 1250으로 fullscreen(1200) 위, Modal(1300) 아래다.
- 백로그는 closed/opening/open/closing 전환으로 DOM을 닫힘 애니메이션 끝까지 유지한다. desktop은 우측, mobile은 하단
  slide를 양방향으로 사용하며 closing은 inert/키 입력 차단, 종료 후 focus 복원한다. session guard가 이전 닫기/animation
  콜백의 재열린 패널 닫기를 막는다. 백로그 ? 버튼은 없고 desktop 저장은 단축키, 모바일은 저장 버튼을 제공한다.
  dirty/lease/기기 초안/서버 저장 상태는 닫기 액션과 같은 상단 우측 행에만 표시한다.
- 열린 백로그의 연속된 두 Esc는 패널을 닫는다. 첫 Esc는 기존 편집 종료를 허용하고 다른 키/포인터/새 세션은 카운트를
  초기화한다. 식별 불가 `Unidentified` 이벤트는 연속 입력을 끊지 않는다. repeat/IME/열린 모달의 Esc는 닫기 횟수에 포함하지 않는다. 상태 글자는 0.6em, 액션 간격은8px,
  닫기 버튼은 모바일에만 보인다. 복구 전 초안은 현재 editor가 실제 쓴 revision만 정리하는 ownership 검사로 보존한다.
- `panelLayout.ts`는 `todo:backlogWidthRatio`(viewport 대비)와 `todo:tasksPaneRatio`(실제 main grid 대비)를
  localStorage에 보존한다. 사용자 조절만 선호 비율을 바꾸며 window resize/mobile은 최소폭을 지키는 표시만 변경한다.
  `todo:tasksPaneWidth`는 새 비율이 없을 때만 한 번 이관한다. Tasks 경계 double-click은 두 키를 지우고400px 기본값으로
  돌아간다. 저장소 차단/잘못된 값은 기본 레이아웃으로 처리하며 서버에 설정을 보내지 않는다.
- Cmd/Ctrl+Enter는 전체화면 진입/해제 토글이며 IME/repeat를 무시한다. API 추가 계약은 root
  `.idea/completed/TODO_SUBPROJECT_BACKLOG_PLAN.md`, 안전한 브라우저 검증은 `../.scripts/tests/todo-workspace-qa.md` 참조.

### 첨부파일과 이미지 행

- `useMemoAttachments`는 파일 선택·클립보드·본문 파일 drop을 Todo 인증 API로 업로드한다. 게시/재게시/게시 취소 버튼은
  현재 숨기되 API/게시 데이터는 유지한다. 완료된 일반 파일만 `다운로드(N)`에 세고 이미지들은 모달·전체선택에서 제외한다.
  이미지뿐이면 다운로드 버튼도 없다. 한 파일은 원본, 여러 파일은 ZIP으로 받는다.
  다운로드 모달은 `document.body` portal로 헤더/백로그 stacking context 밖에서 기존 Modal 레이어를 사용한다.
- 다운로드 모달에서 현재 업로더의 본인 파일만 체크 삭제할 수 있다. 본인 파일이 없거나 history이면 삭제 버튼이 없고,
  타인/unknown/중복 ID가 섞이면 삭제를 막는다. `내 파일` 표시와 빨간 삭제 버튼을 제공하며 브라우저 confirm 승인 후만 삭제한다.
  마지막 일반 파일 삭제로 다운로드 대상이 0개이면 버튼과 모달이 함께 사라진다(이미지만 남아도 동일).
  삭제/다운로드 중에는 선택/닫기/다른 작업을 막는다. 삭제는 API의 metadata tombstone이며 R2 원본은 보존한다.
- 삭제 응답은 캡처한 사용자+메모 journal에 먼저 기록하고, 현재 scope가 같을 때만 UI를 갱신한다. A→B→A나
  늦은 GET/upload 응답도 삭제 항목을 부활시키지 못한다. refresh는 기존 snapshot을 교체하되 동시 신규 업로드는 보존한다.
- 업로드는 service permission `superadmin`만 허용한다(`owner`/`admin`·boolean 플래그 대체 금지).
  파일 버튼·일반/Raw image paste·retry·IndexedDB 자동재개에 같은 가드를 적용한다. 권한 회수 시
  전송을 abort하지만 Blob·초안은 삭제하지 않는다. 목록·이미지 보기·다운로드·텍스트 편집은 기존 권한을 유지한다.
- 이미지의 저장 문법은 독립된 `![이미지](todo-attachment:<UUID>)` 행이다. 문장 중간 paste는 앞/이미지/뒤 행으로
  나누고 코드펜스·표 source 안에서는 블록 뒤에 삽입한다. `attachmentImage.ts`의 parser를 InlineEditor/ContentBlocks가
  공유한다. 코드펜스 안의 토큰은 코드로 유지한다. 공개 게시글이라고 비공개 첨부 권한을 풀지 않는다.
- 첨부 버튼/OS 파일 drop의 이미지는 현재 커서가 있는 줄 다음에 넣고 원래 줄·선택 텍스트는 유지한다.
  Raw/Monaco/표는 공유 classifier로 블록 뒤에 넣으며 커서 이력이 없으면 EOF다. 파일 drag만 capture하여
  기본 파일 열기를 막고 일반 텍스트 drag는 유지한다. lease가 없으면 요청 후 memo/user/epoch/본문/baseRevision/
  Raw 모드가 같은 경우에만 실행한다. IDB local revision floor 초기화만으로는 취소하지 않는다.
  대기 중 두 번째 drop은 합치지 않고 안내 후 거부한다.
- 폭 조절은 ` {width=60%}` suffix로 본문에 저장한다.10~100 정수만 허용하고 기존 무-suffix 자동 크기는 유지한다.
  slider/너비 버튼 없이 실제 이미지 좌우 세로 테두리를 드래그한다. preview 후 gesture 끝에 한 번만 Undo/본문을 갱신한다.
  폭은 메모 열 대비 %, 높이는 auto로 비율을 유지한다. 고정측 edge도 preview offset으로 pointer를 따르고 완료 시 저장 정렬에 맞춘다.
  열 너비100%보다 작은 이미지만 hover/focus에 반투명 좌/가운데/우 아이콘을 보인다(touch는 항상 접근 가능).
  정렬은 `{width=60% align=left}`/`{align=right}`로 저장하고 기본 가운데는 생략한다. 폭/정렬 변경은 서로 보존한다.
  잠금 응답보다 빠른 drag/키보드/정렬 의도는5초 이내 동일 attachment/source/폭/정렬/본문일 때 한 번만 적용한다.
  Esc/blur/새 gesture/원격 본문 변경/메모·계정·버전 전환은 대기를 취소한다. history/article/viewer는 저장 배치만 렌더한다.
  이미지 frame의 mouse/click 전파를 막아 resize 종료가 원문 편집으로 바뀌지 않는다. 최소 이미지의 컨트롤은 다음 문장과 겹치지 않는다.
  이미지 컨트롤 focus는 별도 editor activity source로 lease를 유지하고 control 내부 Cmd/Ctrl+Z도 문서 history를 사용한다.
- 즉시 object URL 미리보기+회전 표시를 제공하고 완료 후 인증 이미지 URL로 전환한다. Blob 큐는 IndexedDB에
  origin/account/memo/attachment별로 격리하며 새로고침 후 재개·실패 재시도·로컬 취소를 지원한다.
  memo/account 전환은 업로드를 abort하고 scope/epoch를 검증하여 다른 본문을 변경하지 않는다.
- 미완료/실패 업로드가 있으면 서버 저장을 완료로 처리하지 않는다. 사용자의 명시적 저장 요청만 완료 후 재개하며,
  그 사이 본문/선택/epoch가 바뀌면 기존 요청으로 저장하지 않는다. 저장으로 패널을 닫지는 않으며 기존 기기 초안은 별도로 보존한다.
- 저장소 비밀은 Web 환경값에 넣지 않는다. API의 신규 환경키·양쪽 sync v4 갱신·private R2 설정은
  `../todo-api-fastapi/docs/memo-attachments.md` 참조. Web Dockerfile/의존성 변경은 필요 없다.

메모 본문 편집기는 **편집창/미리보기 분리가 없는 단일 서피스**다. 활성 라인 1개만 `<textarea>` 로
살아 있고 나머지 라인은 렌더된 블록으로 남는다. canonical 구현은 `packages/todo-memo-editor/src/editor/inline/` 에 있고
`MemoSection` 이 이를 호스팅한다.

- **데이터 모델**: `EditorLine { id, text }`. 로드 = `content.split('\n')`, 저장 = `join('\n')`.
  **바이트 동일 왕복이 불변식**이다 (개행 손실 금지). `id` 는 세션-로컬 값으로 React key 안정성만 담당한다.
- **줄 문법과 들여쓰기** (`src/lib/lineMarks.ts`·`memoSyntax.ts` — `parseContent`와 인라인 에디터가 공유한다):
  체크박스는 `-- 할 일`(해제) · `v-- 완료한 일`(체크)다. **구 표기 `--v ` 는 지원하지 않는다**
  (사용자 결정 2026-07-29 — 도입 직후라 호환 경로를 두지 않고 남은 줄은 직접 고침).
  2026-11-16 사용자 결정으로 모든 앞 공백을 실제 문자 폭 그대로 유지한다(1~3칸/4칸 이상 모두 동일).
  들여쓰기를 24px 단위로 근사하거나 4칸을 암묵적인 코드 블록으로 바꾸지 않는다. 체크박스 토글도 앞 공백을 보존한다.
  `- 내용`만 bullet이며, `- `·`-- `·`v-- `·`//` 접두사의 원문 폭을 숨은 레이아웃 텍스트로 예약한다.
  편집/렌더/Raw는 같은 인셋·글꼴·줄높이를 사용하고, 자동 줄바꿈에서도 hanging indent를 새로 만들지 않는다.
- **일반 줄 문법 허용 목록** (`memoSyntax.ts`): `- 내용`, 정확한 `---`, 백틱 인라인 코드,
  `[라벨](URL)`·이미지·자동 링크와 앱 대괄호 강조만 지원한다. 인라인 코드는 회색 배경과 본문 동일 글자 크기다.
  heading(`#`), `*`/`+` 목록, 번호 목록, GFM task(`- [ ]` 등), `***`/`___`, 인용(`>`),
  Markdown 굵게/기울임/취소선(`**`/`*`/`__`/`_`/`~~`/`~`), 참조·각주 정의,
  backslash escape, HTML entity, 틸드/4개 이상 백틱 펜스는 **해석하지 않고 글자 그대로** 표시한다.
  기존 텍스트를 지우거나 읽기/포커스만으로 원문을 다시 저장하지 않는다. 전체 줄을 ReactMarkdown에 넘기지 않는다.
  링크는 상대경로·앵커·쿼리·HTTP(S)/mailto를 허용하고 실행 가능한 scheme/control 문자는 차단한다.
- **취소선**: `//내용`(들여쓰기 뒤)은 취소선이다. 일반 줄/Raw의 Cmd/Ctrl+/는 현재 줄 또는 선택 줄들의
  `//`를 한 문서 이력 단위로 토글한다. Monaco의 코드 주석 단축키는 가로채지 않는다.
  `v--`는 체크만 표시하고 본문을 취소선/회색으로 바꾸지 않는다.
- **`[텍스트]` 강조** (`src/lib/bracketBold.ts` 가 단일 소스): 대괄호를 화면에 남긴 채 굵게 표시한다.
  두 조건이 있다 — 뒤에 `(` 가 오면 강조하지 않고(`[텍스트](URL)` 링크·`[@메모](?memoId=…)` 보호),
  여는 `[` 는 줄 시작이나 공백 뒤여야 한다(`arr[0]`·`acc[workerId]` 처럼 펜스 없이 붙여넣은 옛 메모의
  코드 대괄호를 강조하지 않기 위함 — 실측 코퍼스에서 이 조건이 566건의 오탐을 걸러냈다).
  본문과 체크박스의 `InlineMarks`가 같은 순수 토큰 규칙을 사용한다. 인라인 코드 내용에는 적용하지 않는다.
- **체크박스 내용은 마크다운을 통과하지 않는다**: `CheckboxBlock` 은 원문을 span 에 그대로 넣으므로
  `InlineMarks` 가 `[텍스트]` 강조와 `[텍스트](URL)` 링크만 되살린다(앵커는 마크다운 경로와 같은
  `ContentLink`). 전체 마크다운을 돌리면 기존 체크박스의 `*`·`#`·`_` 가 갑자기 서식이 되므로 하지 않는다.
  현재 메모의 잠금 미확보 상태에서도 글리프 클릭은 편집 의도로 받아 잠금을 요청한다. `InlineEditor`가
  line id·줄 원문·문서 snapshot을 보관하고 grant 뒤 동일 문서일 때만 한 번 토글/즉시 저장한다.
  원문 변경·메모/버전 전환·다른 편집 의도는 대기를 취소한다. 과거 버전과 공개 렌더는 이 핸들러를 받지 않는다.
- **상자 문자 표**: `lib/boxTable.ts`가 코드펜스 밖의 `┌─┬┐ / │ / └─┴┘` 표를 판별한다.
  `parseContent`와 `buildLineGroups`가 같은 파서를, 메모·과거 버전·게시글이 `BoxTableBlock`을 공유한다.
  정상 테두리 안의 잘린 장식선은 화면에서만 생략하며, 데이터 열 수가 맞지 않거나 닫는 테두리가 없으면
  원문으로 표시한다. 셀은 HTML/Markdown을 실행하지 않는 텍스트이고 긴 표는 자기 영역 안에서 가로 스크롤한다.
  수평 구분선 사이의 물리 데이터 줄들은 기존 표를 포함해 한 논리 행이며 셀 안 줄바꿈으로 표시한다.
  잘린 장식선은 행 경계가 아니고, 빈 물리 줄은 보존한다. 첫 구분선 앞의 행은 헤더이며 구분선 없는 표는 헤더가 없다.
  헤더 없는 표에 새 행을 넣어 구분선이 생기면 같은 원문 규칙에 따라 첫 행이 헤더가 된다(숨은 메타데이터 없음).
  셀 클릭은 같은 lease 경로를 거쳐 셀 내부 textarea만 열고 원문/‘표로 보기’로 전환하지 않는다.
  Enter는 셀 줄바꿈, Tab/Shift+Tab은 기존 셀 이동, Escape는 입력을 버리지 않고 편집 종료다. IME는 조합 완료 뒤 반영한다.
  첫/마지막 행의 열 경계, 첫/마지막 열의 행 경계에 hover/focus/touch로 +를 제공한다. 헤더 위 행 추가는 제공하지 않는다.
  원문·물리 line ID·UTF-16/escape 위치를 함께 보존하며 변경은 부모 문서 Undo/기기 초안/수동 저장 경로만 사용한다.
  셀의 세로선만 `\│`로 escape한다. 일반 역슬래시/기존 `\s` 등은 새 escape로 재해석하지 않는다.
  셀 가장자리의 공백은 기존처럼 표 정렬용 padding이다. 입력 버퍼는 끝 공백을 유지해 문장 중 띄어쓰기를 정상 작성할 수 있다.
  숨은 Unicode 메타데이터는 쓰지 않는다. 구조 추가는 표 span만 정규화하고 주변 문서는 byte-identical하게 유지한다.
  읽기/포커스/동일값 편집은 원문을 바꾸지 않으며 과거 버전/게시글/viewer에는 편집 컨트롤이 없다.
- **라인 상태**: `rendered` → (더블클릭) → `editing` → (완결 패턴 + 2초 무변경 + 조합 중 아님) →
  `focused-rendered` → (Backspace 1회는 삭제 없이 소스 복귀 / 문자 입력·조합 시작도 소스 복귀).
  blur·Escape·다른 라인 활성화는 즉시 `rendered`. `--` 나 `-- ` 같은 미완결 패턴은 절대 자동 렌더되지 않는다.
- **타이머 2종**: `renderSettleTimer`(2초, 자동 렌더)와 `MemoSection` 의 6초 락 해제 타이머는 **별개**다.
  6초 타이머는 라인·Monaco·이미지·표 셀/컨트롤 어디에도 편집 포커스가 없을 때만 돈다(`onEditingChange`).
  공통 `[data-editor-activity-surface]` 표식은 Undo 뒤의 타이머와 전역 타이핑 가드를 같은 기준으로 연결한다.
- **포커스 판정(`isTypingContext`)**: 전역 "아무 키나 누르면 편집 시작" 핸들러는 이미 입력 중인 곳에서는
  물러나야 한다. Monaco 는 EditContext API 를 쓰면 포커스 대상이 textarea 도 contenteditable 도 아닌
  `div.native-edit-context` 라, tag/contentEditable 만 보면 **코드편집기 입력을 가로채 마지막 라인
  (닫는 펜스)으로 글자를 보낸다**. `.monaco-editor` 조상 검사를 반드시 유지할 것. 코드편집기 포커스는
  `onFocusChange` 로 `onEditingChange` 에 연결되어 있어 타이핑 중 6초 락 해제도 일어나지 않는다.
- **IME**: `composingRef` 로 조합 중에는 렌더 타이머·라인 전환·분할/병합을 모두 막는다.
  `e.isComposing || e.keyCode === 229` 인 keydown 은 상태 머신 입력이 아니다. 전역 "아무 키나 입력하면
  편집 시작" 핸들러는 `preventDefault` 하지 않고 마지막 라인에 포커스만 옮긴다 (수동 append 금지 — 이중 입력 원인).
- **구조 편집**: Enter 분할 / 라인 시작 Backspace 병합 / 라인 끝 Delete 다음 줄 병합 / ↑·↓ 인접 라인 이동
  (캐럿 열 유지) / 줄 시작 ← 와 줄 끝 → 는 앞뒤 줄로 넘어간다(⌘·Alt 조합은 줄 처음·끝/단어 이동이라 건드리지 않는다). 활성 라인에 개행이 들어오면 `handleLineChange` 가 라인 분할로 흡수한다.
- **코드블록 생성**: 라인이 여는 펜스가 되는 순간 `openCodeBlock` 이 **빈 본문 + 닫는 펜스를 함께 삽입**하고
  펜스 라인을 비활성화한 뒤 포커스를 Monaco 로 넘긴다(`pendingCodeFocusId` → `MonacoCodeEditor autoFocus`).
  이렇게 하지 않으면 방금 친 펜스 라인이 활성 상태로 남아 ``` 가 코드편집기 위에 그대로 보이고
  (펜스는 2초 자동 렌더 대상이 아니라 스스로 접히지 않는다) 닫는 펜스가 없어 뒤따르는 문서가 코드 본문으로 빨려 들어간다.
  타이핑 중 생성이라 마크다운 접미 표기(` ```java `)는 ``` 시점에 이미 블록이 되므로, 언어는 접두 표기(`java``` `)나
  Monaco 헤더 선택기로 지정한다. 여러 줄 붙여넣기는 이 경로를 타지 않아 원문 펜스가 그대로 보존된다.
- **코드펜스**: 펜스 라인만 라인 편집 대상이고 본문은 항상 Monaco 가 소유한다. 자동 렌더 없음.
  방향키 이동은 Monaco 본문 라인을 건너뛴다. 펜스 라인은 **비활성일 때 화면에서 감춰지고**
  (`.editor-line-fence-collapsed`, 높이 0) 방향키로 진입하면 다시 펼쳐져 편집·삭제할 수 있다.
- **코드편집기 높이**: Monaco 는 본문의 실제 `contentHeight` 만큼 상한 없이 늘어난다. 최소 작업 높이만
  유지하고 내부 세로 스크롤을 만들지 않으며, 긴 문서의 세로 스크롤은 메모 영역이 담당한다.
- **펜스 문법과 언어** (`src/lib/codeFence.ts` 가 단일 소스 — `parseContent` 와 인라인 에디터가 공유한다):
  ` ``` `(기본 typescript) · ` ```java `(마크다운 표준, 기존 메모 호환) · `java``` `(언어를 앞에 쓰는 표기).
  세 표기 모두 **줄 전체**가 펜스여야 하며(들여쓰기·뒤따르는 문장 불가 — 설명문으로 쓴 줄을 보호한다),
  앞에 쓰는 표기는 **그 단어가 지원 언어일 때만** 펜스로 본다. 별칭은 canonical Monaco id 로 접힌다
  (`bash`→`shell`, `tsx`/`ts`→`typescript`, `text`→`plaintext` …). Monaco 에 없는 id 를 넘기면 하이라이팅이
  조용히 꺼지므로 언어는 반드시 이 모듈을 거쳐 정규화한다. Monaco 헤더의 언어 선택기는 결과를 여는 펜스
  라인에 되쓴다(`setCodeGroupLanguage` → `formatCodeFence`; 기본 언어면 ` ``` ` 만 남긴다).
- **Undo/redo**: `MemoSection`의 `memoDocumentHistory.ts`가 문서 문자열 이력(최대200, 같은 입력 group만500ms 병합)을
  소유한다. 일반 줄·구조·Raw·Monaco·이미지는 같은 Cmd/Ctrl+Z·Cmd/Ctrl+Shift+Z 경로를 사용하고 native undo를 새 편집으로 기록하지 않는다.
  같은 메모의 줄/모드/포커스 이동·저장 ACK는 이력을 보존한다. 실제 계정/메모·권위 있는 원격 채택 경계는 이력을 초기화한다.
  rendered/lease idle에서의 Undo도 편집 의도를 요청하고 동일 문서/계정/epoch일 때만 재생한다.
- **Raw 모드 (Cmd/Ctrl+E)**: 문서 전체를 하나의 textarea 로 여는 escape hatch. 멀티라인 선택/복사와
  `@메모명` 검색이 필요할 때 쓴다.
- **줄을 넘는 선택은 Raw 모드가 이어받는다**: 라인마다 textarea 가 따로라 DOM 선택이 줄 경계를 넘지 못한다.
  `Cmd/Ctrl+A`(`onSelectAll`), `Shift+방향키`(`onSelectRange`; ←/→ 는 줄 경계에서만), 그리고 렌더 화면에서
  **마우스 드래그**로 만든 선택(→ `selectDomRange`; 더블·트리플 클릭은 `e.detail >= 2` 로
  제외해 줄 편집 진입을 남긴다)은 기본 동작을 막고 Raw 모드로 전환하면서
  선택을 그대로 복원한다 — 전체 선택이거나, 네이티브와 같은 열 유지 규칙으로 계산한 anchor→focus 오프셋이다.
  `selectionDirection` 까지 넘겨야 이어지는 Shift+방향키가 같은 쪽으로 확장된다. 렌더 화면을 DOM 으로
  선택하는 방식은 복사 시 `-- `·펜스·들여쓰기 같은 소스가 사라져 채택하지 않았다.
- **드래그 승격은 `document` 에서 받는다**: `mouseup` 을 서피스 div 에만 걸면 마우스를 스크롤 컨테이너
  **밖**(메모 목록·헤더·푸터)에서 놓았을 때 핸들러가 돌지 않아 "될 때만 되는" 기능이 된다.
  서피스 `mousedown` 이 드래그 시작을 기록(`draggingRef` — 밖에서 시작한 드래그는 승격하지 않는 게이트,
  라인 textarea·Monaco 안에서 시작하면 그쪽 네이티브 선택)하고, document `mouseup` 이 승격한다.
  선택 endpoint 노드가 우리 줄 밖이면(밖에서 놓으면 Chrome 이 남의 DOM 을 가리킨다) **좌표 폴백**을
  쓴다: 놓은 y 로 줄을 찾고 위/아래로 벗어나면 문서 시작/끝, 그 사이면 x 로 그 줄의 시작/끝.
- **선택 때문에 켜진 Raw 모드는 일시적이다**: `rawModeReasonRef` 가 진입 경로를 기억한다.
  `'selection'` 이면 복사·잘라내기(다음 프레임에 전환 — 같은 틱에 언마운트하면 클립보드 쓰기가 취소된다)나
  선택 해제(내비게이션 키·클릭; 타이핑은 제외) 직후 인라인으로 돌아오며, 캐럿은
  `InlineEditor.focusOffset(문서 오프셋)` 으로 원래 자리에 복원한다(코드 본문에 걸리면 직전 편집 가능 줄).
  `'manual'`(Cmd/Ctrl+E)은 사용자가 명시적으로 켠 소스 뷰라 자동으로 닫지 않는다.
- **모드 전환은 스크롤 위치를 이어받는다**: 인라인은 감싼 `div`(`inlineScrollRef`)가, Raw 모드는
  `textarea` 자신이 스크롤한다 — **스크롤러가 서로 다른 요소**라 그냥 전환하면 새 서피스가 맨 위에서 시작해
  화면이 최상단으로 튄다. 두 서피스의 내용 높이가 달라 픽셀값은 못 쓰므로 스크롤 비율(0~1)을 넘기고
  (`scrollFractionOf`/`applyScrollFraction`), 승격 시에는 그 뒤에 `ensureOffsetVisible` 로 선택 지점이
  화면 밖이면 최소한만 보정한다. 복귀 시에는 비율을 먼저 적용해야 `focusOffset` 의 scroll-into-view 가
  덜 움직인다.
- **불변 계약**: 저장은 Ctrl/⌘+S 만 (자동 저장 없음), 체크박스 토글만 즉시 서버 반영, Socket.IO 단일 작성자 락,
  `PUT /api/memos/{id}` 계약 — 전부 그대로다. 에디터는 API/소켓을 바꾸지 않는다.
- **동기화 문제 표시와 해소**: `GET /api/sync/issues` 의 미해결 `conflict`·`duplicate_memo`·
  `duplicate_project` 가 가리키는 메모/프로젝트 제목만 `.sync-issue-dim` 토큰으로 흐리게 표시한다.
  문제 메모를 열면 평소 에디터 대신 현재값과 보존 버전을 줄 단위 LCS diff 로 좌우 표시하고,
  현재 유지·보존 버전 교체·직접 병합 저장 중 하나로 해소한다. 중복 메모/프로젝트는 사용자가
  생존자를 직접 고르며, 패자 내용과 버전이 생존자의 기록으로 들어간다는 점을 화면에 알린다.
  LCS 는 공통 prefix/suffix 를 먼저 제외하고 셀 상한을 넘는 큰 문서는 선형 메모리 fallback 으로
  비교해 큰 메모가 브라우저를 OOM 시키지 않게 한다. 원격에서 한 번만 실행해야 하는 병합은
  status 미확인·요청 실패·브라우저 오프라인·`mergeLocked` 중 하나라도 해당하면 fail-closed 로 잠근다.
  원격 병합 응답의 `pullRequested` 가 참이면 bounded poll 로 winner/loser 반영을 확인한 다음 목록을
  갱신하고, 제한 시간 안에 반영되지 않으면 “동기화 반영 대기”를 명시한다.
- **편집 버퍼와 원격 변경**: `memoContentUpdated` 를 받았을 때 활성 편집 중이거나 저장하지 않은 변경이
  있으면 `setContent` 로 덮지 않는다. 원격 본문을 별도 버퍼에 보존하고
  “원격에서 이 메모가 변경됨 — 비교” 배너를 띄워 좌우 비교 뒤 사용자가 결정하게 한다.
  편집 중이 아니면 기존처럼 원격 본문을 즉시 적용한다.
- **편집 lease UX**: `useMemoSocket` 은 `idle | pending | ready | denied` 상태를 명시적으로 노출한다.
  `idle` 은 잠금이 비어 있고 아직 편집 의도가 없는 정상 읽기 상태라 차단 안내를 띄우지 않는다.
  `ready` 전에 인라인/Raw 편집, ⌘S 저장, 체크박스 즉시 반영을 모두 막고, 실제 `pending`/`denied`일
  때만 한국어 안내와 재시도 버튼을 보여준다. 메모를 읽기 위해 여는 것만으로는 lease 를 요청하지 않고
  첫 편집 의도 뒤 `lockStatus`
  입장 확인을 받은 후 요청한다. canonical `memoLocked` 이벤트를 받으면 기존 토큰과 활성 라인을 즉시
  폐기하며, `ready` 상태의 중복 요청은 pending 으로 되돌리지 않는다. REST 저장은 해당 소켓에서 받은
  `X-Memo-Lease-Token` 을 붙이며 저장 실패를 화면에 표시한다.
  명시적 재시도 버튼은 `retryLock`을 사용한다: stale deny/join/lock 상태를 비우고 연결이 끊겼으면
  connect, 연결 중이면 joinMemo부터 재검증한 뒤 lockMemo를 보낸다. 실제 서버의 읽기/쓰기 권한 검사는
  유지한다. 재연결이 5초 안에 되지 않으면 transport 시도를 중단하고 denied로 돌아온다. 완료된 join의
  중복 lockStatus는 무시하고, 재검증 전 늦은 grant는 보류/반납하여 ready가 자기 락 때문에 denied로
  되돌아가거나 취소된 요청이 살아나지 않도록 한다. 일반 편집 의도는 기존 idempotent requestLock을 쓴다.
- **코드블록 포커스와 lease 수명**: 라인 textarea 활성 상태와 Monaco 포커스는 서로 독립된 source다.
  `InlineEditor`가 둘을 OR로 집계하고 합산 상태가 실제로 바뀔 때만 `MemoSection`에 알린다. line→Monaco
  인계 중 effect 순서가 뒤집혀도 같은 task의 false는 유예해 Monaco focus가 이를 취소하며, read-only 전환과
  unmount는 source를 명시적으로 reset한다. Monaco listener는 최신 callback ref를 사용하고 dispose한다.
- **기기 초안과 서버 저장 coordinator**: 일반 입력은 서버 자동 저장하지 않고 350ms debounce로 IndexedDB에만
  보존한다. namespace는 origin+userId+memoId+document-memory pageId이며 auth/lease token은 절대 저장하지 않는다.
  `sessionStorage` id는 duplicate/window.open에서 복제되므로 key에 쓰지 않는다. 탭 숨김·pagehide 때도
  best-effort 즉시 flush하지만 브라우저가 unload 작업 완료를 보장하지 않으므로 주 보호선은 350ms debounce와
  수동 저장 직전 await flush다. ⌘/Ctrl+S와 체크박스 즉시 저장은 같은 coordinator를
  지나며, lease 부재/만료는 재획득 후 재시도하고 네트워크/503은 capped exponential backoff+jitter로 재시도한다.
  401/403/404는 자동 중단한다. 저장은 optional `baseRevision` CAS를 사용하고 `memo_content_conflict`면 자동 PUT을
  멈춘 뒤 기존 `MemoResolutionPanel`에서 기기 초안과 현재 서버 내용을 비교한다. 저장 성공 시에도 요청 이후
  새 입력의 `localRevision`이 더 크면 최신 draft를 삭제하지 않는다. 재진입 시 같은-base 초안은 복구/폐기를
  명시적으로 묻고, 다른-base 초안은 곧바로 비교 화면을 연다. 다른 탭/page의 draft record는 삭제하지 않고,
  명시적 폐기·원격 적용·저장 완료는 실제 선택 source와 lineage 각각의 localRevision watermark로 기록한다.
  같거나 오래된 source revision은 이후 server revision이 바뀌어도 다시 묻지 않고 실제 신규 localRevision만 후보로 보여준다.
  source row가 잠시 없어도 watermark를 보존하고 IDB put도 retirement와 같은 transaction에서 검사한다.
  원격 채택은 메모별 in-flight 저장 완료를 기다린 뒤 fresh GET/CAS를 검증하고 이전 retry·attachment-save·GET 세대를 무효화한다.
  정리 대상 key/source는 await 전에 고정해 A→B 전환이 B 초안이나 소켓 broadcast에 영향을 주지 않게 한다. clean socket 갱신도 `getMemo`로
  본문+revision을 함께 확인하고 이전 GET은 AbortController+request sequence로 취소한 뒤 같은 editor epoch가
  계속 clean일 때만 채택한다. 외부 draft를 현재 page key로 복사할 때 원 source lineage를 own record metadata에
  같이 저장해 메모 이동·reload 뒤의 저장/폐기도 원 source tombstone을 정확히 가리킨다. 이 보호는 4개
  TODO_MODE 모두에서 동작한다.
- **헤더 동기화 상태**: 프로젝트 헤더의 작은 표시는 `enabled=false`를 `로컬 전용`, online client만
  `동기화됨`, server를 `수신 대기`로 구분한다. client 상세에는 실제 `peerUrl`, 마지막 성공 시각,
  대기 변경 수와 미해결 문제 수를 보여준다. 저장·게시 액션은 헤더에 fixed로 겹치지 않고 편집 패널의
  normal-flow 툴바에 둔다. 항목별 해소 동작은 상태 팝오버가 아니라 위의 제목 클릭 경로가 담당한다.
  `/api/sync/issues` 는 관리자 전용이므로 비관리자는 합계만 보고 상세 확인·해소에 관리자 권한이
  필요하다는 안내를 받는다.
- **프로젝트 최신 메모 검색**: 프로젝트 제목 행의 command bar는 현재 프로젝트의 저장된 최신 메모만
  `/api/projects/{projectId}/memos/search`로 조회한다. 220ms debounce와 AbortController/request sequence로
  프로젝트 전환·역순 응답을 차단한다. 한글 조합 중에도 현재 입력값으로 220ms debounce 검색하고,
  IME 상태와 keyCode 229는 Enter·방향키의 결과 선택만 막는다(조합 완료까지 검색을 미루지 않는다). 서버가 내려준
  `titleSegments`·`snippetSegments`를 text/`mark`로만 렌더하며 HTML을 주입하지 않는다. 결과는 관련도 순을
  그대로 유지하고 Arrow/Enter/Escape를 지원한다. Cmd/Ctrl+Shift+P는 검색창으로, Cmd/Ctrl+Shift+O는
  관리자 멤버 관리로 이동한다. 모바일에서 결과 선택은 기존 목록→detail 전환을 그대로 사용한다.
  모바일(768px 이하)은 검색창을 항상 표시하고 입력 가능하게 유지한다. 데스크톱은 기본 숨김이며
  단축키로 표시한다. 값이나 포커스가 있으면 유지하고, 빈 값으로 포커스가
  빠진 뒤 1초가 지나면 숨긴다(재포커스로 취소). 표시/숨김은 180ms opacity/이동 전환이며 숨김 시작부터
  inert/aria-hidden, 완료 뒤 hidden을 적용한다. reduced-motion이면 전환과 추가 대기 없이 숨긴다.
  데스크톱 제목 행은 본문의 Tasks/편집기 grid track을 subgrid로 공유한다. 검색창은 편집기 본문 inset
  10px에 정렬하고 최대 700px에서 우측 액션을 제외한 공간으로 축소된다. Tasks 폭은 편집기 최소 240px을
  남기도록 제한하고, 좁은 편집기 헤더(380px 이하)는 검색/액션을 두 줄로 배치한다. 모바일은 별도
  2열 헤더와 viewport 기준 dropdown을 유지하며 fixed 기준이 바뀌지 않게 opacity만 전환한다.
- **화면공유 액션 위치**: `#screen-share-buttons` portal은 Tasks 행 우측 액션 그룹에서 멤버 관리
  버튼 왼쪽에 위치한다. 기존 screenShare/memberInvite feature flag와 공유 동작은 유지한다.
- **모달·정렬 기본값**: 공통 Modal은 z-index 1300으로 모바일 메뉴(1001)와 전체화면 편집기(1200)보다
  위에 표시된다. 메모는 생성일 최신순(desc)이 기본이며, 날짜 기준을 바꾸면 최신순, 이름은 오름차순으로
  시작한다. 같은 기준 재클릭은 기존처럼 방향을 토글한다.
- **TODO 컨트롤 테마**: `.todo-workspace` 범위에서 버튼 radius 4px를 통일하고 주요 액션은
  `.todo-action-button`의 높이 34px·검정/흰색 스타일을 공유한다. secondary는 흰 바탕/중립 테두리,
  멤버 아이콘은 currentColor SVG다. 색상은 상태 표시에만 빨강/초록/파랑을 쓰고 검색 강조도 흑백으로
  렌더한다. 어두운 모바일 툴바의 primary에는 중립 테두리를 주며, 공유 상태로 Tasks 액션이 줄바꿈돼도
  첫 grid row가 실제 높이를 수용한다. Monaco 내부 UI와 다른 페이지의 공통 Button 외관은 바꾸지 않는다.
- **로컬 버전 기록**: `/api/session/me.features.memoVersionHistory`가 참인 `dev-local`·`prod-local`에서만
  메모 본문 상단에 버전 선택 바를 둔다. 과거 버전은 현재 편집 버퍼와 분리해 `InlineEditor`의 읽기 전용
  모드로 렌더하고, 락 요청·저장·Raw 전환·체크박스 변경을 모두 막는다. 기존 헤더에는 저장·동기화 상태가
  밀집돼 있으므로 버전 UI를 올리지 않고 `.memo-editor-shell` 앞의 normal-flow 행을 사용한다. 목록은
  `?includeContent=false`로 metadata만 받고 선택한 본문만 상세 API로 지연 조회하며, 메모 전환 시 요청을 취소한다.
- **`parseContent` 와의 관계**: `lib/utils.ts` 의 `parseContent` 는 `ArticleDetail` 이 계속 사용한다.
  신규 `classifyLine`/`buildLineGroups` 가 같은 판정을 유지하는지 개발 모드에서
  `assertClassifierMatchesParseContent` 가 감시한다(블록 종류·내용·checked·indent 를 대조).
  문법을 바꾸면 **두 경로를 함께** 고쳐야 한다 — 판정 자체를 `lib/codeFence.ts`·`lib/lineMarks.ts`·
  `lib/bracketBold.ts` 에 두고 양쪽이 import 하는 이유다. 문법 변경 후에는 실제 메모 코퍼스로
  회귀를 확인한다(임시 하네스 페이지에서 전 메모를 두 경로에 통과시켜 경고 0 · 문자 손실 0 을 본다).
- **블록 스타일**: 렌더된 체크박스/코드/마크다운 블록은 `packages/todo-memo-editor/src/editor/blocks/ContentBlocks.tsx`
  하나에서 나온다. 에디터와 `ArticleDetail` 이 같은 컴포넌트를 쓰므로 한쪽만 손대 시각이 갈라지지 않게 한다.
- **시각 토큰**: `packages/todo-memo-editor/src/editor/inline/editor-tokens.css` 의 `.editor-line*` 4종만 쓴다
  (전환 100ms / editing 배경 / focused 1px 액센트 링 / 자동 렌더 200ms 플래시). 일회성 클래스를 흩뿌리지 말 것.

## Expected Stack

- Next.js 16
- React 19
- Tailwind CSS v4
- TypeScript
- `socket.io-client`
- `livekit-client`

## Ports

- 컨테이너 내부 포트는 어느 모드에서나 `3034` 고정 (`npm run dev`/`npm run start` 도 동일).
- host 노출: **dev-local** `127.0.0.1:30333` · **dev-prod** `127.0.0.1:30334` · **prod-local** `127.0.0.1:3030` · **prod-prod** `127.0.0.1:3034` (NAS, 리버스 프록시 뒤).
- API target: dev-local `http://localhost:20023/api` · dev-prod `http://localhost:20024/api` · prod-local `http://localhost:20022/api` · prod-prod `https://todo.lafamila.xyz/api`.

## 반응형 (데스크톱 ↔ 모바일)

경계는 **768px 하나**다. 값이 두 곳에 있으므로 바꿀 때 **함께** 고친다 —
`src/app/todo/global.css` 의 `@media (max-width: 768px)` 와 `src/hooks/useIsMobile.ts` 의
`MOBILE_BREAKPOINT_PX`. 레이아웃(CSS)과 동작(JS: 뷰 전환·상태바 위치)이 어긋나면
"목록은 숨었는데 메모도 안 보이는" 상태가 난다.

- **viewport 메타는 필수다** — `src/app/layout.tsx` 의 `export const viewport`. 이게 없으면
  모바일 브라우저가 980px 가상 폭으로 렌더한 뒤 축소해서 보여준다(2026-07-31 이전 상태).
  확대는 막지 않는다(접근성). `interactiveWidget: 'resizes-content'` 로 키보드가 올라올 때
  `dvh` 가 줄어 에디터가 가려지지 않는다.
- **메모 상태·액션의 자리는 폭에 따라 다르다** (`MemoSection`):
  - 데스크톱 → 헤더(동기화 표시 라인)의 `#memo-status-slot` 으로 **포털**한다. 그래서 메모 패널에
    툴바 행이 없고 에디터가 패널 높이를 전부 쓴다 (2026-07-31 사용자 요청 — "메모 영역 침범 금지").
    헤더는 흰 배경이라 다크 패널용 색을 쓸 수 없어 `.memo-status-bar` 안에서 다시 칠한다.
  - 모바일 → 패널 상단 앱바(`.memo-mobile-bar`): `← 목록`, 상태, `게시`, **`저장`**.
    모바일에는 ⌘S 가 없으므로 **저장 버튼이 유일한 저장 경로**다 — 지우지 말 것.
  - 빈 슬롯은 `:empty` 로 감춘다(헤더 `gap` 이 빈 칸을 만들지 않게). 모바일에서는 슬롯 자체를
    `display: none` 으로 못박아 회전 등으로 JS 판정이 늦어도 헤더가 붐비지 않게 한다.
- **모바일 내비게이션**: 프로젝트는 슬라이드 드로어(`.left-sidebar.drawer-open` + 백드롭,
  토글은 `ProjectSection` 소유). 목록↔메모는 `mobile-view-list`/`mobile-view-detail` 클래스로
  전환하며 **선택 상태는 유지**한다. 앱바의 `← 목록` 은 콜백 prop 대신
  `SHOW_MEMO_LIST_EVENT` 커스텀 이벤트로 알린다(이 파일이 `'use client'` 엔트리라 함수 prop 은
  직렬화 경고를 낸다 — `insertMemoLink` 와 같은 이유).
- **인라인 스타일 주의**: 데스크톱은 tasks 폭을 인라인(`style={{gridTemplateColumns}}`)으로 준다.
  인라인은 미디어 쿼리를 이기므로 모바일에서는 JS 가 그 스타일을 빼고, CSS 도
  `grid-template-columns: minmax(0,1fr) !important` 로 못박는다(최초 렌더 한 프레임 보호).
  같은 이유로 "Tasks" 행의 여백은 인라인이 아니라 `.tasks-heading` 클래스다.
- **터치 규칙**: 입력 글자는 16px 이상(그 미만이면 iOS 가 포커스 때 화면을 확대한다),
  프로젝트/메모 행은 52~64px, 사이드바 hover 확장은 `@media (hover: none)` 에서 무효화한다
  (터치에는 hover 가 없어 폭이 늘어날 방법이 없다). 라인 편집은 이미 단일 클릭으로
  진입하므로(`LineView`) 탭으로 편집된다.
- **검증 방법**: 인증 화면은 로컬 세션이 loopback 전용이라 헤드리스 브라우저로 열 수 없다.
  대신 `global.css` 를 그대로 로드하는 정적 하니스로 375·390·768·769·1440px 을 실측했다
  (가로 오버플로 0, 뷰 전환·드로어·슬롯 표시 상태). Tailwind preflight 가 없는 하니스에서는
  `box-sizing: border-box` 를 직접 넣어야 실제와 같아진다.

## 4-Mode 운영 (2×2: 신선도 × 위치)

todo 는 한 레포로 **2×2 = 4모드**를 돌린다. 축은 직교한다 —
**코드 신선도**(dev = 작업 중 신버전·핫리로드 / prod = 검증된 고정 이미지) **× 위치**(local = 클라이언트 / prod = 서버).
**web 의 모드 차이는 오직 "어떤 API 주소를 바라보는가"** 뿐이고, 런타임에 읽는 `NEXT_PUBLIC_*` 은 없다
(`src/lib/constants.ts` 가 빌드/컴파일 시점에 전부 인라인한다).

| `TODO_MODE` | web 주소 | web 구동 방식 | 역할 |
|---|---|---|---|
| **dev-local** | `:30333` | `Dockerfile.dev` + 소스 mount + `next dev` | 개발 중 코드의 **클라이언트** 측 |
| **dev-prod** | `:30334` | `Dockerfile.dev` + 소스 mount + `next dev` | 개발 중 코드의 **서버** 측 — 동기화 결과를 눈으로 확인 |
| **prod-local** | `:3030` | **프로덕션 빌드 이미지** (`Dockerfile`) | 노트북 실사용 — 원격 동기화 클라이언트 |
| **prod-prod** | `todo.lafamila.xyz` | 프로덕션 빌드 이미지 (`Dockerfile`) | 운영 (NAS) — 진실의 원천 |

- **dev 는 항상 페어다.** sync 가 1급 기능이라 개발 환경 자체가 클라↔서버 실토폴로지의 축소판이며,
  dev-local ↔ dev-prod 가 상시 동기화된다. **web 이 양쪽 모두에 있는 이유**가 여기 있다 —
  dev-local 에서 만든 메모가 **dev-prod web(`:30334`)** 에 뜨는지 눈으로 확인하는 것이 dev-prod web 의 존재 이유다.
  양쪽 다 핫리로드이므로 client 역할 기능(sync·오프라인 세션)도 dev 페어에서 개발한다.
- **prod-local 은 dev 서버가 아니다.** 소스 마운트·`WATCHPACK_POLLING`·핫리로드가 없으므로
  로컬에서 파일을 고쳐도 prod-local 화면은 바뀌지 않는다. 반영 경로는 하나다:
  **dev 페어(`:30333`/`:30334`)에서 확인 → `git push` → (NAS) prod-prod 배포 → 노트북에서 `todoctl local update`**
  (fetch → 이미지 빌드 → 재생성). 세션 DB 영속화 덕에 갱신해도 로그인은 유지된다.
- build-arg 를 주입하는 주체는 이 레포가 아니라 **워크스페이스 루트의 `todoctl`**(prod-local)과
  `../.scripts/deploy-todo-prod.sh`(prod-prod)다. prod-local 값은 전부 평문 http 다:
  `NEXT_PUBLIC_API_URL=http://localhost:20022/api`, `NEXT_PUBLIC_SOCKET_URL=http://localhost:20022`,
  `NEXT_PUBLIC_SOCKET_PATH=/api/socket.io/`, `NEXT_PUBLIC_LIVEKIT_URL=ws://localhost:7880`.
  dev 페어는 `next dev` 라 compose `environment` 로 넘겨도 인라인된다 (dev-local `:20023`, dev-prod `:20024`).
- **prod 전용 표면(화면공유·게시·멤버초대)의 숨김 판정은 위치 축을 따른다** — `*-local`
  (dev-local·prod-local)은 숨기고 `*-prod`(dev-prod·prod-prod)는 표시한다 (2026-07-31 사용자 확정).
  dev-local 은 prod-local 의 거울이라 숨김 UX 까지 동일하며, 숨겨진 기능의 테스트는 dev-prod web(:30334)에서 한다.
  판정 자체는 API 가 내려주는 `features` 플래그(`src/lib/types.ts`)이며 web 은 그대로 따른다.
- **메모 버전 막대 기본 표시는 local 쪽이다.** `memoVersionHistory`가 참인 `dev-local`·`prod-local`의 기본 표시는 유지한다.
  모든 모드에서 Mac Cmd+Option+Z / Windows Ctrl+Alt+Z로 활성 메모·백로그의 막대를 명시적으로 열 수 있다.
  IME/외부 입력/다른 pane은 무시하고 Alt 조합은 Undo/Redo와 분리한다. 버전 선택 자체는 읽기 전용이다.
  '이 버전으로 복원'은 기존 권한/lease/CAS 저장과 이전 서버 본문 버전 보존을 사용한다. 현재 미저장·복구 후보·업로드·저장·병합 대기는
  먼저 정리하도록 fail-closed 안내하며, 단축키나 preview만으로 서버 본문을 덮어쓰지 않는다.
- **HTTPS/WSS 강제는 `deploy-todo-prod.sh` 의 검증이지 이 레포의 제약이 아니다.** 코드에도 Dockerfile 에도
  scheme 판정이 없다(빌드 인자는 "비어 있지 않을 것"만 검사). prod-local 빌드는 그 스크립트를 거치지 않으므로
  http/ws 값으로 정상 빌드·동작한다 (2026-07-30 실측 검증).

## Local / Deploy Env

- 순수 로컬 개발 서버는 `npm run dev` 로 `3034` 포트에서 실행한다 (컨테이너 없이 쓸 때).
- Docker 스택은 workspace root `../.scripts/todo/compose.yml` 이 API 와 함께 정의한다.
- **dev 컨테이너의 잘린 읽기 증상**: bind mount + 폴링 감시라 저장 중인 파일을 읽어 컴파일하는 일이 있다.
  `Unterminated JSX contents`, `Expected '</', got '<eof>'`, `'const' declarations must be initialized`
  처럼 **파일이 갑자기 끝난 것처럼 보이는** 에러이고, 지목된 줄은 멀쩡하다. 코드 문제가 아니므로
  `npx tsc --noEmit` 으로 파일이 유효한지 먼저 확인하고, 해당 파일을 `touch` 해 재컴파일을 유도한다
  (에러가 캐시돼 새로고침만으로는 안 풀린다). **dev 페어(`:30333`/`:30334`)에만 해당한다** — prod-local/prod-prod 는 빌드 이미지라 무관하다.
- production 검증 기준은 `npm run build` 이다.
- Docker build 는 `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `NEXT_PUBLIC_SOCKET_PATH`, `NEXT_PUBLIC_LIVEKIT_URL` 을 build arg 로 주입해 생성한다. 네 값 중 하나라도 비면 builder 가 실패한다.
- production app compose는 두지 않는다. workspace root
  `../.scripts/deploy-todo-prod.sh` 가 `.env.build`를 읽어 pull/build/rm/run하고,
  `teddy-infra`와 `restart: unless-stopped`를 적용한다.
- `NEXT_PUBLIC_*` 값은 browser bundle에 공개된다. **운영(prod-prod)** 값은 browser-reachable
  HTTPS/WSS URL 또는 same-origin 경로여야 하며 Docker service/container hostname을
  사용하지 않는다. 비밀 값은 넣지 않는다. 나머지 세 모드는 브라우저가 같은 노트북에 있으므로
  `http://localhost:*` 를 그대로 쓴다 (localhost 는 브라우저에서 secure context 로 취급된다).
- infra 의 실제 호스트는 root infra compose 또는 운영 환경이 제공한다. 이 frontend repo 는 host 값을 직접 고정하지 않는다.

## Security

- Do not store auth-api access tokens or refresh tokens in localStorage/sessionStorage.
- Use `credentials: "include"` for session-backed API calls.
- Any public read behavior must be explicitly designed in a separate plan; do not expose non-Teddy-authored data through beer-house compatibility work.

## Build Artifact Retention

워크스페이스 루트 [CLAUDE.md 원칙 25](../CLAUDE.md)와 로컬 [.build-artifacts.json](./.build-artifacts.json)을 빌드 산출물 목록의 canonical 기준으로 삼는다. 공용 `$build-artifacts list|build|clean`을 사용하며 기본 동작은 `list`이고, 파일 수정 시각만으로 빌드 성공을 추정하지 않는다.

직전 성공 빌드는 다음 빌드와 산출물 검증이 모두 성공할 때까지 보존하고, 성공 후 같은 그룹에서 대체된 직전 산출물만 삭제한다. 실패하면 직전 성공본을 복구하며 플랫폼·아키텍처·dev/prod·flavor·배포 형식은 서로 보존한다. 소스·assets·DB·사용자 데이터·비밀·dependencies·cache와 실행 중인 runtime 또는 설치된 앱 복사본은 정리 대상이 아니다.
