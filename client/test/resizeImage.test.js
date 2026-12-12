import { describe, it, expect } from 'vitest'
import { fitSize, centerSquare } from '../src/images/resizeImage.js'

describe('사진 줄이기 계산', () => {
  it('긴 변을 max에 맞추고 비율 유지, 작은 사진은 그대로', () => {
    expect(fitSize(4000, 3000, 800)).toEqual({ width: 800, height: 600 })
    expect(fitSize(1000, 3000, 800)).toEqual({ width: 267, height: 800 })
    expect(fitSize(300, 200, 800)).toEqual({ width: 300, height: 200 })
  })
  it('프로필은 가운데 정사각형', () => {
    expect(centerSquare(4000, 3000)).toEqual({ sx: 500, sy: 0, side: 3000 })
    expect(centerSquare(300, 500)).toEqual({ sx: 0, sy: 100, side: 300 })
  })
})
