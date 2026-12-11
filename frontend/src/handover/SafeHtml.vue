<script setup lang="ts">
import { computed } from 'vue'

/**
 * 版式区：只渲染已经按本稿白名单构建（或核发时冻结）的 HTML。
 * 传入的 html 来自 domain/layout 的构建结果，不接受任意原始输入。
 */
const props = defineProps<{ html: string }>()
const safe = computed(() => props.html)
</script>

<template>
  <div class="layout-surface" data-testid="layout-surface" v-html="safe"></div>
</template>
