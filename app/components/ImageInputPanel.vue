<script setup lang="ts">
import type { ImageInputErrorKey, ImageQueryDraft } from '~/utils/image-input'
import { IMAGE_MIME_TYPES, readImageFile, validateImageFile } from '~/utils/image-input'

/**
 * 以图搜图的查询图片：支持图片地址或本地上传。
 * 上传后可在图片上直接框选搜索区域；地址来源没有本地预览，也不携带区域。
 */
const image = defineModel<ImageQueryDraft>('image', { required: true })

const { t } = useI18n()

const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const reading = ref(false)
const fileError = ref<ImageInputErrorKey | null>(null)

const sourceItems = computed(() => [
  { value: 'url', label: t('image.sourceUrl') },
  { value: 'base64', label: t('image.sourceFile') }
])

function patch(partial: Partial<ImageQueryDraft>) {
  image.value = { ...image.value, ...partial }
}

function onSourceChange(value: unknown) {
  if (value === 'url' || value === 'base64') {
    fileError.value = null
    patch({ source: value })
  }
}

function onUrlInput(value: string | number) {
  patch({ url: String(value) })
}

function chooseFile() {
  fileInput.value?.click()
}

function clearImage() {
  fileError.value = null
  patch({ base64: '', previewUrl: '', fileName: '', region: {} })
}

async function onFileChange(event: Event) {
  const input = event.target instanceof HTMLInputElement ? event.target : null
  const file = input?.files?.[0]
  if (!input || !file) return

  fileError.value = null
  const invalid = validateImageFile(file)
  if (invalid) {
    fileError.value = invalid
    input.value = ''
    return
  }

  reading.value = true
  try {
    const { base64, previewUrl } = await readImageFile(file)
    patch({
      source: 'base64',
      base64,
      previewUrl,
      fileName: file.name,
      region: {}
    })
  } catch {
    fileError.value = 'image.readFailed'
  } finally {
    reading.value = false
    input.value = ''
  }
}
</script>

<template>
  <div class="rounded-lg border border-default px-3 py-2.5 text-left">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span class="text-xs font-medium text-toned">{{ t('image.label') }}</span>
      <URadioGroup
        :model-value="image.source"
        :items="sourceItems"
        orientation="horizontal"
        @update:model-value="onSourceChange"
      />
      <span class="text-xs text-dimmed">{{ t('image.help') }}</span>
    </div>

    <div v-if="image.source === 'url'" class="mt-2">
      <UInput
        :model-value="image.url"
        :placeholder="t('image.urlPlaceholder')"
        class="w-full"
        spellcheck="false"
        @update:model-value="onUrlInput"
      />
    </div>

    <div v-else class="mt-2 flex flex-wrap items-center gap-2">
      <input
        ref="fileInput"
        type="file"
        class="hidden"
        :accept="IMAGE_MIME_TYPES.join(',')"
        @change="onFileChange"
      >
      <UButton
        size="sm"
        color="neutral"
        variant="outline"
        icon="i-lucide-image-plus"
        :label="t('image.choose')"
        :loading="reading"
        @click="chooseFile"
      />
      <UButton
        v-if="image.previewUrl"
        size="sm"
        color="neutral"
        variant="ghost"
        icon="i-lucide-x"
        :label="t('image.clear')"
        @click="clearImage"
      />
      <span v-if="image.fileName" class="max-w-60 truncate text-xs text-dimmed">{{ image.fileName }}</span>
    </div>

    <p v-if="fileError" class="mt-1.5 text-xs text-error">{{ t(fileError) }}</p>

    <div v-if="image.source === 'base64' && image.previewUrl" class="mt-2.5 border-t border-default pt-2">
      <p class="text-xs text-muted">{{ t('image.regionLabel') }}</p>
      <div class="mt-1.5">
        <ImageRegionSelector
          :model-value="image.region"
          :src="image.previewUrl"
          :alt="image.fileName || t('image.label')"
          @update:model-value="value => patch({ region: value })"
        />
      </div>
      <p class="mt-1 text-xs text-dimmed">{{ t('image.regionHelp') }}</p>
    </div>
  </div>
</template>
