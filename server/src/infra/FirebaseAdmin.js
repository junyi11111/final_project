// [Singleton 패턴] Firebase Admin SDK 연결을 프로세스 전체에서 하나만 만든다.
// - 서버(app.js), 운영 스크립트(seed/set-role/deploy-rules), 테스트가 모두 같은 인스턴스를 사용
// - 에뮬레이터 여부에 따른 인증 방식 분기도 이 한곳에서만 처리
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getSecurityRules } from 'firebase-admin/security-rules';

export default class FirebaseAdmin {
  static #instance = null;
  static #creating = false;

  #app;

  constructor() {
    if (!FirebaseAdmin.#creating) {
      throw new Error('FirebaseAdmin은 new 대신 FirebaseAdmin.getInstance()로 사용하세요.');
    }
    // 에뮬레이터(테스트)에서는 서비스 계정 없이 접속한다
    const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
    this.#app = initializeApp({
      ...(usingEmulator ? {} : { credential: applicationDefault() }),
      projectId: process.env.FIREBASE_PROJECT_ID,
    });
  }

  static getInstance() {
    if (!FirebaseAdmin.#instance) {
      FirebaseAdmin.#creating = true;
      try {
        FirebaseAdmin.#instance = new FirebaseAdmin();
      } finally {
        FirebaseAdmin.#creating = false;
      }
    }
    return FirebaseAdmin.#instance;
  }

  get db() { return getFirestore(this.#app); }
  get auth() { return getAuth(this.#app); }
  get securityRules() { return getSecurityRules(this.#app); }
}
