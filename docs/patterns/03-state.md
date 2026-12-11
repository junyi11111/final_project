# 03. State — 대여 상태별 허용 동작

| 항목 | 내용 |
|---|---|
| 적용 기능 | 대여 신청의 승인·거절·취소·수령·반납 가능 여부, 중복 신청·기간 겹침 판단, 장비 예약 수 계산 |
| 위치 | `server/src/domain/rentalState.js` — `RentalState`(기본), `RequestedState`, `ApprovedState`, `RentedState`, `ReturnedState`, `CancelledState`, `RejectedState`, `stateOf()` |
| 사용처 | `server/src/app.js`의 신청·승인·거절·취소·수령·반납 API |
| Issue | #16 |

## 1. 문제
```js
// 적용 전 — 라우트마다 상태 조건을 직접 작성 (6곳)
if (rental.status !== 'REQUESTED')
  throw fail(409, 'INVALID_STATE', `신청 상태에서만 승인할 수 있습니다. (현재: ${rental.status})`);
...
if (!['REQUESTED', 'APPROVED'].includes(rental.status)) ...           // 취소
['REQUESTED', 'APPROVED', 'RENTED'].includes(r.status)                // 중복 신청 검사
['APPROVED', 'RENTED'].includes(r.status)                             // 기간 겹침 검사
if (rental.status === 'APPROVED') reservedCount - 1                   // 취소 시 예약 수
```
- "어떤 상태에서 무엇을 할 수 있는가"라는 **하나의 규칙**이 6개 라우트와 3개의 상태 목록에 흩어져 있었다.
- 예를 들어 '연체' 상태를 추가하면 모든 라우트와 목록을 찾아 고쳐야 하고, 하나라도 빠뜨리면 종료 상태에서 승인되는 식의 버그가 생긴다.
- 예약 수 증감 규칙(승인 +1, 승인 상태에서 취소 -1, 반납 -1)도 라우트마다 따로 계산했다.

## 2. 선택 이유와 다른 방법과의 차이
- 안내문의 핵심 요구가 **"누가 어떤 상태에서 어떤 조건으로 실행할 수 있는지 정하고, 허용하지 않은 변경은 거절"**이다. 상태에 따라 같은 동작(승인)의 결과가 달라지는 상황은 State 패턴이 다루는 문제다.
- **전이표 객체(`{REQUESTED: {approve: 'APPROVED'}}`)만 쓰는 방법**: 다음 상태는 표현할 수 있다. 하지만 상태가 가진 성질(진행 중인가, 장비를 점유하는가)과 거절 메시지를 함께 담기 어렵고, 결국 바깥에 `if`가 다시 생긴다.
- **switch 문**: 동작마다 switch가 하나씩 필요하다. 새 상태를 추가할 때 모든 switch를 고쳐야 하는 문제는 그대로다.
- State 패턴에서는 **기본 클래스가 모든 동작을 거절**하고 각 상태는 허용 동작만 재정의한다. 종료 상태(반납·취소·거절)는 아무것도 재정의하지 않으므로, 구조상 어떤 동작도 허용되지 않는다.

## 3. 구조

```mermaid
stateDiagram-v2
  [*] --> REQUESTED : 신청(사용자)
  REQUESTED --> APPROVED : approve(관리자)
  REQUESTED --> REJECTED : reject(관리자)
  REQUESTED --> CANCELLED : cancel(본인)
  APPROVED --> CANCELLED : cancel(본인)
  APPROVED --> RENTED : pickup(관리자)
  RENTED --> RETURNED : return(관리자)
  RETURNED --> [*]
  CANCELLED --> [*]
  REJECTED --> [*]
```

```mermaid
classDiagram
  class RentalState {
    <<abstract>>
    +code
    +label
    +active
    +holdsEquipment
    +approve() 거절
    +reject() 거절
    +cancel() 거절
    +pickup() 거절
    +return() 거절
    +reservationDelta(next) int
  }
  RentalState <|-- RequestedState : approve·reject·cancel 허용
  RentalState <|-- ApprovedState : cancel·pickup 허용
  RentalState <|-- RentedState : return 허용
  RentalState <|-- ReturnedState
  RentalState <|-- CancelledState
  RentalState <|-- RejectedState
  app_js ..> RentalState : stateOf(rental.status).approve()
```

| 참여 요소 | 역할 |
|---|---|
| `RentalState` (Context가 위임하는 상태의 공통 인터페이스) | 모든 동작의 기본 구현 = 409 거절. 예약 수 변화량 계산 |
| 구체 상태 6개 | 허용하는 동작만 재정의하고 다음 상태 객체를 반환. `active`·`holdsEquipment` 성질 보유 |
| `stateOf(code)` | 저장된 상태 코드 → 상태 객체 |
| Context (`app.js`의 각 API) | 직접 조건을 검사하지 않고 `current.approve()` 결과(다음 상태)를 저장 |

## 4. 핵심 코드
```js
export class RentalState {
  static holdsEquipment = false;
  approve() { throw this.#reject('신청 상태에서만 승인할 수 있습니다.'); }
  cancel()  { throw this.#reject('대여 시작 전(신청·승인 상태)에만 취소할 수 있습니다.'); }
  ...
  reservationDelta(next) { return Number(next.holdsEquipment) - Number(this.holdsEquipment); }
}

export class ApprovedState extends RentalState {
  static holdsEquipment = true;
  cancel() { return new CancelledState(); }
  pickup() { return new RentedState(); }
}
```
사용 측 (`app.js` 승인 API):
```js
const current = stateOf(rental.status);
const next = current.approve();                 // 허용되지 않으면 여기서 409
...
rentals.update(rental.id, { status: next.code, ... });
equipment.update(item.id, { reservedCount: item.reservedCount + current.reservationDelta(next) });
```

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| app.js의 상태 문자열 리터럴 (grep 측정) | 29개 | **0개** |
| 상태 조건 위치 | 6개 라우트 + 3개 목록 | `rentalState.js` 한 파일 |
| 예약 수 증감 | 라우트마다 +1/-1 직접 작성 | 상태의 `holdsEquipment` 차이로 계산 |
| 새 상태 추가 | 모든 라우트 수정 | 상태 클래스 1개 추가 |
| 응답의 status | 문자열 하드코딩 | 실제 전이된 상태(`next.code`) |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 상태 6개 각각 | 동작 5개 각각 호출 (30가지) | 전이표대로 다음 상태 또는 409 + "현재: 상태" | **30개 통과** |
| 상태 6개 | `active`, `holdsEquipment` 조회 | 진행 중 = 신청·승인·대여 중, 점유 = 승인·대여 중 | 통과 |
| 전이 6가지 | `reservationDelta` | 승인 +1, 승인 취소 -1, 수령 0, 반납 -1, 신청 취소·거절 0 | 통과 |
| 저장값 `'LOST'` | `stateOf` | 오류 | 통과 |
| 에뮬레이터 | API 통합 테스트(허용되지 않은 전이 7가지 포함) | 리팩터링 전과 같은 응답 | 통과 |
| **합계** | `npm test` | | **97개 통과** (이전 62 + 신규 35) |

## 7. 장점과 한계
- **장점**: 상태 규칙이 코드 한 곳에 모였고, 전이표 전체(30가지)를 DB 없이 검사할 수 있다. 보고서의 상태전이도와 코드가 1:1로 대응한다.
- **복잡해진 부분**: 클래스가 7개로 늘었다. 상태 객체는 "상태 변경 가능 여부"만 판단하고, 권한(누가)과 장비 조건(기간 겹침·반납 여부)은 아직 라우트에 있다. 이 부분은 이후 Command/Template Method 단계에서 정리한다.
- **한계**: `stateOf`가 상태 클래스 목록을 직접 알고 있어 새 상태를 추가할 때 이 목록도 고쳐야 한다. 다음 단계(Factory)에서 등록 방식으로 바꾼다.
