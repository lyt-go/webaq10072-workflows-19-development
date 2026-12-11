<script setup lang="ts">
import { computed, ref } from 'vue'
import { materialKinds, publicCatalog } from '@/handover/ledger'
import { useLedger } from '@/handover/useLedger'
import SafeHtml from '@/handover/SafeHtml.vue'

const { ledger, notice, error, run } = useLedger()
const kind = ref('全部')
const available = computed(() => publicCatalog(ledger.value).filter(r => kind.value === '全部' || r.kind === kind.value))
async function exportCatalog() {
  const { downloadJson } = await import('@/handover/download')
  run(() => downloadJson('released-materials.json', { version: 1, materials: available.value }), '已生成公开清单')
}
</script>

<template>
  <section class="page handover-page">
    <header class="page-head"><div><h2>发布目录</h2><p class="page-desc">查阅已核发的正文并下载本次筛选范围的公开清单；带版式快照的材料按实际采用的发布副本展示。</p></div><button class="btn" @click="exportCatalog">下载公开清单</button></header>
    <label>材料类别 <select v-model="kind"><option>全部</option><option v-for="name in materialKinds" :key="name">{{ name }}</option></select></label>
    <article v-for="(item, index) in available" :key="index" class="handover-card">
      <h3>{{ item.title }} · 第 {{ item.version }} 版</h3>
      <p>{{ item.kind }}</p>
      <template v-if="item.layout">
        <h4>实际发布副本</h4>
        <SafeHtml :html="item.layout.html" :data-testid="`published-layout-${index}`" />
        <p class="page-desc">
          稿件 {{ item.layout.draft }} · 版式冻结于 {{ new Date(item.layout.frozenAt).toLocaleString() }} ·
          <span :class="item.layout.complete ? 'pass-tag' : 'warn-tag'">
            {{ item.layout.complete ? '完整版式获准' : '含未获准项，仅获准部分形成元素' }}
          </span>
        </p>
        <details>
          <summary>冻结规则与登记原文</summary>
          <ul class="layout-list">
            <li v-for="rule in item.layout.rules" :key="rule.tag">
              <code>&lt;{{ rule.tag }}&gt;</code> 允许属性：{{ rule.attrs.join('、') || '（仅标签本身）' }}
            </li>
          </ul>
          <p class="handover-body">登记的净化结果原文：{{ item.body }}</p>
          <p class="handover-body">原始输入：{{ item.layout.input }}</p>
        </details>
      </template>
      <div v-else class="handover-body">{{ item.body }}</div>
    </article>
    <p v-if="!available.length">暂无已核发材料</p>
    <p v-if="notice" role="status">{{ notice }}</p><p v-if="error" role="alert" class="error-text">{{ error }}</p>
  </section>
</template>
