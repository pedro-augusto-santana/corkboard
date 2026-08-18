<script setup lang="ts">
import { PanelLeftClose, PanelLeftOpen } from '@lucide/vue'

withDefaults(
  defineProps<{
    collapsed?: boolean
    size?: number
  }>(),
  {
    collapsed: false,
    size: 20,
  },
)

const emit = defineEmits<{
  click: []
}>()
</script>

<template>
  <button
    type="button"
    class="rounded-md p-2 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900"
    :title="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
    @click="emit('click')"
  >
    <PanelLeftOpen v-if="collapsed" :size="size" />
    <PanelLeftClose v-else :size="size" />
  </button>
</template>
