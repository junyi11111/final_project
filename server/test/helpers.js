// 통합 테스트 도우미: Firebase 에뮬레이터(Auth 9099, Firestore 8085)를 대상으로 동작한다.
// 실제 Firebase 프로젝트에는 접근하지 않는다 (projectId가 demo- 로 시작하면 에뮬레이터 전용).
import { Timestamp } from 'firebase-admin/firestore';
import FirebaseAdmin from '../src/infra/FirebaseAdmin.js';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../src/compose.js';

// 업로드 사진은 테스트마다 임시 폴더에 저장한다 (실제 업로드 폴더를 건드리지 않음)
process.env.UPLOAD_DIR ||= mkdtempSync(path.join(os.tmpdir(), 'rental-uploads-'));
export const UPLOAD_DIR = process.env.UPLOAD_DIR;

export const PROJECT = process.env.FIREBASE_PROJECT_ID;
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const PASSWORD = 'test-password';

export const db = () => FirebaseAdmin.getInstance().db;

export async function startServer() {
  return new Promise((resolve) => {
    const server = buildApp({ logger: { info() {} } }).listen(0, '127.0.0.1', () => {
      resolve({ base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() });
    });
  });
}

// 테스트마다 DB·계정을 비워 서로 영향을 주지 않게 한다
export async function resetEmulators() {
  await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}

// 계정 생성 + 프로필 문서 + ID 토큰 발급
export async function createUser(email, { role = 'user', displayName = email.split('@')[0], studentId } = {}) {
  const user = await FirebaseAdmin.getInstance().auth.createUser({ email, password: PASSWORD, displayName });
  await db().collection('users').doc(user.uid).set({ email, displayName, role, createdAt: Timestamp.now(), ...(studentId ? { studentId } : {}) });
  const res = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-key`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }) },
  );
  const { idToken } = await res.json();
  return { uid: user.uid, token: idToken };
}

export async function seedEquipment(id, data = {}) {
  const now = Timestamp.now();
  await db().collection('equipment').doc(id).set({
    name: `장비 ${id}`, category: '촬영', description: '', active: true,
    requestCount: 0, reservedCount: 0, rentCount: 0, rentedCount: 0,
    createdAt: now, updatedAt: now, ...data,
  });
}

export function client(base, token) {
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
}

// 한국 시간 기준 오늘로부터 n일 뒤 (YYYY-MM-DD)
export const day = (n) => new Date(Date.now() + 9 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

let seq = 0;
export const rid = () => `req${Date.now().toString(36)}${(seq++).toString(36)}xx`;

export async function getDoc(col, id) {
  const snap = await db().collection(col).doc(id).get();
  return snap.exists ? snap.data() : null;
}
