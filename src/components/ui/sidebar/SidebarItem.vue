<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{
  to: string
  icon?: Component
  label: string
  collapsed?: boolean
}>()
</script>

<template>
  <RouterLink
    :to="to"
    class="flex items-center gap-3 rounded-md py-2 text-sm text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900"
    active-class="bg-zinc-200 font-medium text-zinc-900"
    :class="collapsed ? 'justify-center' : 'px-3'"
  >
    <component v-if="icon" :is="icon" :size="20" />
    <span v-if="!collapsed">{{ label }}</span>
  </RouterLink>
</template>
