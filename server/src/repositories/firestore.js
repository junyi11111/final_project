// [Repository 패턴 + Unit of Work] Firestore 구현
// 업무 코드는 컬렉션 경로·트랜잭션 API·Timestamp를 몰라도 되도록, 저장소 메서드로만 데이터에 접근한다.
// 모든 메서드는 "읽기 먼저, 쓰기는 나중" 규칙(Firestore 트랜잭션 제약)을 지키는 순서로 호출해야 한다.
import { Timestamp } from 'firebase-admin/firestore';

// Firestore 값(Timestamp) → 도메인 값(Date)
function toDomain(snap) {
  if (!snap.exists) return null;
  const data = snap.data();
  const out = { id: snap.id };
  for (const [key, value] of Object.entries(data)) {
    if (value instanceof Timestamp) out[key] = value.toDate();
    else if (key === 'history' && Array.isArray(value)) {
      out[key] = value.map((h) => ({ ...h, at: h.at instanceof Timestamp ? h.at.toDate() : h.at }));
    } else out[key] = value;
  }
  return out;
}

// 도메인 객체에서 문서 id 필드를 빼고 저장
function toStored(data) {
  const { id: _id, ...rest } = data;
  return rest;
}

class FirestoreRepository {
  constructor(db, collectionName, tx = null) {
    this.col = db.collection(collectionName);
    this.tx = tx;
  }

  async #get(refOrQuery) {
    return this.tx ? this.tx.get(refOrQuery) : refOrQuery.get();
  }

  async findById(id) {
    return toDomain(await this.#get(this.col.doc(id)));
  }

  async findWhere(filters) {
    let q = this.col;
    for (const [field, value] of Object.entries(filters)) q = q.where(field, '==', value);
    const snap = await this.#get(q);
    return snap.docs.map(toDomain);
  }

  create(id, data) {
    const ref = id ? this.col.doc(id) : this.col.doc();
    this.#requireTx().create(ref, toStored(data));
    return ref.id;
  }

  update(id, patch) {
    this.#requireTx().update(this.col.doc(id), toStored(patch));
  }

  remove(id) {
    this.#requireTx().delete(this.col.doc(id));
  }

  #requireTx() {
    if (!this.tx) throw new Error('쓰기는 UnitOfWork.run() 안에서만 할 수 있습니다.');
    return this.tx;
  }
}

export class FirestoreRentalRepository extends FirestoreRepository {
  constructor(db, tx) { super(db, 'rentals', tx); }
  findByEquipment(equipmentId) { return this.findWhere({ equipmentId }); }
  findByUserAndEquipment(userId, equipmentId) { return this.findWhere({ equipmentId, userId }); }
}

export class FirestoreEquipmentRepository extends FirestoreRepository {
  constructor(db, tx) { super(db, 'equipment', tx); }
}

export class FirestoreUserRepository extends FirestoreRepository {
  constructor(db, tx) { super(db, 'users', tx); }
}

export class FirestoreQuestionRepository extends FirestoreRepository {
  constructor(db, tx) { super(db, 'questions', tx); }
}

// 하나의 Firestore 트랜잭션 안에서 여러 저장소를 함께 사용한다.
// work가 예외를 던지면 트랜잭션 전체가 취소되어 어떤 쓰기도 반영되지 않는다.
export class FirestoreUnitOfWork {
  constructor(db) { this.db = db; }

  run(work) {
    return this.db.runTransaction((tx) => work({
      rentals: new FirestoreRentalRepository(this.db, tx),
      equipment: new FirestoreEquipmentRepository(this.db, tx),
      users: new FirestoreUserRepository(this.db, tx),
      questions: new FirestoreQuestionRepository(this.db, tx),
    }));
  }

  // 트랜잭션 없이 읽기만 할 때 (예: 인증 시 프로필 조회)
  readOnly() {
    return {
      rentals: new FirestoreRentalRepository(this.db),
      equipment: new FirestoreEquipmentRepository(this.db),
      users: new FirestoreUserRepository(this.db),
      questions: new FirestoreQuestionRepository(this.db),
    };
  }
}
