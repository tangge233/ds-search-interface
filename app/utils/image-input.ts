import type { ImageRegion, SearchImage } from '~/types/search'
import { countCharacters } from '~/utils/format'

/**
 * 图片搜索输入：文件与地址约束、区域校验、界面草稿。
 * 规则来自官方文档的「图片输入限制」与「以图搜图」字段说明，
 * 校验、请求构造与上传组件共用这一份，避免多处各写一套。
 */

/** 支持的图片 MIME 类型。 */
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
/** 单张查询图片与 Base64 解码后的大小上限。 */
export const IMAGE_MAX_BYTES = 32 * 1024 * 1024
/** 图片地址的最大字符数。 */
export const IMAGE_URL_MAX_LENGTH = 8192

/** 与 API 的 image 字段同构；url 与 base64 的互斥关系由 validateSearchInput 校验。 */
export type ImageInput = SearchImage

/** 界面草稿：提交时只取当前 source 对应的字段，previewUrl 仅用于本地预览。 */
export interface ImageQueryDraft {
  source: 'url' | 'base64'
  url: string
  base64: string
  previewUrl: string
  fileName: string
  region: ImageRegion
}

export type ImageFileErrorKey = 'image.unsupported' | 'image.tooLarge'
export type ImageInputErrorKey = ImageFileErrorKey | 'image.readFailed'

export function emptyImageQueryDraft(): ImageQueryDraft {
  return {
    source: 'url',
    url: '',
    base64: '',
    previewUrl: '',
    fileName: '',
    region: {}
  }
}

export function imageDraftToInput(draft: ImageQueryDraft): ImageInput {
  // 区域框选只对上传图片提供，地址来源不携带隐藏的区域值。
  if (draft.source === 'base64') return { base64: draft.base64, region: draft.region }
  return { url: draft.url }
}

/** 当前输入是否至少填了图片地址或上传了图片，用于提交按钮启用态。 */
export function hasImageQuery(draft: ImageQueryDraft): boolean {
  return draft.source === 'url' ? draft.url.trim().length > 0 : draft.base64.trim().length > 0
}

/** 文件格式与大小校验；返回 i18n key，通过时返回 null。像素尺寸与可用性由服务端判定。 */
export function validateImageFile(file: { type: string; size: number }): ImageFileErrorKey | null {
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) return 'image.unsupported'
  if (file.size > IMAGE_MAX_BYTES) return 'image.tooLarge'
  return null
}

/** 地址必须是不带凭据的 HTTP(S) URL，且不超过 8192 字符。 */
export function isValidImageUrl(value: string): boolean {
  const url = value.trim()
  if (!url || countCharacters(url) > IMAGE_URL_MAX_LENGTH) return false
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    if (!parsed.hostname || parsed.username || parsed.password) return false
    return true
  } catch {
    return false
  }
}

const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
const MAX_BASE64_LENGTH = Math.ceil(IMAGE_MAX_BYTES / 3) * 4

/** 纯 Base64（标准字母表，不接受 data: 前缀），解码后不超过 32 MiB。 */
export function isValidImageBase64(value: string): boolean {
  const data = value.trim()
  if (!data || data.length > MAX_BASE64_LENGTH) return false
  if (!BASE64_PATTERN.test(data)) return false
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  const bytes = (data.length * 3) / 4 - padding
  return bytes > 0 && bytes <= IMAGE_MAX_BYTES
}

const REGION_KEYS = ['x_min', 'y_min', 'x_max', 'y_max'] as const

/** 是否填写过区域坐标；全空表示使用整张图片。 */
export function hasRegion(region: ImageRegion | undefined): region is ImageRegion {
  return !!region && REGION_KEYS.some(key => region[key] !== undefined)
}

/** 坐标在 0～1 之间，且按未填写字段的默认值（0/0/1/1）满足 x_max > x_min、y_max > y_min。 */
export function isValidImageRegion(region: ImageRegion | undefined): boolean {
  if (!region) return true
  for (const key of REGION_KEYS) {
    const value = region[key]
    if (value === undefined) continue
    if (!Number.isFinite(value) || value < 0 || value > 1) return false
  }
  if (!hasRegion(region)) return true
  const xMin = region.x_min ?? 0
  const xMax = region.x_max ?? 1
  const yMin = region.y_min ?? 0
  const yMax = region.y_max ?? 1
  return xMax > xMin && yMax > yMin
}

/** FileReader 产出的 data URL 去掉前缀，得到接口要求的纯 Base64。 */
export function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(',')
  return comma === -1 ? '' : dataUrl.slice(comma + 1)
}

/** 读取本地图片：返回预览用 data URL 与接口要求的纯 Base64。 */
export async function readImageFile(file: File): Promise<{ base64: string; previewUrl: string }> {
  const previewUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('image: unexpected read result'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('image: read failed'))
    reader.readAsDataURL(file)
  })
  return { base64: dataUrlToBase64(previewUrl), previewUrl }
}
