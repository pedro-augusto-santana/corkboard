<script setup lang="ts">
defineProps<{
  collapsed?: boolean
}>()
</script>

<template>
  <aside
    class="flex shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 transition-[width] duration-200"
    :class="collapsed ? 'w-16' : 'w-64'"
  >
    <div
      class="flex h-14 shrink-0 items-center border-b border-zinc-200"
      :class="collapsed ? 'justify-center' : 'px-4'"
    >
      <slot name="header" :collapsed="collapsed" />
    </div>

    <slot name="default" :collapsed="collapsed" />

    <slot name="footer" :collapsed="collapsed" />
  </aside>
</template>
