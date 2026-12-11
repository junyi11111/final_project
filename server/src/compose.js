// 실제 운영 구성: Firestore 저장소 + Firebase Auth 토큰 검증으로 앱을 조립한다
import FirebaseAdmin from './infra/FirebaseAdmin.js';
import { FirestoreUnitOfWork } from './repositories/firestore.js';
import { createApp } from './app.js';

export function buildApp({ logger = console } = {}) {
  const { db, auth } = FirebaseAdmin.getInstance();
  return createApp({
    uow: new FirestoreUnitOfWork(db),
    verifyToken: (token) => auth.verifyIdToken(token),
    logger,
  });
}
