# 08. Adapter — Firebase 오류·문서 형식을 화면 형식으로 변환

| 항목 | 내용 |
|---|---|
| 적용 기능 | 로그인·회원가입 오류, 목록 조회·즐겨찾기·메모·프로필 저장 오류, 서버 API 오류 표시 / 신청·장비·즐겨찾기 목록 읽기 |
| 위치 | `client/src/adapters/firebase.js` — `toUserMessage()`, `fromSnapshot()`, `newestFirst` |
| 사용처 | 화면 5개 (로그인·장비 목록·내 신청·내 정보·관리자) |
| Issue | #26 |

## 1. 문제
```js
// 적용 전 — 화면마다 오류 처리 방식이 달랐음
setError(messages[err.code] || ...)                                 // 로그인: 한국어 변환표 (이 화면에만 있음)
setError(`목록을 불러오지 못했습니다. (${err.code || err.message})`) // 나머지 9곳: 'permission-denied' 같은 영문 코드 그대로 노출
setError(err.message)                                              // 서버 API 오류

// Firestore 형식이 화면 코드에 그대로 노출
snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis())
```
- 오류가 세 가지 다른 모양(Firebase Auth `auth/...`, Firestore `permission-denied`, 서버 `{error:{code,message}}`)으로 오는데, 화면이 각자 해석했다. 그래서 같은 Rules 거절도 화면에 따라 영문 코드로 보이거나 한국어로 보였다.
- 화면이 Firestore `Timestamp`의 `toMillis()`를 직접 불렀다. 저장 직후처럼 시각이 아직 없는(`null`) 문서가 섞이면 정렬 중에 오류가 날 수 있는 구조였다.

## 2. 선택 이유와 다른 방법과의 차이
- Adapter는 **이미 정해진 외부 인터페이스(Firebase SDK의 오류·문서 형식)를 내가 원하는 인터페이스로 바꿔 끼우는** 패턴이다. Firebase는 바꿀 수 없으므로, 화면 쪽에 맞춘 변환층을 둔다.
- Facade(패턴 7)는 서버 API 호출 **절차를 단순화**한 것이고, Adapter는 서로 다른 **형식을 맞추는** 것이다. 오류 Adapter는 Facade가 만든 `ApiError`도 같은 방식으로 받는다.
- **각 화면에 변환표를 복사하는 방법**: 지금의 문제 그 자체다.
- **Firestore `withConverter()`**: 문서 변환에는 쓸 수 있지만 쿼리마다 붙여야 하고 오류 변환은 다루지 못한다. Firebase SDK 없이 테스트하기도 어렵다.

## 3. 구조
```mermaid
classDiagram
  class Screen["화면 컴포넌트"] {
    setError(문자열)
    목록 id, createdAt Date
  }
  class FirebaseAdapter {
    <<Adapter>>
    +toUserMessage(err, fallback, overrides) string
    +fromSnapshot(snap) object
    +newestFirst(a, b)
  }
  class FirebaseAuthError {
    code auth/...
  }
  class FirestoreError {
    code permission-denied
  }
  class ApiError {
    name ApiError
    message
  }
  class DocumentSnapshot {
    id
    data() Timestamp 포함
  }
  Screen --> FirebaseAdapter : 원하는 형식(Target)
  FirebaseAdapter ..> FirebaseAuthError : 변환(Adaptee)
  FirebaseAdapter ..> FirestoreError
  FirebaseAdapter ..> ApiError
  FirebaseAdapter ..> DocumentSnapshot
```

| 참여 요소 | 역할 |
|---|---|
| Target (화면이 원하는 형식) | 오류 = 한국어 문장 하나, 문서 = `{ id, ...필드 }` + `Date` |
| Adaptee | Firebase Auth 오류, Firestore 오류, 서버 `ApiError`, `DocumentSnapshot`/`Timestamp` |
| Adapter (`firebase.js`) | 코드별 한국어 변환표 + 화면별 예외 문구(overrides), Timestamp → Date 재귀 변환 |

## 4. 핵심 코드
```js
// 적용 후 — 화면
setError(toUserMessage(err, '메모를 저장하지 못했습니다.', {
  'permission-denied': '메모는 신청 상태에서만 수정할 수 있습니다.',   // 이 화면에서만 더 구체적으로
}))
setRentals(snap.docs.map(fromSnapshot).sort(newestFirst))
```
Firebase SDK를 import하지 않고 **모양**(`code`, `toDate()`)만 보고 변환하므로 브라우저·Firebase 없이 테스트할 수 있다. `ApiError`는 빌드 시 클래스 이름이 줄어들어도 구분되도록 `name = 'ApiError'`를 명시했다.

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| 화면의 `err.code` 직접 사용 (grep) | 10곳 | **0곳** |
| 한국어 변환표 | 로그인 화면에만 | 모든 화면 공통 |
| Rules 거절(`permission-denied`) 표시 | 대부분 영문 코드 노출 | 한국어 안내 |
| 화면의 `toMillis()`·`d.data()` 직접 사용 | 4곳 | 1곳 (즐겨찾기 맵, 시각 사용 안 함) |
| 시각 없는 문서 정렬 | 오류 가능 | 맨 앞에 표시 |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| Firebase 오류 흉내 4종 | `toUserMessage` | 정해진 한국어 문장 | 통과 |
| 서버 `ApiError`(409) | 변환 | 서버의 한국어 메시지 그대로 | 통과 |
| 화면별 문구 지정 | 변환 | 화면 문구 우선 | 통과 |
| 모르는 코드·일반 Error·undefined | 변환 | 기본 문구 + 코드 | 통과 |
| Timestamp 흉내가 든 문서(history 배열 포함) | `fromSnapshot` | id 포함, 모든 시각이 Date | 통과 |
| 시각이 null인 문서 섞인 목록 | `newestFirst` 정렬 | 시각 없는 문서 맨 앞, 나머지 최신순 | 통과 |
| 빌드·lint | `npm run build`, `oxlint` | 성공, 경고 수 변화 없음(6개) | 통과 |
| **합계** | client `npm test` | | **21개 통과** (이전 12 + 신규 9) |

## 7. 장점과 한계
- **장점**: 사용자에게 보이는 오류 문구가 모든 화면에서 같은 규칙을 따르게 되었고, Firestore 형식이 화면 코드에서 빠졌다.
- **복잡해진 부분**: 오류 문구를 고치려면 화면이 아니라 Adapter 파일을 봐야 한다 (화면별 예외는 overrides로 화면에 남김).
- **한계**: 변환표에 없는 Firebase 오류는 여전히 코드가 함께 표시된다. 실시간 구독(`onSnapshot`)으로 읽는 프로필 문서(App.jsx)는 Timestamp 필드를 쓰지 않아 이번 변환 대상에서 뺐다.
