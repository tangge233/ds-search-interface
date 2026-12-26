/**
 * DeepSeek Search API（`POST /v1/tools/search`）的数据契约。
 * 字段约束与语义来自官方文档：https://api-docs.deepseek.com/zh-cn/guides/search
 */

/** 搜索类型：文本搜索、以文搜图、以图搜图。文本搜索可省略 type。 */
export type SearchType = 'text' | 'text_to_image' | 'image_to_image'

/** 查询图片中参与搜索的相对坐标区域（0～1），缺省使用整张图片。 */
export interface ImageRegion {
  x_min?: number
  y_min?: number
  x_max?: number
  y_max?: number
}

/** 以图搜图的查询图片：url 与 base64 必须且只能传一个。 */
export interface SearchImage {
  /** 图片地址：HTTP(S) URL，含 host，不带用户名密码，最长 8192 字符。 */
  url?: string
  /** 纯 Base64（不含 data: 前缀），解码后不超过 32 MiB。 */
  base64?: string
  region?: ImageRegion
}

/** 各搜索类型共用的可选参数。 */
export interface SearchRequestBase {
  /** 返回条数，1～50，默认 10。只影响条数，不影响计费。 */
  count?: number
  /** 触发搜索的用户原始问题，1～10000 个字符，有助于服务端理解意图；null 视为未提供。 */
  ori_question?: string | null
  /** 用于优先返回本地化搜索结果的 IP 地址，默认空字符串。 */
  localization?: string
  /** 是否返回网页正文；为 false 时文本搜索 content 为空字符串，图片搜索为空数组。 */
  need_content?: boolean
}

/** 文本搜索（默认类型）。 */
export interface TextSearchRequest extends SearchRequestBase {
  type?: 'text'
  /** 搜索词，1～10000 个 Unicode 字符，不能全为空白。支持 site: / -site: / "" / lang: / after: / before: 语法。 */
  query: string
}

/** 以文搜图：不接受 image 字段。 */
export interface TextToImageSearchRequest extends SearchRequestBase {
  type: 'text_to_image'
  /** 搜索词，1～10000 个 Unicode 字符，不能全为空白。 */
  query: string
}

/** 以图搜图：必须提供 image，query 可选。 */
export interface ImageToImageSearchRequest extends SearchRequestBase {
  type: 'image_to_image'
  image: SearchImage
  /** 可选的辅助检索文本，提供时为 1～10000 个 Unicode 字符，不能全为空白。 */
  query?: string
}

export type SearchRequest = TextSearchRequest | TextToImageSearchRequest | ImageToImageSearchRequest

/** 图片搜索正文中的文字或图片分段。 */
export type SearchContentSegment =
  | { type: 'text'; text: string }
  | { type: 'image'; img_url: string; img_alt: string }

/** 图片搜索返回的最匹配图片。临时链接有效 7 天，原样使用、不要解析或修改。 */
export interface SearchResultImage {
  /** 网页中的原图地址，可能不存在也不保证可访问。 */
  originurl: string | null
  image_alt: string
  /** 原图临时链接，不可用时为 null。 */
  url: string | null
  /** 缩略图临时链接，不可用时为 null。 */
  thumbnail_url: string | null
}

/** 单条搜索结果（已归一化）。 */
export interface SearchResultItem {
  /** 排序分数 0～3，综合相关性/权威性/时效性；≥1.5 为优质结果。 */
  rerank_score: number
  title: string
  url: string
  /** 短摘要，通常 100～200 字符，适合列表展示。 */
  snippet: string
  /** 长摘要，通常 600～800 字符，适合给模型阅读。 */
  summary: string
  /** 文本搜索为字符串；图片搜索为按原顺序排列的图文分段；need_content 为 false 时为空字符串/空数组。 */
  content: string | SearchContentSegment[]
  /** 仅图片搜索返回；文本搜索为 null。 */
  image: SearchResultImage | null
  site_name: string | null
  site_icon: string | null
  /** 发布时间，东八区 RFC 3339 格式（+08:00）；未知时为 null。 */
  date: string | null
  /** 网页权威性 0～4，-1 表示未知；≥3 为极权威结果。 */
  authority: number
}

/** 界面使用的归一化响应；API 回显的 type 已由条目的 image / content 形态体现。 */
export interface SearchResponse {
  /** 没有匹配结果时为空数组。 */
  results: SearchResultItem[]
}

/** 本地排序方式（在服务端返回的候选集上排序，不改变计费）。 */
export type SearchSortKey = 'relevance' | 'authority' | 'date'
