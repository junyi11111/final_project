// 사진 업로드 전 화면에서 줄이기: 큰 사진도 서버 제한(700KB) 안으로, 위치정보(EXIF)는 다시 그리면서 제거된다.
// webp로 만들고, webp 인코딩을 못 하는 브라우저(일부 Safari)는 흰 배경 jpeg로 만든다.

/** 긴 변이 max를 넘지 않게 비율 유지 (순수 함수) */
export function fitSize(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** 가운데를 잘라 정사각형으로 (프로필 사진용, 순수 함수) */
export function centerSquare(width, height) {
  const side = Math.min(width, height)
  return { sx: Math.round((width - side) / 2), sy: Math.round((height - side) / 2), side }
}

export const ACCEPT = 'image/png,image/jpeg,image/webp'

/**
 * @param {File} file
 * @param {{ max: number, square?: boolean }} options
 * @returns {Promise<string>} data URL
 */
export async function resizeImage(file, { max, square = false }) {
  if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('png·jpg·webp 사진만 올릴 수 있습니다.')
  if (file.size > 20 * 1024 * 1024) throw new Error('20MB 이하 사진을 선택해 주세요.')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('사진을 읽지 못했습니다.') })
  const src = square ? centerSquare(bitmap.width, bitmap.height) : { sx: 0, sy: 0, sw: bitmap.width, sh: bitmap.height }
  const sw = square ? src.side : src.sw
  const sh = square ? src.side : src.sh
  const { width, height } = fitSize(sw, sh, max)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, src.sx, src.sy, sw, sh, 0, 0, width, height)
  bitmap.close?.()
  let url = canvas.toDataURL('image/webp', 0.85)
  if (!url.startsWith('data:image/webp')) {
    // webp 미지원: 투명 부분을 흰색으로 채운 jpeg
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    url = canvas.toDataURL('image/jpeg', 0.85)
  }
  if (url.length * 0.75 > 680 * 1024) throw new Error('사진이 너무 큽니다. 다른 사진을 선택해 주세요.')
  return url
}
