"use client"

import { useEffect, useRef } from "react"

interface UseRealtimeSyncOptions {
  tables: string[]
  onSync: () => void | Promise<void>
  pollIntervalMs?: number
  enabled?: boolean
}

/**
 * Hook de synchronisation temps réel haute performance et zéro consommation de quota Realtime
 * - Utilise le BroadcastChannel natif du navigateur (0ms entre onglets, 0 requête réseau, 0 message Supabase)
 * - Réagit instantanément aux mutations locales (CustomEvents) et changements de stockage
 * - Réactualise intelligemment lors du retour sur l'onglet (visibilitychange / focus)
 * - Polling d'arrière-plan espacé et poli (uniquement quand l'onglet est actif et visible)
 * - Zéro canal WebSocket superflu, éliminant les millions de messages Supabase Realtime
 */
export function useRealtimeSync({
  tables,
  onSync,
  pollIntervalMs = 45000,
  enabled = true,
}: UseRealtimeSyncOptions) {
  const onSyncRef = useRef(onSync)
  onSyncRef.current = onSync

  const isSyncingRef = useRef(false)
  const pendingSyncRef = useRef(false)
  const debounceTimerRef = useRef<any>(null)

  // Exécution sécurisée avec anti-rebond et anti-chevauchement
  const triggerSync = useRef(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }

    debounceTimerRef.current = setTimeout(async () => {
      if (isSyncingRef.current) {
        pendingSyncRef.current = true
        return
      }

      isSyncingRef.current = true
      try {
        await Promise.resolve(onSyncRef.current())
      } catch (e) {
        console.warn("[useRealtimeSync] Erreur lors de l'exécution de onSync:", e)
      } finally {
        isSyncingRef.current = false
        if (pendingSyncRef.current) {
          pendingSyncRef.current = false
          setTimeout(() => triggerSync.current(), 80)
        }
      }
    }, 50)
  })

function checkIfEventIsRelevant(entity: string, tables: string[]): boolean {
  if (!entity || tables.length === 0 || tables.includes("*") || tables.includes("all")) {
    return true
  }
  const lowEntity = entity.toLowerCase()
  if (lowEntity.includes("global") || lowEntity.includes("all")) return true

  return tables.some((t) => {
    const lowTable = t.toLowerCase()
    if (lowEntity.includes(lowTable) || lowTable.includes(lowEntity)) return true

    // Correspondances sémantiques entre entités liées
    if (lowTable.includes("appointment") || lowTable.includes("rdv") || lowTable.includes("sched")) {
      return (
        lowEntity.includes("sched") ||
        lowEntity.includes("rdv") ||
        lowEntity.includes("appoint") ||
        lowEntity.includes("waste_movements") ||
        lowEntity.includes("center")
      )
    }
    if (lowTable.includes("waste_movements")) {
      return (
        lowEntity.includes("sched") ||
        lowEntity.includes("rdv") ||
        lowEntity.includes("appoint") ||
        lowEntity.includes("waste") ||
        lowEntity.includes("package") ||
        lowEntity.includes("colis") ||
        lowEntity.includes("destruction")
      )
    }
    if (lowTable.includes("center") || lowTable.includes("centre")) {
      return (
        lowEntity.includes("center") ||
        lowEntity.includes("centre") ||
        lowEntity.includes("reception") ||
        lowEntity.includes("waste") ||
        lowEntity.includes("appointment")
      )
    }
    if (lowTable.includes("waste")) {
      return (
        lowEntity.includes("waste") ||
        lowEntity.includes("batch") ||
        lowEntity.includes("package") ||
        lowEntity.includes("colis") ||
        lowEntity.includes("destruction") ||
        lowEntity.includes("center")
      )
    }
    if (lowTable.includes("sample") || lowTable.includes("echantillon")) {
      return (
        lowEntity.includes("sample") ||
        lowEntity.includes("mvt") ||
        lowEntity.includes("movement") ||
        lowEntity.includes("location") ||
        lowEntity.includes("shelf") ||
        lowEntity.includes("inventory") ||
        lowEntity.includes("center")
      )
    }
    if (lowTable.includes("reception")) {
      return (
        lowEntity.includes("reception") ||
        lowEntity.includes("sample") ||
        lowEntity.includes("waste") ||
        lowEntity.includes("center")
      )
    }
    if (lowTable.includes("destruction")) {
      return lowEntity.includes("destruction") || lowEntity.includes("waste")
    }
    if (lowTable.includes("user") || lowTable.includes("role") || lowTable.includes("permission")) {
      return (
        lowEntity.includes("user") ||
        lowEntity.includes("role") ||
        lowEntity.includes("permission") ||
        lowEntity.includes("security")
      )
    }

    return false
  })
}

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return

    // 1. Abonnement natif BroadcastChannel (0ms entre onglets sur la même machine - 0 consommation de messages Supabase)
    let nativeBc: BroadcastChannel | null = null
    if ("BroadcastChannel" in window) {
      try {
        nativeBc = new BroadcastChannel("sgie_realtime_bus")
        nativeBc.onmessage = (event) => {
          const entity = (event.data?.entity || "").toLowerCase()
          if (checkIfEventIsRelevant(entity, tables)) {
            triggerSync.current()
          }
        }
      } catch (e) {}
    }

    // 2. Écoute des événements locaux intra-application
    const handleLocalSyncEvent = (e: any) => {
      const entity = e?.detail?.entity || ""
      if (checkIfEventIsRelevant(entity, tables)) {
        triggerSync.current()
      }
    }
    const handleStorageChange = (e: StorageEvent) => {
      if (!e.key) {
        triggerSync.current()
        return
      }
      if (checkIfEventIsRelevant(e.key, tables)) {
        triggerSync.current()
      }
    }

    // 3. Réactualisation intelligente dès le retour de l'utilisateur sur l'onglet
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerSync.current()
      }
    }

    const handleFocus = () => {
      triggerSync.current()
    }

    window.addEventListener("eged-data-updated", handleLocalSyncEvent)
    window.addEventListener("sgie-sync-event", handleLocalSyncEvent)
    window.addEventListener("storage", handleStorageChange)
    window.addEventListener("visibilitychange", handleVisibilityChange)
    window.addEventListener("focus", handleFocus)

    // 4. Polling doux en tâche de fond (toutes les 45s-60s uniquement si l'onglet est visible et actif)
    const effectiveInterval = Math.max(pollIntervalMs || 45000, 30000)
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible" && typeof document.hasFocus === "function" && document.hasFocus()) {
        triggerSync.current()
      }
    }, effectiveInterval)

    return () => {
      clearInterval(intervalId)
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
      }
      window.removeEventListener("eged-data-updated", handleLocalSyncEvent)
      window.removeEventListener("sgie-sync-event", handleLocalSyncEvent)
      window.removeEventListener("storage", handleStorageChange)
      window.removeEventListener("visibilitychange", handleVisibilityChange)
      window.removeEventListener("focus", handleFocus)

      if (nativeBc) {
        try {
          nativeBc.close()
        } catch (e) {}
      }
    }
  }, [tables.join(","), pollIntervalMs, enabled])
}
