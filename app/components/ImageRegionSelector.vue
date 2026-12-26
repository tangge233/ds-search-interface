<script setup lang="ts">
import type { ImageRegion } from '~/types/search'

/**
 * 上传图片上的区域框选：按住拖动生成搜索区域，点击清除选区。
 * 区域以相对坐标（0～1）回写，组件只负责交互与展示，不关心图片 Base64 如何上传。
 */
const props = defineProps<{ src: string; alt?: string }>()
const region = defineModel<ImageRegion>({ required: true })

type Point = { x: number; y: number }
type RegionBox = Required<ImageRegion>

/** 拖动距离小于该比例视为点击，用来清除已有选区。 */
const MIN_SELECTION = 0.01

const surface = useTemplateRef<HTMLElement>('surface')
const dragging = ref(false)
const dragStart = ref<Point | null>(null)
const dragRect = ref<RegionBox | null>(null)

const hasSelection = computed(() => Object.values(region.value).some(value => value !== undefined))

const activeRect = computed<RegionBox | null>(() => {
  if (dragRect.value) return dragRect.value
  if (!hasSelection.value) return null
  return {
    x_min: region.value.x_min ?? 0,
    y_min: region.value.y_min ?? 0,
    x_max: region.value.x_max ?? 1,
    y_max: region.value.y_max ?? 1
  }
})

const boxStyle = computed(() => {
  const rect = activeRect.value
  if (!rect) return null
  return {
    left: `${rect.x_min * 100}%`,
    top: `${rect.y_min * 100}%`,
    width: `${(rect.x_max - rect.x_min) * 100}%`,
    height: `${(rect.y_max - rect.y_min) * 100}%`
  }
})

function round(value: number): number {
  return Math.round(value * 10000) / 10000
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function pointFromEvent(event: PointerEvent): Point | null {
  const el = surface.value
  if (!el) return null
  const bounds = el.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return null
  return {
    x: clamp((event.clientX - bounds.left) / bounds.width),
    y: clamp((event.clientY - bounds.top) / bounds.height)
  }
}

function regionFromPoints(start: Point, end: Point): RegionBox {
  return {
    x_min: round(Math.min(start.x, end.x)),
    y_min: round(Math.min(start.y, end.y)),
    x_max: round(Math.max(start.x, end.x)),
    y_max: round(Math.max(start.y, end.y))
  }
}

function capturePointer(event: PointerEvent, capture: boolean) {
  const el = surface.value
  if (!el) return
  if (capture) el.setPointerCapture(event.pointerId)
  else if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId)
}

function onPointerDown(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const point = pointFromEvent(event)
  if (!point) return
  event.preventDefault()
  dragStart.value = point
  dragRect.value = { x_min: point.x, y_min: point.y, x_max: point.x, y_max: point.y }
  dragging.value = true
  capturePointer(event, true)
}

function onPointerMove(event: PointerEvent) {
  if (!dragging.value || !dragStart.value) return
  const point = pointFromEvent(event)
  if (point) dragRect.value = regionFromPoints(dragStart.value, point)
}

function finishDrag(event: PointerEvent, commit: boolean) {
  if (!dragging.value || !dragStart.value) return
  dragging.value = false
  dragStart.value = null
  capturePointer(event, false)

  const rect = dragRect.value
  dragRect.value = null
  if (!commit || !rect) return

  const width = rect.x_max - rect.x_min
  const height = rect.y_max - rect.y_min
  region.value = width < MIN_SELECTION || height < MIN_SELECTION
    ? {}
    : { x_min: rect.x_min, y_min: rect.y_min, x_max: rect.x_max, y_max: rect.y_max }
}

function onPointerUp(event: PointerEvent) {
  if (dragStart.value) {
    const point = pointFromEvent(event)
    if (point) dragRect.value = regionFromPoints(dragStart.value, point)
  }
  finishDrag(event, true)
}

function onPointerCancel(event: PointerEvent) {
  finishDrag(event, false)
}
</script>

<template>
  <div class="relative inline-block max-w-full overflow-hidden rounded-md border border-default bg-muted">
    <div
      ref="surface"
      class="relative cursor-crosshair touch-none select-none"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
    >
      <img
        :src="props.src"
        :alt="props.alt ?? ''"
        class="pointer-events-none block h-auto max-h-64 w-auto max-w-full object-contain"
        draggable="false"
      >
      <div
        v-if="boxStyle"
        class="pointer-events-none absolute border-2 border-primary bg-primary/20 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"
        :style="boxStyle"
      />
    </div>
  </div>
</template>
