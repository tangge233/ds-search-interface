import type { SearchContentSegment, SearchResultImage, SearchResultItem } from '~/types/search'
import { SearchContractError } from '~/utils/search-error'

/**
 * 响应归一化：在数据进入响应式状态之前把字段降级成渲染安全的默认值。
 *
 * 结果卡片会直接调用 `rerank_score.toFixed()`、读 `image` 与图文分段，
 * 字段类型不符会在渲染期抛错并让整个结果区白屏；模板兜底既写不干净也容易被漏掉，
 * 因此这里一次性收口，模板只面对 `SearchResultItem`。
 *
 * 入参在类型上只是 `object`，每次读取都先确认字段存在且类型正确，
 * 不做未校验断言，也不会把「有这个字段」误当成「字段类型对」。
 */

function readField(raw: object, key: string): unknown {
  return key in raw ? Reflect.get(raw, key) : undefined
}

function readString(raw: object, key: string): string | null {
  const value = readField(raw, key)
  return typeof value === 'string' ? value : null
}

/** 图片搜索正文按原顺序保留文字与图片分段；不认识的类型与缺地址的分段直接丢弃。 */
function toContentSegment(raw: object): SearchContentSegment | null {
  const type = readString(raw, 'type')
  if (type === 'text') {
    const text = readString(raw, 'text')
    return text ? { type: 'text', text } : null
  }
  if (type === 'image') {
    const imgUrl = readString(raw, 'img_url')
    if (!imgUrl) return null
    return { type: 'image', img_url: imgUrl, img_alt: readString(raw, 'img_alt') ?? '' }
  }
  return null
}

function normalizeContent(value: unknown): string | SearchContentSegment[] {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return ''

  const segments: SearchContentSegment[] = []
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue
    const segment = toContentSegment(raw)
    if (segment) segments.push(segment)
  }
  return segments
}

function normalizeImage(value: unknown): SearchResultImage | null {
  if (typeof value !== 'object' || value === null) return null
  return {
    originurl: readString(value, 'originurl') || null,
    image_alt: readString(value, 'image_alt') ?? '',
    url: readString(value, 'url') || null,
    thumbnail_url: readString(value, 'thumbnail_url') || null
  }
}

/** 单条结果：缺 url 的条目点不开也去不了重，返回 null 由调用方丢弃。 */
function toResultItem(raw: object): SearchResultItem | null {
  const url = readString(raw, 'url')
  if (!url) return null

  const score = Number(readField(raw, 'rerank_score'))
  const authority = Number(readField(raw, 'authority'))

  return {
    url,
    title: readString(raw, 'title') ?? '',
    snippet: readString(raw, 'snippet') ?? '',
    summary: readString(raw, 'summary') ?? '',
    content: normalizeContent(readField(raw, 'content')),
    image: normalizeImage(readField(raw, 'image')),
    // 缺相关度按 0（最低）而不是中间值，避免把畸形数据展示成中等质量。
    rerank_score: Number.isFinite(score) ? score : 0,
    // -1 是接口自己的「权威性未知」口径，缺值跟随它。
    authority: Number.isFinite(authority) ? authority : -1,
    site_name: readString(raw, 'site_name') || null,
    site_icon: readString(raw, 'site_icon') || null,
    date: readString(raw, 'date') || null
  }
}

/**
 * 把接口响应收敛成结果数组。
 * - 顶层缺 `results`：说明不是 Search 接口，抛契约错误（会被映射成可读提示）。
 * - 条目缺 url：丢弃该条。
 * - 有条目但一条都留不下：说明字段名整体对不上，同样按契约错误处理，
 *   否则界面会显示「没有结果」，掩盖掉真正的类型问题。
 */
export function normalizeResults(payload: unknown): SearchResultItem[] {
  if (typeof payload !== 'object' || payload === null || !('results' in payload)) {
    throw new SearchContractError('missingResults')
  }

  const results = payload.results
  if (!Array.isArray(results)) {
    throw new SearchContractError('resultsNotArray')
  }

  const items: SearchResultItem[] = []
  for (const raw of results) {
    if (typeof raw !== 'object' || raw === null) continue
    const item = toResultItem(raw)
    if (item) items.push(item)
  }

  if (results.length > 0 && items.length === 0) {
    throw new SearchContractError('itemsMissingUrl')
  }

  return items
}
