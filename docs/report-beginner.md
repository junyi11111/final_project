# 초급프로젝트 Term Project 보고서: 동아리·학과 장비 대여 서비스

| 항목 | 내용 |
|---|---|
| 과목 | 2026학년도 2학기 초급프로젝트 (일반 분반) |
| 이름 · 학번 | (이름) · (학번), 개인 프로젝트 |
| 서비스 주소 (JCloud) | http://s.jedutools.io:23162 |
| GitHub | https://github.com/junyi11111/final_project |
| 제출 기준 커밋 | {{COMMIT}} |
| 사용 기술 | React 19 (Vite), Express 5, Firebase Authentication(이메일/비밀번호), Cloud Firestore, Nginx, pm2, GitHub Actions |

---

## 01. 서비스 소개

### 주제와 해결할 문제
동아리나 학과에서 우산, 보조배터리, 공, 계산기 같은 공용 물품을 빌려줄 때는 보통 단톡방에 말하거나 종이 장부에 적는다. 직접 해 보면 금방 불편한 점이 생긴다. 누가 언제 무엇을 가져갔는지 한 번에 보기 어렵고, 같은 날 같은 물건을 두 사람에게 약속하는 경우도 생긴다. 남은 수량이나 반납 여부도 관리하는 사람이 일일이 세어야 한다.

그래서 신청, 승인, 대여 중, 반납 완료(중간에 취소나 거절)까지의 과정을 웹에서 처리하는 서비스를 만들었다. 날짜별 남은 수량은 서버가 계산하기 때문에 이미 다 나간 날짜에는 신청할 수 없다.

### 사용자
| 사용자 | 할 수 있는 일 |
|---|---|
| 일반 사용자 (학생) | 회원가입(학번 포함)과 로그인, 장비 목록과 남은 수량 확인, 달력에서 기간을 골라 대여 신청, 내 신청 확인·메모·취소, 관심 장비, 프로필 이름·사진 수정, Q&A 질문(비밀글 가능) |
| 관리자 | 신청 승인, 사유를 적은 거절, 수령·반납 처리, 장비 등록·수정·사진·수량·비활성화, 신청자를 이름(학번)으로 확인, Q&A 답변 |

### 구현 범위
로그인은 Firebase Authentication의 이메일/비밀번호 방식을 썼다. 로그인하지 않은 상태에서는 로그인 화면만 볼 수 있다.

대여 신청부터 반납까지 상태가 바뀌는 작업은 전부 서버 API에서 처리한다. 서버는 토큰을 먼저 확인하고, 그다음 권한, 마지막으로 현재 상태와 조건을 본다. 신청 문서와 장비 문서는 Firestore 트랜잭션 하나로 같이 바꿔서 둘 중 하나만 바뀌는 일이 없게 했다.

정한 서비스 규칙은 다음과 같다.
- 대여 기간은 최대 7일이고 시작일은 오늘 이후여야 한다.
- 같은 물품은 한 사람당 1개만 빌릴 수 있다. 기간이 겹치는 진행 중 신청이 있으면 새 신청을 받지 않는다.
- 물품마다 수량이 있다. 승인되었거나 대여 중인 개수가 수량만큼 찬 날짜는 마감되고, 달력에서 흐리게 보여서 고를 수 없다.
- 취소는 대여 시작 전(신청, 승인 상태)에만 가능하다. 반납·취소·거절로 끝난 신청은 더 이상 바꿀 수 없다.
- 대여 중인 물품은 비활성화할 수 없고, 수량을 이미 승인된 개수보다 적게 줄일 수도 없다.
- 학번으로는 한 번만 가입할 수 있다. Q&A 질문은 답변이 달리기 전까지만 고칠 수 있다.

CRUD는 세 가지 데이터에 나눠 적용했다. 관심 장비는 화면에서 Firestore로 바로 등록, 조회, 메모 수정, 삭제를 하고 Security Rules로 본인 것만 건드릴 수 있게 막았다. 대여 신청은 등록, 조회, 수정(메모와 상태)을 하고, 삭제하는 대신 취소 상태로 남긴다. 장비는 신청 기록이 장비를 가리키고 있어서 지우지 않고 비활성화하도록 했다.

이 밖에 장비 사진과 프로필 사진 업로드, Q&A 게시판, 이용 안내·이용약관·개인정보처리방침 페이지를 추가했다.

### 제한사항
- 주소가 HTTPS가 아니라 HTTP다. JCloud에서 받은 포트를 그대로 썼고 인증서는 따로 설정하지 않았다.
- 연체나 파손 규정은 안내 페이지에 글로만 적혀 있고, 시스템이 자동으로 제재하지는 않는다.
- 학번은 사용자가 직접 입력하는 값이라 실제 학적과 맞는지는 확인하지 못한다.
- 수령과 반납은 관리자가 물건을 직접 확인하고 버튼을 누르는 방식이다. 바코드 같은 자동 확인은 없다.

---

## 02. 화면·데이터 설계

### 주요 화면
| 화면 | 주소 | 내용 |
|---|---|---|
| 로그인 / 회원가입 | `/login` | 회원가입 때 이름, 학번, 이메일, 비밀번호 입력. 학번은 숫자 8~10자리이고 이미 쓰인 학번이면 가입 불가 |
| 메인 | `/` | 서비스 제목과 Rental Now 버튼 (PC와 휴대폰 배경 따로) |
| 장비 목록 | `/equipment` | 분류별 목록, 남은 수량("남은 수량 2 / 3"), 비활성 장비는 흐리게, 기간 선택 달력(마감일과 내 신청일 표시), 관심 장비 ★ |
| 내 신청 | `/my` | 상태별 목록, 정렬(최신, 시작일, 상태), 메모, 취소, 관심 장비 메모 |
| 내 정보 | `/profile` | 이름과 프로필 사진 수정, 학번과 역할 확인 |
| 관리자 | `/admin` | 상태 필터, 승인·거절·수령·반납, 신청자 이름(학번), 장비 등록·수정·사진·수량·비활성화 |
| Q&A | `/qna` | 질문(비밀글), 관리자 답변, 답변 전 질문 수정 |
| 안내 | `/guide`, `/terms`, `/privacy` | 이용 안내와 대여 규정, 이용약관, 개인정보처리방침 |

아래 서비스 구성도, 데이터 구조, 접근 권한 표, 상태 전이, API, 화면 흐름은 저장소의 `docs/design.md`에 있는 내용을 그대로 옮겼다.

{{INCLUDE docs/design.md}}

---

## 03. 디자인 패턴 적용

### 진행 방법
패턴을 넣기 전 코드는 `baseline-mvp` 태그로 남겨 두었다. 그 뒤로는 패턴 하나마다 Issue를 만들고, 브랜치에서 작업한 다음 PR을 올려 GitHub Actions가 통과하면 병합하고 배포했다. PR마다 리팩터링 전과 API 응답이 똑같이 나오는지 보는 통합 테스트를 같이 넣어서, 구조를 바꾸면서 동작이 달라지지 않았는지 확인할 수 있게 했다. 이렇게 서로 다른 패턴 11가지를 적용했다.

### 적용 목록
| # | 패턴 | 적용 기능 | 소스 위치 (파일, 클래스/함수) | Issue |
|---|---|---|---|---|
| 1 | Singleton | Firebase Admin 연결을 한 번만 초기화 | `server/src/infra/FirebaseAdmin.js`, `FirebaseAdmin.getInstance()` | #12 |
| 2 | Repository + Unit of Work | 데이터 접근 분리, 여러 문서를 한 트랜잭션으로 | `server/src/repositories/firestore.js`의 `FirestoreUnitOfWork`, `Firestore*Repository` / `memory.js`의 `InMemoryUnitOfWork` | #14 |
| 3 | State | 대여 상태별로 허용되는 동작 | `server/src/domain/rentalState.js`, `RentalState`, `RequestedState` 외 5개 | #16 |
| 4 | Command | 처리 동작을 명령 객체로 만들고 실행·로그를 한곳에서 | `server/src/commands/CommandBus.js`의 `CommandBus`, `rentalCommands.js`, `equipmentCommands.js` | #18 |
| 5 | Template Method | 상태 변경의 공통 순서 (조회, 검사, 이력, 저장) | `server/src/commands/RentalTransitionCommand.js`, `RentalTransitionCommand.execute()` | #20 |
| 6 | Chain of Responsibility | 대여 신청 입력 검사를 단계별로 연결 | `server/src/domain/rentalRequestChain.js`, `buildRentalRequestChain()` | #22 |
| 7 | Facade | 화면에서 서버 API를 부르는 창구를 하나로 | `client/src/api/rentalApi.js`, `createRentalApi()` | #24 |
| 8 | Adapter | Firebase 오류와 문서를 화면용 메시지·객체로 변환 | `client/src/adapters/firebase.js`, `toUserMessage()`, `fromSnapshot()` | #26 |
| 9 | Factory | 상태 객체 생성, 동작 이름으로 명령 생성 | `server/src/domain/rentalState.js`의 `RentalStateFactory`, `server/src/commands/RentalCommandFactory.js` | #29 |
| 10 | Observer | 처리 결과 알림(토스트) 구독 | `client/src/notify/NotificationCenter.js`의 `NotificationCenter`, `client/src/components/Toaster.jsx` | #31 |
| 11 | Strategy | 대여 목록 정렬 방식 바꾸기 | `client/src/sort/rentalSort.js`, `getSortStrategy()`, `sortRentals()` | #33 |

### 적용 전과 후의 역할 나눔
처음 MVP(`baseline-mvp`)에서는 `server/src/app.js` 한 파일 안에서 라우트마다 토큰 확인, 입력 검사, 상태 문자열 비교, Firestore 트랜잭션 호출, 장비 개수 계산을 전부 직접 하고 있었다. 화면 쪽도 컴포넌트마다 `fetch`를 부르고 Firebase 오류를 각자 처리했다. 그래서 규칙 하나를 바꾸려면 여러 파일을 찾아다니며 고쳐야 했다.

패턴을 적용한 뒤에는 라우트가 입력을 받아 Factory로 명령을 만들고 `CommandBus.execute()`에 넘긴 다음 응답만 돌려준다. 상태 규칙은 State, 처리 순서는 Template Method와 Command, 입력 검사는 Chain of Responsibility, 데이터 접근은 Repository와 Unit of Work가 맡는다. 화면에서는 API 호출을 Facade, 오류 메시지를 Adapter, 알림을 Observer, 정렬을 Strategy가 맡도록 나눴다.

```mermaid
flowchart LR
  subgraph Client[화면 · React]
    C[페이지 컴포넌트] --> F[Facade<br/>rentalApi]
    C --> AD[Adapter<br/>toUserMessage]
    C --> ST[Strategy<br/>정렬]
    C --> OB[Observer<br/>NotificationCenter]
  end
  subgraph Server[서버 · Express]
    R[라우트] --> CH[Chain<br/>입력 검사]
    R --> FA[Factory<br/>명령 생성]
    FA --> CB[Command<br/>CommandBus]
    CB --> TM[Template Method<br/>전이 골격]
    TM --> SS[State<br/>허용 동작]
    TM --> U[Unit of Work<br/>+ Repository]
    U --> SG[Singleton<br/>Firebase Admin]
  end
  F -- /api --> R
```

다음은 패턴별 자세한 내용이다. 각 문서는 해당 PR을 올릴 때 같이 썼기 때문에, 문서 안에 나오는 테스트 개수는 그 PR 당시 숫자다. 지금 전체 테스트 수는 4장에 적었다.

{{INCLUDE_PATTERNS}}

---

## 04. 검증 결과

### 자동화 테스트 (2026-12-15 실행)
| 묶음 | 명령 | 대상 | 결과 |
|---|---|---|---|
| 서버 API 통합 | `npm test` (루트) | Firebase 에뮬레이터 위에서 Express에 실제 요청: 신청·승인·거절·취소·수령·반납, 수량·기간 마감, 중복 요청, 권한, 사진 업로드, Q&A, 학번 확인 | 13개 파일, 179개 통과, 실패 0 |
| Security Rules | (위에 포함) `server/test/rules.test.js` | 비로그인, 본인, 다른 사용자, 관리자 각각의 허용/거절, 학번 중복 가입 | 24개 모두 통과 |
| 서버 단위 | (위에 포함) `server/test/unit/` | State 전이표 30가지, 명령, Factory, Template Method, 입력 검사 체인, Repository, 수량 계산, Q&A 가림 처리 | 통과 |
| 화면 단위 | `cd client && npm test` | API Facade, Adapter, 정렬 Strategy, 알림 Observer, 달력 날짜 계산, 남은 수량, 사진 크기 조절, 이름(학번) 표시 | 8개 파일, 53개 통과, 실패 0 |
| 빌드·린트 | `npm run build`, `npm run lint` | 화면 빌드 | 빌드 성공, lint 오류 0 (경고 6개, 아래 한계에 적음) |
| GitHub Actions | PR과 `main` push 때마다 | 위 서버 테스트(에뮬레이터)와 화면 lint·테스트·빌드 | 최근 실행 모두 success (예: PR #52, `main` 병합 실행 49526512815) |

### 실제 배포 환경 검증 (스모크 테스트, 2026-12-15)
테스트는 에뮬레이터에서 돌기 때문에 실제 배포한 서버에서도 똑같이 동작하는지 따로 확인하고 싶었다. 그래서 `client/scripts/smoke-test.mjs`를 만들어 실제 JCloud 주소와 실제 Firebase에 요청을 보내 보았다. 시연 계정 3개(관리자 1, 학생 2)로 핵심 흐름과 대표적인 예외 상황을 차례로 실행하고, 끝난 뒤에는 `npm run cleanup-smoke`로 테스트 데이터를 지우고 장비 개수를 원래대로 돌려 놓았다.

결과는 37개 항목 모두 통과(실패 0)였다. 주요 항목은 다음과 같다.

| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 로그아웃 상태 | 토큰 없이 신청 API 호출 | 401 거절 | 401 |
| 학생1 로그인 | 종료일이 시작일보다 앞 / 8일 신청 / 목적 누락 | 400과 이유 안내 | 400 ×3 |
| 학생1 | 같은 신청을 동시에 2번 전송 | 1건만 생성 | 201 + 200(duplicate), 1건 |
| 학생1의 신청이 있음 | 학생2가 그 신청을 취소 | 403 | 403 |
| 학생 | 승인 API 호출 | 403 | 403 |
| 학생2 | Firestore에서 학생1 신청 문서를 직접 읽기 | Rules 거절 | permission-denied |
| 학생 | 신청 status를 Firestore에 직접 쓰기 | Rules 거절 | permission-denied |
| 학생 | 내 프로필 role을 admin으로 쓰기 | Rules 거절 | permission-denied |
| 학생 | 장비 문서 직접 수정 / 전체 신청 목록 조회 | Rules 거절 | permission-denied ×2 |
| 로그아웃 | 장비 목록 조회 | Rules 거절 | permission-denied |
| 위 위반 시도 후 | 원래 신청 상태 확인 | REQUESTED 그대로 | 그대로 |
| 신청 상태인 본인 건 | 메모 수정 | 허용 | 허용 |
| 수량 1인 물품을 학생1이 신청해 승인됨 | 학생2의 같은 기간 신청 승인 / 새 신청 | 409 PERIOD_CONFLICT / 409 PERIOD_UNAVAILABLE | 둘 다 409 |
| 승인 상태 | 메모 수정 | Rules 거절 | permission-denied |
| 승인 상태 | 반납 처리 | 409 (순서 위반) | 409 |
| 수령 처리 후 | 대여 중에 취소 | 409 | 409 |
| 반납 후 | 장비 개수와 이력 확인 | rentedCount 0, rentCount +1, 이력 REQUESTED→APPROVED→RENTED→RETURNED | 일치 |
| 반납 완료 | 한 번 더 반납 | 409 | 409 |

### 화면 확인
배포된 주소에서 직접 써 보면서 로그인과 로그아웃, 장비 목록과 남은 수량 표시, 관리자로 물품(의자)을 등록하고 사진을 올리는 것, 신청하고 승인하는 흐름을 확인했다. 며칠 뒤에 다시 로그인했을 때도 등록한 물품과 사진, 승인 상태가 그대로 남아 있었다.

로그인이 필요 없는 부분은 curl로 확인했다. `/qna`, `/guide`, `/privacy`, `/terms` 주소를 직접 열어도 200으로 잘 열렸고, Q&A 목록과 질문 수정 API는 로그인하지 않으면 401을 돌려주었다. 학번 중복 확인 API는 이미 쓰인 학번에는 `false`, 새 학번에는 `true`를 돌려주었다.

실제 데이터를 건드리면 안 되는 화면은 로컬에서 서버 응답을 가짜로 바꿔 놓고 Playwright로 확인했다. 확인한 것은 다음과 같다.
- 달력에서 마감된 날짜가 흐리게 나오는지, 7일을 넘기거나 같은 물품을 또 빌리려 할 때 안내가 뜨는지
- 사진을 올릴 때 크기가 줄어드는지 (2.5MB 사진이 13KB, 28KB로 줄어듦)
- Q&A에서 비밀글이 잠겨 보이는지, 답변을 쓰면 입력 창이 닫히는지, 답변이 달린 질문에서 수정 버튼이 사라지는지, 10초 안에 목록이 새로 고쳐지는지
- 회원가입에서 학번 형식이 틀리거나 이미 쓰인 학번일 때 안내가 뜨는지
- 폰 너비(390px)에서 화면이 옆으로 넘치지 않는지

### 오류 기록
| 문제 | 원인 | 해결 | 근거 |
|---|---|---|---|
| 배포 환경에서 신청 폼이 열리지 않음 | HTTP 주소에서는 브라우저가 `crypto.randomUUID`를 제공하지 않음 | 요청 ID 만드는 함수를 직접 작성 | Issue #1 |
| 관리자 화면에서 새로고침하면 장비 목록으로 돌아감 | 프로필을 불러오는 중인 상태를 "관리자 아님"으로 판단 | 불러오는 중(undefined)과 없음(null)을 나눠서 처리 | Issue #3 |
| 배포 환경에서 사진 업로드가 막힐 수 있었음 | Nginx 요청 본문 제한이 32KB | 사진 업로드 경로만 1MB까지 허용. 900KB 요청이 서버까지 도착(401)하는 것 확인 | `deploy/nginx.conf` |
| 큰 제목 아래 문구가 글자 Q의 꼬리와 겹침 | 줄 높이 0.82 | 글자 크기에 맞춰 여백을 줌 | PR #52 |

### 알려진 문제와 한계
- Q&A는 10초마다 목록을 다시 불러오는 방식이라 새 글이 최대 10초 늦게 보일 수 있다. 비밀글은 서버에서 가려서 보내야 하기 때문에 Firestore 실시간 구독을 쓰지 않았다.
- lint 경고 6개가 남아 있다. React 훅 관련 권고(`set-state-in-effect`, `exhaustive-deps`)이고 동작에는 문제가 없다.
- 업로드한 사진은 JCloud 서버 디스크(`~/rental-uploads`)에 저장되고 따로 백업하지 않는다.
- 학번 기능을 넣기 전에 만든 시연 계정 5개에는 스크립트(`assign-student-ids`)로 임의 학번을 넣었다. 실제 학번이 아니다.

---

## 05. 개발 과정·기여

### GitHub 작업 기록
| 항목 | 수치 (2026-12-15 기준) |
|---|---|
| 커밋 | 77개 (첫 커밋은 2026-12-12 MVP) |
| 병합된 PR | 37개 (패턴 11개는 각각 별도 PR) |
| Issue | 15개 (패턴별 11개, 테스트·CI 구성 1개, 배포 오류 2개, 기능 1개) |
| 패턴 적용 전 기준 | 태그 `baseline-mvp` |
| CI | `.github/workflows`, PR과 `main`마다 서버 테스트(에뮬레이터)와 화면 lint·테스트·빌드 |

### 개발 순서
1. 로그인, 장비 조회, 신청부터 반납까지 되는 MVP를 먼저 만들고 JCloud에 올렸다. 올리고 나서 배포 환경에서만 생기는 오류 두 개(Issue #1, #3)를 고쳤다.
2. 테스트 환경과 GitHub Actions를 구성했다 (Issue #10).
3. 디자인 패턴 11가지를 하나씩 Issue, 브랜치, PR 순서로 리팩터링했다 (#12~#33).
4. 화면 디자인을 손보고 예약 달력, 수량, 사진, Q&A, 학번, 안내 페이지 기능을 추가했다.
5. README와 설계 문서, 보고서를 쓰고 실제 배포 환경에서 스모크 테스트를 돌렸다.

### 기여
개인 프로젝트라 혼자 진행했다.

### 기존 코드, AI, 외부 자료 활용과 검증
| 자료 | 활용한 부분 | 직접 한 부분 / 검증 방법 |
|---|---|---|
| AI 코딩 도구 (Claude Code) | 코드 작성, 테스트 작성, 리팩터링, 문서 초안, 배포 스크립트 | 주제, 요구사항, 기능 규칙(1인 1개, 승인 시 수량 차감, 비밀글 등)과 화면 방향은 직접 정하고 수정할 부분을 지시했다. 모든 변경은 자동화 테스트와 GitHub Actions를 통과해야 병합했고, 실제 사이트를 직접 써 보면서 오류를 찾아 고치게 했다 |
| imweb 템플릿 "shituationcomedy" | 화면 배치와 분위기 참고 (헤더, 큰 제목, 카탈로그) | 코드는 가져오지 않고 React 컴포넌트와 CSS를 새로 작성 |
| Google Fonts | Playfair Display, Cormorant Garamond 글꼴 | `client/index.html`에서 불러옴 |
| 메인 배경 이미지 | 직접 만든 이미지를 WebP로 변환 | - |
| 장비 사진 | (사진 출처를 제출 전에 적어 주세요) | 관리자 화면에서 업로드하거나 `client/public/images/equipment/`에 넣음 |
| Firebase, Express, React 공식 문서 | API 사용법 | 테스트로 동작 확인 |

### 실행 방법
설치, 로컬 실행, 빌드, 테스트, 배포 방법은 저장소의 `README.md`에 정리해 두었다. 시연 계정(관리자 1개, 학생 2개) 로그인 정보는 LMS 제출란에 적었다. 비밀번호와 서비스 계정 키는 저장소에 올리지 않았다.
