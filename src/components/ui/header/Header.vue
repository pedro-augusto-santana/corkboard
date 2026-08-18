<script setup lang="ts">
import SidebarToggle from '../sidebar/SidebarToggle.vue'

defineProps<{
  collapsed?: boolean
}>()

const emit = defineEmits<{
  toggle: []
}>()
</script>

<template>
  <header class="flex h-14 shrink-0 items-center gap-4 border-b border-zinc-200 bg-zinc-50 px-4">
    <div class="flex items-center gap-2">
      <slot name="toggle" :collapsed="collapsed">
        <SidebarToggle :collapsed="collapsed" @click="emit('toggle')" />
      </slot>
      <slot name="left" />
    </div>

    <slot name="default" />

    <div class="ml-auto flex items-center gap-2">
      <slot name="right" />
    </div>
  </header>
</template>
