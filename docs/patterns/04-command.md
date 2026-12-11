# 04. Command — 대여 처리 동작을 명령 객체로

| 항목 | 내용 |
|---|---|
| 적용 기능 | 대여 신청·승인·거절·취소·수령·반납, 장비 등록·수정 |
| 위치 | `server/src/commands/rentalCommands.js` — `CreateRentalCommand`, `ApproveRentalCommand`, `RejectRentalCommand`, `CancelRentalCommand`, `PickupRentalCommand`, `ReturnRentalCommand` |
| | `server/src/commands/equipmentCommands.js` — `CreateEquipmentCommand`, `UpdateEquipmentCommand` |
| | `server/src/commands/CommandBus.js` — 실행자(Invoker) |
| Issue | #18 |

## 1. 문제
```js
// 적용 전 — 라우트 안에 HTTP 처리와 업무 처리가 함께 있음
app.post('/api/rentals/:id/approve', authenticate, requireAdmin, wrap(async (req, res) => {
  const status = await uow.run(async ({ rentals, equipment }) => {
    const rental = await rentals.findById(req.params.id);   // req에 의존
    ... 상태 확인, 기간 겹침 확인, 저장 (약 25줄) ...
    history: [..., historyEntry(next.code, req.user.uid, now)],
  });
  res.json({ id: req.params.id, status });
}));
```
- 업무 처리(승인 규칙·저장)가 `req`/`res`에 묶여 있어 **HTTP 요청 없이는 실행·테스트할 수 없었다.**
- 처리 시간·결과 로그 같은 공통 기능을 넣으려면 8개 라우트를 모두 고쳐야 했다.

## 2. 선택 이유와 다른 방법과의 차이
- Command 패턴은 "요청 하나"를 **객체**로 만든다. 무엇을(`ApproveRentalCommand`), 누구에게(`targetId`) 할지를 객체가 갖고, 실행은 `execute(context)` 하나로 통일된다.
- 실행자(`CommandBus`)가 모든 명령을 같은 방식으로 실행하므로 **공통 처리(실행 로그)를 한 곳에서** 넣을 수 있다.
- **서비스 함수(`approveRental(uow, user, id)`)만 두는 방법**: HTTP 분리는 되지만 함수마다 매개변수 모양이 달라서 공통 실행자를 만들기 어렵고, 로그를 넣으려면 함수마다 감싸야 한다.
- **Express 미들웨어로 로그**를 넣는 방법: HTTP 요청 단위라서 "어떤 업무 동작이 어떤 대상에 대해 어떤 오류 코드로 끝났는지"를 알 수 없다.

## 3. 구조

```mermaid
classDiagram
  class Command {
    <<interface>>
    +targetId
    +execute(context) Promise
  }
  class CommandBus {
    -uow
    -clock
    -logger
    +execute(command, user) Promise
  }
  Command <|.. CreateRentalCommand
  Command <|.. ApproveRentalCommand
  Command <|.. RejectRentalCommand
  Command <|.. CancelRentalCommand
  Command <|.. PickupRentalCommand
  Command <|.. ReturnRentalCommand
  Command <|.. CreateEquipmentCommand
  Command <|.. UpdateEquipmentCommand
  Client_app_js --> Command : 생성
  Client_app_js --> CommandBus : execute 요청
  CommandBus --> Command : execute(uow, clock, user)
  ApproveRentalCommand ..> UnitOfWork : Receiver
```

| 참여 요소 | 역할 |
|---|---|
| Command (`ApproveRentalCommand` 등 8개) | 대상 id·입력을 보관하고 `execute(context)`에서 업무 처리 |
| Invoker (`CommandBus`) | `uow`·`clock`·`user`를 담은 context를 만들어 실행, 결과·오류 코드·소요 시간 로그 |
| Receiver (`UnitOfWork`·저장소, 상태 객체) | 실제 데이터 변경 |
| Client (`app.js` 라우트) | 입력 확인 → 명령 생성 → `bus.execute` → 응답 |

## 4. 핵심 코드
```js
// 적용 후 — 라우트는 3줄
app.post('/api/rentals/:id/approve', authenticate, requireAdmin, wrap(async (req, res) => {
  const status = await bus.execute(new ApproveRentalCommand(req.params.id), { user: req.user });
  res.json({ id: req.params.id, status });
}));

// CommandBus — 모든 명령 공통 처리
async execute(command, { user }) {
  const context = { uow: this.uow, clock: this.clock, user };
  try { const r = await command.execute(context); this.#log('ok', ...); return r; }
  catch (e) { this.#log(e.code || 'ERROR', ...); throw e; }
}
```
서버 로그 예: `[command] ApproveRentalCommand target=r1 user=admin result=PERIOD_CONFLICT 12ms`

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| `app.js` 줄 수 (wc -l) | 315 | **168** |
| `app.js`의 `uow.run` 호출 | 8 | **0** |
| 업무 처리 실행 방법 | HTTP 요청만 가능 | 명령 객체를 직접 실행 가능 |
| 실행 로그 | 없음 | 모든 명령 1곳에서 (이름·대상·사용자·결과·시간) |
| 현재 시각 | 라우트마다 `clock()` | context로 주입 → 테스트에서 고정 가능 |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 에뮬레이터, 기존 테스트 | `npm test` | 리팩터링 전과 같은 응답 (97개) | 통과 |
| 메모리 UoW, 시각 고정 | 명령 4개를 HTTP 없이 순서대로 실행 | 신청→승인→대여 중→반납, 이력 4개, updatedAt = 고정 시각 | 통과 |
| 신청 1건 | 다른 사용자로 취소 명령 | 403 FORBIDDEN, 상태 유지 | 통과 |
| 승인된 신청 | 같은 승인 명령 객체를 다시 실행 | 409 INVALID_STATE, 예약 수 1 유지 | 통과 |
| 성공 1건, 실패 1건 | 로그 확인 | `CreateRentalCommand ... result=ok`, `CancelRentalCommand ... result=FORBIDDEN` | 통과 |
| 가짜 명령 | `bus.execute` | context에 uow·clock·user 전달 | 통과 |
| **합계** | | | **102개 통과** (이전 97 + 신규 5) |

## 7. 장점과 한계
- **장점**: HTTP와 업무 처리가 분리되어 라우트가 짧아졌고, 명령 단위 테스트와 공통 로그가 가능해졌다.
- **복잡해진 부분**: 파일이 3개 늘었다. 6개 대여 명령에 "조회 → 없으면 404 → 상태 전이 → 이력 추가 → 저장"이라는 같은 흐름이 반복된다. 이 중복은 다음 Template Method 단계에서 공통 골격으로 묶는다.
- **한계**: 실행 취소(undo)·재실행 기록은 구현하지 않았다. 대여 상태는 되돌리기보다 새 상태(취소 등)로 남기는 것이 업무상 맞기 때문이다.
