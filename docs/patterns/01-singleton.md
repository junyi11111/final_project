# 01. Singleton — Firebase Admin 연결을 하나로

| 항목 | 내용 |
|---|---|
| 적용 기능 | 서버 API·운영 스크립트·테스트의 Firebase Admin SDK 연결 |
| 위치 | `server/src/infra/FirebaseAdmin.js` — `FirebaseAdmin.getInstance()`, getter `db`·`auth`·`securityRules` |
| 사용처 | `server/src/app.js`, `server/scripts/seed.js`·`set-role.js`·`deploy-rules.js`, `server/test/helpers.js` |
| Issue / PR | #12 / 이 문서가 포함된 PR |

## 1. 문제
적용 전(`baseline-mvp`)에는 `initializeApp(...)`이 **4개 파일에 복사**되어 있었다.

```js
// app.js, seed.js, set-role.js, deploy-rules.js 각각에 존재
initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
const db = getFirestore();
```

- 에뮬레이터용 분기(서비스 계정 생략)는 `app.js`에만 추가되어 **스크립트는 에뮬레이터에서 실패**했다. 설정을 바꾸려면 4곳을 모두 고쳐야 한다.
- 같은 프로세스에서 `initializeApp`이 두 번 호출되면 `The default Firebase app already exists` 오류가 난다.
- 테스트 도우미(`helpers.js`)는 `getAuth()`를 바로 호출했는데, 이는 **`app.js`가 먼저 import되어 초기화했다는 숨은 순서**에 의존한 코드였다.

## 2. 선택 이유와 다른 방법과의 차이
- Firebase 연결은 비용이 큰 공유 자원이고, **프로세스에 하나만 있어야 하며**(두 번 초기화하면 오류), 여러 모듈이 같은 연결을 써야 한다. 이는 Singleton이 해결하는 상황과 정확히 같다.
- **모듈 전역 변수(`export const db = getFirestore()`)**: 이 방식도 한 번만 실행되지만, import 순서에 따라 초기화 시점이 숨겨진다. 또 실수로 다른 곳에서 `initializeApp`을 다시 호출하는 것을 막지 못한다. Singleton은 생성자를 막고(`new` 금지) `getInstance()`라는 **하나의 진입점**을 강제한다. 초기화도 처음 필요할 때 일어난다(지연 초기화).
- **의존성 주입만 사용**: 생성 위치를 한곳으로 모으려면 결국 "하나만 만드는 곳"이 필요하다. 이후 Repository/Factory 단계에서는 이 인스턴스를 주입해서 쓴다.

## 3. 구조

```mermaid
classDiagram
  class FirebaseAdmin {
    -static instance: FirebaseAdmin
    -app
    -FirebaseAdmin()
    +static getInstance() FirebaseAdmin
    +db: Firestore
    +auth: Auth
    +securityRules: SecurityRules
  }
  app_js --> FirebaseAdmin : getInstance()
  seed_js --> FirebaseAdmin : getInstance()
  set_role_js --> FirebaseAdmin : getInstance()
  deploy_rules_js --> FirebaseAdmin : getInstance()
  test_helpers --> FirebaseAdmin : getInstance()
```

| 참여 요소 | 역할 |
|---|---|
| `FirebaseAdmin` (Singleton) | 유일한 인스턴스를 private static 필드에 보관하고, 처음 요청될 때 생성 |
| `getInstance()` | 유일한 접근 지점. 생성 중 플래그로만 생성자 호출을 허용 |
| 클라이언트(app.js, 스크립트, 테스트) | 직접 초기화하지 않고 `getInstance().db/auth`만 사용 |

## 4. 핵심 코드
```js
export default class FirebaseAdmin {
  static #instance = null;
  static #creating = false;
  #app;

  constructor() {
    if (!FirebaseAdmin.#creating) throw new Error('... getInstance()로 사용하세요.');
    const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
    this.#app = initializeApp({
      ...(usingEmulator ? {} : { credential: applicationDefault() }),
      projectId: process.env.FIREBASE_PROJECT_ID,
    });
  }

  static getInstance() {
    if (!FirebaseAdmin.#instance) { /* #creating = true → new → false */ }
    return FirebaseAdmin.#instance;
  }
}
```
사용 측 (`app.js`):
```js
const { db, auth } = FirebaseAdmin.getInstance();
```

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| 초기화 코드 위치 | 4곳 | 1곳 (`FirebaseAdmin`) |
| 에뮬레이터 분기 | app.js에만 | 모든 사용처에 자동 적용 |
| 중복 초기화 | 가능(런타임 오류) | 구조적으로 불가 (`new` 금지) |
| 테스트 helpers의 초기화 순서 의존 | 있음 | 없음 |

## 6. 검증
| 준비 | 동작 | 예상 | 실제 |
|---|---|---|---|
| 에뮬레이터 | `npm test` (API 통합 + Rules + 단위) | 기존 53개 + Singleton 2개 통과 | **55개 통과** |
| 단위 테스트 | `getInstance()` 두 번 호출 | 같은 객체 | 통과 (`FirebaseAdmin.test.js`) |
| 단위 테스트 | `new FirebaseAdmin()` | 오류 | 통과 |
| 실제 Firebase | `npm run seed`, `npm run deploy-rules` | 스크립트 정상 동작 | 장비 6개 skipped(이미 존재), ruleset 배포 성공 |

## 7. 장점과 한계
- **장점**: 설정 변경 지점이 하나다. 스크립트도 에뮬레이터에서 동작한다. 초기화 순서 의존이 없어졌다.
- **한계**: 전역 상태라서 테스트에서 다른 설정(예: 다른 projectId)으로 바꿔 끼우기 어렵다. 그래서 다음 단계(Repository·Factory)에서는 **비즈니스 로직이 Singleton을 직접 부르지 않고 주입받도록** 해서 이 단점을 줄인다.
