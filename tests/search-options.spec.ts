import { describe, expect, it } from 'vitest'
import { applyViewOptions, buildSearchRequest, validateSearchInput } from '~/utils/search-options'

const IMAGE_URL = 'https://example.com/poster.jpg'

describe('validateSearchInput', () => {
  it('拒绝空白搜索词', () => {
    expect(validateSearchInput({ query: '   ' })).toBe('errors.validation.emptyQuery')
  })

  it('按码点而非 UTF-16 单元计算长度', () => {
    expect(validateSearchInput({ query: 'a'.repeat(10000) })).toBeNull()
    expect(validateSearchInput({ query: 'a'.repeat(10001) })).toBe('errors.validation.queryTooLong')
    // 每个 emoji 是一个码点，但占两个 UTF-16 单元。
    expect(validateSearchInput({ query: '😀'.repeat(10000) })).toBeNull()
    expect(validateSearchInput({ query: '😀'.repeat(10001) })).toBe('errors.validation.queryTooLong')
  })

  it('限制原始问题长度', () => {
    expect(validateSearchInput({ query: 'a', oriQuestion: 'b'.repeat(10001) })).toBe('errors.validation.oriQuestionTooLong')
    expect(validateSearchInput({ query: 'a', oriQuestion: 'b'.repeat(10000) })).toBeNull()
  })

  it('接受合法 IPv4 / IPv6', () => {
    for (const localization of ['203.0.113.10', '255.255.255.255', '0.0.0.0', '::1', '2001:db8::1', '::ffff:192.168.0.1']) {
      expect(validateSearchInput({ query: 'a', localization })).toBeNull()
    }
  })

  it('拒绝越界段、前导零与畸形 IPv6', () => {
    for (const localization of ['999.999.999.999', '256.0.0.1', '01.2.3.4', '1.2.3', '1.2.3.4.5', '::::', '12345::1', '2001:db8:::1']) {
      expect(validateSearchInput({ query: 'a', localization })).toBe('errors.validation.localization')
    }
  })

  it('本地化 IP 留空表示不指定', () => {
    expect(validateSearchInput({ query: 'a', localization: '   ' })).toBeNull()
  })

  it('以文搜图仍要求搜索词', () => {
    expect(validateSearchInput({ type: 'text_to_image', query: '  ' })).toBe('errors.validation.emptyQuery')
    expect(validateSearchInput({ type: 'text_to_image', query: '海报' })).toBeNull()
  })

  it('以图搜图允许省略 query，但图片必须且只能提供一种来源', () => {
    expect(validateSearchInput({ type: 'image_to_image', query: '', image: { url: IMAGE_URL } })).toBeNull()
    expect(validateSearchInput({ type: 'image_to_image', query: 'b'.repeat(10001), image: { url: IMAGE_URL } }))
      .toBe('errors.validation.queryTooLong')
    expect(validateSearchInput({ type: 'image_to_image', query: '' })).toBe('errors.validation.imageSource')
    expect(validateSearchInput({
      type: 'image_to_image',
      query: '',
      image: { url: IMAGE_URL, base64: 'aGVsbG8=' }
    })).toBe('errors.validation.imageSource')
  })

  it('校验查询图片地址与 Base64', () => {
    expect(validateSearchInput({ type: 'image_to_image', query: '', image: { url: 'ftp://example.com/a.jpg' } }))
      .toBe('errors.validation.imageUrl')
    expect(validateSearchInput({ type: 'image_to_image', query: '', image: { url: 'https://user:pass@example.com/a.jpg' } }))
      .toBe('errors.validation.imageUrl')
    expect(validateSearchInput({ type: 'image_to_image', query: '', image: { base64: 'data:image/png;base64,aGVsbG8=' } }))
      .toBe('errors.validation.imageBase64')
    expect(validateSearchInput({ type: 'image_to_image', query: '', image: { base64: 'aGVsbG8=' } })).toBeNull()
  })

  it('校验搜索区域坐标的范围与大小关系', () => {
    expect(validateSearchInput({
      type: 'image_to_image',
      query: '',
      image: { url: IMAGE_URL, region: { x_min: 0.1, y_min: 0.2, x_max: 0.9, y_max: 0.8 } }
    })).toBeNull()
    expect(validateSearchInput({
      type: 'image_to_image',
      query: '',
      image: { url: IMAGE_URL, region: { x_min: 0.8, x_max: 0.2 } }
    })).toBe('errors.validation.imageRegion')
    expect(validateSearchInput({
      type: 'image_to_image',
      query: '',
      image: { url: IMAGE_URL, region: { y_min: 0.5, y_max: 0.5 } }
    })).toBe('errors.validation.imageRegion')
    expect(validateSearchInput({
      type: 'image_to_image',
      query: '',
      image: { url: IMAGE_URL, region: { x_min: 1.2 } }
    })).toBe('errors.validation.imageRegion')
  })
})

describe('buildSearchRequest', () => {
  it('文本搜索沿用旧请求体，不显式传 type', () => {
    const body = buildSearchRequest({ query: '  vllm  ', count: 10, needContent: true })
    expect(body).toEqual({ query: 'vllm', count: 10, need_content: true })
    expect(body).not.toHaveProperty('type')
    expect(body).not.toHaveProperty('ori_question')
    expect(body).not.toHaveProperty('localization')
  })

  it('带上原始问题与本地化 IP，并去掉两侧空白', () => {
    expect(buildSearchRequest({
      query: 'vllm',
      oriQuestion: ' 如何部署 vLLM ',
      localization: ' 203.0.113.10 '
    })).toEqual({
      query: 'vllm',
      ori_question: '如何部署 vLLM',
      localization: '203.0.113.10'
    })
  })

  it('以文搜图带上 type，不发 image 字段', () => {
    const body = buildSearchRequest({ type: 'text_to_image', query: '发布海报', count: 5 })
    expect(body).toEqual({ type: 'text_to_image', query: '发布海报', count: 5 })
    expect(body).not.toHaveProperty('image')
  })

  it('以图搜图可以省略 query，并携带框选区域', () => {
    const body = buildSearchRequest({
      type: 'image_to_image',
      query: '   ',
      image: {
        url: ' https://example.com/a.jpg ',
        region: { x_min: 0.1, x_max: 0.9 }
      }
    })
    expect(body).toEqual({
      type: 'image_to_image',
      image: {
        url: 'https://example.com/a.jpg',
        region: { x_min: 0.1, x_max: 0.9 }
      }
    })
    expect(body).not.toHaveProperty('query')
  })

  it('以图搜图支持 Base64 与辅助文字，空区域不发送', () => {
    const body = buildSearchRequest({
      type: 'image_to_image',
      query: ' 同风格海报 ',
      image: { base64: 'aGVsbG8=', region: {} }
    })
    expect(body).toEqual({
      type: 'image_to_image',
      query: '同风格海报',
      image: { base64: 'aGVsbG8=' }
    })
  })
})

describe('applyViewOptions', () => {
  const items = [
    { id: 'low', rerank_score: 1, authority: 4, date: null },
    { id: 'top', rerank_score: 2, authority: 2, date: '2025-01-01T00:00:00Z' },
    { id: 'good', rerank_score: 1.6, authority: -1, date: '2026-01-01T00:00:00Z' }
  ]
  const ids = (list: { id: string }[]) => list.map(item => item.id)

  it('只保留相关度 ≥ 1.5 的优质结果', () => {
    expect(ids(applyViewOptions(items, { onlyQuality: true, sort: 'relevance' }))).toEqual(['top', 'good'])
  })

  it('相关度排序保持接口返回顺序', () => {
    expect(ids(applyViewOptions(items, { onlyQuality: false, sort: 'relevance' }))).toEqual(['low', 'top', 'good'])
  })

  it('权威性优先，未知值排在最后', () => {
    expect(ids(applyViewOptions(items, { onlyQuality: false, sort: 'authority' }))).toEqual(['low', 'top', 'good'])
  })

  it('时间优先，缺失日期排在最后', () => {
    expect(ids(applyViewOptions(items, { onlyQuality: false, sort: 'date' }))).toEqual(['good', 'top', 'low'])
  })

  it('权威性相同时用相关度兜底', () => {
    const tied = [
      { id: 'a', rerank_score: 1.2, authority: 3, date: null },
      { id: 'b', rerank_score: 2.4, authority: 3, date: null }
    ]
    expect(ids(applyViewOptions(tied, { onlyQuality: false, sort: 'authority' }))).toEqual(['b', 'a'])
  })

  it('不改动入参', () => {
    const input = [...items]
    applyViewOptions(input, { onlyQuality: false, sort: 'date' })
    expect(input).toEqual(items)
  })
})
