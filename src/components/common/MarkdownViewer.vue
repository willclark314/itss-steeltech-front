<script setup lang="ts">
import { computed, type Component } from 'vue'
import BoltBaseTablePanel from '@/components/portal/BoltBaseTablePanel.vue'
import { buildMarkdownParts } from '@/utils/markdown'

const props = withDefaults(
  defineProps<{
    source: string
    context?: Record<string, unknown>
    components?: Record<string, Component>
    /** 覆盖默认 /api/announcement-images/<frontmatter.id> */
    assetBase?: string
  }>(),
  {
    context: () => ({}),
    components: () => ({}),
    assetBase: '',
  },
)

const defaultComponents: Record<string, Component> = {
  BoltBaseTable: BoltBaseTablePanel,
}

const resolvedRegistry = computed(() => ({
  ...defaultComponents,
  ...props.components,
}))

const parts = computed(
  () =>
    buildMarkdownParts(props.source || '', props.context, {
      assetBase: props.assetBase || undefined,
    }).parts,
)

function resolveComponent(name: string): Component | null {
  return resolvedRegistry.value[name] || null
}
</script>

<template>
  <div class="markdown-viewer">
    <template v-for="(part, index) in parts" :key="index">
      <div v-if="part.type === 'html'" class="markdown-viewer__html md-body" v-html="part.html" />
      <div v-else-if="part.type === 'component'" class="markdown-viewer__component">
        <component :is="resolveComponent(part.name)" v-if="resolveComponent(part.name)" />
        <el-alert
          v-else
          type="warning"
          :closable="false"
          :title="`未注册的组件短码：${part.name}`"
          show-icon
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.markdown-viewer {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.markdown-viewer__component {
  min-width: 0;
}

.md-body :deep(> *:first-child) {
  margin-top: 0;
}

.md-body :deep(> *:last-child) {
  margin-bottom: 0;
}

.md-body :deep(h1),
.md-body :deep(h2),
.md-body :deep(h3) {
  margin: 1.1em 0 0.55em;
  font-weight: 600;
  line-height: 1.35;
  color: var(--el-text-color-primary);
}

.md-body :deep(h1) {
  font-size: 22px;
}

.md-body :deep(h2) {
  font-size: 18px;
}

.md-body :deep(h3) {
  font-size: 16px;
}

.md-body :deep(p),
.md-body :deep(ul),
.md-body :deep(ol),
.md-body :deep(blockquote) {
  margin: 0.65em 0;
  line-height: 1.7;
  color: var(--el-text-color-regular);
}

.md-body :deep(ul),
.md-body :deep(ol) {
  padding-left: 1.4em;
}

.md-body :deep(li + li) {
  margin-top: 0.25em;
}

.md-body :deep(blockquote) {
  margin-left: 0;
  padding: 8px 12px;
  border-left: 3px solid var(--el-border-color);
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
}

.md-body :deep(code) {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--el-fill-color);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92em;
}

.md-body :deep(pre) {
  margin: 0.8em 0;
  padding: 12px 14px;
  overflow: auto;
  border-radius: 6px;
  background: var(--el-fill-color-light);
}

.md-body :deep(pre code) {
  padding: 0;
  background: transparent;
}

.md-body :deep(a) {
  color: var(--el-color-primary);
  text-decoration: none;
}

.md-body :deep(a:hover) {
  text-decoration: underline;
}

.md-body :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0.8em 0;
  font-size: 13px;
}

.md-body :deep(th),
.md-body :deep(td) {
  border: 1px solid var(--el-border-color);
  padding: 8px 10px;
  text-align: left;
}

.md-body :deep(th) {
  background: var(--el-fill-color-light);
  font-weight: 600;
}

.md-body :deep(hr) {
  border: none;
  border-top: 1px solid var(--el-border-color);
  margin: 1.2em 0;
}

.md-body :deep(img.md-image),
.md-body :deep(img) {
  display: block;
  max-width: min(100%, 860px);
  width: auto;
  height: auto;
  margin: 0.9em 0;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-blank);
}

.md-body :deep(p:has(> img:only-child)) {
  margin: 0.9em 0;
}
</style>
