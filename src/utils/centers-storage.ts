"use client"

import { createClient } from "@/utils/supabase/client"
import { broadcastDataMutation } from "@/utils/realtimeBus"
import { DEFAULT_OFFICIAL_CENTERS } from "./centers-seed"

export interface Center {
  id: string
  center_code: string // Ex: "CTR-2026-0001"
  name: string
  center_type: string
  ifu_number?: string // Numéro IFU (Identifiant Fiscal Unique)
  city: string
  country?: string
  address?: string
  contact_person?: string
  phone?: string
  email?: string
  username?: string // Identifiant personnalisé éventuel choisi par la structure
  password?: string // Mot de passe d'accès pour le centre
  account_status?: "Actif" | "Suspendu"
  last_login?: string
  created_at: string
  updated_at?: string
  has_changed_password?: boolean
  must_change_password?: boolean
}

/**
 * Génère le mot de passe initial sécurisé par défaut pour un centre apporteur
 * Ex: CTR-2026-0001 -> AbMed@CTR20260001!
 */
export function getCenterDefaultPassword(centerCode: string): string {
  const clean = (centerCode || "CTR").replace(/[^a-zA-Z0-9]/g, "")
  return `AbMed@${clean}!`
}

export const CENTER_TYPES = [
  "Officine privée de pharmacie",
  "Établissement hospitalier / Clinique",
  "Zone Sanitaire",
  "Promoteur d'essai clinique",
  "Grossiste-répartiteur pharmaceutique",
  "Laboratoire d'analyses médicales",
  "Industrie / Fabricant pharmaceutique",
  "Organisme de santé publique / ONG",
  "Site d'essai clinique",
  "Autre structure sanitaire",
]

export const LOCAL_STORAGE_CENTERS_KEY = "registered_centers_v1"

/**
 * Génère le prochain identifiant unique pour un nouveau centre (ex: CTR-2026-0001)
 */
export function generateNextCenterCode(existingCenters: Center[], customYear?: number): string {
  const currentYear = customYear || new Date().getFullYear()
  const prefix = `CTR-${currentYear}-`

  let maxNum = 0
  if (Array.isArray(existingCenters)) {
    for (const c of existingCenters) {
      if (!c.center_code) continue
      const match = c.center_code.match(/^CTR-(\d{4})-(\d+)$/)
      if (match) {
        const year = parseInt(match[1], 10)
        const seq = parseInt(match[2], 10)
        if (year === currentYear && !isNaN(seq) && seq > maxNum) {
          maxNum = seq
        }
      }
    }
  }

  const nextSeq = maxNum + 1
  return `${prefix}${nextSeq.toString().padStart(4, "0")}`
}

// Cache en mémoire pour éliminer les latences et les sauts d'affichage
let memoryCentersCache: Center[] | null = null

/**
 * Récupère instantanément les centres depuis la mémoire ou le localStorage (synchrone)
 */
export function getRegisteredCentersSync(): Center[] {
  if (memoryCentersCache && memoryCentersCache.length > 0) {
    return memoryCentersCache
  }

  // Base officielle garantie (46 structures répertoriées avec mots de passe par défaut)
  const defaultList: Center[] = DEFAULT_OFFICIAL_CENTERS.map(c => ({
    ...c,
    password: c.password || getCenterDefaultPassword(c.center_code),
    account_status: c.account_status || "Actif"
  }))

  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_CENTERS_KEY)
      if (stored) {
        const parsed: Center[] = JSON.parse(stored)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const centerMap = new Map<string, Center>()
          defaultList.forEach(c => centerMap.set(c.center_code, c))
          parsed.forEach(c => {
            if (c.center_code) {
              const base = centerMap.get(c.center_code)
              centerMap.set(c.center_code, {
                ...(base || c),
                ...c,
                password: c.password || base?.password || getCenterDefaultPassword(c.center_code),
                account_status: c.account_status || base?.account_status || "Actif"
              })
            }
          })
          const merged = Array.from(centerMap.values())
          memoryCentersCache = merged
          return merged
        }
      }
      localStorage.setItem(LOCAL_STORAGE_CENTERS_KEY, JSON.stringify(defaultList))
    } catch (e) {}
  }
  memoryCentersCache = defaultList
  return defaultList
}

/**
 * Construit une table de correspondance Nom normalisé -> Code CTR
 */
export function buildCenterCodeMap(centers: Center[]): Map<string, string> {
  const map = new Map<string, string>()
  centers.forEach((c) => {
    if (c.center_code && c.name) {
      map.set(c.name.trim().toUpperCase(), c.center_code)
      if (c.id) map.set(c.id, c.center_code)
    }
  })
  return map
}

/**
 * Résout le code CTR d'un centre à partir de son nom ou de son code
 */
export function resolveCenterCode(nameOrCode?: string | null, centers?: Center[]): string | null {
  if (!nameOrCode) return null
  const clean = nameOrCode.trim()
  if (clean.startsWith("CTR-")) return clean
  const list = centers || getRegisteredCentersSync()
  const found = list.find(
    (c) => c.center_code === clean || c.name.trim().toUpperCase() === clean.toUpperCase() || c.id === clean
  )
  return found?.center_code || null
}

/**
 * Récupère tous les centres répertoriés (Supabase + localStorage avec synchronisation transparente)
 */
export async function getRegisteredCenters(): Promise<Center[]> {
  const baseList = getRegisteredCentersSync()
  const centerMap = new Map<string, Center>()
  baseList.forEach(c => centerMap.set(c.center_code, c))

  // 1. Synchroniser avec Supabase Cloud via KV-registered_centers_v1 et waste_movements (table universelle active)
  try {
    const supabase = createClient()

    // A. Récupérer le registre complet KV depuis Supabase Cloud
    const { data: kvData } = await supabase
      .from("waste_movements")
      .select("observations")
      .eq("type", "CLOUD_KV_SYNC")
      .eq("batch", "registered_centers_v1")
      .maybeSingle()

    if (kvData && kvData.observations) {
      try {
        const cloudCenters = JSON.parse(kvData.observations)
        if (Array.isArray(cloudCenters) && cloudCenters.length > 0) {
          cloudCenters.forEach((c: Center) => {
            if (c.center_code) {
              const existing = centerMap.get(c.center_code)
              const existingTime = existing?.updated_at ? new Date(existing.updated_at).getTime() : 0
              const cloudTime = c.updated_at ? new Date(c.updated_at).getTime() : 0
              const preferExisting = Boolean(existing && existingTime > cloudTime)
              const merged = preferExisting ? { ...c, ...existing } : { ...(existing || c), ...c }
              const hasChanged =
                merged.has_changed_password === true ||
                merged.must_change_password === false ||
                existing?.has_changed_password === true ||
                c.has_changed_password === true
              centerMap.set(c.center_code, {
                ...merged,
                password: merged.password || getCenterDefaultPassword(c.center_code),
                has_changed_password: hasChanged ? true : merged.has_changed_password,
                must_change_password: hasChanged ? false : merged.must_change_password,
                account_status: merged.account_status || "Actif",
              })
            }
          })
        }
      } catch {}
    }

    // B. Récupérer les centres individuels synchronisés (type = 'Synchronisation Centre')
    const { data: syncMvts } = await supabase
      .from("waste_movements")
      .select("batch, observations, date, created_at")
      .eq("type", "Synchronisation Centre")
      .order("date", { ascending: true })

    if (Array.isArray(syncMvts) && syncMvts.length > 0) {
      syncMvts.forEach((m: any) => {
        try {
          const item = JSON.parse(m.observations || "{}")
          const code = item.center_code || m.batch
          if (!code) return
          const existing = centerMap.get(code)
          const existingTime = existing?.updated_at ? new Date(existing.updated_at).getTime() : 0
          const itemTime = (item.updated_at || m.date || m.created_at) ? new Date(item.updated_at || m.date || m.created_at).getTime() : 0
          const preferExisting = Boolean(existing && existingTime > itemTime)

          const defaultPwd = getCenterDefaultPassword(code)
          const resolvedPassword = preferExisting
            ? (existing?.password || item.password || defaultPwd)
            : (item.password || existing?.password || defaultPwd)

          const resolvedHasChanged = preferExisting
            ? (existing?.has_changed_password ?? item.has_changed_password)
            : (item.has_changed_password !== undefined ? item.has_changed_password : existing?.has_changed_password)

          const resolvedMustChange = preferExisting
            ? (existing?.must_change_password ?? item.must_change_password)
            : (item.must_change_password !== undefined ? item.must_change_password : existing?.must_change_password)

          const inferredChanged =
            resolvedHasChanged === true ||
            resolvedMustChange === false ||
            (Boolean(resolvedPassword) && resolvedPassword !== defaultPwd && resolvedMustChange !== true)

          const c: Center = {
            id: item.id || existing?.id || `center-${Date.now()}-${Math.random()}`,
            center_code: code,
            name: item.name || existing?.name || "Centre sans nom",
            center_type: item.center_type || existing?.center_type || "Officine privée de pharmacie",
            ifu_number: item.ifu_number ?? existing?.ifu_number ?? "",
            city: item.city || existing?.city || "Cotonou",
            country: item.country || existing?.country || "Bénin",
            address: item.address ?? existing?.address ?? "",
            contact_person: item.contact_person ?? existing?.contact_person ?? "",
            phone: item.phone ?? existing?.phone ?? "",
            email: item.email ?? existing?.email ?? "",
            username: preferExisting ? (existing?.username ?? item.username) : (item.username ?? existing?.username),
            password: resolvedPassword,
            has_changed_password: inferredChanged ? true : false,
            must_change_password: inferredChanged ? false : (resolvedMustChange ?? true),
            account_status: item.account_status || existing?.account_status || "Actif",
            last_login: item.last_login || existing?.last_login,
            created_at: item.created_at || existing?.created_at || m.created_at || new Date().toISOString(),
            updated_at: preferExisting
              ? (existing?.updated_at || item.updated_at || m.date || m.created_at || new Date().toISOString())
              : (item.updated_at || m.date || m.created_at || new Date().toISOString()),
          }
          centerMap.set(c.center_code, c)
        } catch {}
      })
    }

    // C. Découverte directe depuis Supabase waste_batches pour garantir 100% de concordance multi-postes
    const { data: cloudBatches } = await supabase
      .from("waste_batches")
      .select("source_structure, source_type, city, depositor_name, depositor_phone, reception_date")

    if (Array.isArray(cloudBatches) && cloudBatches.length > 0) {
      const existingNames = new Set(Array.from(centerMap.values()).map(c => (c.name || "").trim().toUpperCase()))
      cloudBatches.forEach((b: any) => {
        const name = (b.source_structure || "").trim()
        if (name && name !== "Interne ABMed" && !existingNames.has(name.toUpperCase())) {
          existingNames.add(name.toUpperCase())
          const code = generateNextCenterCode(Array.from(centerMap.values()))
          const newCenter: Center = {
            id: `ctr-auto-${Date.now()}-${centerMap.size}`,
            center_code: code,
            name: name,
            center_type: b.source_type || "Officine privée de pharmacie",
            city: b.city || "Cotonou",
            country: "Bénin",
            contact_person: b.depositor_name || "",
            phone: b.depositor_phone || "",
            email: `${code.toLowerCase()}@portail-abmed.bj`,
            password: getCenterDefaultPassword(code),
            account_status: "Actif",
            created_at: b.reception_date ? new Date(b.reception_date).toISOString() : new Date().toISOString(),
          }
          centerMap.set(code, newCenter)
        }
      })
    }
  } catch (err) {
    console.warn("Notice fetch centers Supabase:", err)
  }

  // 2. Découverte automatique additive à partir du localStorage local (si existant)
  if (typeof window !== "undefined") {
    const existingList = Array.from(centerMap.values())
    const autoDiscovered = autoDiscoverCentersFromExistingData(existingList)
    autoDiscovered.forEach((c) => {
      if (!centerMap.has(c.center_code)) {
        centerMap.set(c.center_code, c)
      }
    })
  }

  const list = Array.from(centerMap.values()).sort((a, b) => {
    return (a.center_code || "").localeCompare(b.center_code || "")
  })

  // Mettre à jour les caches
  memoryCentersCache = list
  if (typeof window !== "undefined" && list.length > 0) {
    try {
      localStorage.setItem(LOCAL_STORAGE_CENTERS_KEY, JSON.stringify(list))
    } catch (e) {}
  }

  return list
}

/**
 * Découvre automatiquement les centres déjà saisis dans les réceptions ou lots de déchets passés
 */
export function autoDiscoverCentersFromExistingData(existingList: Center[] = []): Center[] {
  if (typeof window === "undefined") return []
  const discovered: Center[] = []
  const seenNames = new Set<string>()

  // Ignorer les centres déjà connus
  existingList.forEach((e) => {
    if (e.name) seenNames.add(e.name.trim().toUpperCase())
  })

  try {
    // A. Depuis les réceptions d'échantillons
    const recStored = localStorage.getItem("reception_history_records")
    if (recStored) {
      const recs = JSON.parse(recStored)
      if (Array.isArray(recs)) {
        recs.forEach((r: any) => {
          const name = (r.supplier || "").trim()
          if (name && name !== "DEMANDEUR NON PRÉCISÉ" && !seenNames.has(name.toUpperCase())) {
            seenNames.add(name.toUpperCase())
            const code = generateNextCenterCode([...existingList, ...discovered])
            discovered.push({
              id: `ctr-auto-${Date.now()}-${discovered.length}`,
              center_code: r.center_code || code,
              name: name,
              center_type: r.source_type || "Officine privée de pharmacie",
              city: r.city || "Cotonou",
              country: r.country || "Bénin",
              contact_person: r.contact_person || r.inspector || "",
              phone: r.phone || "",
              email: r.email || "",
              created_at: r.date_reception ? new Date(r.date_reception).toISOString() : new Date().toISOString(),
            })
          }
        })
      }
    }

    // B. Depuis les lots de déchets
    const wasteStored = localStorage.getItem("waste_batches_custom_v1")
    if (wasteStored) {
      const batches = JSON.parse(wasteStored)
      if (Array.isArray(batches)) {
        batches.forEach((b: any) => {
          const name = (b.source_structure || "").trim()
          if (name && name !== "Interne ABMed" && !seenNames.has(name.toUpperCase())) {
            seenNames.add(name.toUpperCase())
            const code = generateNextCenterCode([...existingList, ...discovered])
            discovered.push({
              id: `ctr-auto-${Date.now()}-${discovered.length}`,
              center_code: b.center_code || code,
              name: name,
              center_type: b.source_type || "Officine privée de pharmacie",
              city: b.city || "Cotonou",
              country: "Bénin",
              contact_person: b.depositor_name || "",
              phone: b.depositor_phone || "",
              created_at: b.reception_date ? new Date(b.reception_date).toISOString() : new Date().toISOString(),
            })
          }
        })
      }
    }
  } catch (e) {
    console.warn("Erreur auto-découverte centres:", e)
  }

  return discovered
}

/**
 * Enregistre ou met à jour un centre dans localStorage et Supabase Cloud
 */
export async function saveCenter(centerData: Partial<Center>): Promise<Center> {
  const existingList = await getRegisteredCenters()
  const cleanName = (centerData.name || "").trim().toUpperCase()

  // Vérifier si un centre avec le même code ou même nom existe déjà
  let target = existingList.find(
    (c) => (centerData.center_code && c.center_code === centerData.center_code) ||
           (centerData.id && c.id === centerData.id) ||
           (cleanName && c.name.trim().toUpperCase() === cleanName)
  )

  const centerCode = target?.center_code || centerData.center_code || generateNextCenterCode(existingList)
  const id = target?.id || centerData.id || `ctr-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`

  const updatedCenter: Center = {
    id: id,
    center_code: centerCode,
    name: centerData.name ? centerData.name.trim() : (target?.name || "Centre Inconnu"),
    center_type: centerData.center_type || target?.center_type || "Officine privée de pharmacie",
    ifu_number: centerData.ifu_number !== undefined ? centerData.ifu_number.trim() : (target?.ifu_number ?? ""),
    city: centerData.city || target?.city || "Cotonou",
    country: centerData.country || target?.country || "Bénin",
    address: centerData.address ?? target?.address ?? "",
    contact_person: centerData.contact_person ?? target?.contact_person ?? "",
    phone: centerData.phone ?? target?.phone ?? "",
    email: centerData.email ?? target?.email ?? "",
    username: centerData.username ?? target?.username,
    password: centerData.password || target?.password || getCenterDefaultPassword(centerCode),
    has_changed_password: centerData.has_changed_password !== undefined 
      ? centerData.has_changed_password 
      : (target?.has_changed_password ?? false),
    must_change_password: centerData.must_change_password !== undefined 
      ? centerData.must_change_password 
      : (target?.must_change_password ?? (target?.has_changed_password ? false : true)),
    account_status: centerData.account_status || target?.account_status || "Actif",
    last_login: centerData.last_login || target?.last_login,
    created_at: target?.created_at || centerData.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  // 1. Sauvegarde locale
  const filtered = existingList.filter((c) => c.center_code !== centerCode && c.id !== id)
  const newList = [updatedCenter, ...filtered]
  memoryCentersCache = newList

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_CENTERS_KEY, JSON.stringify(newList))
    } catch (e) {}
  }

  // 2. Synchronisation Cloud Supabase (via waste_movements pour compatibilité universelle)
  try {
    const supabase = createClient()
    await supabase.from("waste_movements").upsert(
      [
        {
          mvt_number: `CTR-SYNC-${updatedCenter.center_code}`,
          date: updatedCenter.updated_at || new Date().toISOString(),
          type: "Synchronisation Centre",
          batch: updatedCenter.center_code,
          waste_type: updatedCenter.center_type,
          commercial_name: updatedCenter.name,
          quantity: "1 Centre",
          operator: updatedCenter.contact_person || "Admin EGED",
          source_structure: updatedCenter.name,
          depositor_name: updatedCenter.contact_person || null,
          observations: JSON.stringify(updatedCenter),
        },
      ],
      { onConflict: "mvt_number" }
    )
  } catch (err) {
    console.warn("Échec upsert center Supabase:", err)
  }

  // Notifier l'application en temps réel
  broadcastDataMutation({ entity: "centers,waste_movements,audit", action: "save" })

  // Tracer dans le Journal d'Audit
  if (typeof window !== "undefined") {
    import("@/app/dashboard/admin/adminMockData").then(({ recordAuditLog }) => {
      recordAuditLog(
        target ? "Modification Centre" : "Enregistrement Centre",
        "Centres Apporteurs",
        `${target ? 'Mise à jour' : 'Enregistrement'} de la structure ${updatedCenter.name} (${updatedCenter.center_code}) - Ville : ${updatedCenter.city}`,
        updatedCenter.contact_person || updatedCenter.name
      )
    }).catch(() => {})
  }

  return updatedCenter
}

/**
 * Supprime un centre du registre
 */
export async function deleteCenter(centerIdOrCode: string): Promise<boolean> {
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_CENTERS_KEY)
      if (stored) {
        const list: Center[] = JSON.parse(stored)
        const updated = list.filter((c) => c.id !== centerIdOrCode && c.center_code !== centerIdOrCode)
        memoryCentersCache = updated
        localStorage.setItem(LOCAL_STORAGE_CENTERS_KEY, JSON.stringify(updated))
      }
    } catch (e) {}
  }

  try {
    const supabase = createClient()
    await supabase
      .from("waste_movements")
      .delete()
      .or(`mvt_number.eq.CTR-SYNC-${centerIdOrCode},batch.eq.${centerIdOrCode}`)
  } catch (e) {
    console.warn("Supabase center delete notice:", e)
  }

  broadcastDataMutation({ entity: "centers", action: "delete" })
  return true
}

export interface CenterDetailedStats {
  center: Center
  samplesReceptionsCount: number
  samplesCount: number
  wasteBatchesCount: number
  wasteTotalWeightKg: number
  lastActivityDate: string | null
  receptions: any[]
  wasteBatches: any[]
}

/**
 * Calcule les données consolidées par centre (échantillons + déchets)
 */
export function calculateCentersData(
  centers: Center[],
  receptions: any[],
  wasteBatches: any[]
): CenterDetailedStats[] {
  return centers.map((center) => {
    const code = (center.center_code || "").trim().toUpperCase()
    const name = (center.name || "").trim().toUpperCase()

    // 1. Réceptions d'échantillons associées
    const matchedReceptions = receptions.filter((r) => {
      const rCode = (r.center_code || "").trim().toUpperCase()
      const rName = (r.supplier || r.source_structure || "").trim().toUpperCase()
      return (code && rCode === code) || (name && rName === name)
    })

    let samplesCount = 0
    matchedReceptions.forEach((r) => {
      if (Array.isArray(r.samples_data)) {
        samplesCount += r.samples_data.length
      } else if (Array.isArray(r.samples)) {
        samplesCount += (r.samples[0]?.count ?? r.samples.length)
      } else {
        samplesCount += 1
      }
    })

    // 2. Lots de déchets associés
    const matchedWasteBatches = wasteBatches.filter((b) => {
      const bCode = (b.center_code || "").trim().toUpperCase()
      const bName = (b.source_structure || "").trim().toUpperCase()
      return (code && bCode === code) || (name && bName === name)
    })

    const wasteTotalWeightKg = matchedWasteBatches.reduce((acc, b) => {
      const qty = parseFloat(b.quantity) || 0
      return acc + qty
    }, 0)

    // 3. Dernière date d'activité
    const dates: string[] = []
    matchedReceptions.forEach((r) => {
      if (r.date_reception) dates.push(r.date_reception)
    })
    matchedWasteBatches.forEach((b) => {
      if (b.reception_date) dates.push(b.reception_date)
    })

    dates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())
    const lastActivityDate = dates.length > 0 ? dates[0] : null

    return {
      center,
      samplesReceptionsCount: matchedReceptions.length,
      samplesCount,
      wasteBatchesCount: matchedWasteBatches.length,
      wasteTotalWeightKg: Math.round(wasteTotalWeightKg * 100) / 100,
      lastActivityDate,
      receptions: matchedReceptions,
      wasteBatches: matchedWasteBatches,
    }
  })
}

/**
 * Réinitialise le mot de passe initial pour un centre apporteur
 * et force l'obligation de changement à la première connexion
 */
export async function resetCenterPassword(centerCode: string): Promise<string | null> {
  const centers = await getRegisteredCenters()
  const target = centers.find(c => c.center_code === centerCode || c.id === centerCode)
  if (!target) return null
  const defaultPass = getCenterDefaultPassword(target.center_code)
  await saveCenter({
    ...target,
    password: defaultPass,
    has_changed_password: false,
    must_change_password: true,
  })

  if (typeof window !== "undefined") {
    import("@/app/dashboard/admin/adminMockData").then(({ recordAuditLog }) => {
      recordAuditLog(
        "Réinitialisation Mot de Passe",
        "Sécurité & Accès",
        `Réinitialisation du mot de passe initial pour l'établissement ${target.name} (${target.center_code}) avec obligation de changement à la reconnexion`,
        "Administrateur ABMeD"
      )
    }).catch(() => {})
  }

  return defaultPass
}

/**
 * Active ou suspend le compte d'un centre apporteur
 */
export async function toggleCenterStatus(centerCode: string, newStatus: "Actif" | "Suspendu"): Promise<boolean> {
  const centers = await getRegisteredCenters()
  const target = centers.find(c => c.center_code === centerCode || c.id === centerCode)
  if (!target) return false
  await saveCenter({
    ...target,
    account_status: newStatus,
  })

  if (typeof window !== "undefined") {
    import("@/app/dashboard/admin/adminMockData").then(({ recordAuditLog }) => {
      recordAuditLog(
        newStatus === "Actif" ? "Activation Compte" : "Suspension Compte",
        "Sécurité & Accès",
        `Passage du compte de ${target.name} (${target.center_code}) au statut : ${newStatus}`,
        "Administrateur ABMeD"
      )
    }).catch(() => {})
  }

  return true
}
