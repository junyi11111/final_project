// 업로드 이미지 검사 (순수 함수)
// 화면이 줄여서 보낸 data URL(webp·jpeg·png)만 받는다. 형식은 앞부분 표시가 아니라 실제 파일 바이트로 확인한다.
import { fail } from './errors.js';

export const MAX_IMAGE_BYTES = 700 * 1024;

const SIGNATURES = [
  { ext: 'webp', test: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  { ext: 'png', test: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'jpg', test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
];

/** @returns {{ buffer: Buffer, ext: 'webp'|'png'|'jpg' }} */
export function parseImageDataUrl(value) {
  if (typeof value !== 'string') throw fail(400, 'INVALID_IMAGE', '사진 파일을 선택해 주세요.');
  const m = /^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!m) throw fail(400, 'INVALID_IMAGE', 'webp·jpg·png 사진만 올릴 수 있습니다.');
  const buffer = Buffer.from(m[2], 'base64');
  if (buffer.length > MAX_IMAGE_BYTES) throw fail(413, 'IMAGE_TOO_LARGE', '사진이 너무 큽니다. (최대 700KB)');
  const kind = SIGNATURES.find((s) => s.test(buffer));
  if (!kind) throw fail(400, 'INVALID_IMAGE', '사진 파일이 아니거나 손상된 파일입니다.');
  return { buffer, ext: kind.ext };
}
