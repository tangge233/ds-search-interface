import {
  COUNT_OPTIONS,
  LAYOUT_OPTIONS,
  LOCALE_MODE_OPTIONS,
  LOCALIZATION_MODE_OPTIONS,
  SEARCH_TYPE_OPTIONS,
  SORT_OPTIONS
} from '~/utils/search-presets'
import type { PresetOption } from '~/utils/search-presets'

/**
 * 参数选项的展示文案。
 * presets 只存 labelKey，这里统一展开成 t() 之后的结果，
 * 工具栏与设置弹窗因此不会各自翻译一遍而逐渐分叉。
 */
export function usePresetItems() {
  const { t } = useI18n()

  const localize = <T>(options: readonly PresetOption<T>[]) =>
    options.map(option => ({ value: option.value, label: t(option.labelKey) }))

  const countItems = computed(() =>
    COUNT_OPTIONS.map(value => ({ value, label: t('preset.countOption', { count: value }) }))
  )
  const searchTypeItems = computed(() => localize(SEARCH_TYPE_OPTIONS))
  const sortItems = computed(() => localize(SORT_OPTIONS))
  const layoutItems = computed(() => localize(LAYOUT_OPTIONS))
  const localizationModeItems = computed(() => localize(LOCALIZATION_MODE_OPTIONS))
  const localeModeItems = computed(() => localize(LOCALE_MODE_OPTIONS))

  return { countItems, searchTypeItems, sortItems, layoutItems, localizationModeItems, localeModeItems }
}
