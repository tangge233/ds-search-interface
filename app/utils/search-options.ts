import type { ImageToImageSearchRequest, SearchImage, SearchRequest, SearchSortKey, SearchType } from '~/types/search'
import { countCharacters } from '~/utils/format'
import type { ImageInput } from '~/utils/image-input'
import { hasRegion, isValidImageBase64, isValidImageRegion, isValidImageUrl } from '~/utils/image-input'
import { isIpAddress } from '~/utils/ip-address'

export const QUERY_MAX_LENGTH = 10000
export const ORI_QUESTION_MAX_LENGTH = 10000
/** 接近上限时才显示字数提示，避免常驻一行噪声。 */
export const QUERY_LENGTH_HINT_THRESHOLD = 9600

/**
 * 输入校验。范围来自官方文档：
 * - text / text_to_image：query 为 1～10000 个 Unicode 字符，不能全为空白；
 * - image_to_image：query 可选（提供时同样 1～10000），image 的 url / base64 必须且只能传一个；
 * - ori_question 为 1～10000 个字符；localization 是用于本地化排序的 IP 地址。
 * 返回 null 表示通过，否则返回可直接交给 t() 的文案 key。
 */
export type ValidationKey =
  | 'errors.validation.emptyQuery'
  | 'errors.validation.queryTooLong'
  | 'errors.validation.oriQuestionTooLong'
  | 'errors.validation.localization'
  | 'errors.validation.imageSource'
  | 'errors.validation.imageUrl'
  | 'errors.validation.imageBase64'
  | 'errors.validation.imageRegion'

export interface SearchInput {
  type?: SearchType
  query: string
  oriQuestion?: string
  localization?: string
  image?: ImageInput
}

export function validateSearchInput(input: SearchInput): ValidationKey | null {
  const type = input.type ?? 'text'
  const query = input.query.trim()

  if (type === 'image_to_image') {
    if (query && countCharacters(query) > QUERY_MAX_LENGTH) return 'errors.validation.queryTooLong'
  } else {
    if (!query) return 'errors.validation.emptyQuery'
    if (countCharacters(query) > QUERY_MAX_LENGTH) return 'errors.validation.queryTooLong'
  }

  const oriQuestion = input.oriQuestion?.trim() ?? ''
  if (countCharacters(oriQuestion) > ORI_QUESTION_MAX_LENGTH) return 'errors.validation.oriQuestionTooLong'

  const localization = input.localization?.trim() ?? ''
  if (localization && !isIpAddress(localization)) {
    return 'errors.validation.localization'
  }

  if (type === 'image_to_image') {
    const image = input.image
    const url = image?.url?.trim() ?? ''
    const base64 = image?.base64?.trim() ?? ''
    if ((url ? 1 : 0) + (base64 ? 1 : 0) !== 1) return 'errors.validation.imageSource'
    if (url && !isValidImageUrl(url)) return 'errors.validation.imageUrl'
    if (base64 && !isValidImageBase64(base64)) return 'errors.validation.imageBase64'
    if (!isValidImageRegion(image?.region)) return 'errors.validation.imageRegion'
  }

  return null
}

export interface SearchRequestInput extends SearchInput {
  count?: number
  needContent?: boolean
}

function buildImagePayload(image: ImageInput | undefined): SearchImage {
  const base64 = image?.base64?.trim() ?? ''
  const source = base64 ? { base64 } : { url: image?.url?.trim() ?? '' }
  const region = image?.region
  if (!hasRegion(region)) return source
  return { ...source, region: { ...region } }
}

/** 构造搜索请求体：留空的可选字段直接省略，文本搜索保持不显式传 type 以兼容旧网关。 */
export function buildSearchRequest(input: SearchRequestInput): SearchRequest {
  const type = input.type ?? 'text'
  const query = input.query.trim()
  const oriQuestion = input.oriQuestion?.trim() ?? ''
  const localization = input.localization?.trim() ?? ''
  const common = {
    ...(input.count !== undefined ? { count: input.count } : {}),
    ...(input.needContent !== undefined ? { need_content: input.needContent } : {}),
    ...(oriQuestion ? { ori_question: oriQuestion } : {}),
    ...(localization ? { localization } : {})
  }

  if (type === 'image_to_image') {
    const base: ImageToImageSearchRequest = {
      ...common,
      type,
      image: buildImagePayload(input.image)
    }
    return query ? { ...base, query } : base
  }
  if (type === 'text_to_image') {
    return { ...common, type, query }
  }
  return { ...common, query }
}

/**
 * 在服务端返回的候选集上做本地过滤与排序。纯函数，不改动入参。
 * - onlyQuality：只保留 rerank_score ≥ 1.5 的优质结果（官方口径）。
 * - relevance：保持服务端排序；其余按权威性 / 发布时间降序，缺失值排在最后。
 */
export function applyViewOptions<
  T extends { rerank_score: number; authority: number; date: string | null }
>(items: T[], options: { onlyQuality: boolean; sort: SearchSortKey }): T[] {
  const filtered = options.onlyQuality ? items.filter(item => item.rerank_score >= 1.5) : items.slice()

  if (options.sort === 'authority') {
    return filtered.sort((a, b) => b.authority - a.authority || b.rerank_score - a.rerank_score)
  }
  if (options.sort === 'date') {
    const time = (item: T) => {
      const parsed = item.date ? Date.parse(item.date) : Number.NaN
      return Number.isNaN(parsed) ? -Infinity : parsed
    }
    return filtered.sort((a, b) => time(b) - time(a) || b.rerank_score - a.rerank_score)
  }
  return filtered
}
