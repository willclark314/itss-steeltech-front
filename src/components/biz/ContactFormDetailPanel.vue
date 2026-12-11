<script setup lang="ts">
import { computed } from 'vue'
import { ContactForm } from '@/models/biz/contact'
import { ProjectForm } from '@/models/biz/project'
import type { ContactAttachment, ContactRecord } from '@/models/biz/contact'
import AttachmentIconsCell from '@/components/biz/AttachmentIconsCell.vue'

const props = defineProps<{
  record: ContactRecord
}>()

const emit = defineEmits<{
  'view-parent': [parentId: string]
}>()

const relationTypeMap = ContactForm.RELATION_TYPE_MAP

const displayId = computed(() => ContactForm.formatDisplayRecord(props.record))

const relationMeta = computed(() => {
  const type = props.record.relationType || 'primary'
  return relationTypeMap[type]
})

const parentDisplay = computed(() => {
  const formNo = (props.record.parentFormNo || '').trim()
  if (formNo) return ContactForm.formatDisplayId(formNo, props.record.projectNos?.[0])
  return props.record.parentId || ''
})

const isAppended = computed(() => Boolean(props.record.parentId))

function openAttachment(file: ContactAttachment) {
  if (file.url) window.open(file.url, '_blank')
}

function handleViewParent() {
  if (!props.record.parentId) return
  emit('view-parent', props.record.parentId)
}
</script>

<template>
  <div class="contact-detail-book">
    <div class="contact-detail-book__page contact-detail-book__page--left">
      <el-descriptions :column="1" border size="small" class="contact-detail-panel">
        <el-descriptions-item label="联系单号">
          <div class="contact-detail-panel__id-row">
            <span>{{ displayId }}</span>
            <el-tag v-if="relationMeta.label !== '主单'" size="small" :type="relationMeta.type">
              {{ relationMeta.label }}
            </el-tag>
          </div>
        </el-descriptions-item>
        <el-descriptions-item v-if="isAppended" label="被追加单号">
          <el-button type="primary" link @click="handleViewParent">
            {{ parentDisplay || record.parentId }}
          </el-button>
        </el-descriptions-item>
        <el-descriptions-item label="紧急程度">
          <el-tag :type="record.urgency === '紧急' ? 'danger' : 'info'" size="small">
            {{ record.urgency || '-' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="联系主题">
          {{ record.title || '-' }}
        </el-descriptions-item>
        <el-descriptions-item label="项目号">
          <div v-if="record.projectNos?.length" class="contact-detail-panel__tags">
            <el-tag
              v-for="no in record.projectNos"
              :key="no"
              type="primary"
              effect="plain"
              size="small"
            >
              {{ ProjectForm.formatDisplayProjectNo(no) }}
            </el-tag>
          </div>
          <span v-else>-</span>
        </el-descriptions-item>
        <el-descriptions-item label="标签">
          <div v-if="record.tags?.length" class="contact-detail-panel__tags">
            <el-tag v-for="tag in record.tags" :key="tag.id" size="small" effect="plain">
              {{ tag.name }}
            </el-tag>
          </div>
          <span v-else>-</span>
        </el-descriptions-item>
        <el-descriptions-item label="收单日期">
          {{ ContactForm.toDateOnly(record.receivedDate) || '-' }}
        </el-descriptions-item>
        <el-descriptions-item label="创建时间">
          {{ record.createdAt || '-' }}
        </el-descriptions-item>
        <el-descriptions-item label="正文 PDF">
          <template v-if="record.primaryPdf?.url">
            <el-button type="primary" link @click="openAttachment(record.primaryPdf)">
              {{ record.primaryPdf.name || '查看正文' }}
            </el-button>
          </template>
          <span v-else>-</span>
          <div v-if="record.primaryPdfVersions?.length" class="contact-detail-panel__versions">
            <div
              v-for="version in record.primaryPdfVersions"
              :key="version.id"
              class="contact-detail-panel__version-item"
            >
              <el-tag v-if="version.isCurrent" size="small" type="success">当前</el-tag>
              <span>v{{ version.version }} · {{ version.name }}</span>
              <el-button v-if="version.url" type="primary" link @click="openAttachment(version)">
                查看
              </el-button>
            </div>
          </div>
        </el-descriptions-item>
      </el-descriptions>
    </div>

    <div class="contact-detail-book__page contact-detail-book__page--right">
      <el-descriptions :column="1" border size="small" class="contact-detail-panel">
        <el-descriptions-item label="联系内容">
          <div class="contact-detail-panel__content">{{ record.content || '-' }}</div>
        </el-descriptions-item>
        <el-descriptions-item label="附件">
          <AttachmentIconsCell v-if="record.attachments?.length" :files="record.attachments" />
          <span v-else>-</span>
        </el-descriptions-item>
      </el-descriptions>
    </div>
  </div>
</template>

<style scoped>
.contact-detail-book {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0;
  min-height: 420px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  overflow: hidden;
  background: var(--el-bg-color);
}

.contact-detail-book__page {
  min-width: 0;
  padding: 16px 18px;
}

.contact-detail-book__page--left {
  border-right: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--el-fill-color-blank) 88%, var(--el-color-primary-light-9));
}

.contact-detail-book__page--right {
  background: var(--el-fill-color-blank);
}

.contact-detail-panel :deep(.el-descriptions__label) {
  width: 6.5em;
  min-width: 6.5em;
  max-width: 6.5em;
  box-sizing: border-box;
  white-space: nowrap;
}

.contact-detail-panel__id-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.contact-detail-panel__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.contact-detail-panel__content {
  min-height: 120px;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.6;
}

.contact-detail-panel__versions {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.contact-detail-panel__version-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
</style>
