<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { listRows } from '@/data/local-store'
import { buildLayout, draftWhitelistRows, type LayoutBuild } from '@/domain/layout'
import SafeHtml from '@/handover/SafeHtml.vue'

const route = useRoute()
const router = useRouter()
const rowId = Number(route.params.id)
const record = computed(() => listRows('sanitize').find((row) => Number(row.id) === rowId))
const draft = computed(() => String(record.value?.['稿件标识'] ?? ''))
const whitelistRows = computed(() => (record.value ? draftWhitelistRows(draft.value) : []))
const layout = computed<LayoutBuild | undefined>(() =>
  record.value ? buildLayout(String(record.value['净化结果'] ?? ''), draft.value) : undefined,
)
const kind = ref('离线摘录')

function registerFromRecord() {
  if (!record.value) return
  router.push({
    path: '/handover/materials',
    query: { source: `sanitize:${rowId}`, kind: kind.value },
  })
}
</script>

<template>
  <section v-if="record && layout" class="page handover-page" :data-draft="draft">
    <header class="page-head">
      <div>
        <h2>版式核看 · 净化记录 #{{ rowId }}</h2>
        <p class="page-desc">按本稿《{{ draft }}》当前已确认的白名单许可核看实际版式，同时保留原始输入与登记的净化结果。</p>
      </div>
      <RouterLink class="btn" to="/sanitize">返回净化记录</RouterLink>
    </header>

    <article class="handover-card" data-testid="layout-record">
      <h3>登记内容</h3>
      <dl class="layout-meta">
        <dt>稿件标识</dt><dd>{{ draft }}</dd>
        <dt>原始输入</dt><dd class="handover-body" data-testid="layout-input">{{ record['输入片段'] }}</dd>
        <dt>登记的净化结果</dt><dd class="handover-body" data-testid="layout-registered">{{ record['净化结果'] }}</dd>
      </dl>
    </article>

    <article class="handover-card">
      <h3>获准版式区</h3>
      <p class="page-desc">仅本稿已确认白名单获准的标签与属性形成浏览器元素；未获准标签只剥除标签，其中词语仍可阅读。</p>
      <SafeHtml :html="layout.html" />
      <p class="page-desc">剥标签后的可读词语：<span data-testid="layout-text">{{ layout.text }}</span></p>
      <p>
        <span :class="layout.complete ? 'pass-tag' : 'warn-tag'" data-testid="layout-complete">
          {{ layout.complete ? '完整版式获准' : '存在未获准项，未形成对应浏览器元素' }}
        </span>
      </p>
      <ul v-if="layout.strippedElements.length" class="layout-list" data-testid="stripped-elements">
        <li v-for="(item, index) in layout.strippedElements" :key="`el-${index}`">
          剥除标签 &lt;{{ item.tag }}&gt;：{{ item.reason }}，词语保留
        </li>
      </ul>
      <ul v-if="layout.strippedAttributes.length" class="layout-list" data-testid="stripped-attributes">
        <li v-for="(item, index) in layout.strippedAttributes" :key="`attr-${index}`">
          移除属性 {{ item.tag }}.{{ item.attr }}：{{ item.reason }}
        </li>
      </ul>
    </article>

    <article class="handover-card" data-testid="layout-rules">
      <h3>本稿实际采用的规则</h3>
      <ul class="layout-list">
        <li v-for="rule in layout.rules" :key="rule.tag">
          <code>&lt;{{ rule.tag }}&gt;</code> 允许属性：{{ rule.attrs.join('、') || '（仅标签本身）' }}
        </li>
      </ul>
      <p v-if="!layout.rules.length" class="error-text">本稿当前没有已确认的白名单项，任何标签都不会形成浏览器元素。</p>
      <h4>本稿白名单登记（含未确认项，不参与版式构建）</h4>
      <ul class="layout-list">
        <li v-for="entry in whitelistRows" :key="String(entry.id)">
          <code>&lt;{{ entry['标签名称'] }}&gt;</code> · {{ entry['允许属性'] }} ·
          <span :class="entry.status === '已确认' ? 'pass-tag' : entry.status === '已撤回' ? 'fail-tag' : 'warn-tag'">{{ entry.status }}</span>
        </li>
      </ul>
    </article>

    <article class="handover-card">
      <h3>作为交接材料核发</h3>
      <p class="page-desc">从净化记录登记离线摘录或发布清单；核发时冻结当前实际获准的版式与规则。</p>
      <label>材料类别
        <select v-model="kind">
          <option>离线摘录</option>
          <option>发布清单</option>
          <option>简报正文</option>
        </select>
      </label>
      <button class="btn primary" type="button" data-testid="go-register-material" @click="registerFromRecord">以该净化结果登记交接材料</button>
    </article>
  </section>

  <section v-else class="page handover-page">
    <h2>版式核看</h2>
    <p class="error-text">没有找到编号 {{ rowId }} 的净化记录。</p>
    <RouterLink class="btn" to="/sanitize">返回净化记录</RouterLink>
  </section>
</template>
