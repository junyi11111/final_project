# 09. Factory — 상태 객체·명령 객체 생성 일원화

| 항목 | 내용 |
|---|---|
| 적용 기능 | 저장된 상태 코드 → 상태 객체 생성 / 상태 변경 API(승인·거절·취소·수령·반납)의 명령 생성 |
| 위치 | `server/src/domain/rentalState.js` — `RentalStateFactory` (register / create) |
| | `server/src/commands/RentalCommandFactory.js` — 동작 이름 → 명령 |
| Issue | #29 |

## 1. 문제
```js
// 적용 전 ① — 상태 생성 함수가 클래스 목록을 직접 앎 (패턴 3 문서에 적어 둔 한계)
const STATES = [RequestedState, ApprovedState, RentedState, ...];
export function stateOf(code) { const State = STATES.find(...); return new State(); }

// 적용 전 ② — 생성할 명령만 다른 라우트가 5개
app.post('/api/rentals/:id/approve', authenticate, requireAdmin, wrap(async (req, res) => {
  const status = await bus.execute(new ApproveRentalCommand(req.params.id), { user: req.user });
  res.json({ id: req.params.id, status });
}));
app.post('/api/rentals/:id/reject', ...)   // + 사유 확인
app.post('/api/rentals/:id/cancel', authenticate, ...)   // requireAdmin 없음
...
```
- 새 상태(예: 연체)를 추가하면 상태 클래스뿐 아니라 `stateOf`의 목록도 고쳐야 했다.
- "어떤 동작이 관리자 전용인지"가 5개 라우트의 미들웨어 목록에 흩어져 있어 한눈에 볼 수 없었다.
- 상태 객체를 쓸 때마다 `new`로 새로 만들었다 (내부 값이 없는데도).

## 2. 선택 이유와 다른 방법과의 차이
- **객체를 만드는 책임을 한 곳으로 모으는** 것이 Factory다. 사용하는 쪽(`app.js`, 명령)은 "어떤 코드/동작"인지만 넘기고, 어떤 클래스를 어떻게 만드는지는 모른다.
- 상태 팩토리는 **등록 방식(register)**을 써서 팩토리 코드를 고치지 않고도 상태를 추가할 수 있게 했다 (개방-폐쇄 원칙).
- **switch 문으로 생성**: 생성은 모이지만, 새 상태를 추가할 때 여전히 switch를 고쳐야 한다.
- **Abstract Factory**: 서로 관련된 객체 묶음(예: Firestore용/메모리용 저장소 세트)을 바꿀 때 쓴다. 여기서는 "코드 하나 → 객체 하나"라서 단순 Factory로 충분하다. 저장소 세트 교체는 이미 `UnitOfWork` 주입(패턴 2)으로 하고 있다.

## 3. 구조
```mermaid
classDiagram
  class RentalStateFactory {
    -registry: Map
    +register(StateClasses)
    +create(code) RentalState
    +codes()
  }
  class RentalCommandFactory {
    -ACTIONS
    +supports(action)
    +isAdminOnly(action)
    +create(action, id, body) Command
  }
  RentalStateFactory --> RentalState : 코드별 1개 생성·재사용
  RentalCommandFactory --> ApproveRentalCommand
  RentalCommandFactory --> RejectRentalCommand
  RentalCommandFactory --> CancelRentalCommand
  RentalCommandFactory --> PickupRentalCommand
  RentalCommandFactory --> ReturnRentalCommand
  app_js --> RentalCommandFactory : POST /api/rentals/id/action
  class Commands["명령들"]
  Commands --> RentalStateFactory : stateOf(code)
```

| 동작 | 관리자 전용 | 추가 확인 | 만드는 명령 |
|---|---|---|---|
| approve | O | - | `ApproveRentalCommand` |
| reject | O | 사유 필수(400) | `RejectRentalCommand` |
| cancel | X (본인 확인은 명령 안) | - | `CancelRentalCommand` |
| pickup | O | - | `PickupRentalCommand` |
| return | O | - | `ReturnRentalCommand` |

## 4. 핵심 코드
```js
// 상태: 클래스가 등록되면 팩토리는 수정 없이 사용 가능
RentalStateFactory.register(RequestedState, ApprovedState, RentedState, ReturnedState, CancelledState, RejectedState);
export const stateOf = (code) => RentalStateFactory.create(code);

// 라우트 5개 → 1개
app.post('/api/rentals/:id/:action',
  (req, res, next) => next(RentalCommandFactory.supports(req.params.action) ? undefined : 'route'), // 모르는 동작 → 404
  authenticate,
  (req, res, next) => (RentalCommandFactory.isAdminOnly(req.params.action) ? requireAdmin(req, res, next) : next()),
  wrap(async (req, res) => {
    const command = RentalCommandFactory.create(req.params.action, req.params.id, req.body);
    res.json({ id: req.params.id, status: await bus.execute(command, { user: req.user }) });
  }));
```
`supports()`는 `Object.hasOwn`을 써서 `toString`·`__proto__` 같은 기본 속성 이름이 동작으로 인식되지 않게 했다.

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| 상태 변경 라우트 | 5개 | **1개** |
| `app.js` 줄 수 (wc -l) | 153 | 135 |
| 관리자 전용 여부 | 5개 라우트의 미들웨어에 흩어짐 | 표 1개 |
| 새 상태 추가 | 클래스 + `stateOf` 목록 수정 | 클래스 작성 + `register` 한 줄 |
| 상태 객체 생성 | 쓸 때마다 `new` | 코드별 1개 재사용 |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 기존 API 테스트(권한 403, 잘못된 전이 409, 거절 사유 400 등) | `npm test` | 응답 변화 없음 | 통과 |
| 팩토리 | 6개 코드 생성, 같은 코드 두 번 생성 | 코드 일치, 같은 객체 | 통과 |
| 테스트용 새 상태 `OVERDUE_TEST` 등록 | 생성·반납 전이·예약 수 | 팩토리 수정 없이 동작, 반납 가능, 예약 -1, 승인은 409 | 통과 |
| 중복 코드·잘못된 클래스·모르는 코드 | 등록·생성 | 오류 | 통과 |
| 명령 팩토리 | 동작 5개 | 올바른 명령 클래스·관리자 여부, 거절 사유 공백 다듬기·빈 사유 400 | 통과 |
| `delete`, `toString`, `__proto__` | `supports` | false | 통과 |
| 에뮬레이터 API | `/delete`(비로그인), `/toString`(사용자) | 404 | 통과 |
| 같은 조건 | 일반 사용자가 `/approve` | 403, 상태 유지 | 통과 |
| **합계** | | | **132개 통과** (이전 121 + 신규 11) |

## 7. 장점과 한계
- **장점**: 패턴 3에서 남긴 한계(상태 목록 하드코딩)를 해결했다. 권한 규칙을 표 하나로 확인할 수 있다.
- **복잡해진 부분**: URL이 `:action` 변수로 바뀌어서, 어떤 주소가 있는지 보려면 팩토리 표를 봐야 한다. 그래서 표를 문서(위)와 코드에 함께 두었다.
- **한계**: 신청 생성(`POST /api/rentals`)과 장비 명령은 입력 형태가 달라 팩토리에 넣지 않았다.
