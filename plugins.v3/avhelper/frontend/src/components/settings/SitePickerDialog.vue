<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  modelValue: boolean
  options: { id: string; name: string; description?: string; searchText?: string }[]
  selected: string[]
  hint: string
}>()
const emit = defineEmits<{
  'update:modelValue': [open: boolean]
  confirm: [selection: string[]]
}>()

const query = ref<string | null>('')
const draft = ref<string[]>([])
const filtered = computed(() => {
  const keyword = (query.value ?? '').trim().toLowerCase()
  return props.options.filter(site =>
    (`${site.name} ${site.description ?? ''} ${site.searchText ?? ''}`).toLowerCase().includes(keyword),
  )
})

watch(() => props.modelValue, open => {
  if (open) {
    query.value = ''
    draft.value = [...props.selected]
  }
})

function selectVisible(): void {
  draft.value = [...new Set([...draft.value, ...filtered.value.map(site => site.id)])]
}

function clearVisible(): void {
  const ids = new Set(filtered.value.map(site => site.id))
  draft.value = draft.value.filter(id => !ids.has(id))
}

function confirm(): void {
  const order = new Map(props.options.map((site, index) => [site.id, index]))
  emit('confirm', [...draft.value].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)))
  emit('update:modelValue', false)
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="640" scrollable attach="body" class="avh-dialog"
    transition="avh-dialog" @update:model-value="emit('update:modelValue', $event)">
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon icon="mdi-checkbox-multiple-marked-outline" color="primary" class="me-2" />
        选择站点
      </v-card-title>
      <v-card-subtitle class="text-wrap mb-3">{{ hint }}</v-card-subtitle>
      <v-card-text>
        <v-text-field
          v-model="query"
          label="按名字筛选"
          :mobile-layout="false"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
          density="compact"
          clearable
          hide-details
          class="mb-3"
        />
        <div class="d-flex flex-wrap align-center mb-2">
          <v-btn size="small" color="primary" variant="text" @click="selectVisible">全选当前</v-btn>
          <v-btn size="small" variant="text" @click="clearVisible">清空当前</v-btn>
          <v-spacer />
          <span class="text-caption text-medium-emphasis">已选 {{ draft.length }}</span>
        </div>
        <v-divider class="mb-1" />
        <v-checkbox
          v-for="site in filtered"
          :key="site.id"
          v-model="draft"
          :value="site.id"
          density="compact"
          hide-details
          color="primary"
        >
          <template #label>
            <span class="avh-picker-option">{{ site.name }}
              <span v-if="site.description" class="text-caption text-medium-emphasis">{{ site.description }}</span>
            </span>
          </template>
        </v-checkbox>
        <div v-if="!filtered.length" class="text-caption text-medium-emphasis pa-2">没有匹配的站点。</div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)">取消</v-btn>
        <v-btn color="primary" variant="flat" @click="confirm">确定</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.avh-picker-option {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 12px;
  overflow-wrap: anywhere;
  padding-block: 6px;
}
</style>
