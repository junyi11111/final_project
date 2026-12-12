// 사진 업로드 API (물품 사진: 관리자 / 프로필 사진: 본인)
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {
  startServer, resetEmulators, createUser, seedEquipment, client, getDoc, UPLOAD_DIR,
} from './helpers.js';

// 1×1 픽셀 PNG / 가짜 webp 헤더
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const png = `data:image/png;base64,${PNG}`;
const webp = `data:image/webp;base64,${Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(20)]).toString('base64')}`;
const fileOf = (url) => path.join(UPLOAD_DIR, url.replace('/api/images/', ''));

let server;
let admin;
let alice;
let asAdmin;
let asAlice;
let anon;

beforeAll(async () => { server = await startServer(); });
afterAll(() => server.close());
beforeEach(async () => {
  await resetEmulators();
  [admin, alice] = await Promise.all([createUser('admin@test.dev', { role: 'admin' }), createUser('alice@test.dev')]);
  asAdmin = client(server.base, admin.token);
  asAlice = client(server.base, alice.token);
  anon = client(server.base, null);
  await seedEquipment('chair', { imageUrl: '/images/equipment/chair.webp' });
});

describe('물품 사진', () => {
  it('관리자가 올리면 파일이 저장되고 imageUrl이 바뀌며, 주소로 사진을 받을 수 있다', async () => {
    const res = await asAdmin('PUT', '/api/equipment/chair/image', { image: png });
    expect(res.status).toBe(200);
    expect(res.body.imageUrl).toMatch(/^\/api\/images\/equipment\/[0-9a-f-]{36}\.png$/);
    expect((await getDoc('equipment', 'chair')).imageUrl).toBe(res.body.imageUrl);
    expect(existsSync(fileOf(res.body.imageUrl))).toBe(true);

    const img = await fetch(server.base + res.body.imageUrl);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(img.headers.get('cache-control')).toContain('immutable');
  });

  it('사진을 바꾸면 예전 업로드 파일은 지워진다 (기본 정적 사진은 그대로)', async () => {
    const first = (await asAdmin('PUT', '/api/equipment/chair/image', { image: png })).body.imageUrl;
    const second = (await asAdmin('PUT', '/api/equipment/chair/image', { image: webp })).body.imageUrl;
    expect(second).toMatch(/\.webp$/);
    expect(existsSync(fileOf(first))).toBe(false);
    expect(existsSync(fileOf(second))).toBe(true);
  });

  it('일반 사용자 403, 비로그인 401, 없는 물품 404 — 실패 시 파일이 남지 않는다', async () => {
    const before = readdirSync(path.join(UPLOAD_DIR, 'equipment'), { withFileTypes: false }).length;
    expect((await asAlice('PUT', '/api/equipment/chair/image', { image: png })).status).toBe(403);
    expect((await anon('PUT', '/api/equipment/chair/image', { image: png })).status).toBe(401);
    expect((await asAdmin('PUT', '/api/equipment/nope/image', { image: png })).status).toBe(404);
    expect(readdirSync(path.join(UPLOAD_DIR, 'equipment')).length).toBe(before);
    expect((await getDoc('equipment', 'chair')).imageUrl).toBe('/images/equipment/chair.webp');
  });

  it('사진이 아닌 파일·형식 위장·너무 큰 파일은 거절', async () => {
    const cases = [
      [undefined, 400],
      ['data:text/html;base64,PGgxPg==', 400],
      [`data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`, 400], // 이름만 png
      [`data:image/png;base64,${Buffer.alloc(800 * 1024).toString('base64')}`, 413], // 700KB 초과
    ];
    for (const [image, status] of cases) {
      expect((await asAdmin('PUT', '/api/equipment/chair/image', { image })).status).toBe(status);
    }
    const huge = await asAdmin('PUT', '/api/equipment/chair/image', { image: `data:image/png;base64,${'A'.repeat(1.2 * 1024 * 1024)}` });
    expect(huge.status).toBe(413);
    expect(huge.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('사진 경로가 아닌 일반 API는 여전히 작은 본문만 허용 (20KB)', async () => {
    const res = await asAdmin('POST', '/api/equipment', { name: '의자', category: '생활', description: 'x'.repeat(30 * 1024) });
    expect(res.status).toBe(413);
  });
});

describe('프로필 사진', () => {
  it('본인 사진 등록 → 변경 → 기본 사진으로 되돌리기, 예전 파일 정리', async () => {
    const a = await asAlice('PUT', '/api/me/avatar', { image: png });
    expect(a.status).toBe(200);
    expect((await getDoc('users', alice.uid)).photoURL).toBe(a.body.photoURL);
    const b = await asAlice('PUT', '/api/me/avatar', { image: webp });
    expect(existsSync(fileOf(a.body.photoURL))).toBe(false);

    const reset = await asAlice('DELETE', '/api/me/avatar');
    expect(reset.status).toBe(200);
    expect((await getDoc('users', alice.uid)).photoURL).toBeNull();
    expect(existsSync(fileOf(b.body.photoURL))).toBe(false);
  });

  it('다른 사람의 사진은 바꿀 수 없다 (항상 토큰의 본인 문서만 변경), 비로그인 401', async () => {
    await asAlice('PUT', '/api/me/avatar', { image: png, uid: admin.uid });
    expect((await getDoc('users', admin.uid)).photoURL).toBeUndefined();
    expect((await anon('PUT', '/api/me/avatar', { image: png })).status).toBe(401);
  });

  it('저장소 밖 경로를 지우려는 시도는 무시된다', async () => {
    const { DiskImageStore } = await import('../src/infra/DiskImageStore.js');
    const store = new DiskImageStore(UPLOAD_DIR);
    await expect(store.remove('/api/images/../../etc/passwd')).resolves.toBeUndefined();
    await expect(store.remove('/api/images/avatars/../../x.png')).resolves.toBeUndefined();
  });
});
