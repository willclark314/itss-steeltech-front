<script setup lang="ts">
import { BoltBaseTableForm } from '@/models/portal/BoltBaseTableForm'
import type { BoltBaseRow } from '@/models/portal/BoltBaseTableForm'

const hexRows = BoltBaseTableForm.HEX_HIGH_STRENGTH_ROWS
const torqueRows = BoltBaseTableForm.TORQUE_SHEAR_ROWS
const cGradeRows = BoltBaseTableForm.C_GRADE_ROWS

function cellText(value: BoltBaseRow[keyof BoltBaseRow]) {
  return value === '' || value === undefined || value === null ? '—' : String(value)
}
</script>

<template>
  <div class="bolt-base-panel">
    <p class="bolt-base-panel__formula">
      {{ BoltBaseTableForm.FORMULA }}
    </p>

    <section class="bolt-section">
      <h3 class="bolt-section__title">大六角高强螺栓 HS10.9</h3>
      <div class="table-scroll">
        <el-table :data="hexRows" border stripe size="small" class="bolt-table">
          <el-table-column prop="lengthRange" label="螺栓长度" min-width="100" align="center" />
          <el-table-column prop="spec" label="螺栓规格" min-width="80" align="center" />
          <el-table-column prop="p" label="螺距 P" min-width="72" align="center" />
          <el-table-column prop="h" label="螺母厚度 h" min-width="90" align="center" />
          <el-table-column prop="t" label="垫圈厚度 t" min-width="90" align="center" />
          <el-table-column prop="base" label="基数 (3p+h+2t)" min-width="110" align="center" />
          <el-table-column label="Tekla 对照值" align="center">
            <el-table-column label="规格" min-width="72" align="center">
              <template #default="{ row }">{{ cellText(row.tkSpec) }}</template>
            </el-table-column>
            <el-table-column label="补充长度 (2舍3入减2.5)" min-width="140" align="center">
              <template #default="{ row }">{{ cellText(row.tkAdd2) }}</template>
            </el-table-column>
            <el-table-column label="螺母 h（标准4000）" min-width="120" align="center">
              <template #default="{ row }">{{ cellText(row.tkH) }}</template>
            </el-table-column>
            <el-table-column label="垫圈 t（标准6000）" min-width="120" align="center">
              <template #default="{ row }">{{ cellText(row.tkT) }}</template>
            </el-table-column>
            <el-table-column label="基数 (3p+h+2t)" min-width="110" align="center">
              <template #default="{ row }">{{ cellText(row.tkBase) }}</template>
            </el-table-column>
            <el-table-column label="补充长度 (4舍5入减4.5)" min-width="140" align="center">
              <template #default="{ row }">{{ cellText(row.tkAdd4) }}</template>
            </el-table-column>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <section class="bolt-section">
      <h3 class="bolt-section__title">扭剪型高强螺栓 TS10.9（新施工规范）</h3>
      <div class="table-scroll">
        <el-table :data="torqueRows" border stripe size="small" class="bolt-table">
          <el-table-column prop="lengthRange" label="螺栓长度" min-width="100" align="center" />
          <el-table-column prop="spec" label="螺栓规格" min-width="80" align="center" />
          <el-table-column prop="p" label="螺距 P" min-width="72" align="center" />
          <el-table-column prop="h" label="螺母厚度 h" min-width="90" align="center" />
          <el-table-column prop="t" label="垫圈厚度 t" min-width="90" align="center" />
          <el-table-column prop="base" label="基数 (3p+h+t)" min-width="110" align="center" />
          <el-table-column label="Tekla 对照值" align="center">
            <el-table-column label="规格" min-width="72" align="center">
              <template #default="{ row }">{{ cellText(row.tkSpec) }}</template>
            </el-table-column>
            <el-table-column label="补充长度 (2舍3入减2.5)" min-width="140" align="center">
              <template #default="{ row }">{{ cellText(row.tkAdd2) }}</template>
            </el-table-column>
            <el-table-column label="螺母 h（标准5000）" min-width="120" align="center">
              <template #default="{ row }">{{ cellText(row.tkH) }}</template>
            </el-table-column>
            <el-table-column label="垫圈 t（标准7000）" min-width="120" align="center">
              <template #default="{ row }">{{ cellText(row.tkT) }}</template>
            </el-table-column>
            <el-table-column label="基数 (3p+h+t)" min-width="110" align="center">
              <template #default="{ row }">{{ cellText(row.tkBase) }}</template>
            </el-table-column>
            <el-table-column label="补充长度 (4舍5入减4.5)" min-width="140" align="center">
              <template #default="{ row }">{{ cellText(row.tkAdd4) }}</template>
            </el-table-column>
          </el-table-column>
        </el-table>
      </div>
      <ul class="bolt-notes">
        <li v-for="(note, index) in BoltBaseTableForm.HIGH_STRENGTH_NOTES" :key="index">
          {{ note }}
        </li>
      </ul>
    </section>

    <section class="bolt-section">
      <h3 class="bolt-section__title">C 级螺栓</h3>
      <div class="table-scroll">
        <el-table :data="cGradeRows" border stripe size="small" class="bolt-table">
          <el-table-column prop="lengthRange" label="螺栓长度" min-width="100" align="center" />
          <el-table-column prop="spec" label="螺栓规格" min-width="80" align="center" />
          <el-table-column prop="p" label="螺距 P" min-width="72" align="center" />
          <el-table-column prop="h" label="螺母厚度 h" min-width="90" align="center" />
          <el-table-column prop="t" label="垫圈厚度 t" min-width="90" align="center" />
          <el-table-column prop="base" label="基数 (3p+h+t)" min-width="110" align="center" />
          <el-table-column label="Tekla 对照值" align="center">
            <el-table-column label="规格" min-width="72" align="center">
              <template #default="{ row }">{{ cellText(row.tkSpec) }}</template>
            </el-table-column>
            <el-table-column label="补充长度 (2舍3入减2.5)" min-width="140" align="center">
              <template #default="{ row }">{{ cellText(row.tkAdd2) }}</template>
            </el-table-column>
            <el-table-column label="螺母 h（标准3000）" min-width="120" align="center">
              <template #default="{ row }">{{ cellText(row.tkH) }}</template>
            </el-table-column>
            <el-table-column label="垫圈 t（标准 CG）" min-width="120" align="center">
              <template #default="{ row }">{{ cellText(row.tkT) }}</template>
            </el-table-column>
            <el-table-column label="基数 (3p+h+t)" min-width="110" align="center">
              <template #default="{ row }">{{ cellText(row.tkBase) }}</template>
            </el-table-column>
            <el-table-column label="补充长度 (4舍5入减4.5)" min-width="140" align="center">
              <template #default="{ row }">{{ cellText(row.tkAdd4) }}</template>
            </el-table-column>
          </el-table-column>
        </el-table>
      </div>
      <ul class="bolt-notes">
        <li v-for="(note, index) in BoltBaseTableForm.C_GRADE_NOTES" :key="index">
          {{ note }}
        </li>
      </ul>
    </section>

    <p class="bolt-base-panel__meta">编制时间：{{ BoltBaseTableForm.REVISION_DATE }}</p>
  </div>
</template>

<style scoped>
.bolt-base-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.bolt-base-panel__formula {
  margin: 0;
  padding: 8px 12px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--el-text-color-regular);
  background: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
}

.bolt-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bolt-section__title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--el-text-color-primary);
}

.table-scroll {
  overflow-x: auto;
}

.bolt-table {
  width: max-content;
  min-width: 100%;
}

.bolt-table :deep(.el-table__cell) {
  padding: 6px 0;
}

.bolt-notes {
  margin: 0;
  padding: 8px 12px 8px 28px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
}

.bolt-base-panel__meta {
  margin: 0;
  text-align: right;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}
</style>
