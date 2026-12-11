<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { FullScreen, Close } from '@element-plus/icons-vue'
import type { SettlementCategory, SettlementPricingRecord } from '@/models/biz/settlement/SettlementRecordForm'

const props = defineProps<{
  visible: boolean
  category: SettlementCategory
  pricingList: SettlementPricingRecord[]
  loading?: boolean
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
}>()

const title = computed(() => (props.category === 'detail' ? '细化定价依据' : '设计定价依据'))
const isFullscreen = ref(false)
const tableHeight = computed(() => (isFullscreen.value ? 'calc(100vh - 120px)' : '480px'))

watch(
  () => props.visible,
  (visible) => {
    if (!visible) isFullscreen.value = false
  },
)

function handleClose() {
  emit('update:visible', false)
}

function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
}
</script>

<template>
  <el-dialog
    :model-value="visible"
    :title="title"
    :width="isFullscreen ? '100%' : '920px'"
    :fullscreen="isFullscreen"
    :show-close="false"
    destroy-on-close
    class="settlement-pricing-dialog"
    @close="handleClose"
  >
    <template #header="{ close, titleId, titleClass }">
      <div class="settlement-pricing-dialog__header">
        <span :id="titleId" :class="titleClass">{{ title }}</span>
        <div class="settlement-pricing-dialog__actions">
          <el-button
            text
            :icon="FullScreen"
            :title="isFullscreen ? '退出全屏' : '全屏'"
            @click="toggleFullscreen"
          >
            {{ isFullscreen ? '退出全屏' : '全屏' }}
          </el-button>
          <el-button text :icon="Close" title="关闭" @click="close" />
        </div>
      </div>
    </template>

    <el-table
      v-loading="loading"
      :data="pricingList"
      stripe
      class="biz-data-table"
      :height="tableHeight"
      empty-text="暂无定价依据，请导入定价表"
    >
      <el-table-column prop="pricingCode" label="定价代码" width="108" />
      <el-table-column prop="itemName" label="项目" min-width="220" show-overflow-tooltip />
      <el-table-column
        v-if="category === 'design'"
        prop="calcProcess"
        label="计算过程"
        width="200"
        show-overflow-tooltip
      />
      <el-table-column label="单价(美元)" width="108" align="right">
        <template #default="{ row }">
          {{ row.unitPrice }}
        </template>
      </el-table-column>
      <el-table-column prop="unit" label="单位" width="72" align="center" />
      <el-table-column prop="remark" label="备注" min-width="180" show-overflow-tooltip />
    </el-table>
  </el-dialog>
</template>

<style scoped>
.settlement-pricing-dialog__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding-right: 8px;
}

.settlement-pricing-dialog__actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
</style>
