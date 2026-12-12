// 업로드 사진 저장소: 서버 디스크에 저장하고 /api/images/... 주소로 제공한다.
// 파일 이름은 무작위(같은 이름 재사용 없음) → 브라우저가 오래 캐시해도 사진 변경이 바로 보인다.
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export const IMAGE_URL_PREFIX = '/api/images/';
const KINDS = new Set(['equipment', 'avatars']);

export class DiskImageStore {
  constructor(dir) { this.dir = path.resolve(dir); }

  /** @returns {Promise<string>} 제공 주소 (예: /api/images/avatars/uuid.webp) */
  async save(kind, buffer, ext) {
    if (!KINDS.has(kind)) throw new Error(`unknown image kind ${kind}`);
    await mkdir(path.join(this.dir, kind), { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    await writeFile(path.join(this.dir, kind, name), buffer, { flag: 'wx' });
    return `${IMAGE_URL_PREFIX}${kind}/${name}`;
  }

  /** 이 저장소가 만든 주소만 삭제 (기본 사진·정적 사진은 무시). 실패해도 요청은 성공으로 둔다 */
  async remove(url) {
    if (typeof url !== 'string' || !url.startsWith(IMAGE_URL_PREFIX)) return;
    const rel = url.slice(IMAGE_URL_PREFIX.length);
    const [kind, name, ...rest] = rel.split('/');
    if (!KINDS.has(kind) || !name || rest.length || !/^[0-9a-f-]{36}\.(webp|png|jpg)$/.test(name)) return;
    await unlink(path.join(this.dir, kind, name)).catch(() => {});
  }
}
