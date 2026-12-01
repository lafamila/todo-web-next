# `@lafamila/todo-memo-editor`

Todo와 동일한 메모 문법·표·코드·체크박스 편집기를 다른 React/Next 서비스에서 재사용하는 패키지다. 인증, Todo URL, 연결 credential은 포함하지 않는다. 소비 서비스의 BFF가 Todo API를 호출하고 브라우저에는 자기 서비스의 same-origin endpoint만 노출한다.

## 빌드·설치

Todo checkout에서 재현 가능한 tarball을 만든다.

```bash
cd todo-web-next
npm ci
npm pack ./packages/todo-memo-editor --pack-destination /tmp/todo-editor-package
```

소비 레포에서는 생성된 `.tgz`를 vendor 경로에 두고 설치한다. 운영 Docker build context에도 이 파일을 포함해야 한다.

```bash
npm install ./vendor/lafamila-todo-memo-editor-0.1.0.tgz
```

React 19, `react-dom`, `@monaco-editor/react`가 peer dependency다. 앱의 전역 layout에서 CSS를 한 번 import한다.

```ts
import '@lafamila/todo-memo-editor/styles.css';
```

패키지는 컴파일된 ESM JavaScript와 `.d.ts`, CSS를 배포한다. 소비자가 TypeScript source transpilation이나 Todo의 path alias를 설정할 필요가 없다.

## 연결된 메모

```tsx
'use client';

import {
  LinkedMemoConflictError,
  LinkedMemoView,
  type LinkedMemoAdapter,
} from '@lafamila/todo-memo-editor';

const adapter: LinkedMemoAdapter = {
  async load(signal) {
    const response = await fetch('/api/trips/trip-123/linked-memo', { signal });
    if (!response.ok) throw new Error('메모를 불러오지 못했습니다.');
    return response.json(); // { id, title, content, revision }
  },
  async save({ content, baseRevision }, signal) {
    const response = await fetch('/api/trips/trip-123/linked-memo', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content, baseRevision }),
      signal,
    });
    if (response.status === 409) throw new LinkedMemoConflictError();
    if (!response.ok) throw new Error('메모를 저장하지 못했습니다.');
    return response.json();
  },
};

export function TripPlanMemo() {
  return (
    <LinkedMemoView
      targetKey="trip:trip-123"
      adapter={adapter}
      resolveAttachmentImageUrl={(attachmentId) =>
        `/api/trips/trip-123/linked-memo/images/${encodeURIComponent(attachmentId)}`}
      onDirtyChange={(dirty) => setPlanNavigationBlocked(dirty)}
      onTargetChangeBlocked={() => restoreSelectedPlan('trip-123')}
    />
  );
}
```

- `targetKey`가 바뀌면 clean 편집기는 새 대상으로 교체되고 진행 중 요청은 abort된다. dirty이면 `confirmDiscard`(없으면 브라우저 confirm)가 승인하기 전까지 이전 대상·adapter를 유지한다. 거절 시 `onTargetChangeBlocked`로 host URL/selection을 되돌린다. 이전 대상의 늦은 응답은 새 대상을 갱신하지 않는다.
- `onDirtyChange`는 mount 중 dirty 전환을 보고한다. host는 이를 이용해 앱 route 전환을 막거나 자기 durable draft에 보존해야 한다. 패키지도 dirty 상태에서 브라우저 unload 경고를 등록하지만, 앱 내부 navigation은 host가 책임진다.
- 저장은 버튼 또는 Cmd/Ctrl+S의 명시적 동작만 사용한다. 저장 오류·409 충돌 시 로컬 편집 내용은 유지된다.
- 저장 중 추가 입력이 있으면 서버가 확인한 revision만 갱신하고 추가 입력은 dirty 상태로 남는다.
- `새로 고침`은 dirty/saving/loading 중 비활성화된다. 충돌 화면의 서버 재로드는 `confirmDiscard` 승인 후에만 로컬 변경을 버린다.
- `readOnly`는 편집·저장을 차단한다.
- `resolveAttachmentImageUrl`은 선택 사항이다. 연결된 메모에 Todo 첨부 이미지가 있으면 host의 same-origin BFF 이미지 경로를 반환한다. 생략하면 이미지는 오류 자리표시자로 표시되며, 패키지가 Todo 호스트를 추측해 직접 요청하지 않는다.

## Controlled editor

API 연결 없이 편집기만 쓸 때는 `TodoMemoEditor`를 사용한다.

```tsx
<TodoMemoEditor
  value={content}
  onChange={setContent}
  onSave={(current) => save(current)}
  readOnly={false}
/>
```

`value`와 저장 상태는 host가 소유한다. 패키지는 access token·연결 key·localStorage를 보관하지 않는다.
