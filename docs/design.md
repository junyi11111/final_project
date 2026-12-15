# 설계 문서 — 데이터 구조 · 접근 권한 · API · 상태

두 과목 보고서(초급프로젝트 02장, 웹서비스설계 02장)에 공통으로 쓰는 설계 내용입니다.

## 1. 서비스 구성도

```mermaid
flowchart LR
  subgraph Browser[사용자 브라우저 · React]
    UI[화면 컴포넌트]
    FA[rentalApi Facade]
    AD[Firebase Adapter]
  end
  subgraph JCloud[JCloud · Ubuntu]
    NG[Nginx :80<br/>client/dist 제공]
    API[Express API :3000<br/>pm2]
  end
  subgraph Firebase
    AUTH[Authentication]
    FS[(Cloud Firestore<br/>+ Security Rules)]
  end
  UI -- 화면 요청 --> NG
  UI -- 로그인·회원가입 --> AUTH
  UI -- 목록 조회 · 본인 메모/관심 물품/이름 수정 · 가입(프로필+학번) --> FS
  FA -- /api + ID 토큰 --> NG -- 프록시 --> API
  API -- 토큰 검증 --> AUTH
  API -- Admin SDK 트랜잭션 --> FS
```

| 경로 | 무엇을 | 누가 검사 |
|---|---|---|
| 브라우저 → Firestore 직접 | 목록 조회, 가입 시 본인 프로필·학번 점유 문서 생성, 이름 수정, 관심 물품 CRUD, 신청 상태의 본인 메모 수정 | **Security Rules** |
| 브라우저 → `/api` → Express | 신청 생성, 승인·거절·취소·수령·반납, 물품 등록·수정, 사진 업로드, Q&A(질문·수정·답변·삭제) | **서버** (토큰 → 권한 → 상태·조건 → 트랜잭션) |

Admin SDK는 Rules를 거치지 않으므로, 서버만 해야 하는 쓰기(신청 생성·상태 변경·물품 쓰기)는 Rules에서 클라이언트에게 모두 막았습니다.

**예약 현황 API를 따로 둔 이유:** 다른 사람의 신청 문서는 Rules상 읽을 수 없습니다(개인정보). 그래서 신청 달력에 필요한 *예약된 날짜*는 서버가 승인·대여 중인 건에서 날짜만 골라 알려 주고, 신청자·목적은 보내지 않습니다.

## 2. 데이터 구조 (Firestore)

```mermaid
erDiagram
  users ||--o{ favorites : "하위 컬렉션"
  users ||--o{ rentals : "userId"
  users ||--|| studentIds : "studentId"
  users ||--o{ questions : "userId"
  equipment ||--o{ rentals : "equipmentId"
  users {
    string uid PK "문서 id = Auth UID"
    string email
    string displayName "1~30자"
    string studentId "숫자 8~10자리, 중복 불가"
    string role "user | admin"
    string photoURL "업로드한 프로필 사진 주소 (없으면 기본 사진)"
    timestamp createdAt
  }
  studentIds {
    string studentId PK "문서 id = 학번"
    string uid "점유한 사용자"
  }
  questions {
    string id PK
    string userId FK
    string title "1~60자"
    string content "1~1000자"
    bool secret "비밀글"
    string answer "관리자 답변 (없으면 null)"
    string answeredBy
    timestamp answeredAt
    timestamp createdAt
    timestamp updatedAt "질문 수정 시각"
  }
  favorites {
    string equipmentId PK "문서 id = 물품 id"
    string equipmentName
    string note "100자 이하"
    timestamp createdAt
  }
  equipment {
    string id PK
    string name
    string category
    string description
    string imageUrl
    bool active "삭제 대신 비활성화"
    int quantity "총 수량 (1~99)"
    int requestCount
    int reservedCount "승인·대여 중 건수"
    int rentCount "반납 완료 횟수"
    int rentedCount "지금 대여 중(밖에 나간) 개수"
    timestamp createdAt
    timestamp updatedAt
  }
  rentals {
    string id PK "화면이 만든 requestId (중복 방지)"
    string userId FK
    string userName
    string equipmentId FK
    string equipmentName
    string startDate "YYYY-MM-DD"
    string endDate "YYYY-MM-DD"
    string purpose "1~200자"
    string memo "200자 이하"
    string status "REQUESTED…RETURNED"
    string rejectReason
    array history "[{status, by, at}]"
    timestamp createdAt
    timestamp updatedAt
  }
```

| 설계 결정 | 이유 |
|---|---|
| 신청 문서 id = `requestId` | 같은 요청이 두 번 와도 문서가 하나만 생김 (중복 요청 방지) |
| 신청에 `equipmentName`·`userName` 복사 | 목록 화면에서 추가 조회 없이 표시. 물품 이름이 바뀌어도 신청 당시 이름 보존 |
| 물품 `quantity`, `rentedCount`, `reservedCount` | 물품마다 여러 개(1인 1개). 날짜별로 승인·대여 중인 수가 `quantity`에 닿으면 그날은 마감. 수령 시 `rentedCount < quantity`(실물이 남아 있음)를 한 문서로 판단 |
| 상태 `history` 배열 | 누가 언제 어떤 상태로 바꿨는지 기록 |
| 학번 점유 문서 `studentIds/{학번}` | Rules는 "다른 문서에 같은 값이 있는지" 검색할 수 없음. 학번을 문서 id로 쓰면 이미 있을 때 create가 실패해 중복 가입이 막힘. 가입 시 프로필과 한 번에(batch) 써야 Rules가 허용 |
| Q&A 작성자 이름·학번을 저장하지 않음 | 서버가 목록을 줄 때 users에서 읽어 붙임 → 이름을 바꾸면 바로 반영. 관리자 화면의 신청자 이름도 users 실시간 구독으로 표시 |
| Q&A는 서버 API로만 | 비밀글은 문서 단위가 아니라 "보는 사람에 따라 필드를 가려야" 하므로 서버가 가린 결과만 보냄 (Rules로는 필드 일부만 숨길 수 없음) |
| 관심 물품은 `users/{uid}/favorites` 하위 | 본인 데이터 경로가 명확해 Rules가 단순 (`isSelf(uid)`) |
| 물품·신청은 삭제하지 않음 | 신청 이력이 물품을 참조. 물품은 비활성화, 신청은 취소·거절 상태로 보존 |

## 3. 접근 권한 표 (Security Rules + 서버)

| 데이터 | 비로그인 | 본인(일반 사용자) | 다른 사용자 | 관리자 | 근거 |
|---|---|---|---|---|---|
| `users/{uid}` 읽기 | ✗ | ✓ | ✗ | ✓ | Rules |
| `users/{uid}` 읽기(목록) | ✗ | ✗ | ✗ | ✓ (이름·학번 표시) | Rules |
| `users/{uid}` 생성 | ✗ | ✓ (role=`user`, 본인 이메일, 학번 필수 + 같은 batch에서 학번 점유) | ✗ | — | Rules |
| `users/{uid}` 수정 | ✗ | 이름만 (학번·역할 불가) | ✗ | ✗ (역할 변경은 `set-role` 스크립트) | Rules |
| `studentIds/{학번}` | ✗ | 가입 때 본인 것 1회 생성 | ✗ | 읽기만 | Rules |
| `users/{uid}` 삭제 | ✗ | ✗ | ✗ | ✗ | Rules |
| `favorites` 전체 CRUD | ✗ | ✓ | ✗ | ✗ | Rules |
| `equipment` 읽기 | ✗ | ✓ | ✓ | ✓ | Rules |
| `equipment` 쓰기 | ✗ | ✗ | ✗ | 서버 API로만 | Rules + 서버 `requireAdmin` |
| `rentals` 읽기 | ✗ | 본인 건 | ✗ | 전체 | Rules |
| `rentals` 생성 | ✗ | 서버 API로만 | — | — | Rules(클라이언트 생성 ✗) + 서버 |
| `rentals` 메모 수정 | ✗ | 신청 상태 + `memo`만 | ✗ | ✗ | Rules |
| `rentals` 상태 변경 | ✗ | 취소만 (서버) | ✗ | 승인·거절·수령·반납 (서버) | Rules(클라이언트 ✗) + 서버 |
| `questions` (Q&A) | ✗ (401) | 쓰기·본인 글 수정(답변 전)·삭제, 공개글 읽기 | 비밀글은 "비밀글입니다."만 | 전체 읽기·답변·삭제 | 서버 API (Rules는 클라이언트 접근 전부 ✗) |
| 정의되지 않은 경로 | ✗ | ✗ | ✗ | ✗ | Rules catch-all |

핵심 Rules (`firestore.rules`):
```
match /rentals/{id} {
  allow read: if signedIn() && (resource.data.userId == request.auth.uid || isAdmin());
  allow create, delete: if false;                       // 서버 API만
  allow update: if signedIn()
    && resource.data.userId == request.auth.uid
    && resource.data.status == 'REQUESTED'
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['memo'])
    && request.resource.data.memo is string && request.resource.data.memo.size() <= 200;
}
match /users/{uid} {
  allow create: if isSelf(uid) && request.resource.data.role == 'user'            // 스스로 관리자 불가
    && getAfter(/databases/$(database)/documents/studentIds/$(request.resource.data.studentId)).data.uid == uid && ...;
  allow update: if isSelf(uid) && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['displayName']) && ...;
}
// 학번 중복 방지: 문서 id = 학번. 이미 있으면 create 실패. 가입 batch에서 본인 프로필의 학번과 같을 때만
match /studentIds/{sid} {
  allow read: if isAdmin();
  allow create: if signedIn() && validStudentId(sid)
    && request.resource.data.uid == request.auth.uid
    && !exists(/databases/$(database)/documents/users/$(request.auth.uid))
    && getAfter(/databases/$(database)/documents/users/$(request.auth.uid)).data.studentId == sid;
  allow update, delete: if false;
}
```
검증: `server/test/rules.test.js` (에뮬레이터, 비로그인·본인·다른 사용자·관리자 각각 허용/거절).

## 4. 상태 전이

```mermaid
stateDiagram-v2
  [*] --> REQUESTED : 신청 (로그인 사용자) · 기간 중 남은 수량 있음
  REQUESTED --> APPROVED : 승인 (관리자) · 기간 중 남은 수량 있음 · 활성 물품
  REQUESTED --> REJECTED : 거절 (관리자) · 사유 필수
  REQUESTED --> CANCELLED : 취소 (본인)
  APPROVED --> CANCELLED : 취소 (본인)
  APPROVED --> RENTED : 수령 (관리자) · 보관 중인 실물 있음
  RENTED --> RETURNED : 반납 (관리자)
  RETURNED --> [*]
  CANCELLED --> [*]
  REJECTED --> [*]
```

| 전이 | 함께 바뀌는 물품 필드 |
|---|---|
| 신청 | `requestCount +1` |
| 승인 | `reservedCount +1` |
| 승인 → 취소 | `reservedCount −1` |
| 수령 | `rentedCount +1` (모두 나가 있으면 409) |
| 반납 | `rentedCount −1`, `reservedCount −1`, `rentCount +1` |

신청 문서와 물품 문서는 항상 **하나의 트랜잭션**에서 함께 바뀝니다. 상태별 허용 동작은 State 패턴(`server/src/domain/rentalState.js`)이 결정합니다.

## 5. API

모든 API는 `Authorization: Bearer <Firebase ID 토큰>`이 필요합니다(헬스 체크 제외). 오류 응답 형식: `{ "error": { "code": "...", "message": "한국어 안내" } }`

| 메서드 · 경로 | 주체 | 요청 본문 | 성공 | 대표 오류 |
|---|---|---|---|---|
| `GET /api/health` | 누구나 | — | 200 `{ok}` | — |
| `PUT /api/equipment/:id/image` | 관리자 | `image`(data URL, webp·jpg·png, 700KB 이하) | 200 `{imageUrl}` | 400 INVALID_IMAGE(형식·실제 바이트 검사), 403, 404, 413 |
| `PUT /api/me/avatar` · `DELETE /api/me/avatar` | 본인 | `image` / — | 200 `{photoURL}` (삭제 시 null → 기본 사진) | 400, 401, 413 |
| `GET /api/images/...` | 누구나 | — | 업로드 사진 (무작위 파일 이름, 1년 캐시) | 404 |
| `GET /api/equipment/:id/schedule` | 로그인 사용자 | — | 200 `{quantity, full:[{startDate,endDate}], mine:[…]}` — 남은 수량이 없는 날짜 구간(날짜만, 신청자 정보 없음)과 본인 진행 중 신청 | 401, 404 |
| `POST /api/rentals` | 로그인 사용자 | `requestId, equipmentId, startDate, endDate, purpose` | 201 `{id}` / 같은 요청 재전송 200 `{id, duplicate:true}` | 400 INVALID_INPUT·INVALID_PERIOD, 404, 409 EQUIPMENT_INACTIVE·PERIOD_UNAVAILABLE(기간 중 남은 수량 없음)·DUPLICATE_REQUEST(1인 1개) |
| `POST /api/rentals/:id/approve` | 관리자 | — | 200 `{id, status}` | 403, 404, 409 INVALID_STATE·PERIOD_CONFLICT·EQUIPMENT_INACTIVE |
| `POST /api/rentals/:id/reject` | 관리자 | `reason` | 200 | 400(사유 없음), 403, 409 INVALID_STATE |
| `POST /api/rentals/:id/cancel` | 신청한 본인 | — | 200 | 403(타인), 409 INVALID_STATE |
| `POST /api/rentals/:id/pickup` | 관리자 | — | 200 | 403, 409 INVALID_STATE·EQUIPMENT_IN_USE |
| `POST /api/rentals/:id/return` | 관리자 | — | 200 | 403, 409 INVALID_STATE |
| `GET /api/student-ids/:sid/available` | 누구나 (가입 전) | — | 200 `{available}` | 400 형식 오류 |
| `GET /api/questions` | 로그인 사용자 | — | 200 목록 (비밀글은 작성자·관리자 외에 제목·내용·답변 제거, 작성자 이름 가운데 가림, 학번은 관리자만) | 401 |
| `POST /api/questions` | 로그인 사용자 | `title, content, secret?` | 201 `{id}` | 400, 401 |
| `PATCH /api/questions/:id` | 작성자 | `title, content, secret?` | 200 | 400, 403(타인·관리자), 404, 409 ALREADY_ANSWERED |
| `PUT /api/questions/:id/answer` | 관리자 | `content` | 200 | 400, 403, 404 |
| `DELETE /api/questions/:id` | 작성자·관리자 | — | 200 | 403, 404 |
| `POST /api/equipment` | 관리자 | `name, category, description?, quantity?(1~99), active?` | 201 `{id}` | 400, 403 |
| `PATCH /api/equipment/:id` | 관리자 | 바꿀 필드 | 200 | 400, 403, 404, 409 EQUIPMENT_IN_USE(대여 중 비활성화)·QUANTITY_TOO_LOW(승인된 수보다 적게) |
| 그 외 `/api/*` | — | — | — | 404 NOT_FOUND |

서버 처리 순서 (승인 예):
```mermaid
sequenceDiagram
  participant B as 브라우저(관리자)
  participant S as Express
  participant A as Firebase Auth
  participant F as Firestore
  B->>S: POST /api/rentals/r1/approve (ID 토큰)
  S->>A: verifyIdToken
  S->>F: users/{uid} 조회 → role=admin 확인 (아니면 403)
  S->>F: 트랜잭션 시작
  F-->>S: 신청 r1, 물품, 같은 물품의 신청들 (읽기)
  Note over S: State: REQUESTED.approve() → APPROVED (아니면 409)<br/>날짜별 남은 수량·비활성 물품 검사 (409)
  S->>F: 신청 status·history, 물품 reservedCount 쓰기
  F-->>S: 커밋 (동시 변경 시 재시도)
  S-->>B: 200 {status: APPROVED}
```

## 6. 화면 흐름

```mermaid
flowchart LR
  L[로그인 / 회원가입] --> H[메인]
  H --> E[장비 목록<br/>분류·기간 선택 달력·관심 물품]
  H --> M[내 신청<br/>정렬·메모·취소·관심 물품]
  H --> P[내 정보<br/>이름·사진 수정, 학번 확인]
  H --> Q[Q&A<br/>질문·비밀글·답변]
  H --> G[푸터: 이용 안내 · 이용약관 · 개인정보처리방침]
  H --> A[관리자<br/>상태 필터·승인·거절·수령·반납<br/>물품 등록·수정·비활성화]
  E -- 신청 --> M
  A -. role=admin만 .-> A
```
