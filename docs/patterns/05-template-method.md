# 05. Template Method — 상태 변경 공통 골격

| 항목 | 내용 |
|---|---|
| 적용 기능 | 승인·거절·취소·수령·반납 (신청 상태를 바꾸는 모든 동작) |
| 위치 | `server/src/commands/RentalTransitionCommand.js` — 추상 골격 `execute()`와 훅 메서드 |
| | `server/src/commands/rentalCommands.js` — `ApproveRentalCommand` 등 5개가 훅만 재정의 |
| Issue | #20 |

## 1. 문제
패턴 4(Command) 적용 후, 상태 변경 명령 5개가 거의 같은 흐름을 반복했다.

```js
// 적용 전 — 5개 명령에 반복
return uow.run(async ({ rentals, equipment }) => {
  const rental = await rentals.findById(this.targetId);
  if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');   // 5번 복사
  const next = stateOf(rental.status).pickup();
  ... (명령마다 다른 부분) ...
  rentals.update(rental.id, { status: next.code, updatedAt: now,
    history: [...rental.history, historyEntry(next.code, user.uid, now)] }); // 5번 복사
  ...
});
```
- 이력 기록을 하나라도 빠뜨리면 상태 변경 기록(보고서의 "이력" 요구)이 사라진다.
- Firestore 트랜잭션은 **모든 읽기가 쓰기보다 먼저**여야 한다. 지금까지는 이 순서를 각 명령이 알아서 지켜야 했다 (패턴 2 문서의 한계).

## 2. 선택 이유와 다른 방법과의 차이
- 흐름(순서)은 같고 일부 단계만 다를 때 쓰는 패턴이 Template Method다. 상위 클래스의 `execute()`가 순서를 고정하고, 하위 클래스는 **달라지는 단계(훅)만** 구현한다.
- **공통 함수로 추출(`loadRentalOr404()`, `appendHistory()`)하는 방법**: 중복은 줄지만, 순서는 여전히 각 명령이 지켜야 한다. 호출을 빠뜨려도 막을 수 없다.
- **Strategy(단계를 객체로 주입)**: 단계 5개를 각각 객체로 넘겨야 해서 이 규모에서는 과하다. 상속 관계인 Command 클래스에 바로 적용할 수 있는 Template Method가 더 단순하다.

## 3. 구조

```mermaid
classDiagram
  class RentalTransitionCommand {
    <<abstract>>
    +execute(context) 템플릿 메서드
    #authorize(rental, user)
    #transition(current)* 필수
    #loadRelated(repos, rental, current, next)
    #check(repos, rental, related)
    #extraFields()
    #updateRelated(repos, ctx)
  }
  RentalTransitionCommand <|-- ApproveRentalCommand : transition·loadRelated·check·updateRelated
  RentalTransitionCommand <|-- RejectRentalCommand : transition·extraFields
  RentalTransitionCommand <|-- CancelRentalCommand : authorize·transition·loadRelated·updateRelated
  RentalTransitionCommand <|-- PickupRentalCommand : transition·loadRelated·check·updateRelated
  RentalTransitionCommand <|-- ReturnRentalCommand : transition·loadRelated·updateRelated
```

```mermaid
flowchart LR
  A[신청 조회<br/>없으면 404] --> B[authorize] --> C[transition<br/>State가 판단] --> D[loadRelated] --> E[check]
  E --> F[신청 저장<br/>상태·시각·이력] --> G[updateRelated]
  subgraph 읽기 단계
    A
    B
    C
    D
    E
  end
  subgraph 쓰기 단계
    F
    G
  end
```

| 참여 요소 | 역할 |
|---|---|
| `RentalTransitionCommand.execute()` | 템플릿 메서드. 조회·404·이력 기록·읽기→쓰기 순서를 고정 |
| 훅 메서드 | 기본 동작은 "아무것도 안 함". `transition`만 필수 |
| 구체 명령 5개 | 필요한 훅만 재정의 (거절은 2개, 승인은 4개) |

## 4. 핵심 코드
```js
// 적용 후 — 거절 명령 전체
export class RejectRentalCommand extends RentalTransitionCommand {
  constructor(rentalId, reason) { super(rentalId); this.reason = reason; }
  transition(current) { return current.reject(); }
  extraFields() { return { rejectReason: this.reason.slice(0, 200) }; }
}
```

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| `rentalCommands.js` 줄 수 (wc -l) | 187 | 133 (+ 골격 82) |
| `'신청을 찾을 수 없습니다'` 작성 위치 | 5곳 | **1곳** |
| 이력(`history:`) 작성 위치 | 6곳 (생성 포함) | **2곳** (생성 1 + 골격 1) |
| `rentalCommands.js`의 `uow.run` | 6 | **1** (신청 생성만) |
| 읽기→쓰기 순서 | 명령마다 스스로 지킴 | 골격이 구조로 보장, 테스트로 확인 |
| 거절 명령 | 약 18줄 | 8줄 |

줄 수는 골격 파일을 합치면 오히려 늘었다(187 → 215). 이 패턴의 목적은 줄 수가 아니라, **순서와 이력 기록을 빠뜨릴 수 없게 하는 것**이다.

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 기존 테스트 102개 | `npm test` | 동작 변화 없음 | 통과 |
| 모든 훅을 기록하는 명령 | 실행 | authorize → transition → loadRelated → check → extraFields → updateRelated | 통과 |
| `transition`만 구현한 명령 | 실행 | 상태·updatedAt·이력이 자동 기록 | 통과 |
| `transition` 미구현 | 실행 | 오류 | 통과 |
| `check`에서 거절 | 실행 | 신청 상태 그대로 | 통과 |
| 저장소 호출을 기록하는 UoW | 승인·거절·취소·수령·반납 실행 | 첫 쓰기 이후 읽기 없음 | 통과 (5개 모두) |
| **합계** | | | **110개 통과** (이전 102 + 신규 8) |

## 7. 장점과 한계
- **장점**: 새 상태 변경 동작(예: 연체 처리)을 추가할 때 `transition`과 필요한 훅만 작성하면 되고, 조회·404·이력·순서는 자동으로 지켜진다.
- **복잡해진 부분**: 흐름을 이해하려면 상위 클래스와 하위 클래스를 함께 봐야 한다. 그래서 골격 파일 맨 위에 단계 순서를 주석으로 적었다.
- **한계**: 신청 생성(`CreateRentalCommand`)은 "기존 문서를 읽고 상태를 바꾸는" 흐름이 아니므로 골격을 쓰지 않는다. JavaScript에는 `final`이 없어서 하위 클래스가 `execute()`를 재정의하는 것을 언어 차원에서 막을 수는 없다.
