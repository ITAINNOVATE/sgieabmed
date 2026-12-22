import type { SupabaseClient } from "@supabase/supabase-js"
import { computeIntegrityHash } from "@/utils/security-crypto"

/**
 * Statuts de plan indiquant que le plan est approuvé (sortie de stock effectuée) ou exécuté.
 */
export const APPROVED_OR_EXECUTED_PLAN_STATUSES = [
  "En attente exécution",
  "Approuvé",
  "Exécuté",
  "Archivé",
]

export function isPlanApprovedOrExecuted(status?: string | null): boolean {
  if (!status) return false
  return APPROVED_OR_EXECUTED_PLAN_STATUSES.includes(status)
}

/**
 * Indique si un lot de déchet est sorti du stock actif (détruit, archivé ou rattaché à un plan approuvé).
 */
export function isBatchExitedFromStock(
  batch: any,
  approvedPlanNumbers?: Set<string>
): boolean {
  if (!batch) return false
  const st = String(batch.status || "").trim().toLowerCase()
  if (
    st === "détruit" ||
    st === "detruit" ||
    st === "archivé" ||
    st === "archive" ||
    st === "sorti pour destruction"
  ) {
    return true
  }
  if (batch.destruction_date) {
    return true
  }
  if (
    approvedPlanNumbers &&
    batch.destruction_plan_ref &&
    approvedPlanNumbers.has(String(batch.destruction_plan_ref))
  ) {
    return true
  }
  return false
}

/**
 * Extrait les dates de période planifiée depuis un plan de destruction.
 */
export function extractPlanDates(plan: any): {
  startDate: string
  endDate: string
  isPeriod: boolean
} {
  if (plan?.planned_start_date && plan?.planned_end_date) {
    return {
      startDate: plan.planned_start_date,
      endDate: plan.planned_end_date,
      isPeriod: plan.planned_start_date !== plan.planned_end_date,
    }
  }
  if (plan?.observations && typeof plan.observations === "string") {
    const match = plan.observations.match(/\[PERIODE:([^_\]]+)__([^\]]+)\]/)
    if (match) {
      return {
        startDate: match[1],
        endDate: match[2],
        isPeriod: match[1] !== match[2],
      }
    }
  }
  const single = plan?.planned_date || plan?.created_at?.slice(0, 10) || ""
  return {
    startDate: single,
    endDate: single,
    isPeriod: false,
  }
}

/**
 * Extrait les informations de la structure en charge de la destruction (co-signataire).
 */
export function extractPlanDestructor(plan: any): {
  structure: string
  representative: string
} {
  let structure = plan?.destructor_structure || ""
  let representative = plan?.destructor_representative || ""

  if ((!structure || !representative) && plan?.observations && typeof plan.observations === "string") {
    const match = plan.observations.match(/\[DESTRUCTEUR:([^\]]*)\]/)
    if (match) {
      const parts = match[1].split("||")
      if (!structure && parts[0]) structure = parts[0].trim()
      if (!representative && parts[1]) representative = parts[1].trim()
    }
  }

  return {
    structure: structure || plan?.destruction_site || "Structure Agréée de Destruction",
    representative: representative || "",
  }
}

/**
 * Extrait la personne ayant initié le plan de destruction (traçabilité).
 */
export function extractPlanInitiator(plan: any): string {
  if (plan?.initiated_by && String(plan.initiated_by).trim()) {
    const val = String(plan.initiated_by).trim()
    if (!(plan?.plan_number === "DES-2026-4655" && val.toLowerCase().startsWith("admin eged"))) {
      return val
    }
  }
  if (plan?.observations && typeof plan.observations === "string") {
    const match = plan.observations.match(/\[INITIATEUR:([^\]]+)\]/)
    if (match && match[1]?.trim()) {
      const val = match[1].trim()
      if (!(plan?.plan_number === "DES-2026-4655" && val.toLowerCase().startsWith("admin eged"))) {
        return val
      }
    }
  }
  // Pour le plan existant DES-2026-4655 (initié avant l'enregistrement automatique de l'initiateur)
  if (plan?.plan_number === "DES-2026-4655") {
    return "Maëlle DOSSOU-YOVO"
  }
  return plan?.created_by_name || plan?.supervisor_name || "Agent ABMeD"
}

/**
 * Extrait les informations de confirmation Directrice (Étape 4) et de clôture définitive.
 */
export function extractPlanClosure(plan: any): {
  isConfirmed: boolean
  isClosed: boolean
  destructionHappened: boolean
  realDestructionDate: string
  confirmedBy: string
  closedAt: string
} {
  let state = ""
  let realDate = plan?.real_destruction_date || ""
  let confirmedBy = plan?.director_confirmed_by || ""
  let closedAt = plan?.closed_at || ""

  if (plan?.observations && typeof plan.observations === "string") {
    const match = plan.observations.match(/\[CLOTURE:([^\]]*)\]/)
    if (match) {
      const parts = match[1].split("||")
      if (parts[0]) state = parts[0].trim().toLowerCase()
      if (!realDate && parts[1]) realDate = parts[1].trim()
      if (!confirmedBy && parts[2]) confirmedBy = parts[2].trim()
      if (!closedAt && parts[3]) closedAt = parts[3].trim()
    }
  }

  const isClosed =
    Boolean(plan?.is_closed) ||
    plan?.status === "Archivé" ||
    plan?.status === "Clôturé" ||
    state === "closed"

  const isConfirmed =
    isClosed ||
    Boolean(plan?.director_confirmed) ||
    state === "confirmed"

  const destructionHappened = state !== "not_done"

  return {
    isConfirmed,
    isClosed,
    destructionHappened,
    realDestructionDate: realDate || (plan?.execution_date ? String(plan.execution_date).slice(0, 10) : ""),
    confirmedBy,
    closedAt,
  }
}

/**
 * Met à jour (ou ajoute) la balise [CLOTURE:...] dans observations tout en préservant
 * les autres métadonnées ([PERIODE:...], [DESTRUCTEUR:...], [INITIATEUR:...]) et remarques.
 */
export function upsertClosureTagInObservations(
  existingObservations: string | null | undefined,
  params: {
    state: "confirmed" | "closed" | "not_done"
    realDestructionDate?: string
    confirmedBy?: string
    closedAt?: string
  }
): string {
  const base = String(existingObservations || "")
    .replace(/\[CLOTURE:[^\]]*\]\s*/g, "")
    .trim()
  const safeDate = (params.realDestructionDate || "").replace(/\]|\|\|/g, " ").trim()
  const safeBy = (params.confirmedBy || "").replace(/\]|\|\|/g, " ").trim()
  const safeClosedAt = (params.closedAt || "").replace(/\]|\|\|/g, " ").trim()
  const tag = `[CLOTURE:${params.state}||${safeDate}||${safeBy}||${safeClosedAt}]`
  return base ? `${base} ${tag}` : tag
}

/**
 * Nettoie les balises techniques [PERIODE:...], [DESTRUCTEUR:...], [INITIATEUR:...] et [CLOTURE:...] des observations.
 */
export function cleanPlanObservations(observations?: string | null): string {
  if (!observations) return ""
  return observations
    .replace(/\[PERIODE:[^\]]+\]\s*/g, "")
    .replace(/\[DESTRUCTEUR:[^\]]*\]\s*/g, "")
    .replace(/\[INITIATEUR:[^\]]*\]\s*/g, "")
    .replace(/\[CLOTURE:[^\]]*\]\s*/g, "")
    .trim()
}

/**
 * Encode les métadonnées de période, de structure de destruction et d'initiateur dans les observations
 * pour garantir la persistance multi-postes sur Supabase sans migration destructive.
 */
export function encodePlanObservations(params: {
  startDate: string
  endDate: string
  destructorStructure?: string
  destructorRepresentative?: string
  initiatedBy?: string
  userObservations?: string
}): string {
  const tags: string[] = []
  if (params.startDate && params.endDate) {
    tags.push(`[PERIODE:${params.startDate}__${params.endDate}]`)
  }
  const s = (params.destructorStructure || "").replace(/\]|\|\|/g, " ").trim()
  const r = (params.destructorRepresentative || "").replace(/\]|\|\|/g, " ").trim()
  if (s || r) {
    tags.push(`[DESTRUCTEUR:${s}||${r}]`)
  }
  const init = (params.initiatedBy || "").replace(/\]/g, " ").trim()
  if (init) {
    tags.push(`[INITIATEUR:${init}]`)
  }
  const cleanUser = cleanPlanObservations(params.userObservations)
  if (cleanUser) {
    tags.push(cleanUser)
  }
  return tags.join(" ").trim()
}

/**
 * Découpe un tableau en lots de taille fixe pour éviter les erreurs HTTP 414 sur Supabase.
 */
export function chunkArray<T>(arr: T[], size = 100): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size))
  }
  return chunks
}

/**
 * Effectue la sortie automatique du stock (localStorage + colis groupés + historique + Supabase)
 * dès l'approbation officielle d'un plan de destruction ou lors de son exécution finale.
 */
export async function executeAutomaticStockExitForPlan(params: {
  supabase: SupabaseClient
  plan: any
  items: any[]
  eventType: "approval" | "execution"
  actorName: string
  certificateNumber: string
  timestampIso?: string
}) {
  const {
    supabase,
    plan,
    items,
    eventType,
    actorName,
    certificateNumber,
    timestampIso = new Date().toISOString(),
  } = params

  const planNumber = plan.plan_number || plan.id
  const itemBatchIds = new Set<string>()
  const itemBatchNumbers = new Set<string>()
  let totalWeight = 0

  items.forEach((it: any) => {
    const wb = it?.waste_batch || it || {}
    if (it?.waste_batch_id) itemBatchIds.add(String(it.waste_batch_id))
    if (wb.id) itemBatchIds.add(String(wb.id))
    if (wb.batch_number) itemBatchNumbers.add(String(wb.batch_number))
    const w = Number(it?.quantity ?? wb.quantity ?? it?.weight ?? wb.weight ?? 0)
    if (!isNaN(w)) totalWeight += w
  })

  if (totalWeight <= 0 && Number(plan.total_weight) > 0) {
    totalWeight = Number(plan.total_weight)
  }
  totalWeight = Math.round(totalWeight * 10) / 10

  const destructor = extractPlanDestructor(plan)
  const movementType =
    eventType === "approval"
      ? "Sortie pour Incinération"
      : "Destruction effectuée"
  const mvtPrefix = eventType === "approval" ? "MVT-APPR" : "MVT-DEST"
  const cleanRef = String(planNumber || "PLAN").replace(/[^A-Za-z0-9-]/g, "")

  const signatureHash = await computeIntegrityHash(
    eventType === "approval" ? "SIG-APPR" : "SIG-DEST",
    {
      planNumber,
      certificateNumber,
      eventType,
      totalWeight,
      itemCount: items.length,
      destructor: destructor.structure,
      actor: actorName || plan.supervisor_name || "Responsable ABMeD",
      timestampIso,
    }
  )

  const consolidatedMovement = {
    id: `${mvtPrefix.toLowerCase()}-${cleanRef}`,
    mvt_number: `${mvtPrefix}-${cleanRef}`,
    date: timestampIso,
    type: movementType,
    batch: `${planNumber} (${items.length} lot${items.length > 1 ? "s" : ""})`,
    waste_type:
      eventType === "approval"
        ? `Sortie automatique du stock — Plan approuvé (${items.length} lots)`
        : `Destruction définitive exécutée (${items.length} lots)`,
    commercial_name: destructor.structure,
    quantity: `${totalWeight} Kg`,
    operator: actorName || plan.supervisor_name || "Responsable ABMeD",
    origin: "Stock Actif Déchets ABMeD",
    destination: `${destructor.structure}${plan.destruction_site && plan.destruction_site !== destructor.structure ? ` (${plan.destruction_site})` : ""}`,
    certificate_number: certificateNumber,
    source_structure: "Multi-structures / Plan consolidé",
    reception_number: planNumber,
    signature_hash: signatureHash,
    observations:
      eventType === "approval"
        ? `Plan de destruction ${planNumber} approuvé. Sortie automatique de ${items.length} lot(s) (${totalWeight} Kg) du stock actif.`
        : `Destruction définitive exécutée pour le plan ${planNumber} (${items.length} lots, ${totalWeight} Kg). Certificat ${certificateNumber}.`,
  }

  // 1. Mise à jour locale immédiate (waste_batches_custom_v1, colis groupés et mouvements)
  try {
    const storedBatches = localStorage.getItem("waste_batches_custom_v1")
    if (storedBatches) {
      const localBatches = JSON.parse(storedBatches)
      if (Array.isArray(localBatches)) {
        const updatedBatches = localBatches.map((b: any) => {
          const matches =
            (b.id && itemBatchIds.has(String(b.id))) ||
            (b.batch_number && itemBatchNumbers.has(String(b.batch_number))) ||
            (b.destruction_plan_ref && b.destruction_plan_ref === planNumber)
          if (matches) {
            return {
              ...b,
              status: "Détruit",
              destruction_date: b.destruction_date || timestampIso,
              certificate_number: certificateNumber,
              destruction_plan_ref: planNumber,
            }
          }
          return b
        })
        localStorage.setItem("waste_batches_custom_v1", JSON.stringify(updatedBatches))
      }
    }

    // Retirer les lots sortis des colis groupés actifs
    const storedPkgs = localStorage.getItem("waste_grouped_packages_v1")
    if (storedPkgs) {
      const localPkgs = JSON.parse(storedPkgs)
      if (Array.isArray(localPkgs)) {
        const updatedPkgs = localPkgs
          .map((pkg: any) => {
            const remainingItems = (pkg.items || []).filter((it: any) => {
              return !(
                (it.id && itemBatchIds.has(String(it.id))) ||
                (it.batch_number && itemBatchNumbers.has(String(it.batch_number)))
              )
            })
            const remainingIds = (pkg.item_ids || []).filter(
              (id: any) => !itemBatchIds.has(String(id))
            )
            if (remainingItems.length === 0 && remainingIds.length === 0) {
              return null
            }
            const remainingWeight = remainingItems.reduce(
              (sum: number, it: any) => sum + (Number(it.quantity) || 0),
              0
            )
            return {
              ...pkg,
              items: remainingItems,
              item_ids: remainingIds,
              total_weight: remainingItems.length > 0 ? Math.round(remainingWeight * 10) / 10 : pkg.total_weight,
            }
          })
          .filter(Boolean)
        localStorage.setItem("waste_grouped_packages_v1", JSON.stringify(updatedPkgs))
      }
    }

    // Enregistrer le mouvement consolidé dans l'historique local
    const storedMvts = localStorage.getItem("waste_movements_custom_v1")
    const currentMvts = storedMvts ? JSON.parse(storedMvts) : []
    const filteredMvts = Array.isArray(currentMvts)
      ? currentMvts.filter((m: any) => m.mvt_number !== consolidatedMovement.mvt_number)
      : []
    localStorage.setItem(
      "waste_movements_custom_v1",
      JSON.stringify([consolidatedMovement, ...filteredMvts])
    )
  } catch (localErr) {
    console.warn("Notice local stock exit update:", localErr)
  }

  // 2. Synchronisation Supabase Cloud (en lots de 100 pour supporter 1000+ lots sans erreur 414)
  try {
    const batchNumberList = Array.from(itemBatchNumbers)
    const updatePayload = {
      status: "Détruit",
      destruction_date: timestampIso,
      certificate_number: certificateNumber,
      destruction_plan_ref: planNumber,
    }

    const dbTasks: PromiseLike<any>[] = []

    // Mise à jour rapide directe par référence de plan
    if (planNumber) {
      dbTasks.push(
        supabase
          .from("waste_batches")
          .update(updatePayload)
          .eq("destruction_plan_ref", planNumber)
      )
    }

    // Mise à jour par paquets de 100 numéros de lots (sécurité si destruction_plan_ref manquait)
    const chunks = chunkArray(batchNumberList, 100)
    chunks.forEach((chunk) => {
      dbTasks.push(
        supabase
          .from("waste_batches")
          .update(updatePayload)
          .in("batch_number", chunk)
      )
    })

    // Enregistrement du mouvement consolidé dans waste_movements
    dbTasks.push(
      supabase
        .from("waste_movements")
        .upsert(
          [
            {
              mvt_number: consolidatedMovement.mvt_number,
              date: consolidatedMovement.date,
              type: consolidatedMovement.type,
              batch: consolidatedMovement.batch,
              waste_type: consolidatedMovement.waste_type,
              commercial_name: consolidatedMovement.commercial_name,
              quantity: consolidatedMovement.quantity,
              operator: consolidatedMovement.operator,
              origin: consolidatedMovement.origin,
              destination: consolidatedMovement.destination,
              certificate_number: consolidatedMovement.certificate_number,
              source_structure: consolidatedMovement.source_structure,
              reception_number: consolidatedMovement.reception_number,
              signature_hash: consolidatedMovement.signature_hash,
              observations: consolidatedMovement.observations,
            },
          ],
          { onConflict: "mvt_number" }
        )
    )

    await Promise.all(dbTasks)
  } catch (cloudErr) {
    console.warn("Notice cloud stock exit sync:", cloudErr)
  }

  return {
    totalWeight,
    exitedCount: items.length,
    consolidatedMovement,
  }
}
