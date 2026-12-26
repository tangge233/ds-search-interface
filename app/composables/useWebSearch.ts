import type { SearchRequest, SearchResultItem, SearchType } from '~/types/search'
import type { ImageInput } from '~/utils/image-input'
import type { SearchFailure } from '~/utils/search-error'

export type SearchStatus = 'idle' | 'loading' | 'success' | 'error'

export interface WebSearchParams {
  type: SearchType
  query: string
  oriQuestion?: string
  image?: ImageInput
}

/**
 * 一次搜索的完整生命周期：校验 → 请求 → 展示态。
 * 用 AbortController 保证「新搜索取代旧搜索」，避免慢响应覆盖新结果；
 * 不主动并发重试，因为 Search 接口是账号级 100 QPS 限速（文本与图片搜索共用）。
 */
export function useWebSearch() {
  const { prefs, queryOptions, hasApiKey } = useSearchSettings()
  const api = useSearchApi()

  const status = ref<SearchStatus>('idle')
  const results = ref<SearchResultItem[]>([])
  const failure = ref<SearchFailure | null>(null)
  const lastQuery = ref('')
  const elapsedMs = ref(0)
  let controller: AbortController | null = null

  /** 过滤/排序只在本地进行，因此这两者的差值就是「被本地设置藏起来的条数」。 */
  const visibleResults = computed(() => applyViewOptions(results.value, queryOptions))
  const hiddenCount = computed(() => results.value.length - visibleResults.value.length)

  async function run(params: WebSearchParams) {
    // 先取消在途请求：无论这次提交本身是否合法，旧请求都不该再有机会写状态。
    controller?.abort()
    controller = null

    const trimmed = params.query.trim()
    const invalid = validateSearchInput({
      type: params.type,
      query: trimmed,
      oriQuestion: params.oriQuestion,
      localization: prefs.localization,
      image: params.image
    })
    if (invalid) {
      failure.value = {
        status: null,
        titleKey: 'errors.invalidInputTitle',
        detailKey: invalid,
        hintKey: 'errors.invalidInputHint',
        retryable: false
      }
      status.value = 'error'
      return
    }

    if (!hasApiKey.value) {
      failure.value = {
        status: null,
        titleKey: 'errors.missingKeyTitle',
        detailKey: 'errors.missingKeyDetail',
        hintKey: 'errors.missingKeyHint',
        retryable: false,
        needsApiKey: true
      }
      status.value = 'error'
      return
    }

    // 每次请求持有自己的控制器：catch 里判断的必须是本次请求的中止状态，
    // 用共享变量会在快速连续搜索时误判（旧请求被中止却报网络错误）。
    const active = new AbortController()
    controller = active
    const startedAt = performance.now()
    status.value = 'loading'
    failure.value = null
    lastQuery.value = trimmed

    const body: SearchRequest = buildSearchRequest({
      type: params.type,
      query: trimmed,
      count: queryOptions.count,
      needContent: queryOptions.needContent,
      oriQuestion: params.oriQuestion,
      localization: prefs.localization,
      image: params.image
    })

    try {
      const response = await api.search(body, active.signal)
      results.value = response.results
      elapsedMs.value = Math.round(performance.now() - startedAt)
      status.value = 'success'
      // 历史只记录文本查询：记录项点击后按文本搜索重放，图片搜索无法仅凭文字复现。
      if (params.type === 'text' && trimmed) useSearchHistory().remember(trimmed)
    } catch (error) {
      // 被新提交或 clear() 打断：丢弃这次的结果与错误，让最新状态决定界面。
      if (active.signal.aborted) return
      failure.value = describeSearchError(error)
      status.value = 'error'
    }
  }

  function clear() {
    controller?.abort()
    controller = null
    status.value = 'idle'
    results.value = []
    failure.value = null
    lastQuery.value = ''
    elapsedMs.value = 0
  }

  return { status, results, visibleResults, hiddenCount, failure, lastQuery, elapsedMs, run, clear }
}
