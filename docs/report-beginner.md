# 초급프로젝트 Term Project 보고서 — 동아리·학과 장비 대여 서비스

| 항목 | 내용 |
|---|---|
| 과목 | 2026학년도 2학기 초급프로젝트 (일반 분반) |
| 이름 · 학번 | (이름) · (학번) — 개인 프로젝트 |
| 서비스 주소 (JCloud) | http://s.jedutools.io:23162 |
| GitHub | https://github.com/junyi11111/final_project |
| 제출 기준 커밋 | {{COMMIT}} |
| 기술 | React 19 (Vite) · Express 5 · Firebase Authentication(이메일/비밀번호) · Cloud Firestore · Nginx · pm2 · GitHub Actions |

> 이 보고서의 숫자와 결과는 모두 직접 실행해서 확인한 것만 적었습니다. 확인 날짜는 2026-12-15이며, 확인하지 못한 항목은 4장 "알려진 문제와 한계"에 따로 적었습니다.

---

## 01. 서비스 소개

### 주제와 해결할 문제
동아리·학과에서 우산, 보조배터리, 공, 계산기 같은 공용 장비를 빌려줄 때 보통 단톡방이나 종이 장부를 씁니다. 그러면 이런 문제가 생깁니다.

- 누가 언제 무엇을 빌렸는지 한눈에 보이지 않습니다.
- 같은 물건을 같은 날 두 사람에게 약속하는 일(중복 예약)이 생깁니다.
- 반납 여부와 남은 수량을 관리자가 따로 세어야 합니다.

이 서비스는 **신청 → 승인 → 대여 중 → 반납 완료**(그리고 취소·거절)의 흐름을 웹에서 처리하고, 날짜별 남은 수량을 자동으로 계산해 중복 예약을 막습니다.

### 사용자
| 사용자 | 할 수 있는 일 |
|---|---|
| 일반 사용자 (학생) | 회원가입(학번 포함)·로그인, 장비 목록과 남은 수량 확인, 달력에서 기간을 골라 대여 신청, 내 신청 확인·메모·취소, 관심 장비, 프로필 이름·사진 수정, Q&A 질문(비밀글 가능) |
| 관리자 | 신청 승인·거절(사유)·수령 처리·반납 처리, 장비 등록·수정·사진·수량·비활성화, 신청자를 이름(학번)으로 확인, Q&A 답변 |

### 구현 범위
- **인증**: Firebase Authentication 이메일/비밀번호. 로그인하지 않으면 로그인 화면만 보입니다.
- **핵심 흐름**: 대여 신청부터 반납까지의 전체 상태 변경. 모든 상태 변경은 서버 API에서 처리합니다. 서버는 토큰 → 권한 → 상태·조건 순서로 검사하고, Firestore 트랜잭션으로 신청 문서와 장비 문서를 함께 바꿉니다.
- **서비스 규칙**
  - 대여 기간은 최대 7일이고, 시작일은 오늘 이후여야 합니다.
  - 같은 물품은 한 사람이 1개만 빌릴 수 있습니다. 기간이 겹치는 진행 중 신청이 있으면 거절합니다.
  - 물품마다 수량이 있습니다. 승인·대여 중인 수가 수량에 닿은 날짜는 마감되고, 달력에서 흐리게 표시되어 선택할 수 없습니다.
  - 취소는 대여 시작 전(신청·승인 상태)에만 됩니다. 종료 상태(반납·취소·거절)는 바꿀 수 없습니다.
  - 대여 중인 물품은 비활성화할 수 없고, 수량을 승인된 수보다 적게 줄일 수 없습니다.
  - 학번은 중복 가입이 안 됩니다. Q&A 질문은 답변 전까지만 수정할 수 있습니다.
- **데이터 CRUD**
  - 관심 장비: 등록·조회·메모 수정·삭제를 프런트에서 Firestore로 직접 처리하고, Rules로 본인만 허용합니다.
  - 대여 신청: 등록·조회·수정(메모, 상태)을 하고, 삭제 대신 **취소** 상태로 보존합니다.
  - 장비: 삭제 대신 **비활성화**합니다. 신청 이력이 장비를 참조하기 때문입니다.
- **부가 기능**: 장비·프로필 사진 업로드, Q&A 게시판, 이용 안내·이용약관·개인정보처리방침 페이지.

### 제한사항
- 서비스 주소가 HTTP입니다. JCloud에서 제공받은 포트를 그대로 쓰고 HTTPS 인증서는 설정하지 않았습니다.
- 연체·파손에 대한 규정은 안내 페이지에 문장으로만 있고, 시스템이 자동으로 제재하지 않습니다.
- 학번은 사용자가 직접 입력합니다. 실제 학적과 맞는지는 확인하지 않습니다.
- 수령·반납은 관리자가 실물을 확인한 뒤 버튼으로 처리합니다. 바코드 같은 자동 확인은 없습니다.

---

## 02. 화면·데이터 설계

### 주요 화면
| 화면 | 주소 | 내용 |
|---|---|---|
| 로그인 / 회원가입 | `/login` | 회원가입 시 이름·학번·이메일·비밀번호. 학번은 숫자 8~10자리, 중복이면 가입 불가 |
| 메인 | `/` | 서비스 제목과 Rental Now 버튼 (PC·휴대폰 배경 분리) |
| 장비 목록 | `/equipment` | 분류별 카탈로그, 남은 수량("남은 수량 2 / 3"), 비활성 장비는 흐리게, 기간 선택 달력(마감일·내 신청일 표시), 관심 장비 ★ |
| 내 신청 | `/my` | 상태별 목록, 정렬(최신·시작일·상태), 메모, 취소, 관심 장비 메모 |
| 내 정보 | `/profile` | 이름·프로필 사진 수정, 학번·역할 확인 |
| 관리자 | `/admin` | 상태 필터, 승인·거절·수령·반납, 신청자 이름(학번), 장비 등록·수정·사진·수량·비활성화 |
| Q&A | `/qna` | 질문(비밀글), 관리자 답변, 질문 수정(답변 전) |
| 안내 | `/guide`, `/terms`, `/privacy` | 이용 안내·대여 규정, 이용약관, 개인정보처리방침 |

아래의 서비스 구성도, 데이터 구조, 접근 권한 표, 상태 전이, API, 화면 흐름은 저장소의 `docs/design.md`와 같은 내용입니다.

{{INCLUDE docs/design.md}}

---

## 03. 디자인 패턴 적용

### 진행 방법
- 패턴을 적용하기 전의 코드는 태그 `baseline-mvp`로 남겼습니다.
- 패턴 하나마다 **Issue → 브랜치 → PR → GitHub Actions 통과 → 병합 → 배포** 순서로 진행했습니다.
- 각 PR의 테스트는 리팩터링 전과 같은 API 응답이 나오는지 확인하는 통합 테스트를 포함합니다. 그래서 "구조는 바뀌었지만 동작은 같다"를 자동으로 검증했습니다.
- 서로 다른 **11종**을 적용했습니다.

### 적용 목록
| # | 패턴 | 적용 기능 | 소스 위치 (파일 · 클래스/함수) | Issue |
|---|---|---|---|---|
| 1 | Singleton | Firebase Admin 연결을 한 번만 초기화 | `server/src/infra/FirebaseAdmin.js` · `FirebaseAdmin.getInstance()` | #12 |
| 2 | Repository + Unit of Work | 데이터 접근 분리, 여러 문서를 한 트랜잭션으로 | `server/src/repositories/firestore.js` · `FirestoreUnitOfWork`, `Firestore*Repository` / `memory.js` · `InMemoryUnitOfWork` | #14 |
| 3 | State | 대여 상태별 허용 동작 | `server/src/domain/rentalState.js` · `RentalState`, `RequestedState` 외 5개 | #16 |
| 4 | Command | 처리 동작을 명령 객체로, 공통 실행·로그 | `server/src/commands/CommandBus.js` · `CommandBus`, `rentalCommands.js`, `equipmentCommands.js` | #18 |
| 5 | Template Method | 상태 변경 공통 골격 (조회→검사→이력→저장) | `server/src/commands/RentalTransitionCommand.js` · `RentalTransitionCommand.execute()` | #20 |
| 6 | Chain of Responsibility | 대여 신청 입력 검사 단계 연결 | `server/src/domain/rentalRequestChain.js` · `buildRentalRequestChain()` | #22 |
| 7 | Facade | 화면이 서버 API를 부르는 창구 하나 | `client/src/api/rentalApi.js` · `createRentalApi()` | #24 |
| 8 | Adapter | Firebase 오류·문서 → 화면용 메시지·객체 | `client/src/adapters/firebase.js` · `toUserMessage()`, `fromSnapshot()` | #26 |
| 9 | Factory | 상태 객체 등록·생성, 동작 이름 → 명령 생성 | `server/src/domain/rentalState.js` · `RentalStateFactory`, `server/src/commands/RentalCommandFactory.js` | #29 |
| 10 | Observer | 처리 결과 알림(토스트) 구독 | `client/src/notify/NotificationCenter.js` · `NotificationCenter`, `client/src/components/Toaster.jsx` | #31 |
| 11 | Strategy | 대여 목록 정렬 방식 교체 | `client/src/sort/rentalSort.js` · `getSortStrategy()`, `sortRentals()` | #33 |

### 역할 분리 (적용 전 → 적용 후)
- **적용 전 (`baseline-mvp`)**
  - `server/src/app.js` 한 파일의 라우트마다 아래 일을 모두 직접 했습니다: 토큰 확인, 입력 검사, 상태 문자열 비교, Firestore 트랜잭션 호출, 장비 카운터 계산.
  - 화면 컴포넌트도 각자 `fetch`와 Firebase 오류 처리를 직접 했습니다.
- **적용 후**
  - **라우트**는 입력 확인 → 명령 생성(Factory) → `CommandBus.execute()` → 응답만 합니다.
  - **상태 규칙**은 State가 맡습니다.
  - **처리 순서**는 Template Method와 Command가 맡습니다.
  - **입력 검사**는 Chain of Responsibility가 맡습니다.
  - **데이터 접근**은 Repository와 Unit of Work가 맡습니다.
  - **화면**에서는 API 호출을 Facade가, 오류 표시를 Adapter가, 알림을 Observer가, 정렬을 Strategy가 맡습니다.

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

아래는 패턴별 상세입니다. 각 패턴 문서는 PR을 만들 때 함께 작성했습니다. **문서 안의 테스트 개수는 그 PR 시점의 숫자**이고, 현재 전체 숫자는 4장에 있습니다.

{{INCLUDE_PATTERNS}}

---

## 04. 검증 결과

### 자동화 테스트 (2026-12-15 실행)
| 묶음 | 명령 | 대상 | 결과 |
|---|---|---|---|
| 서버 API 통합 | `npm test` (루트) | Firebase 에뮬레이터 위 Express 실제 요청: 신청·승인·거절·취소·수령·반납, 수량·기간 마감, 중복 요청, 권한, 사진 업로드, Q&A, 학번 확인 | **13개 파일, 179개 통과 / 실패 0** |
| Security Rules | (위에 포함) `server/test/rules.test.js` | 비로그인·본인·다른 사용자·관리자 각각 허용/거절, 학번 중복 가입 | 24개 테스트 모두 통과 |
| 서버 단위 | (위에 포함) `server/test/unit/` | State 전이표 30가지, 명령, Factory, Template Method, 입력 검사 체인, Repository, 수량 계산, Q&A 가림 | 통과 |
| 화면 단위 | `cd client && npm test` | API Facade, Adapter, 정렬 Strategy, 알림 Observer, 달력 날짜 계산, 남은 수량, 사진 크기 조절, 이름(학번) 표시 | **8개 파일, 53개 통과 / 실패 0** |
| 빌드·린트 | `npm run build`, `npm run lint` | 화면 빌드 | 빌드 성공, lint 오류 0 (경고 6, 아래 한계 참고) |
| GitHub Actions | PR과 `main` push마다 | 위 서버 테스트(에뮬레이터) + 화면 lint·테스트·빌드 | 최근 실행 모두 success (예: PR #52, `main` 병합 실행 49526512815) |

### 실제 배포 환경 검증 (스모크 테스트, 2026-12-15)
`client/scripts/smoke-test.mjs`는 **실제 JCloud 주소와 실제 Firebase**를 대상으로 동작합니다. 시연 계정 3개(관리자, 학생 2명)로 핵심 흐름과 대표 예외를 실행합니다. 실행 뒤에는 `npm run cleanup-smoke`로 테스트 데이터를 지우고 장비 카운터를 원래대로 돌렸습니다.

결과는 **PASS 37 / FAIL 0**입니다. 주요 항목은 아래와 같습니다.

| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 로그아웃 상태 | 토큰 없이 신청 API 호출 | 401 거절 | 401 |
| 학생1 로그인 | 종료일 < 시작일 / 8일 신청 / 목적 누락 | 400과 이유 안내 | 400 ×3 |
| 학생1 | 같은 신청을 동시에 2번 전송 | 1건만 생성 | 201 + 200(duplicate), 1건 |
| 학생1의 신청 존재 | 학생2가 그 신청을 취소 | 403 | 403 |
| 학생 | 승인 API 호출 | 403 | 403 |
| 학생2 | Firestore에서 학생1 신청 문서 직접 읽기 | Rules 거절 | permission-denied |
| 학생 | 신청 status를 Firestore에 직접 쓰기 | Rules 거절 | permission-denied |
| 학생 | 내 프로필 role을 admin으로 쓰기 | Rules 거절 | permission-denied |
| 학생 | 장비 문서 직접 수정 / 전체 신청 목록 조회 | Rules 거절 | permission-denied ×2 |
| 로그아웃 | 장비 목록 조회 | Rules 거절 | permission-denied |
| 위 위반 시도 후 | 원래 신청 상태 확인 | REQUESTED 유지 | 유지 |
| 신청 상태 본인 건 | 메모 수정 | 허용 | 허용 |
| 수량 1 물품을 학생1이 신청하고 승인됨 | 학생2의 같은 기간 건 승인 / 새 신청 | 409 PERIOD_CONFLICT / 409 PERIOD_UNAVAILABLE | 둘 다 409 |
| 승인 상태 | 메모 수정 | Rules 거절 | permission-denied |
| 승인 상태 | 반납 처리 | 409 (순서 위반) | 409 |
| 수령 처리 후 | 대여 중 취소 | 409 | 409 |
| 반납 후 | 장비 카운터·이력 확인 | rentedCount 0, rentCount +1, 이력 REQUESTED→APPROVED→RENTED→RETURNED | 일치 |
| 반납 완료 | 다시 반납 | 409 | 409 |

### 화면 확인
- **배포 주소에서 직접 사용하며 확인한 것** (외부 브라우저)
  - 로그인·로그아웃
  - 장비 목록과 남은 수량 표시
  - 관리자의 물품 등록(의자)과 사진 업로드
  - 신청과 승인 흐름
  - 며칠 뒤 다시 로그인해도 등록한 물품·사진·승인 상태가 그대로 남아 있음 (데이터 유지)
- **배포 주소에서 로그인 없이 확인한 것** (curl)
  - `/qna`, `/guide`, `/privacy`, `/terms`가 새로고침(직접 주소 입력)해도 열림 (200)
  - Q&A·질문 수정 API는 로그인 없이 401
  - 학번 중복 확인 API는 이미 쓰인 학번에 `false`, 새 학번에 `true`
- **로컬 미리보기에서 Playwright로 확인한 것** (서버 응답은 가짜로 바꿔 실제 데이터를 건드리지 않음)
  - 달력의 마감일 흐림 처리, 7일 초과 안내, 1인 1개 안내
  - 사진 업로드 크기 조절 (2.5MB → 13KB/28KB)
  - Q&A 흐름: 비밀글 잠금, 답변 후 입력 창 닫힘, 답변 후 질문 수정 버튼 사라짐, 10초 안에 목록 갱신
  - 회원가입 학번 형식·중복 안내
  - 폰 너비(390px)에서 화면이 옆으로 넘치지 않음

### 오류 기록 (발견 → 해결)
| 문제 | 원인 | 해결 | 근거 |
|---|---|---|---|
| 배포 환경에서 신청 폼이 열리지 않음 | HTTP 주소에서는 브라우저가 `crypto.randomUUID`를 제공하지 않음 | 요청 ID 생성 함수를 직접 구현 | Issue #1 |
| 관리자 화면에서 새로고침하면 장비 목록으로 튕김 | 프로필 로딩 중을 "관리자 아님"으로 판단 | 로딩(undefined)과 없음(null)을 구분 | Issue #3 |
| 사진 업로드가 배포 환경에서 막힐 수 있었음 | Nginx 요청 본문 제한 32KB | 사진 업로드 경로만 1MB 허용. 900KB 본문이 서버까지 도달(401)함을 확인 | `deploy/nginx.conf` |
| 큰 제목 아래 문구가 글자 꼬리(Q)와 겹침 | 줄 높이 0.82 | 글자 크기에 비례한 여백 | PR #52 |

### 알려진 문제와 한계
- **실제 사이트에서 직접 해 보지 않은 것**: 학번을 넣은 신규 회원가입, Q&A 질문·수정·답변.
  - 실제 데이터를 만들지 않으려고 실제 사이트에서는 하지 않았습니다.
  - 대신 에뮬레이터 통합 테스트와 Rules 테스트, 로컬 화면 확인으로 검증했습니다.
  - 실제 사이트에서는 로그인 없이 막히는 것(401)과 학번 중복 확인 API 응답까지만 확인했습니다.
- **Q&A 갱신 방식**: "실시간 반영"은 10초마다 다시 읽는 방식입니다. 길게는 10초까지 늦게 보일 수 있습니다.
  - 비밀글을 서버가 가려야 해서 Firestore 실시간 구독을 쓰지 않았습니다.
- **lint 경고 6개**: React 훅 관련 권고(`set-state-in-effect`, `exhaustive-deps`)입니다. 동작 오류는 아니지만 남아 있습니다.
- **사진 저장 위치**: 업로드 사진은 JCloud 서버 디스크(`~/rental-uploads`)에 저장되고, 따로 백업하지 않습니다.
- **기존 사용자의 학번**: 학번 기능을 넣기 전에 가입한 시연 계정 5개에는 스크립트(`assign-student-ids`)로 임의 학번을 넣었습니다. 실제 학번이 아닙니다.

---

## 05. 개발 과정·기여

### GitHub 작업 근거
| 항목 | 수치 (2026-12-15 기준) |
|---|---|
| 커밋 | 77개 (첫 커밋 2026-12-12 MVP) |
| 병합된 PR | 37개 (패턴 11종 각각 별도 PR 포함) |
| Issue | 15개 (패턴별 Issue 11개, 테스트·CI 구성 1개, 배포 오류 2개, 기능 1개) |
| 패턴 적용 전 기준 | 태그 `baseline-mvp` |
| CI | `.github/workflows` — PR·`main`마다 서버 테스트(에뮬레이터)와 화면 lint·테스트·빌드 |

### 개발 순서
1. MVP(로그인, 장비 조회, 신청부터 반납까지)를 만들고 JCloud에 첫 배포했습니다. 배포 환경 오류(Issue #1, #3)를 수정했습니다.
2. 테스트 환경과 GitHub Actions를 구성했습니다 (Issue #10).
3. 디자인 패턴 11종을 하나씩 Issue·브랜치·PR로 리팩터링했습니다 (#12~#33).
4. 화면 디자인을 다듬고 기능을 확장했습니다: 예약 달력, 수량, 사진, Q&A, 학번, 안내 페이지.
5. README, 설계 문서, 보고서를 작성하고 실제 배포 환경에서 스모크 테스트를 했습니다.

### 기여 (개인 프로젝트)
혼자 진행했습니다.

### 기존 코드·AI·외부 자료의 활용과 검증
| 자료 | 활용한 부분 | 직접 한 부분 / 검증 방법 |
|---|---|---|
| AI 코딩 도구 (Claude Code) | 코드 작성, 테스트 작성, 리팩터링, 문서 초안, 배포 스크립트 | 주제·요구사항·기능 규칙(1인 1개, 승인 시 수량 차감, 비밀글 등)과 화면 방향을 정하고 수정을 지시함. 모든 변경은 자동화 테스트와 GitHub Actions를 통과해야 병합. 실제 사이트에서 직접 사용하며 오류를 찾아 수정을 요청 |
| imweb 템플릿 "shituationcomedy" | 화면 배치와 분위기 참고 (헤더·큰 제목·카탈로그) | 코드는 가져오지 않고 React 컴포넌트와 CSS를 새로 작성 |
| Google Fonts | Playfair Display, Cormorant Garamond 글꼴 | `client/index.html`에서 불러옴 |
| 메인 배경 이미지 | 직접 제작한 이미지를 WebP로 변환 | — |
| 장비 사진 | (사진 출처를 제출 전에 적어 주세요) | 관리자 화면 사진 업로드 또는 `client/public/images/equipment/` |
| Firebase·Express·React 공식 문서 | API 사용법 | 테스트로 동작 확인 |

### 실행·채점 안내
- 설치, 로컬 실행, 빌드, 테스트, 배포 방법은 저장소의 `README.md`에 있습니다.
- 시연 계정(관리자 1개, 학생 2개)의 로그인 정보는 LMS 제출란에 적습니다. 저장소에는 비밀번호와 서비스 계정 키를 넣지 않았습니다.
