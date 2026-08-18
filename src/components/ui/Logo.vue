<script setup lang="ts">
defineProps<{
  variant?: 'compact' | 'default' | 'type'
}>()
</script>

<template>
  <div class="flex items-center gap-2">
    <img v-if="variant !== 'type'" src="/corkboard.svg" alt="Corkboard logo" class="shrink-0"
      :class="variant === 'compact' ? 'h-5 w-5' : 'h-6 w-6'" />
    <span v-if="variant !== 'compact'"
      class="font-brand text-lg font-bold tracking-tight [font-variation-settings:'opsz'_96]">
      Corkboard
    </span>
  </div>
</template>
