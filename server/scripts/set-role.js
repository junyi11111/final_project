// 사용자 역할 지정: npm run set-role -- <email> <admin|user>
// 관리자 권한은 클라이언트에서 바꿀 수 없고(Rules), 이 스크립트로만 지정한다.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const [email, role] = process.argv.slice(2);
if (!email || !['admin', 'user'].includes(role)) {
  console.error('사용법: npm run set-role -- <email> <admin|user>');
  process.exit(1);
}
initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
const user = await getAuth().getUserByEmail(email);
await getFirestore().collection('users').doc(user.uid).set(
  { email, role, displayName: user.displayName || email.split('@')[0], createdAt: Timestamp.now() },
  { merge: true },
);
console.log(`${email} (${user.uid}) → role=${role}`);
