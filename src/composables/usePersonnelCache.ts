import { ref } from 'vue'
import { fetchPersonnelList } from '@/api/personnel'
import type { PersonnelRecord } from '@/models/personnel'

const personnelOptions = ref<PersonnelRecord[]>([])
let loadPromise: Promise<PersonnelRecord[]> | null = null
let loaded = false

async function loadActivePersonnel(force = false): Promise<PersonnelRecord[]> {
  if (!force && loaded) return personnelOptions.value
  if (!force && loadPromise) return loadPromise

  loadPromise = fetchPersonnelList({ status: 'active' })
    .then((result) => {
      personnelOptions.value = result
      loaded = true
      return result
    })
    .catch(() => {
      return personnelOptions.value
    })
    .finally(() => {
      loadPromise = null
    })

  return loadPromise
}

export function usePersonnelCache() {
  return {
    personnelOptions,
    loadActivePersonnel,
  }
}
