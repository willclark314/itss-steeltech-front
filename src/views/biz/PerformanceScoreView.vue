<script setup lang="ts">
import '@/styles/biz-page-card.css'
import '@/styles/biz-data-table.css'
import { computed, onMounted, ref } from 'vue'
import { Download, FullScreen, Plus, QuestionFilled, ScaleToOriginal, Upload } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  batchSavePerformanceScores,
  deletePerformanceScoreMonth,
  downloadPerformanceScoresExcel,
  fetchPerformanceScoreDraftFromPrevious,
  fetchPerformanceScoreList,
  fetchPerformanceScoreMonths,
  importPerformanceScoresExcel,
} from '@/api/performanceScores'
import { usePersonnelCache } from '@/composables/usePersonnelCache'
import {
  PerformanceScoreForm,
  type PerformanceScoreMonthSummary,
  type PerformanceScoreRow,
} from '@/models/biz/performanceScore'
import type { PersonnelRecord } from '@/models/personnel'
import { getUser, isAdminUser } from '@/utils/auth'
import { canEditPage } from '@/utils/permission'

const loading = ref(false)
const monthRows = ref<PerformanceScoreMonthSummary[]>([])
const filterYear = ref<number | null>(PerformanceScoreForm.getCurrentYear())
const keyword = ref('')
const personnelLoading = ref(false)

const { personnelOptions, loadActivePersonnel } = usePersonnelCache()

const canEdit = computed(() => canEditPage('performance-score'))
const isAdmin = computed(() => isAdminUser(getUser()))

const personnelSelectOptions = computed(() =>
  personnelOptions.value.map((person) => ({
    id: person.id,
    name: person.name,
    position: person.position || '',
    label: person.name,
  })),
)

function findPersonnelById(id: string): PersonnelRecord | undefined {
  const target = String(id || '').trim()
  if (!target) return undefined
  return personnelOptions.value.find((person) => person.id === target)
}

function findPersonnelByName(name: string): PersonnelRecord | undefined {
  const target = String(name || '').trim()
  if (!target) return undefined
  return personnelOptions.value.find((person) => person.name === target)
}

/** 打开评分抽屉后再拉人员，避免拖慢列表页与对话框首屏 */
async function ensurePersonnelLoaded() {
  const needIndicator = !personnelOptions.value.length
  if (needIndicator) personnelLoading.value = true
  try {
    await loadActivePersonnel()
  } finally {
    if (needIndicator) personnelLoading.value = false
  }
}

/** 用人员系统匹配默认/历史名单，补齐 personnelId；职务仅在空时回填 */
function syncRowsWithPersonnel(rows: PerformanceScoreRow[]) {
  if (!personnelOptions.value.length) return rows
  for (const row of rows) {
    const matched =
      findPersonnelById(row.personnelId) || findPersonnelByName(row.assesseeName)
    if (matched) {
      row.personnelId = matched.id
      row.assesseeName = matched.name
      if (!String(row.assesseeTitle || '').trim() && matched.position) {
        row.assesseeTitle = matched.position
      }
    }

    const assessor = findPersonnelByName(row.assessorName)
    if (assessor) {
      row.assessorName = assessor.name
      if (!String(row.assessorTitle || '').trim() && assessor.position) {
        row.assessorTitle = assessor.position
      }
    }
  }
  return rows
}

function handleAssesseeChange(row: PerformanceScoreRow, personnelId: string) {
  const person = findPersonnelById(personnelId)
  if (!person) {
    row.personnelId = ''
    row.assesseeName = ''
    row.assesseeTitle = ''
    return
  }
  row.personnelId = person.id
  row.assesseeName = person.name
  row.assesseeTitle = person.position || ''
}

function handleAssessorChange(row: PerformanceScoreRow, name: string) {
  const person = findPersonnelByName(name)
  if (!person) {
    row.assessorName = String(name || '').trim()
    if (!row.assessorName) row.assessorTitle = ''
    return
  }
  row.assessorName = person.name
  row.assessorTitle = person.position || ''
}

/** 历史姓名若不在人员库，仍作为下拉选项展示，避免空白 */
function assesseeOptionsForRow(row: PerformanceScoreRow) {
  const options = [...personnelSelectOptions.value]
  if (
    row.personnelId &&
    !options.some((item) => item.id === row.personnelId) &&
    row.assesseeName
  ) {
    options.unshift({
      id: row.personnelId,
      name: row.assesseeName,
      position: row.assesseeTitle || '',
      label: row.assesseeName,
    })
  } else if (
    !row.personnelId &&
    row.assesseeName &&
    !options.some((item) => item.name === row.assesseeName)
  ) {
    options.unshift({
      id: `__name__:${row.assesseeName}`,
      name: row.assesseeName,
      position: row.assesseeTitle || '',
      label: row.assesseeName,
    })
  }
  return options
}

function assesseeSelectValue(row: PerformanceScoreRow): string {
  if (row.personnelId) return row.personnelId
  if (row.assesseeName) return `__name__:${row.assesseeName}`
  return ''
}

function onAssesseeSelect(row: PerformanceScoreRow, value: string) {
  if (!value) {
    handleAssesseeChange(row, '')
    return
  }
  if (value.startsWith('__name__:')) {
    row.personnelId = ''
    row.assesseeName = value.slice('__name__:'.length)
    return
  }
  handleAssesseeChange(row, value)
}

function assessorOptionsForRow(row: PerformanceScoreRow) {
  const names = new Set(personnelSelectOptions.value.map((item) => item.name))
  const options = personnelSelectOptions.value.map((item) => ({
    value: item.name,
    label: item.label,
  }))
  if (row.assessorName && !names.has(row.assessorName)) {
    options.unshift({
      value: row.assessorName,
      label: row.assessorName,
    })
  }
  return options
}

const filteredMonthRows = computed(() => {
  const text = keyword.value.trim()
  if (!text) return monthRows.value
  return monthRows.value.filter((row) =>
    [row.title, row.assessorName, row.department, String(row.year), String(row.month)]
      .join(' ')
      .includes(text),
  )
})

const detailVisible = ref(false)
const detailDrawerExpanded = ref(false)
const detailLoading = ref(false)
const detailYear = ref(PerformanceScoreForm.getCurrentYear())
const detailMonth = ref(PerformanceScoreForm.getCurrentMonth())
const detailRows = ref<PerformanceScoreRow[]>([])
const detailKeyword = ref('')
const isDraftFromPrevious = ref(false)
const draftSourceLabel = ref('')
const saving = ref(false)
const exporting = ref(false)
const importing = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)

const createVisible = ref(false)
const createYear = ref(PerformanceScoreForm.getCurrentYear())
const createMonth = ref(PerformanceScoreForm.getCurrentMonth())
const creating = ref(false)

const detailDrawerSize = computed(() => (detailDrawerExpanded.value ? '100%' : '92%'))
const detailTitle = computed(() =>
  PerformanceScoreForm.buildTitle(detailYear.value, detailMonth.value),
)

const filteredDetailRows = computed(() => {
  const text = detailKeyword.value.trim()
  if (!text) return detailRows.value
  return detailRows.value.filter((row) =>
    [row.assesseeName, row.assesseeTitle, row.assessorName, row.department, row.grade]
      .join(' ')
      .includes(text),
  )
})

const gradeSummary = computed(() => {
  const summary = { A: 0, B: 0, C: 0, empty: 0 }
  for (const row of detailRows.value) {
    const grade = String(row.grade || '').toUpperCase()
    if (grade === 'A' || grade === 'B' || grade === 'C') summary[grade] += 1
    else summary.empty += 1
  }
  return summary
})

async function loadMonthList() {
  loading.value = true
  try {
    monthRows.value = await fetchPerformanceScoreMonths(
      filterYear.value == null ? undefined : filterYear.value,
    )
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载月度评分单失败')
  } finally {
    loading.value = false
  }
}

function toggleDetailDrawerExpanded() {
  detailDrawerExpanded.value = !detailDrawerExpanded.value
}

function handleDetailDrawerClosed() {
  detailDrawerExpanded.value = false
  detailKeyword.value = ''
  isDraftFromPrevious.value = false
  draftSourceLabel.value = ''
  detailRows.value = []
}

function applyDefaultRosterDraft() {
  detailRows.value = syncRowsWithPersonnel(
    PerformanceScoreForm.normalizeRows(
      PerformanceScoreForm.createRowsFromDefaultRoster(
        detailYear.value,
        detailMonth.value,
      ),
      detailYear.value,
      detailMonth.value,
    ),
  )
  isDraftFromPrevious.value = true
  draftSourceLabel.value = '默认'
}

async function applyDraftFromPrevious(options: { silent?: boolean } = {}) {
  const draft = await fetchPerformanceScoreDraftFromPrevious(
    detailYear.value,
    detailMonth.value,
  )
  const records = draft.records || []
  if (!records.length) {
    applyDefaultRosterDraft()
    if (!options.silent) {
      ElMessage.success(
        `已带入默认名单共 ${detailRows.value.length} 人，请填写分数后保存`,
      )
    }
    return true
  }

  detailRows.value = syncRowsWithPersonnel(
    PerformanceScoreForm.normalizeRows(
      PerformanceScoreForm.createRowsFromRoster(
        records,
        detailYear.value,
        detailMonth.value,
      ),
      detailYear.value,
      detailMonth.value,
    ),
  )
  isDraftFromPrevious.value = true
  draftSourceLabel.value = draft.source
    ? PerformanceScoreForm.formatMonthLabel(draft.source.sourceYear, draft.source.sourceMonth)
    : '默认'
  if (!options.silent) {
    ElMessage.success(
      `已带入 ${draftSourceLabel.value} 名单共 ${detailRows.value.length} 人，请填写分数后保存`,
    )
  }
  return true
}

async function openMonthDetail(year: number, month: number, options: { preferDraft?: boolean } = {}) {
  detailYear.value = year
  detailMonth.value = month
  detailVisible.value = true
  detailLoading.value = true
  isDraftFromPrevious.value = false
  draftSourceLabel.value = ''
  detailKeyword.value = ''

  try {
    // 与评分数据并行拉人员，不阻塞列表页；仅在打开评分抽屉时触发
    const [, list] = await Promise.all([
      ensurePersonnelLoaded(),
      fetchPerformanceScoreList({ year, month }),
    ])
    if (list.length > 0 && !options.preferDraft) {
      detailRows.value = syncRowsWithPersonnel(
        PerformanceScoreForm.normalizeRows(
          list as PerformanceScoreRow[],
          year,
          month,
        ),
      )
      return
    }

    if (canEdit.value) {
      const seeded = await applyDraftFromPrevious({ silent: true })
      if (seeded) {
        ElMessage.info(
          `已按 ${draftSourceLabel.value} 名单带入 ${detailRows.value.length} 人，请填写分数后保存`,
        )
      } else {
        detailRows.value = []
      }
    } else {
      detailRows.value = []
    }
  } catch (error) {
    detailVisible.value = false
    ElMessage.error(error instanceof Error ? error.message : '加载绩效评分失败')
  } finally {
    detailLoading.value = false
  }
}

function handleRowClick(row: PerformanceScoreMonthSummary) {
  void openMonthDetail(row.year, row.month)
}

function openCreateDialog() {
  createYear.value = PerformanceScoreForm.getCurrentYear()
  createMonth.value = PerformanceScoreForm.getCurrentMonth()
  createVisible.value = true
}

async function confirmCreateMonth() {
  const year = Number(createYear.value)
  const month = Number(createMonth.value)
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    ElMessage.warning('请选择有效的考核年月')
    return
  }

  creating.value = true
  try {
    const exists = monthRows.value.some((row) => row.year === year && row.month === month)
    createVisible.value = false
    await openMonthDetail(year, month, { preferDraft: !exists })
  } finally {
    creating.value = false
  }
}

async function handleLoadPreviousRoster() {
  if (!canEdit.value) return
  if (detailRows.value.length > 0) {
    try {
      await ElMessageBox.confirm(
        isDraftFromPrevious.value
          ? '将重新带入最近一期或默认名单并清空当前未保存内容，是否继续？'
          : '当前月份已有评分记录，重新带入名单会覆盖表格内容（需保存后才写入库），是否继续？',
        '带入名单',
        { type: 'warning' },
      )
    } catch {
      return
    }
  }
  detailLoading.value = true
  try {
    await ensurePersonnelLoaded()
    await applyDraftFromPrevious()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '带入上期名单失败')
  } finally {
    detailLoading.value = false
  }
}

function addPersonRow() {
  const row = PerformanceScoreForm.createEmptyRow(
    detailYear.value,
    detailMonth.value,
    detailRows.value.length + 1,
  )
  const defaultAssessor = findPersonnelByName(row.assessorName)
  if (defaultAssessor) {
    row.assessorName = defaultAssessor.name
    row.assessorTitle = defaultAssessor.position || row.assessorTitle
  }
  detailRows.value.push(row)
  void ensurePersonnelLoaded()
}

async function removePersonRow(row: PerformanceScoreRow) {
  try {
    await ElMessageBox.confirm(
      `确定删除「${row.assesseeName || '未命名'}」的评分记录吗？`,
      '删除确认',
      { type: 'warning' },
    )
  } catch {
    return
  }
  const index = detailRows.value.findIndex(
    (item) => item === row || (item.id && item.id === row.id),
  )
  if (index < 0) return
  detailRows.value.splice(index, 1)
  detailRows.value = PerformanceScoreForm.normalizeRows(
    detailRows.value,
    detailYear.value,
    detailMonth.value,
  )
}

function handleScoreChange(row: PerformanceScoreRow) {
  Object.assign(row, PerformanceScoreForm.refreshComputed(row))
}

async function handleSave() {
  if (!canEdit.value) return
  if (detailRows.value.length > 0) {
    const emptyName = detailRows.value.find((row) => !String(row.assesseeName || '').trim())
    if (emptyName) {
      ElMessage.warning('存在未填写被考核人的行，请先补全')
      return
    }
  }

  saving.value = true
  try {
    const payload = PerformanceScoreForm.buildSavePayload(
      detailRows.value,
      detailYear.value,
      detailMonth.value,
    )
    const saved = await batchSavePerformanceScores(
      payload,
      detailYear.value,
      detailMonth.value,
    )
    detailRows.value = syncRowsWithPersonnel(
      PerformanceScoreForm.normalizeRows(
        saved as PerformanceScoreRow[],
        detailYear.value,
        detailMonth.value,
      ),
    )
    isDraftFromPrevious.value = false
    draftSourceLabel.value = ''
    ElMessage.success(payload.length ? '绩效评分已保存' : '本月绩效评分已清空')
    await loadMonthList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    saving.value = false
  }
}

async function handleExport() {
  exporting.value = true
  try {
    await downloadPerformanceScoresExcel(detailYear.value, detailMonth.value)
    ElMessage.success('导出成功')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '导出失败')
  } finally {
    exporting.value = false
  }
}

function triggerImport() {
  fileInputRef.value?.click()
}

async function handleImportChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  importing.value = true
  try {
    const saved = await importPerformanceScoresExcel(
      file,
      detailYear.value,
      detailMonth.value,
    )
    detailRows.value = syncRowsWithPersonnel(
      PerformanceScoreForm.normalizeRows(
        saved as PerformanceScoreRow[],
        detailYear.value,
        detailMonth.value,
      ),
    )
    isDraftFromPrevious.value = false
    draftSourceLabel.value = ''
    ElMessage.success(`导入成功，共 ${saved.length} 条`)
    await loadMonthList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '导入失败')
  } finally {
    importing.value = false
  }
}

async function handleDeleteMonth(row: PerformanceScoreMonthSummary) {
  if (!canEdit.value) return
  try {
    await ElMessageBox.confirm(
      `确定删除「${row.title}」整月评分记录吗？此操作不可恢复。`,
      '删除月度评分',
      { type: 'warning' },
    )
  } catch {
    return
  }

  try {
    await deletePerformanceScoreMonth(row.year, row.month)
    ElMessage.success('已删除')
    if (detailVisible.value && detailYear.value === row.year && detailMonth.value === row.month) {
      detailVisible.value = false
    }
    await loadMonthList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '删除失败')
  }
}

onMounted(() => {
  void loadMonthList()
})
</script>

<template>
  <el-card shadow="never" class="biz-page-card">
    <template #header>
      <div class="card-header">
        <div class="card-header__title">
          <span class="card-title">绩效评分</span>
          <span class="page-tip">每行是一个月度评分单，点击查看并填写每个人的分数</span>
        </div>
        <div class="card-header__actions">
          <el-button v-if="canEdit" type="primary" :icon="Plus" @click="openCreateDialog">
            新增月份
          </el-button>
        </div>
      </div>
    </template>

    <div class="search-toolbar">
      <el-form :inline="true" class="search-form" @submit.prevent>
        <el-form-item label="年份">
          <el-input-number
            v-model="filterYear"
            :min="2000"
            :max="2100"
            controls-position="right"
            placeholder="全部"
            style="width: 140px"
          />
        </el-form-item>
        <el-form-item label="搜索">
          <el-input
            v-model="keyword"
            clearable
            placeholder="月份/考核人/部门"
            style="width: 220px"
          />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="loadMonthList">
            查询
          </el-button>
          <el-button
            @click="
              filterYear = PerformanceScoreForm.getCurrentYear();
              keyword = '';
              loadMonthList()
            "
          >
            重置
          </el-button>
        </el-form-item>
      </el-form>
      <span class="search-total">共 {{ filteredMonthRows.length }} 个月度评分</span>
    </div>

    <div class="table-scroll">
      <el-table
        v-loading="loading"
        :data="filteredMonthRows"
        stripe
        class="biz-data-table performance-month-table"
        style="width: 100%; min-width: 960px"
        :empty-text="loading ? '' : '暂无月度评分，可点「新增月份」创建'"
        height="calc(100vh - 280px)"
        @row-click="handleRowClick"
      >
        <el-table-column label="考核月份" min-width="160" fixed>
          <template #default="{ row }">
            {{ row.title }}
          </template>
        </el-table-column>
        <el-table-column label="人数" width="80" align="center" prop="personCount" />
        <el-table-column label="等级分布" min-width="180">
          <template #default="{ row }">
            <span class="grade-chip grade-chip--a">A {{ row.gradeA }}</span>
            <span class="grade-chip grade-chip--b">B {{ row.gradeB }}</span>
            <span class="grade-chip grade-chip--c">C {{ row.gradeC }}</span>
            <span v-if="row.ungradedCount" class="grade-chip">未评 {{ row.ungradedCount }}</span>
          </template>
        </el-table-column>
        <el-table-column label="考核人" width="120" prop="assessorName" show-overflow-tooltip />
        <el-table-column label="部门" min-width="140" prop="department" show-overflow-tooltip />
        <el-table-column label="更新时间" width="170" prop="updatedAt" />
        <el-table-column label="操作" width="140" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="openMonthDetail(row.year, row.month)">
              评分
            </el-button>
            <el-button
              v-if="canEdit"
              link
              type="danger"
              @click.stop="handleDeleteMonth(row as PerformanceScoreMonthSummary)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-drawer
      v-model="detailVisible"
      direction="ltr"
      :size="detailDrawerSize"
      destroy-on-close
      class="performance-detail-drawer"
      :class="{ 'performance-detail-drawer--expanded': detailDrawerExpanded }"
      @closed="handleDetailDrawerClosed"
    >
      <template #header>
        <div class="drawer-title">
          <span>{{ detailTitle }}</span>
          <div class="drawer-title__actions">
            <el-button
              link
              :title="detailDrawerExpanded ? '收起为侧栏' : '全屏展开'"
              @click="toggleDetailDrawerExpanded"
            >
              <el-icon :size="18">
                <ScaleToOriginal v-if="detailDrawerExpanded" />
                <FullScreen v-else />
              </el-icon>
            </el-button>
          </div>
        </div>
      </template>

      <div v-loading="detailLoading" class="detail-body">
        <div class="detail-toolbar">
          <div class="detail-toolbar__left">
            <el-input
              v-model="detailKeyword"
              clearable
              placeholder="姓名/职务/考核人/等级"
              style="width: 220px"
            />
            <span
              v-if="isDraftFromPrevious && draftSourceLabel"
              class="draft-hint"
            >
              草稿：来自 {{ draftSourceLabel }} 名单（未保存）
            </span>
            <span class="grade-chip grade-chip--a">A {{ gradeSummary.A }}</span>
            <span class="grade-chip grade-chip--b">B {{ gradeSummary.B }}</span>
            <span class="grade-chip grade-chip--c">C {{ gradeSummary.C }}</span>
            <span class="search-total">共 {{ detailRows.length }} 人</span>
          </div>
          <div class="detail-toolbar__right">
            <el-button
              v-if="canEdit"
              type="primary"
              plain
              :icon="Plus"
              @click="addPersonRow"
            >
              新增
            </el-button>
            <el-button
              v-if="canEdit"
              plain
              :loading="detailLoading"
              @click="handleLoadPreviousRoster"
            >
              带入上期名单
            </el-button>
            <el-button
              v-if="canEdit"
              type="primary"
              :loading="saving"
              @click="handleSave"
            >
              保存
            </el-button>
            <el-button :loading="exporting" :icon="Download" @click="handleExport">
              导出 Excel
            </el-button>
            <el-button
              v-if="isAdmin"
              :loading="importing"
              :icon="Upload"
              @click="triggerImport"
            >
              导入 Excel
            </el-button>
            <input
              ref="fileInputRef"
              type="file"
              accept=".xlsx,.xls"
              class="hidden-file-input"
              @change="handleImportChange"
            >
          </div>
        </div>

        <div class="detail-table-wrap">
          <el-table
            :data="filteredDetailRows"
            stripe
            class="biz-data-table performance-score-table"
            style="width: 100%; min-width: 1280px"
            :empty-text="
              detailLoading
                ? ''
                : canEdit
                  ? '本月暂无数据，新建后会自动带入默认名单，也可点「带入上期名单」或「新增」'
                  : '本月暂无绩效评分'
            "
            height="100%"
          >
            <el-table-column label="序号" width="60" align="center" fixed>
              <template #default="{ row }">
                {{ row.seq }}
              </template>
            </el-table-column>

            <el-table-column label="被考核人" width="110" fixed>
              <template #default="{ row }">
                <el-select
                  v-if="canEdit"
                  :model-value="assesseeSelectValue(row as PerformanceScoreRow)"
                  filterable
                  clearable
                  size="small"
                  placeholder="选择人员"
                  :loading="personnelLoading"
                  style="width: 100%"
                  @visible-change="(visible: boolean) => visible && ensurePersonnelLoaded()"
                  @change="(value: string) => onAssesseeSelect(row as PerformanceScoreRow, value)"
                >
                  <el-option
                    v-for="opt in assesseeOptionsForRow(row as PerformanceScoreRow)"
                    :key="opt.id"
                    :label="opt.label"
                    :value="opt.id"
                  />
                </el-select>
                <span v-else>{{ row.assesseeName || '-' }}</span>
              </template>
            </el-table-column>

            <el-table-column label="职务" min-width="140">
              <template #default="{ row }">
                <span :class="{ 'is-empty-title': !row.assesseeTitle }">
                  {{ row.assesseeTitle || (canEdit ? '选人后自动带入' : '-') }}
                </span>
              </template>
            </el-table-column>

            <el-table-column label="考核人" width="110">
              <template #default="{ row }">
                <el-select
                  v-if="canEdit"
                  v-model="row.assessorName"
                  filterable
                  clearable
                  size="small"
                  placeholder="选择考核人"
                  :loading="personnelLoading"
                  style="width: 100%"
                  @visible-change="(visible: boolean) => visible && ensurePersonnelLoaded()"
                  @change="(value: string) => handleAssessorChange(row as PerformanceScoreRow, value)"
                >
                  <el-option
                    v-for="opt in assessorOptionsForRow(row as PerformanceScoreRow)"
                    :key="opt.value"
                    :label="opt.label"
                    :value="opt.value"
                  />
                </el-select>
                <span v-else>{{ row.assessorName || '-' }}</span>
              </template>
            </el-table-column>

            <el-table-column
              v-for="item in PerformanceScoreForm.SCORE_ITEMS"
              :key="item.key"
              width="128"
              align="center"
            >
              <template #header>
                <el-tooltip placement="top" :show-after="200" :enterable="true">
                  <template #content>
                    <div class="score-criteria-tooltip">
                      <div class="score-criteria-tooltip__title">
                        {{ item.label }}（权重 {{ item.weight }}）· 打分依据
                      </div>
                      <div
                        v-for="(line, index) in item.criteria"
                        :key="index"
                        class="score-criteria-tooltip__line"
                      >
                        {{ line }}
                      </div>
                    </div>
                  </template>
                  <span class="score-header-label">
                    {{ item.label }}({{ item.weight }})
                    <el-icon class="score-header-label__icon"><QuestionFilled /></el-icon>
                  </span>
                </el-tooltip>
              </template>
              <template #default="{ row }">
                <el-input-number
                  v-if="canEdit"
                  v-model="row[item.key]"
                  :min="0"
                  :max="item.weight"
                  :precision="0"
                  :step="1"
                  controls-position="right"
                  size="small"
                  @change="handleScoreChange(row as PerformanceScoreRow)"
                />
                <span v-else>{{ PerformanceScoreForm.formatScore(row[item.key]) }}</span>
              </template>
            </el-table-column>

            <el-table-column label="增分" width="100" align="center">
              <template #default="{ row }">
                <el-input-number
                  v-if="canEdit"
                  v-model="row.bonusScore"
                  :precision="0"
                  :step="1"
                  controls-position="right"
                  size="small"
                  @change="handleScoreChange(row as PerformanceScoreRow)"
                />
                <span v-else>{{ PerformanceScoreForm.formatScore(row.bonusScore) }}</span>
              </template>
            </el-table-column>

            <el-table-column label="合计" width="80" align="center">
              <template #default="{ row }">
                <strong>{{ PerformanceScoreForm.formatScore(row.totalScore) }}</strong>
              </template>
            </el-table-column>

            <el-table-column label="等级" width="88" align="center">
              <template #default="{ row }">
                <el-tag
                  v-if="row.grade"
                  size="small"
                  :type="PerformanceScoreForm.gradeTagType(row.grade)"
                  effect="plain"
                >
                  {{ row.grade }}
                </el-tag>
                <span v-else>-</span>
              </template>
            </el-table-column>

            <el-table-column label="增分说明" min-width="140" show-overflow-tooltip>
              <template #default="{ row }">
                <el-input
                  v-if="canEdit"
                  v-model="row.bonusNote"
                  size="small"
                  placeholder="增分说明"
                />
                <span v-else>{{ row.bonusNote || '-' }}</span>
              </template>
            </el-table-column>

            <el-table-column label="实得绩效工资" width="130" align="center">
              <template #default="{ row }">
                <el-input-number
                  v-if="canEdit"
                  v-model="row.actualWage"
                  :min="0"
                  :precision="2"
                  controls-position="right"
                  size="small"
                />
                <span v-else>{{ PerformanceScoreForm.formatScore(row.actualWage) }}</span>
              </template>
            </el-table-column>

            <el-table-column
              v-if="canEdit"
              label="操作"
              width="80"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <el-button
                  link
                  type="danger"
                  @click="removePersonRow(row as PerformanceScoreRow)"
                >
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
    </el-drawer>

    <el-dialog
      v-model="createVisible"
      title="新增月份评分"
      width="420px"
      destroy-on-close
      append-to-body
    >
      <el-form label-width="88px">
        <el-form-item label="考核年份" required>
          <el-input-number
            v-model="createYear"
            :min="2000"
            :max="2100"
            controls-position="right"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="考核月份" required>
          <el-input-number
            v-model="createMonth"
            :min="1"
            :max="12"
            controls-position="right"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="confirmCreateMonth">
          打开评分
        </el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<style scoped>
.page-tip {
  margin-left: 10px;
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}

.card-header__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.performance-month-table :deep(.el-table__row) {
  cursor: pointer;
}

.grade-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 42px;
  margin-right: 6px;
  padding: 0 8px;
  height: 24px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color);
}

.grade-chip--a {
  color: var(--el-color-success);
  background: var(--el-color-success-light-9);
}

.grade-chip--b {
  color: var(--el-color-warning);
  background: var(--el-color-warning-light-9);
}

.grade-chip--c {
  color: var(--el-color-danger);
  background: var(--el-color-danger-light-9);
}

.drawer-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding-right: 12px;
}

.drawer-title__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.detail-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: calc(100vh - 120px);
  min-height: 0;
}

.detail-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.detail-toolbar__left,
.detail-toolbar__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.draft-hint {
  color: var(--el-color-warning);
  font-size: 13px;
  white-space: nowrap;
}

.detail-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.hidden-file-input {
  display: none;
}

.performance-score-table :deep(.el-input-number) {
  width: 100%;
}

.performance-score-table :deep(.el-input-number .el-input__inner) {
  text-align: center;
}

.is-empty-title {
  color: var(--el-text-color-placeholder);
  font-size: 12px;
}

.score-header-label {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  cursor: help;
  white-space: nowrap;
}

.score-header-label__icon {
  font-size: 13px;
  color: var(--el-color-primary);
}

.score-criteria-tooltip {
  max-width: 420px;
  line-height: 1.5;
}

.score-criteria-tooltip__title {
  margin-bottom: 6px;
  font-weight: 600;
}

.score-criteria-tooltip__line + .score-criteria-tooltip__line {
  margin-top: 4px;
}
</style>
