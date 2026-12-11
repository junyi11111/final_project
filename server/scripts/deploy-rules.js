// firestore.rules 를 Firebase 프로젝트에 배포한다: npm run deploy-rules
// (firebase-tools 로그인 없이 서비스 계정만으로 배포하기 위해 Admin SDK의 Security Rules API 사용)
import { readFile } from 'node:fs/promises';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';

initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
const source = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
const ruleset = await getSecurityRules().releaseFirestoreRulesetFromSource(source);
console.log(`released ruleset ${ruleset.name} (${ruleset.createTime})`);
