// Singleton 검증: 몇 번을 호출해도 같은 인스턴스, new 직접 생성은 금지
import { describe, it, expect } from 'vitest';
import FirebaseAdmin from '../../src/infra/FirebaseAdmin.js';

describe('FirebaseAdmin (Singleton)', () => {
  it('getInstance()는 항상 같은 인스턴스를 돌려준다', () => {
    const a = FirebaseAdmin.getInstance();
    const b = FirebaseAdmin.getInstance();
    expect(a).toBe(b);
    expect(a.db).toBe(b.db);
  });

  it('new로 직접 만들 수 없다', () => {
    expect(() => new FirebaseAdmin()).toThrow(/getInstance/);
  });
});
