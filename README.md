# Item Rental — 동아리·학과 물품 대여 서비스

> 학생은 물품(우산, 보조배터리, 공학용 계산기, 공 등)을 **신청**하고, 관리자는 **승인 → 수령 → 반납**을 처리하는 웹서비스입니다.
> 신청 기간이 겹치는 승인, 다른 사람의 신청 취소, 종료된 신청의 변경 같은 잘못된 요청은 **서버와 Firestore Security Rules가 거절**합니다.

- 배포 주소: **http://s.jedutools.io:23162** (JCloud)
- 테스트 계정(관리자·일반 사용자 2명): LMS 제출란에 기재 (저장소에는 비밀번호를 넣지 않음)
- 과목: 초급프로젝트 / 웹서비스설계 Term Project (개인)

## 목차
1. [주요 기능](#1-주요-기능)
2. [사용 기술과 구조](#2-사용-기술과-구조)
3. [업무 규칙과 상태](#3-업무-규칙과-상태)
4. [로컬 실행](#4-로컬-실행)
5. [환경변수](#5-환경변수)
6. [DB 초기화·예시 데이터·관리자 지정](#6-db-초기화예시-데이터관리자-지정)
7. [테스트](#7-테스트)
8. [배포 (JCloud)](#8-배포-jcloud)
9. [기능 확인 순서](#9-기능-확인-순서)
10. [디자인 패턴](#10-디자인-패턴)
11. [폴더 구조](#11-폴더-구조)

---

## 1. 주요 기능

| 사용자 | 기능 |
|---|---|
| 비로그인 | 로그인·회원가입 화면만 사용 가능 (보호 데이터 요청은 Rules·서버가 거절) |
| 일반 사용자 | 물품 목록·분류·남은 수량 보기, 달력으로 대여 신청(1인 1개, 최대 7일, 남은 수량이 없는 날짜는 흐리게 선택 불가), 내 신청 목록·정렬, 신청 상태에서 메모 수정, 신청·승인 상태에서 취소, 관심 물품 추가·메모·삭제, 이름·프로필 사진 수정 |
| 관리자 | 전체 신청 보기(상태 필터·정렬), 승인·거절(사유 필수)·수령 처리·반납 확인, 물품 등록·수정(수량·사진 포함)·비활성화 |

- 물품마다 **수량**이 있고 신청 1건 = 1개입니다. 같은 날 승인·대여 중인 수가 수량에 닿으면 그날은 마감됩니다.
- 물품은 대여 이력이 참조하므로 **삭제하지 않고 비활성화**합니다(목록에는 흑백으로 남고 신청 불가). 신청도 삭제 대신 **취소·거절 상태**로 남깁니다.
- 성공한 처리는 화면 오른쪽 아래 알림(토스트)으로, 실패 이유는 해당 위치에 한국어로 안내합니다.

## 2. 사용 기술과 구조

| 영역 | 기술 |
|---|---|
| 화면 | React 19, Vite 8, react-router-dom 7 (`client/`) |
| 인증 | Firebase Authentication (이메일/비밀번호 — 비밀번호 해시 저장은 Firebase가 처리) |
| 데이터 | Cloud Firestore (서울 리전) |
| API 서버 | Node.js + Express 5 + Firebase Admin SDK (`server/`) |
| 권한 | Firestore Security Rules (`firestore.rules`) + 서버 API의 인증·권한·상태 검사 |
| 테스트 | Vitest, Firebase Emulator(Auth·Firestore), `@firebase/rules-unit-testing` |
| CI | GitHub Actions (`.github/workflows/ci.yml`) — 클라이언트 lint·테스트·빌드, 서버·Rules 테스트 |
| 배포 | JCloud (Ubuntu) — Nginx가 빌드 결과물 제공 + `/api`를 Node 서버로 전달, pm2로 서버 실행 |

```
브라우저 (React)
  ├─ Firebase Auth ............ 로그인·회원가입
  ├─ Firestore 직접 읽기·쓰기 .. 목록 조회, 본인 메모·관심 물품·이름 수정 (Security Rules로 제한)
  └─ /api (Nginx → Express) ... 상태 변경(신청·승인·거절·취소·수령·반납), 물품 관리
                                 └ ID 토큰 검증 → 권한 → 상태·조건 → Firestore 트랜잭션으로 저장
```

**왜 상태 변경은 서버를 거치는가:** 승인처럼 *신청 문서와 물품 문서를 함께* 바꾸고 *다른 신청과의 기간 겹침*을 확인해야 하는 작업은 Rules만으로 안전하게 표현하기 어렵습니다. 그래서 상태 변경은 모두 서버 API에서 트랜잭션으로 처리하고, Rules에서는 클라이언트의 신청 생성·상태 변경을 막았습니다.

## 3. 업무 규칙과 상태

```
REQUESTED(신청) ─승인→ APPROVED(승인) ─수령→ RENTED(대여 중) ─반납→ RETURNED(반납 완료)
     │ 거절→ REJECTED(거절)      │
     └ 취소→ CANCELLED(취소) ←───┘ 취소              (반납 완료·취소·거절은 종료 상태: 변경 불가)
```

| 동작 | 실행 주체 | 허용 조건 |
|---|---|---|
| 신청 | 로그인한 사용자 | 시작일 ≥ 오늘(한국 시간), 종료일 ≥ 시작일, 최대 7일, 목적 1~200자, 활성 물품, 기간 중 모든 날에 남은 수량 있음, 같은 물품에 기간이 겹치는 본인의 진행 중 신청 없음(1인 1개) |
| 승인 | 관리자 | 신청 상태, 활성 물품, 기간 중 모든 날에 승인·대여 중인 수 < 수량 |
| 거절 | 관리자 | 신청 상태, 사유 필수 |
| 취소 | 신청한 본인 | 신청 또는 승인 상태 (대여 시작 전) |
| 수령 처리 | 관리자 | 승인 상태, 보관 중인 실물 있음(대여 중 수 < 수량) |
| 반납 확인 | 관리자 | 대여 중 상태 |

- **중복 요청**: 화면이 만든 `requestId`를 신청 문서 id로 사용해, 같은 요청이 두 번 와도 한 건만 생성됩니다.
- **처리 도중 오류**: 신청·물품 변경은 하나의 Firestore 트랜잭션입니다. 중간에 실패하면 둘 다 반영되지 않습니다 (테스트로 확인).

## 4. 로컬 실행

### 준비물
- Node.js **22.9 이상** (`--env-file-if-exists` 사용. 개발 26, 배포·CI 24에서 확인)
- Java 21 (테스트용 Firebase Emulator 실행에 필요)
- Firebase 프로젝트 (Authentication 이메일/비밀번호 사용 설정, Firestore 생성)
- Firebase 서비스 계정 키 JSON (Firebase 콘솔 → 프로젝트 설정 → 서비스 계정 → 새 비공개 키). **저장소 밖에 보관**

### 설치와 실행
```bash
git clone https://github.com/junyi11111/web_final_project.git
cd final_project
npm ci                       # 루트: firebase-tools (테스트용 에뮬레이터)
(cd server && npm ci)
(cd client && npm ci)

# 환경변수 파일 만들기 (5장 참고)
cp server/.env.example server/.env              # 키 파일 경로 입력
cp client/.env.example client/.env.local        # Firebase 웹 설정 입력

# Security Rules 배포 + 예시 데이터 (6장 참고)
(cd server && npm run deploy-rules && npm run seed)

# 실행 (터미널 2개)
(cd server && npm run dev)    # API 서버 http://127.0.0.1:3000
(cd client && npm run dev)    # 화면 http://localhost:5173 (/api는 3000번으로 프록시)
```

빌드: `cd client && npm run build` → `client/dist/`

## 5. 환경변수

비밀 값은 저장소에 넣지 않습니다 (`.gitignore`에서 `.env`, 키 파일, `*.pem` 제외).

**`server/.env`** (예시: `server/.env.example`)

| 이름 | 설명 |
|---|---|
| `GOOGLE_APPLICATION_CREDENTIALS` | 서비스 계정 키 JSON 파일의 **절대 경로** |
| `FIREBASE_PROJECT_ID` | Firebase 프로젝트 ID |
| `PORT` | API 서버 포트 (기본 3000) |
| `UPLOAD_DIR` | (선택) 업로드 사진 저장 폴더. 기본 `~/rental-uploads` — 저장소 밖 |

**`client/.env.local`** (예시: `client/.env.example`, 배포 서버에서는 `client/.env.production.local`)

| 이름 | 설명 |
|---|---|
| `VITE_FIREBASE_API_KEY` 외 5개 | Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹)의 `firebaseConfig` 값. 웹 설정은 공개되는 값이며, 접근 제한은 Security Rules가 담당 |

## 6. DB 초기화·예시 데이터·관리자 지정

모두 `server/` 폴더에서 실행합니다 (Admin SDK 사용, `server/.env` 필요).

| 명령 | 하는 일 |
|---|---|
| `npm run deploy-rules` | `firestore.rules`를 프로젝트에 배포 |
| `npm run seed` | 예시 물품 7개 생성 (장우산 5·보조배터리 4·손목시계 3·농구공 3·축구공 3·공학용 계산기 5·돗자리 2개). 이미 있으면 건너뜀 |
| `npm run migrate-quantity` | (수량 기능 이전 데이터용, 1회) 수량이 없는 물품에 기본 수량 입력, 대여 중 개수 계산 |
| `npm run set-role -- <이메일> admin` | 해당 계정을 관리자로 지정 (`user`로 되돌리기 가능). 계정은 화면에서 먼저 회원가입 |
| `npm run reset-data -- --yes` | **대여 기록·물품·관심 물품 전체 삭제** (사용자 계정은 유지). 삭제 전 `backup-*.json` 저장. 이후 `npm run seed` |
| `npm run cleanup-smoke` | 스모크 테스트가 만든 전용 물품·신청(`[smoke]` 표시)만 삭제하고 물품 카운터 복원 |

처음 설정 순서: `deploy-rules` → `seed` → 화면에서 관리자용 계정 회원가입 → `set-role -- <이메일> admin`

## 7. 테스트

| 명령 | 위치 | 내용 |
|---|---|---|
| `npm test` | 저장소 루트 | Firebase Emulator(Auth·Firestore)를 띄워 **서버 API·Security Rules·단위 테스트 136개** 실행. Java 필요 |
| `npm test` | `client/` | 화면 로직 단위 테스트 45개 (API Facade, 오류 Adapter, 알림 Observer, 정렬 Strategy, 기간 선택 달력) |
| `npx oxlint src` | `client/` | lint |
| 스모크 테스트 | `client/` | 실제 Firebase + 배포된 API 대상 37개 확인 (아래) |

```bash
# 배포 환경 스모크 테스트 (데모 계정 비밀번호 필요)
cd client
BASE_URL=http://s.jedutools.io:23162 DEMO_PASSWORD=... node --env-file=.env.local scripts/smoke-test.mjs
cd ../server && npm run cleanup-smoke   # 테스트로 만든 신청 정리
```

주요 테스트 대상: 인증 없음 401, 권한 위반 403(데이터 유지), 잘못된 입력 400, 허용되지 않은 상태 전이 409, 기간 겹침, 같은 요청 동시 전송, 겹치는 승인 동시 처리(하나만 성공), 처리 도중 저장 실패 시 전체 미반영, Rules의 본인·타인·비로그인 읽기·쓰기.

GitHub Actions가 모든 PR과 `main`에서 위 lint·테스트·빌드를 실행합니다.

## 8. 배포 (JCloud)

서버: Ubuntu 24.04, Node 24, Nginx, pm2. 설정 파일은 `deploy/`에 있습니다.

| 파일 | 역할 |
|---|---|
| `deploy/nginx.conf` | 80번 포트: `client/dist` 제공(새로고침 시 `index.html`로 SPA 처리), `/api/`는 `127.0.0.1:3000`으로 전달(본문 32KB 제한, 사진 업로드 경로만 1MB). 바꾸면 서버에서 `sudo cp ~/app/deploy/nginx.conf /etc/nginx/sites-available/rental && sudo nginx -t && sudo systemctl reload nginx` |
| `deploy/ecosystem.config.cjs` | pm2 앱 `rental-api` (server/src/index.js) |
| `deploy/deploy.sh` | `git pull` → 서버·화면 의존성 설치 → 화면 빌드 → pm2 재시작 → **API 헬스 체크 통과까지 대기** |

최초 설정 (서버에서 1회):
```bash
git clone https://github.com/junyi11111/web_final_project.git ~/app
# 키 파일은 scp로 ~/secrets/firebase-key.json 에 두고 chmod 600
# ~/app/server/.env, ~/app/client/.env.production.local 작성 (5장)
sudo cp ~/app/deploy/nginx.conf /etc/nginx/sites-available/rental
sudo ln -s /etc/nginx/sites-available/rental /etc/nginx/sites-enabled/rental
sudo rm -f /etc/nginx/sites-enabled/default && sudo nginx -t && sudo systemctl reload nginx
sudo npm i -g pm2 && pm2 startup   # 출력된 sudo 명령 실행
~/app/deploy/deploy.sh && pm2 save
```
이후 배포: `ssh ... '~/app/deploy/deploy.sh'`

JCloud 포트: 외부 `23162` → 내부 `80` (Nginx). API 서버(3000)는 외부에 열지 않고 Nginx를 통해서만 접근합니다.

## 9. 기능 확인 순서

1. http://s.jedutools.io:23162 접속 → 일반 사용자 계정으로 로그인
2. **장비 목록**에서 물품의 `Rental Now` → 달력에서 시작일·종료일 선택(예약된 날짜는 회색) → 목적 입력 → 신청 (알림 표시)
3. **내 신청**에서 상태 `신청` 확인, 메모 저장, 새로고침 후에도 유지되는지 확인
4. 같은 물품·겹치는 기간으로 다시 신청 → 거절 메시지 확인
5. 로그아웃 → 관리자 계정 로그인 → **관리자** 화면에서 승인 → 수령 처리 → 반납 확인
6. 다른 일반 사용자 계정으로 같은 물품·겹치는 기간 신청 → 관리자 승인 시 기간 겹침 거절 확인
7. 일반 사용자 계정으로 주소창에 `/admin` 입력 → 관리자 화면 접근 불가 확인

## 10. 디자인 패턴

11종을 실제 기능에 적용했습니다. 패턴별 문제·선택 이유·구조도·코드 위치·전후 비교·검증은 [`docs/patterns/`](docs/patterns/README.md)에 있습니다.

| # | 패턴 | 적용 위치 |
|---|---|---|
| 1 | Singleton | `server/src/infra/FirebaseAdmin.js` |
| 2 | Repository + Unit of Work | `server/src/repositories/` |
| 3 | State | `server/src/domain/rentalState.js` |
| 4 | Command | `server/src/commands/` |
| 5 | Template Method | `server/src/commands/RentalTransitionCommand.js` |
| 6 | Chain of Responsibility | `server/src/domain/rentalRequestChain.js` |
| 7 | Facade | `client/src/api/rentalApi.js` |
| 8 | Adapter | `client/src/adapters/firebase.js` |
| 9 | Factory | `server/src/domain/rentalState.js`, `server/src/commands/RentalCommandFactory.js` |
| 10 | Observer | `client/src/notify/NotificationCenter.js`, `client/src/components/Toaster.jsx` |
| 11 | Strategy | `client/src/sort/rentalSort.js` |

패턴 적용 전 MVP 코드는 태그 `baseline-mvp`에서 볼 수 있습니다. 각 패턴은 Issue → 브랜치 → PR(CI 통과) → 병합 → 배포 순서로 진행했습니다.

## 11. 폴더 구조

```
client/                React 화면
  src/pages/           화면 (로그인·메인·장비 목록·내 신청·내 정보·관리자)
  src/components/      헤더·푸터·알림·정렬 선택·물품 사진
  src/api/ adapters/ notify/ sort/   패턴 적용 모듈
  public/images/       메인 배경, 물품 사진
  scripts/smoke-test.mjs
server/                Express API
  src/app.js           라우트 (입력 확인 → 명령 생성 → 실행 → 응답)
  src/commands/ domain/ repositories/ infra/
  scripts/             seed, set-role, deploy-rules, reset-data, cleanup-smoke
  test/                API·Rules 통합 테스트, test/unit 단위 테스트
deploy/                Nginx·pm2·배포 스크립트
docs/patterns/         디자인 패턴 문서
firestore.rules        Security Rules
```
