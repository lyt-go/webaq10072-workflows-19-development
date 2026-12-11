<script setup lang="ts">
import { computed, ref } from 'vue'
import { internalReceipt, receivingDesks, receiveHandover, resolveHandover, type Desk } from '@/handover/ledger'
import { evaluateSnapshot, type SnapshotEvaluation } from '@/domain/layout'
import { useLedger } from '@/handover/useLedger'
import SafeHtml from '@/handover/SafeHtml.vue'

const { ledger, notice, error, run } = useLedger()
const desk = ref<Desk>('早班')
const selected = ref('')
const explanation = ref('')
const transfers = computed(() => ledger.value.handovers.filter(r => r.desk === desk.value))
const active = computed(() => transfers.value.find(r => r.id === selected.value))
const title = (key: string) => ledger.value.materials.find(r => r.id === key)?.title ?? '已归档材料'
const evaluation = computed<SnapshotEvaluation | undefined>(() => {
  const layout = active.value?.receipt?.layout
  return layout ? evaluateSnapshot(layout) : undefined
})

function resolve(next: '已办结' | '已退回') {
  if (run(() => { resolveHandover(selected.value, next, explanation.value); return true }, '办理结果已登记')) explanation.value = ''
}

async function exportReceipt() {
  const { downloadJson } = await import('@/handover/download')
  run(() => downloadJson('handover-receipt.json', internalReceipt(ledger.value, selected.value)), '内部回执已生成')
}
</script>

<template>
  <section class="page handover-page">
    <header class="page-head"><div><h2>接班办理</h2><p class="page-desc">领取已核发材料、核对实收正文，再办结或退回。</p></div></header>
    <label>值守席 <select v-model="desk" @change="selected = ''; explanation = ''"><option v-for="name in receivingDesks" :key="name">{{ name }}</option></select></label>
    <ul class="handover-list">
      <li v-for="item in transfers" :key="item.id">
        <button class="btn" @click="selected = item.id; explanation = ''">{{ title(item.materialId) }} · 第 {{ item.revision }} 版</button>
        <span>{{ item.state }}</span>
      </li>
      <li v-if="!transfers.length">这个席位暂无交接</li>
    </ul>
    <section v-if="active" class="handover-card" aria-label="本次交接">
      <h3>{{ title(active.materialId) }} · {{ active.state }}</h3>
      <button v-if="active.state === '待领取' || active.state === '已退回'" class="btn primary" @click="run(() => receiveHandover(selected), '已领取材料')">
        {{ active.state === '已退回' ? '重新领取材料' : '领取材料' }}
      </button>
      <template v-if="active.receipt">
        <h4>第 {{ active.receipt.revision }} 版实收正文（登记原文）</h4>
        <p class="handover-body">{{ active.receipt.body }}</p>
        <p v-if="active.receipt.source">来源 {{ active.receipt.source.title }} · {{ active.receipt.source.state }}</p>

        <template v-if="active.receipt.layout">
          <h4>实际采用的发布副本（核发时冻结版式）</h4>
          <SafeHtml :html="active.receipt.layout.html" data-testid="receipt-layout" />
          <p class="page-desc">
            冻结于 {{ new Date(active.receipt.layout.frozenAt).toLocaleString() }} ·
            稿件 {{ active.receipt.layout.draft }} ·
            <span :class="active.receipt.layout.complete ? 'pass-tag' : 'warn-tag'">
              {{ active.receipt.layout.complete ? '完整版式获准' : '含未获准项，未形成对应元素' }}
            </span>
          </p>
          <ul class="layout-list">
            <li v-for="rule in active.receipt.layout.rules" :key="rule.tag">
              <code>&lt;{{ rule.tag }}&gt;</code> 允许属性：{{ rule.attrs.join('、') || '（仅标签本身）' }}
            </li>
          </ul>

          <section v-if="evaluation" class="layout-conflict" data-testid="rule-evaluation">
            <h4>凭据有效范围核对</h4>
            <p :class="evaluation.hasConflict ? 'error-text' : ''">
              <span :class="evaluation.hasConflict ? 'fail-tag' : 'pass-tag'">
                {{ evaluation.hasConflict ? '与现行白名单存在冲突，冻结版式不作改写' : '冻结规则与现行白名单一致' }}
              </span>
            </p>
            <ul class="layout-list">
              <li v-for="item in evaluation.rules" :key="item.rule.tag">
                <code>&lt;{{ item.rule.tag }}&gt;</code>
                <span :class="item.state === '有效' ? 'pass-tag' : 'fail-tag'">{{ item.state }}</span>
                <span v-if="item.missingAttrs.length">收窄属性：{{ item.missingAttrs.join('、') }}</span>
                <span class="page-desc">{{ item.note }}</span>
              </li>
            </ul>
            <p v-if="evaluation.newPermissions.length" class="page-desc">
              核发后该稿另有新许可（{{ evaluation.newPermissions.map(r => r.tag).join('、') }}），仅作提示，不会并入本次冻结副本。
            </p>
          </section>
        </template>

        <p v-if="active.receipt.resolution">办理说明 {{ active.receipt.resolution }}</p>
        <button class="btn" @click="exportReceipt">下载内部回执</button>
      </template>
      <div v-if="active.state === '已领取'" class="handover-form">
        <label>办理说明 <input v-model="explanation" maxlength="300" /></label>
        <div><button class="btn primary" @click="resolve('已办结')">办结交接</button><button class="btn" @click="resolve('已退回')">退回交接</button></div>
      </div>
    </section>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert" class="error-text">{{ error }}</p>
  </section>
</template>
