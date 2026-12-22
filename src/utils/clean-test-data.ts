"use client"

import { createClient } from "@/utils/supabase/client"

export async function clearAllTestData(): Promise<boolean> {
  try {
    // 1. Nettoyage ciblé des données de test ÉCHANTILLONS uniquement (préserve déchets, centres, plans, utilisateurs)
    if (typeof window !== "undefined" && window.localStorage) {
      localStorage.removeItem('all_data_wiped')
      localStorage.setItem('local_movements_history', '[]')
      localStorage.setItem('local_sample_overrides', '{}')
      localStorage.setItem('reception_history_records', '[]')
      localStorage.setItem('local_receptions_history', '[]')
      localStorage.setItem('reception_deleted_ids', '[]')
      localStorage.setItem('reception_synced_cloud_ids', '[]')
      localStorage.setItem('sample_inventories_custom_v1', '[]')
      localStorage.setItem('sample_documents_custom_v1', '[]')
      localStorage.removeItem('reception_form_autosave')
      localStorage.removeItem('reception_last_created_number')

      const keysToRemove: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && (
          key.startsWith('reception_draft_details_') ||
          key.startsWith('sample_draft_')
        )) {
          keysToRemove.push(key)
        }
      }
      keysToRemove.forEach(k => localStorage.removeItem(k))
    }

    // 2. Suppression des données de test ÉCHANTILLONS dans Supabase (sans jamais toucher aux déchets ni aux comptes)
    try {
      const supabase = createClient()
      await Promise.allSettled([
        supabase.from('inventories').delete().not('inv_number', 'like', 'INV-W-%'),
        supabase.from('movements').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('samples').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('receptions').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
      ])
    } catch (e) {
      console.warn("Supabase sample cleanup notice:", e)
    }

    return true
  } catch (error) {
    console.error("Erreur lors de la suppression des échantillons de test:", error)
    return false
  }
}

export function restoreDefaultDemoData() {
  if (typeof window !== "undefined" && window.localStorage) {
    localStorage.removeItem('all_data_wiped')
    localStorage.removeItem('reception_deleted_ids')
  }
}
