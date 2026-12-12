# 디자인 패턴 적용 목록

적용 전 기준 코드: 태그 [`baseline-mvp`](https://github.com/junyi11111/final_project/tree/baseline-mvp)
모든 패턴 PR은 같은 자동화 테스트(API 통합 + Security Rules, GitHub Actions)를 통과한 뒤 병합했다.

| # | 패턴 | 적용 기능 | 위치 | 문서 |
|---|---|---|---|---|
| 1 | Singleton | Firebase Admin 연결 | `server/src/infra/FirebaseAdmin.js` | [01-singleton.md](01-singleton.md) |
| 2 | Repository + Unit of Work | 대여·장비 데이터 접근, 트랜잭션 | `server/src/repositories/` | [02-repository.md](02-repository.md) |
| 3 | State | 대여 상태별 허용 동작·예약 수 계산 | `server/src/domain/rentalState.js` | [03-state.md](03-state.md) |
| 4 | Command | 대여·장비 처리 동작을 명령 객체로, 공통 실행 로그 | `server/src/commands/` | [04-command.md](04-command.md) |
| 5 | Template Method | 상태 변경 공통 골격 (조회·이력·읽기→쓰기 순서) | `server/src/commands/RentalTransitionCommand.js` | [05-template-method.md](05-template-method.md) |
| 6 | Chain of Responsibility | 대여 신청 입력 검사 체인 | `server/src/domain/rentalRequestChain.js` | [06-chain-of-responsibility.md](06-chain-of-responsibility.md) |
| 7 | Facade | 화면의 서버 API 호출 창구 통일 | `client/src/api/rentalApi.js` | [07-facade.md](07-facade.md) |
| 8 | Adapter | Firebase 오류·문서 형식 → 화면 형식 | `client/src/adapters/firebase.js` | [08-adapter.md](08-adapter.md) |
| 9 | Factory | 상태 객체 등록·생성, 동작 이름 → 명령 생성 | `server/src/domain/rentalState.js`, `server/src/commands/RentalCommandFactory.js` | [09-factory.md](09-factory.md) |
| 10 | Observer | 처리 결과 알림(토스트) | `client/src/notify/NotificationCenter.js`, `client/src/components/Toaster.jsx` | [10-observer.md](10-observer.md) |
| 11 | Strategy | 대여 목록 정렬 방식 선택 | `client/src/sort/rentalSort.js` | [11-strategy.md](11-strategy.md) |
