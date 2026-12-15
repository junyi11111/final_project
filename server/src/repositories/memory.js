// [Repository 패턴 + Unit of Work] 메모리 구현 (단위 테스트용)
// Firestore 구현과 같은 메서드를 제공한다. run()은 작업용 복사본에서 실행하고
// 성공했을 때만 원본에 반영하므로, 중간에 실패하면 아무것도 저장되지 않는다(트랜잭션과 같은 의미).
// failOnWrite()로 "처리 도중 저장 실패" 상황을 일부러 만들 수 있다.

const clone = (v) => structuredClone(v);
let autoId = 0;

class MemoryRepository {
  constructor(store, name, uow) {
    this.store = store;
    this.name = name;
    this.uow = uow;
  }

  #table() { return (this.store[this.name] ??= {}); }

  async findById(id) {
    const doc = this.#table()[id];
    return doc ? { id, ...clone(doc) } : null;
  }

  async findWhere(filters) {
    return Object.entries(this.#table())
      .filter(([, doc]) => Object.entries(filters).every(([k, v]) => doc[k] === v))
      .map(([id, doc]) => ({ id, ...clone(doc) }));
  }

  create(id, data) {
    this.uow.beforeWrite(`${this.name}.create`);
    const docId = id ?? `auto${++autoId}`;
    if (this.#table()[docId]) throw new Error(`이미 존재하는 문서: ${this.name}/${docId}`);
    const { id: _id, ...rest } = data;
    this.#table()[docId] = clone(rest);
    return docId;
  }

  update(id, patch) {
    this.uow.beforeWrite(`${this.name}.update`);
    const doc = this.#table()[id];
    if (!doc) throw new Error(`없는 문서 수정: ${this.name}/${id}`);
    const { id: _id, ...rest } = patch;
    Object.assign(doc, clone(rest));
  }

  remove(id) {
    this.uow.beforeWrite(`${this.name}.remove`);
    delete this.#table()[id];
  }
}

class MemoryRentalRepository extends MemoryRepository {
  constructor(store, uow) { super(store, 'rentals', uow); }
  findByEquipment(equipmentId) { return this.findWhere({ equipmentId }); }
  findByUserAndEquipment(userId, equipmentId) { return this.findWhere({ equipmentId, userId }); }
}

export class InMemoryUnitOfWork {
  constructor(initial = {}) {
    this.store = clone(initial);
    this.queue = Promise.resolve(); // 작업을 한 번에 하나씩 실행 (트랜잭션 직렬화 흉내)
    this.fault = null;
  }

  // 지정한 쓰기(예: 'equipment.update')가 일어나는 순간 예외를 던진다
  failOnWrite(operation) { this.fault = operation; }

  beforeWrite(operation) {
    if (this.fault === operation) {
      this.fault = null;
      throw new Error(`주입된 저장 실패: ${operation}`);
    }
  }

  #repos(store) {
    return {
      rentals: new MemoryRentalRepository(store, this),
      equipment: new MemoryRepository(store, 'equipment', this),
      users: new MemoryRepository(store, 'users', this),
      questions: new MemoryRepository(store, 'questions', this),
    };
  }

  run(work) {
    const result = this.queue.then(async () => {
      const draft = clone(this.store);
      const value = await work(this.#repos(draft));
      this.store = draft; // 성공했을 때만 반영 (commit)
      return value;
    });
    this.queue = result.catch(() => {});
    return result;
  }

  readOnly() { return this.#repos(this.store); }

  // 테스트에서 저장 결과를 확인할 때 사용
  snapshot() { return clone(this.store); }
}
