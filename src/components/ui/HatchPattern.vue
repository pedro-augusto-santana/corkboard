<script setup lang="ts">
withDefaults(
  defineProps<{
    color?: string
    spacing?: number
    thickness?: number
    angle?: number
  }>(),
  {
    color: 'currentColor',
    spacing: 12,
    thickness: 1,
    angle: 45,
  },
)
</script>

<template>
  <div
    class="hatch-pattern"
    aria-hidden="true"
    :style="{
      backgroundImage: `repeating-linear-gradient(
        ${angle}deg,
        ${color} 0,
        ${color} ${thickness}px,
        transparent ${thickness}px,
        transparent ${spacing}px
      )`,
      opacity: 0.08,
    }"
  ></div>
</template>

<style scoped>
.hatch-pattern {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
</style>
