# 02. Repository + Unit of Work — 데이터 접근 분리

| 항목 | 내용 |
|---|---|
| 적용 기능 | 대여 신청·승인·거절·취소·수령·반납, 장비 등록·수정, 인증 시 프로필 조회 |
| 위치 | `server/src/repositories/firestore.js` — `FirestoreRentalRepository`, `FirestoreEquipmentRepository`, `FirestoreUserRepository`, `FirestoreUnitOfWork` |
| | `server/src/repositories/memory.js` — `InMemoryUnitOfWork` (테스트용, 같은 인터페이스) |
| | `server/src/app.js` — `createApp({ uow, verifyToken, clock })`, `server/src/compose.js` — 운영 구성 |
| Issue | #14 |

## 1. 문제
적용 전에는 모든 라우트 핸들러가 Firestore API를 직접 다뤘다.

```js
// 적용 전 (승인 API 일부)
const rentalRef = db.collection('rentals').doc(req.params.id);
await db.runTransaction(async (tx) => {
  const snap = await tx.get(rentalRef);
  ...
  const same = await tx.get(db.collection('rentals').where('equipmentId', '==', rental.equipmentId));
  ...
  tx.update(rentalRef, { status: 'APPROVED', history: FieldValue.arrayUnion({...}) });
  tx.update(equipmentRef, { reservedCount: FieldValue.increment(1) });
});
```

- 업무 규칙("신청 상태에서만 승인", "기간 겹침 금지")과 저장 방식(컬렉션 경로, `tx.get`, `FieldValue`, `Timestamp`)이 한 함수에 섞여 있다.
- 규칙을 확인하려면 **항상 실제 DB(또는 에뮬레이터)가 필요**했다.
- 안내문 검증 항목 **"처리 도중 오류: 여러 데이터를 바꾸는 중 저장 실패 → 일부만 반영되지 않음"**을 재현할 방법이 없었다.

## 2. 선택 이유와 다른 방법과의 차이
- **Repository**는 "데이터를 어디에 어떻게 저장하는가"를 컬렉션처럼 다루는 객체(`findById`, `findByEquipment`, `update`) 뒤로 숨긴다. 업무 코드는 저장소가 Firestore인지 메모리인지 알 필요가 없다.
- 승인처럼 **신청과 장비를 함께 바꾸는 작업**은 하나의 트랜잭션으로 묶여야 한다. 그래서 저장소들을 한 트랜잭션에 묶어 주는 **Unit of Work(`run(work)`)**를 함께 두었다. `work`가 예외를 던지면 전부 취소된다.
- **DAO 함수 모음(`getRental(tx, id)`)**만 쓰면: 트랜잭션 객체를 계속 넘겨야 하고, 메모리 구현으로 바꿔 끼울 하나의 인터페이스가 생기지 않는다.
- **Firestore 모킹 라이브러리**를 쓰면: Firestore API 모양에 테스트가 묶인다. Repository는 우리 도메인 언어(`findByUserAndEquipment`)로 된 인터페이스라서 구현을 바꿔도 테스트가 그대로다.

## 3. 구조

```mermaid
classDiagram
  class UnitOfWork {
    <<interface>>
    +run(work) Promise
    +readOnly() Repositories
  }
  class FirestoreUnitOfWork { -db +run(work) +readOnly() }
  class InMemoryUnitOfWork { -store +run(work) +readOnly() +failOnWrite(op) +snapshot() }
  UnitOfWork <|.. FirestoreUnitOfWork
  UnitOfWork <|.. InMemoryUnitOfWork

  class RentalRepository {
    <<interface>>
    +findById(id)
    +findByEquipment(equipmentId)
    +findByUserAndEquipment(userId, equipmentId)
    +create(id, data)
    +update(id, patch)
  }
  class FirestoreRentalRepository
  class MemoryRentalRepository
  RentalRepository <|.. FirestoreRentalRepository
  RentalRepository <|.. MemoryRentalRepository
  FirestoreUnitOfWork --> FirestoreRentalRepository : 트랜잭션마다 생성
  InMemoryUnitOfWork --> MemoryRentalRepository : 복사본마다 생성
  createApp --> UnitOfWork : 주입받아 사용
  compose_js --> FirestoreUnitOfWork : 운영
  tests --> InMemoryUnitOfWork : 단위 테스트
```

| 참여 요소 | 역할 |
|---|---|
| `RentalRepository` 등 | 컬렉션 하나의 조회·생성·수정. Firestore `Timestamp` ↔ `Date` 변환을 내부에서 처리 |
| `FirestoreUnitOfWork` | `db.runTransaction` 안에서 저장소들을 만들어 `work`에 전달. 예외 시 트랜잭션 전체 취소 |
| `InMemoryUnitOfWork` | 복사본에서 작업하고 성공 시에만 반영(commit). 실행을 한 줄로 세워 트랜잭션 직렬화를 흉내. `failOnWrite()`로 저장 실패 주입 |
| `createApp` | 업무 규칙. 저장소 메서드만 호출하고, 어떤 구현인지는 주입으로 결정 |

## 4. 핵심 코드
```js
// 적용 후 (승인 API 일부) — server/src/app.js
await uow.run(async ({ rentals, equipment }) => {
  const rental = await rentals.findById(req.params.id);
  ...
  const same = await rentals.findByEquipment(rental.equipmentId);
  ...
  rentals.update(rental.id, { status: 'APPROVED', history: [...rental.history, entry] });
  equipment.update(item.id, { reservedCount: (item.reservedCount || 0) + 1 });
});
```
`FieldValue.increment` 대신 트랜잭션 안에서 읽은 값에 1을 더한다. 트랜잭션이 읽은 문서가 바뀌면 Firestore가 재시도하므로 동시 요청에서도 안전하다(동시 승인 테스트로 확인).

## 5. 적용 전·후
| | 적용 전 | 적용 후 |
|---|---|---|
| app.js의 Firestore API 사용 | `db.collection`, `tx.get`, `FieldValue`, `Timestamp` 다수 | **0** (import 없음) |
| 업무 규칙 테스트 | 에뮬레이터 필수 | 메모리 구현으로 DB 없이 가능 |
| "처리 도중 오류" 테스트 | 불가 | 실제 Firestore·메모리 둘 다 가능 |
| 저장소 교체 | 전체 수정 | `compose.js` 한 줄 |

## 6. 검증
| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과 |
|---|---|---|---|
| 에뮬레이터, 기존 테스트 | `npm test` | 리팩터링 전 55개 그대로 통과 | 통과 |
| 신청 1건(REQUESTED), 장비 저장 시 실패하도록 감싼 **실제 Firestore** 트랜잭션 | 관리자 승인 | 500, 신청은 REQUESTED·이력 1개 그대로, 장비 reservedCount 0 | 통과 |
| 같은 조건 | 사용자 신청 | 500, 신청 문서 0개, 장비 requestCount 0 | 통과 |
| 메모리 UoW, 대여 중(RENTED) 1건 | 반납 중 장비 저장 실패 주입 | 500, 상태 RENTED·currentRentalId·rentCount 유지 | 통과 |
| 메모리 UoW | 작업 중 예외 | 생성·수정 모두 미반영 | 통과 |
| 메모리 UoW | 같은 사용자의 겹치는 신청 2개 동시 전송 | 201 + 409, 1건만 저장 | 통과 |
| **합계** | | | **62개 통과** (기존 55 + 신규 7) |

## 7. 장점과 한계
- **장점**: 업무 코드에서 저장 기술이 사라졌다. 안내문의 "처리 도중 오류" 항목을 실제 트랜잭션으로 검증할 수 있게 되었다.
- **복잡해진 부분**: 파일과 클래스가 늘었다. 메모리 구현은 Firestore의 모든 동작(쿼리 연산자, 트랜잭션 재시도)을 똑같이 흉내 내지 않는다. 그래서 동시성·Rules는 에뮬레이터 통합 테스트로 계속 확인한다.
- **한계**: 저장소 메서드는 "읽기 먼저, 쓰기 나중" 순서로 호출해야 한다(Firestore 트랜잭션 제약). 아직은 이 순서를 코드 구조가 아니라 규칙으로만 지키고 있다. 이후 Template Method 단계에서 구조로 강제한다.
