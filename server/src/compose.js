// 실제 운영 구성: Firestore 저장소 + Firebase Auth 토큰 검증으로 앱을 조립한다
import FirebaseAdmin from './infra/FirebaseAdmin.js';
import { FirestoreUnitOfWork } from './repositories/firestore.js';
import { createApp } from './app.js';
import { DiskImageStore } from './infra/DiskImageStore.js';
import os from 'node:os';
import path from 'node:path';

export function buildApp({ logger = console } = {}) {
  const { db, auth } = FirebaseAdmin.getInstance();
  return createApp({
    uow: new FirestoreUnitOfWork(db),
    verifyToken: (token) => auth.verifyIdToken(token),
    logger,
    // 업로드 사진 폴더: 저장소(git) 밖. 배포 서버는 ~/rental-uploads
    imageStore: new DiskImageStore(process.env.UPLOAD_DIR || path.join(os.homedir(), 'rental-uploads')),
  });
}
