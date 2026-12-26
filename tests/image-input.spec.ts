import { describe, expect, it } from 'vitest'
import {
  IMAGE_MAX_BYTES,
  IMAGE_URL_MAX_LENGTH,
  dataUrlToBase64,
  emptyImageQueryDraft,
  hasImageQuery,
  hasRegion,
  imageDraftToInput,
  isValidImageBase64,
  isValidImageRegion,
  isValidImageUrl,
  validateImageFile
} from '~/utils/image-input'

describe('validateImageFile', () => {
  it('接受文档声明的图片格式', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/gif', 'image/webp']) {
      expect(validateImageFile({ type, size: 1024 })).toBeNull()
    }
  })

  it('拒绝不支持的格式', () => {
    expect(validateImageFile({ type: 'image/svg+xml', size: 1024 })).toBe('image.unsupported')
    expect(validateImageFile({ type: '', size: 1 })).toBe('image.unsupported')
  })

  it('单张图片不超过 32 MiB', () => {
    expect(validateImageFile({ type: 'image/png', size: IMAGE_MAX_BYTES })).toBeNull()
    expect(validateImageFile({ type: 'image/png', size: IMAGE_MAX_BYTES + 1 })).toBe('image.tooLarge')
  })
})

describe('isValidImageUrl', () => {
  it('接受带主机名的 HTTP(S) 地址', () => {
    expect(isValidImageUrl('https://example.com/a.jpg')).toBe(true)
    expect(isValidImageUrl(' http://example.com/a.jpg?x=1 ')).toBe(true)
    expect(isValidImageUrl('https://example.com:8443/a.png')).toBe(true)
  })

  it('拒绝非 HTTP(S)、缺主机名或带凭据的地址', () => {
    for (const value of ['ftp://example.com/a.jpg', 'not a url', 'https://', 'https://user:pass@example.com/a.jpg', 'https://user@example.com/a.jpg', '']) {
      expect(isValidImageUrl(value)).toBe(false)
    }
  })

  it('地址长度不超过 8192 字符', () => {
    const prefix = 'https://example.com/'
    expect(isValidImageUrl(prefix + 'a'.repeat(IMAGE_URL_MAX_LENGTH - prefix.length))).toBe(true)
    expect(isValidImageUrl(prefix + 'a'.repeat(IMAGE_URL_MAX_LENGTH - prefix.length + 1))).toBe(false)
  })
})

describe('isValidImageBase64', () => {
  it('接受标准字母表的纯 Base64', () => {
    expect(isValidImageBase64('aGVsbG8=')).toBe(true)
    expect(isValidImageBase64('YWJj')).toBe(true)
    expect(isValidImageBase64(' YWJj ')).toBe(true)
  })

  it('拒绝 data: 前缀、非法字符与不完整长度', () => {
    expect(isValidImageBase64('')).toBe(false)
    expect(isValidImageBase64('data:image/png;base64,aGVsbG8=')).toBe(false)
    expect(isValidImageBase64('not base64!')).toBe(false)
    expect(isValidImageBase64('aGVsbG8')).toBe(false)
    expect(isValidImageBase64('====')).toBe(false)
  })
})

describe('hasRegion / isValidImageRegion', () => {
  it('未填写或空对象表示使用整张图片', () => {
    expect(hasRegion(undefined)).toBe(false)
    expect(hasRegion({})).toBe(false)
    expect(isValidImageRegion(undefined)).toBe(true)
    expect(isValidImageRegion({})).toBe(true)
  })

  it('接受 0～1 且满足大小关系的坐标', () => {
    expect(isValidImageRegion({ x_min: 0.1, y_min: 0.2, x_max: 0.9, y_max: 0.8 })).toBe(true)
    expect(isValidImageRegion({ x_min: 0.25 })).toBe(true)
    expect(hasRegion({ x_min: 0.25 })).toBe(true)
  })

  it('允许边界值 0 与 1', () => {
    expect(isValidImageRegion({ x_min: 0, y_min: 0, x_max: 1, y_max: 1 })).toBe(true)
  })

  it('拒绝越界、非有限值与不满足大小关系的坐标', () => {
    expect(isValidImageRegion({ x_min: Number.NaN })).toBe(false)
    expect(isValidImageRegion({ x_min: -0.1 })).toBe(false)
    expect(isValidImageRegion({ x_max: 1.1 })).toBe(false)
    expect(isValidImageRegion({ x_min: 0.8, x_max: 0.2 })).toBe(false)
    expect(isValidImageRegion({ x_min: 1 })).toBe(false)
    expect(isValidImageRegion({ x_max: 0 })).toBe(false)
    expect(isValidImageRegion({ y_min: 0.8, y_max: 0.2 })).toBe(false)
    expect(isValidImageRegion({ y_min: 1 })).toBe(false)
  })
})

describe('dataUrlToBase64', () => {
  it('去掉 data URL 前缀', () => {
    expect(dataUrlToBase64('data:image/png;base64,aGVsbG8=')).toBe('aGVsbG8=')
    expect(dataUrlToBase64('no-comma')).toBe('')
  })
})

describe('imageDraftToInput', () => {
  it('只取当前来源对应的字段，区域只随上传图片发送', () => {
    const region = { x_min: 0.1, y_min: 0.2, x_max: 0.9, y_max: 0.8 }
    const urlDraft = {
      ...emptyImageQueryDraft(),
      source: 'url' as const,
      url: 'https://example.com/a.jpg',
      base64: 'aGVsbG8=',
      region
    }
    expect(imageDraftToInput(urlDraft)).toEqual({ url: 'https://example.com/a.jpg' })

    const fileDraft = {
      ...emptyImageQueryDraft(),
      source: 'base64' as const,
      url: 'https://example.com/a.jpg',
      base64: 'aGVsbG8=',
      region
    }
    expect(imageDraftToInput(fileDraft)).toEqual({ base64: 'aGVsbG8=', region })
  })
})

describe('hasImageQuery', () => {
  it('根据当前来源判断是否已填写查询图片', () => {
    expect(hasImageQuery(emptyImageQueryDraft())).toBe(false)
    expect(hasImageQuery({ ...emptyImageQueryDraft(), url: '  ' })).toBe(false)
    expect(hasImageQuery({ ...emptyImageQueryDraft(), url: 'https://example.com/a.jpg' })).toBe(true)
    expect(hasImageQuery({ ...emptyImageQueryDraft(), source: 'base64' })).toBe(false)
    expect(hasImageQuery({ ...emptyImageQueryDraft(), source: 'base64', base64: 'aGVsbG8=' })).toBe(true)
  })
})
