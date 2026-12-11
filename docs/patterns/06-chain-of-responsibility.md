# 06. Chain of Responsibility — 대여 신청 입력 검사 체인

| 항목 | 내용 |
|---|---|
| 적용 기능 | 대여 신청(`POST /api/rentals`) 입력 검사 |
| 위치 | `server/src/domain/rentalRequestChain.js` — `InputHandler`(기본), `RequestIdHandler`, `EquipmentIdHandler`, `DateFormatHandler`, `PeriodHandler`, `PurposeHandler`, `buildRentalRequestChain()` |
| Issue | #22 |

## 1. 문제
```js
// 적용 전 — 라우트 안에 검사 if 9개가 나열됨
if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(requestId)) throw fail(...);
if (typeof equipmentId !== 'string' || !equipmentId) throw fail(...);
if (!DATE_RE.test(startDate || '') || ...) throw fail(...);
if (startDate < todayKST()) throw fail(...);
... (5개 더)
```
- 검사만 따로 테스트할 수 없었다 (HTTP 요청과 에뮬레이터가 필요).
- 검사를 추가·순서 변경하려면 라우트 코드를 고쳐야 했다.
- 오늘 날짜를 실제 시계로 계산해서, 날짜 경계 테스트가 실행 날짜에 따라 달라질 수 있었다.

## 2. 선택 이유와 다른 방법과의 차이
- 입력 하나를 여러 검사가 **차례로** 보고, 하나라도 실패하면 멈춘다. 이것은 Chain of Responsibility가 다루는 "요청을 처리기 사슬에 따라 넘기는" 구조와 같다.
- **검증 라이브러리(zod 등)**: 형식 검사에는 좋다. 하지만 "시작일은 한국 시간 오늘 이후" 같은 업무 규칙과 현재 오류 메시지·코드를 그대로 유지하려면 결국 직접 작성해야 하고, 의존성도 늘어난다.
- **검사 함수 배열 + for문**: 비슷하게 동작한다. 다만 처리기가 값을 다듬어 다음으로 넘기는 것(목적 앞뒤 공백 제거)과 기존 체인 앞에 새 처리기를 붙이는 확장을 클래스 구조로 표현하는 것이 문서화·테스트에 더 명확하다.
- Express의 `authenticate → requireAdmin → 처리` 미들웨어도 같은 원리이며, 이번 적용은 그 원리를 입력 검사에 사용했다.

## 3. 구조
```mermaid
flowchart LR
  B[요청 body] --> H1[RequestIdHandler] --> H2[EquipmentIdHandler] --> H3[DateFormatHandler] --> H4[PeriodHandler<br/>clock 주입] --> H5[PurposeHandler<br/>공백 제거] --> OK[검사 통과 입력]
  H1 -. 실패 .-> E[400 INVALID_INPUT / INVALID_PERIOD]
  H2 -. 실패 .-> E
  H3 -. 실패 .-> E
  H4 -. 실패 .-> E
  H5 -. 실패 .-> E
```

```mermaid
classDiagram
  class InputHandler {
    <<abstract>>
    -next
    +setNext(handler) handler
    +handle(input) input
    #check(input)*
  }
  InputHandler <|-- RequestIdHandler
  InputHandler <|-- EquipmentIdHandler
  InputHandler <|-- DateFormatHandler
  InputHandler <|-- PeriodHandler
  InputHandler <|-- PurposeHandler
  InputHandler --> InputHandler : next
```

| 참여 요소 | 역할 |
|---|---|
| `InputHandler` | `handle()` = 자기 `check()` 후 다음 처리기로 전달. `setNext()`로 연결 |
| 구체 처리기 5개 | 한 가지 검사만 담당. 필요하면 값을 다듬어 반환 |
| `buildRentalRequestChain(clock)` | 체인 조립. 앱의 `clock`을 받아 날짜 검사가 주입된 시각을 사용 |
| Client (`app.js`) | `rentalRequestChain.handle(req.body)` 한 줄 |

## 4. 핵심 코드
```js
handle(input) {
  const checked = this.check(input) ?? input;
  return this.#next ? this.#next.handle(checked) : checked;
}

// 조립
head.setNext(new EquipmentIdHandler()).setNext(new DateFormatHandler())
    .setNext(new PeriodHandler(clock)).setNext(new PurposeHandler());

// 사용 (app.js)
const { requestId, equipmentId, startDate, endDate, purpose } = rentalRequestChain.handle(req.body || {});
```

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| 라우트 안 검사 코드 | if 9개 (약 14줄) | 1줄 |
| `app.js` 줄 수 (wc -l) | 168 | 153 |
| 검사 단독 테스트 | 불가 (HTTP 필요) | 가능 (DB·서버 없이) |
| 오늘 날짜 기준 | 실제 시계 | 주입된 `clock` (고정 날짜로 경계 테스트) |
| 검사 추가 | 라우트 수정 | 처리기 클래스 추가 후 연결 |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 기존 API 테스트(입력 오류 it.each, 7일 경계 포함) | `npm test` | 같은 코드·메시지 | 통과 |
| 시각을 한국 시간 2026-12-20으로 고정 | 올바른 입력 | 통과, 목적 공백 제거 | 통과 |
| 같은 조건 | 잘못된 입력 8가지 (id, 장비, 날짜 형식, 과거, 역순, 8일, 공백 목적, 201자) | 각각 400 + 정해진 코드 | 통과 |
| 여러 값이 동시에 틀림 | 검사 | 첫 처리기(요청 id) 오류만 | 통과 |
| 체인 앞에 새 처리기(일요일 금지) 연결 | 검사 | 새 규칙 적용, 기존 검사 유지 | 통과 |
| **합계** | | | **121개 통과** (이전 110 + 신규 11) |

## 7. 장점과 한계
- **장점**: 검사 하나하나가 이름 있는 클래스가 되어 보고서의 "입력 검증" 항목과 1:1로 대응하고, 날짜 경계를 고정 시각으로 테스트할 수 있게 되었다.
- **복잡해진 부분**: 단순한 if 9개가 클래스 6개가 되었다.
- **한계**: 첫 실패에서 멈추므로 여러 오류를 한 번에 알려 주지 않는다 (화면에서 한 번에 하나씩 안내하는 현재 UX와 맞춰 의도적으로 유지). 장비 등록 입력 검사(`readEquipmentInput`)는 아직 체인으로 바꾸지 않았다.
