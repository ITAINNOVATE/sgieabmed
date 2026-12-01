"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import Link from "next/link"
import { useRouter, useParams } from "next/navigation"
import { toast } from "sonner"
import { 
  ArrowLeft, CheckCircle2, XCircle, Flame, ShieldCheck, Printer, 
  Download, Clock, Building2, FileText, Award, Check, Trash2,
  Pencil, Calendar, History, User, Lock
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

import { createClient } from "@/utils/supabase/client"
import { exportDestructionCertificatePDF } from "@/utils/exportUtils"
import { OfficialAttestationHeader } from "@/components/OfficialAttestationHeader"
import { useRealtimeSync } from "@/hooks/useRealtimeSync"
import { broadcastDataMutation } from "@/utils/realtimeBus"
import { getCurrentUser, recordAuditLog, User as AdminUser } from "@/app/dashboard/admin/adminMockData"
import {
  extractPlanDates,
  extractPlanDestructor,
  extractPlanInitiator,
  extractPlanClosure,
  upsertClosureTagInObservations,
  isPlanApprovedOrExecuted,
  executeAutomaticStockExitForPlan,
  chunkArray,
} from "@/utils/destructionHelpers"

const MOCK_DESTRUCTION_PLANS_DETAILS: Record<string, any> = {}

function safeFormatDate(dateVal: any, fallback = "—"): string {
  if (!dateVal) return fallback
  try {
    const d = new Date(dateVal)
    if (isNaN(d.getTime())) return String(dateVal)
    return d.toLocaleDateString("fr-FR")
  } catch {
    return String(dateVal) || fallback
  }
}

export default function DestructionDetailPage({ params }: { params?: any }) {
  const routeParams = useParams()
  const rawId = (routeParams?.id as string) || (typeof params?.id === "string" ? params.id : "") || ""
  const cleanId = rawId ? decodeURIComponent(rawId).trim() : ""

  const [plan, setPlan] = useState<any>(null)
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [isProcessing, setIsProcessing] = useState(false)
  const [showCertificateModal, setShowCertificateModal] = useState(false)
  const [selectedCertStructure, setSelectedCertStructure] = useState("all")
  const [destructionHappened, setDestructionHappened] = useState<"oui" | "non">("oui")
  const [realDestructionDate, setRealDestructionDate] = useState<string>(() => new Date().toISOString().split("T")[0])
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    setCurrentUser(getCurrentUser())
  }, [])

  const isDLVSUser = useMemo(() => {
    if (!currentUser) return false
    const fn = String(currentUser.fonction || "").toUpperCase()
    const rl = String(currentUser.role || "").toUpperCase()
    const un = String(currentUser.username || "").toLowerCase()
    const em = String(currentUser.email || "").toLowerCase()
    return (
      fn.includes("DLVS") ||
      rl.includes("DLVS") ||
      un === "j.satchivi" ||
      em === "ksatchivi@gouv.bj"
    )
  }, [currentUser])

  const isDirectorUser = useMemo(() => {
    if (isDLVSUser) return true
    if (!currentUser) return false
    const fn = String(currentUser.fonction || "").toUpperCase()
    const rl = String(currentUser.role || "").toUpperCase()
    const un = String(currentUser.username || "").toLowerCase()
    return (
      fn.includes("DIRECTRICE") ||
      fn.includes("DIRECTEUR") ||
      rl.includes("DIRECT") ||
      un === "y.chabi"
    )
  }, [currentUser, isDLVSUser])

  const safeItems = useMemo(() => {
    let itemsArr = plan?.items ?? plan?.items_data
    if (!itemsArr) return []
    if (typeof itemsArr === 'string') {
      try {
        itemsArr = JSON.parse(itemsArr)
      } catch {
        return []
      }
    }
    if (!Array.isArray(itemsArr)) return []
    return itemsArr
  }, [plan?.items, plan?.items_data])

  const totalPlanWeight = useMemo(() => {
    if (plan?.total_weight && Number(plan.total_weight) > 0) {
      return Number(plan.total_weight)
    }
    return safeItems.reduce((acc: number, it: any) => {
      const b = it?.waste_batch || it || {}
      const w = Number(it?.quantity ?? b.quantity ?? it?.weight ?? b.weight ?? 0)
      return acc + (isNaN(w) ? 0 : w)
    }, 0)
  }, [plan?.total_weight, safeItems])

  const safeValidations = useMemo(() => {
    if (!plan?.validations) return []
    if (Array.isArray(plan.validations)) return plan.validations
    if (typeof plan.validations === 'string') {
      try {
        const p = JSON.parse(plan.validations)
        return Array.isArray(p) ? p : []
      } catch {
        return []
      }
    }
    return []
  }, [plan?.validations])

  // Structures représentées dans ce plan de destruction
  const structuresInPlan = useMemo(() => {
    const set = new Set<string>()
    safeItems.forEach((it: any) => {
      const s = it?.waste_batch?.source_structure || it?.source_structure
      if (s) set.add(s)
    })
    return Array.from(set)
  }, [safeItems])

  const isRespDechetsValidated = safeValidations.some((v: any) => v?.role === 'Responsable Déchets' && v?.status === 'Approuvé') || ['Validation Qualité', 'En attente exécution', 'Exécuté', 'Archivé'].includes(plan?.status)
  const isQualiteValidated = safeValidations.some((v: any) => (v?.role === 'DLVS' || v?.role === 'Responsable Qualité') && v?.status === 'Approuvé') || ['En attente exécution', 'Exécuté', 'Archivé'].includes(plan?.status)
  const isPlanApproved = isPlanApprovedOrExecuted(plan?.status)
  const planDates = useMemo(() => (plan ? extractPlanDates(plan) : { startDate: "", endDate: "", isPeriod: false }), [plan])
  const planDestructor = useMemo(() => (plan ? extractPlanDestructor(plan) : { structure: "", representative: "" }), [plan])
  const planInitiator = useMemo(() => (plan ? extractPlanInitiator(plan) : "Agent ABMeD"), [plan])
  const planClosure = useMemo(
    () =>
      plan
        ? extractPlanClosure(plan)
        : { isConfirmed: false, isClosed: false, destructionHappened: true, realDestructionDate: "", confirmedBy: "", closedAt: "" },
    [plan]
  )

  useEffect(() => {
    if (planClosure.realDestructionDate) {
      setRealDestructionDate(planClosure.realDestructionDate)
    }
  }, [planClosure.realDestructionDate])

  const handleDownloadCertificatePdf = () => {
    if (!plan) return
    const isExecuted = plan.status === 'Exécuté' || planClosure.isConfirmed || planClosure.isClosed
    const certNum = plan.certificate_number || (isExecuted
      ? `CERT-DEST-${new Date().getFullYear()}-${plan.plan_number?.replace("DES-", "") || "001"}`
      : plan.plan_number)
    const rawItems = safeItems
    const itemsToCertify = selectedCertStructure === "all"
      ? rawItems
      : rawItems.filter((it: any) => (it?.waste_batch?.source_structure || it?.source_structure) === selectedCertStructure)

    const structureName = selectedCertStructure === "all"
      ? "ABMeD"
      : selectedCertStructure

    const plannedPeriodLabel = planDates.isPeriod
      ? `Du ${safeFormatDate(planDates.startDate)} au ${safeFormatDate(planDates.endDate)}`
      : (planDates.startDate ? `Le ${safeFormatDate(planDates.startDate)}` : "Non définie")

    exportDestructionCertificatePDF({
      certificate_number: certNum,
      destruction_date: safeFormatDate(planClosure.realDestructionDate || plan.execution_date || plan.approved_at || new Date()),
      plan_number: plan.plan_number,
      plan_status: planClosure.isClosed ? "Clôturé" : plan.status,
      planned_period: plannedPeriodLabel,
      document_title: isExecuted
        ? "CERTIFICAT OFFICIEL DE DESTRUCTION DE DÉCHETS PHARMACEUTIQUES"
        : "PLAN & ORDRE OFFICIEL DE DESTRUCTION DE DÉCHETS PHARMACEUTIQUES",
      destruction_method: plan.destruction_method || "Incinération haute température (>1200°C)",
      destruction_site: plan.destruction_site || "Centre d'Incinération Agréé Cotonou",
      source_structure: structureName,
      source_type: "Officine / Grossiste / Établissement de Santé",
      city: "Cotonou",
      supervisor_name: plan.supervisor_name || "Responsable Déchets — ABMeD",
      initiated_by: planInitiator,
      destructor_structure: planDestructor.structure,
      destructor_representative: planDestructor.representative,
      items: itemsToCertify.map((it: any) => {
        const b = it?.waste_batch || it || {}
        return {
          batch_number: b.batch_number || it?.waste_batch_id || "N/A",
          waste_type: b.waste_type || "Déchet pharmaceutique",
          commercial_name: b.commercial_name || "",
          quantity: it?.quantity ?? b.quantity ?? it?.weight ?? b.weight ?? 1,
          unit: b.unit || "Kg",
          reception_number: b.reception_number || it?.reception_number || "Bordereau Initial",
          source_structure: b.source_structure || it?.source_structure || "Dépôt interne ABMeD",
        }
      }),
    })
    toast.success(
      isExecuted
        ? "Certificat officiel de destruction téléchargé en PDF !"
        : "Document officiel du plan de destruction téléchargé en PDF !"
    )
  }

  const fetchPlan = useCallback(async () => {
    if (!cleanId) {
      setLoading(false)
      return
    }

    let localFound: any = null
    // 1. Affichage instantané (0ms) depuis localStorage ou fallback
    try {
      const stored = localStorage.getItem('destruction_plans_custom_v1')
      if (stored) {
        const list = JSON.parse(stored)
        localFound = list.find((p: any) => 
          String(p.id || '').trim().toLowerCase() === cleanId.toLowerCase() || 
          String(p.plan_number || '').trim().toLowerCase() === cleanId.toLowerCase()
        )
      }
    } catch (e) {}

    if (localFound) {
      setPlan(localFound)
      setLoading(false)
    } else if (MOCK_DESTRUCTION_PLANS_DETAILS[cleanId]) {
      setPlan(MOCK_DESTRUCTION_PLANS_DETAILS[cleanId])
      setLoading(false)
    }

    // 2. Vérifier dans Supabase Cloud pour la cohérence multi-postes sans erreur UUID Postgres
    try {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanId)
      let supabaseQuery = supabase.from('destruction_plans').select('*')
      if (isUuid) {
        supabaseQuery = supabaseQuery.or(`id.eq.${cleanId},plan_number.eq.${cleanId}`)
      } else {
        supabaseQuery = supabaseQuery.eq('plan_number', cleanId)
      }
      
      let { data } = await supabaseQuery.maybeSingle()

      if (!data && !isUuid) {
        const { data: ilikeData } = await supabase
          .from('destruction_plans')
          .select('*')
          .ilike('plan_number', cleanId)
          .maybeSingle()
        if (ilikeData) data = ilikeData
      }
      
      if (data) {
        const formatted: any = {
          ...localFound,
          ...data,
          items: data.items_data && Array.isArray(data.items_data) && data.items_data.length > 0 ? data.items_data : (localFound?.items || data.items || []),
          validations: localFound?.validations || data.validations || [],
        }

        // Si aucun lot rattaché trouvé, chercher dans les lots de déchets existants
        if (!formatted.items || formatted.items.length === 0) {
          try {
            const storedBatches = localStorage.getItem('waste_batches_custom_v1')
            if (storedBatches) {
              const allB = JSON.parse(storedBatches)
              const matched = allB.filter((b: any) => b.destruction_plan_ref === formatted.plan_number || b.destruction_plan_id === formatted.id)
              if (matched.length > 0) {
                formatted.items = matched.map((b: any, idx: number) => ({
                  id: `item-gen-${idx}`,
                  quantity: Number(b.quantity) || 1,
                  waste_batch: b
                }))
              }
            }
          } catch (e) {}

          // Si toujours aucun lot local, vérifier directement dans Supabase Cloud
          if (!formatted.items || formatted.items.length === 0) {
            try {
              const { data: dbBatches } = await supabase
                .from('waste_batches')
                .select('*')
                .eq('destruction_plan_ref', formatted.plan_number)
              if (dbBatches && dbBatches.length > 0) {
                formatted.items = dbBatches.map((b: any, idx: number) => ({
                  id: `item-db-${idx}`,
                  quantity: Number(b.quantity) || 1,
                  waste_batch: b
                }))
              }
            } catch (e) {}
          }
        }

        setPlan(formatted)
      }
    } catch (err) {
      console.warn("Supabase fetch destruction plan warning:", err)
    } finally {
      setLoading(false)
    }
  }, [cleanId, supabase])

  useEffect(() => {
    fetchPlan()
  }, [fetchPlan])

  // Synchronisation temps réel automatique du plan et de son exécution
  useRealtimeSync({
    tables: ['destruction_plans', 'waste_batches'],
    onSync: fetchPlan,
    pollIntervalMs: 6000,
  })

  const handleValidation = async (role: string, action: 'Approuver' | 'Rejeter') => {
    const isDLVSStep = role === 'DLVS' || role === 'Responsable Qualité'
    if (isDLVSStep && !isDLVSUser) {
      toast.error("Seule la DLVS connectée sur son compte est habilitée à effectuer cette validation.")
      return
    }

    setIsProcessing(true)
    try {
      const nowIso = new Date().toISOString()
      let newStatus = plan.status
      const isFinalApproval = action === 'Approuver' && isDLVSStep
      const validatorDisplayName = currentUser
        ? `${currentUser.first_name || ""} ${currentUser.last_name || ""}`.trim() + (currentUser.fonction ? ` (${currentUser.fonction})` : "")
        : role

      if (action === 'Rejeter') {
        newStatus = 'Rejeté'
      } else {
        if (role === 'Responsable Déchets') {
          newStatus = 'Validation Qualité'
        } else if (isDLVSStep) {
          newStatus = 'En attente exécution'
        }
      }

      const certNum =
        plan.certificate_number ||
        `CERT-DEST-${new Date().getFullYear()}-${plan.plan_number?.replace("DES-", "") || Math.floor(1000 + Math.random() * 9000)}`

      const newValidation = {
        id: 'val-' + Date.now(),
        role: isDLVSStep ? 'DLVS' : role,
        validator_name: validatorDisplayName,
        validation_date: nowIso,
        status: action === 'Approuver' ? 'Approuvé' : 'Rejeté',
        comments: isFinalApproval
          ? `Plan approuvé par ${validatorDisplayName} — Sortie automatique des lots du stock actif effectuée.`
          : `Validation réglementaire effectuée par ${validatorDisplayName}.`
      }

      // 1. Mise à jour locale et état React immédiat (0ms)
      setPlan((prev: any) => ({
        ...prev,
        status: newStatus,
        ...(isFinalApproval ? { approved_at: nowIso, certificate_number: certNum } : {}),
        validations: [
          ...(prev?.validations?.filter((v: any) => v.role !== role) || []),
          newValidation
        ]
      }))

      try {
        const stored = localStorage.getItem('destruction_plans_custom_v1')
        if (stored) {
          const list = JSON.parse(stored)
          const updated = list.map((p: any) => {
            if (p.id === plan.id || p.plan_number === plan.plan_number) {
              const currentVals = p.validations || []
              return {
                ...p,
                status: newStatus,
                ...(isFinalApproval ? { approved_at: nowIso, certificate_number: certNum } : {}),
                validations: [
                  ...currentVals.filter((v: any) => v.role !== role),
                  newValidation
                ]
              }
            }
            return p
          })
          localStorage.setItem('destruction_plans_custom_v1', JSON.stringify(updated))
        }
      } catch (localErr) {}

      // 2. Si approbation finale du plan (DLVS) -> Sortie automatique du stock + Historique !
      if (isFinalApproval) {
        const exitResult = await executeAutomaticStockExitForPlan({
          supabase,
          plan,
          items: safeItems,
          eventType: "approval",
          actorName: validatorDisplayName || "DLVS — ABMeD",
          certificateNumber: certNum,
          timestampIso: nowIso,
        })

        toast.success(
          `Plan approuvé par la DLVS ! ${exitResult.exitedCount} lot(s) (${exitResult.totalWeight} Kg) ont été automatiquement sortis du stock actif et enregistrés dans l'historique.`
        )
      } else if (action === 'Rejeter') {
        // Libérer les lots dans le stock actif en cas de rejet
        try {
          const storedBatches = localStorage.getItem('waste_batches_custom_v1')
          if (storedBatches) {
            const localBatches = JSON.parse(storedBatches)
            const updatedBatches = localBatches.map((b: any) =>
              b.destruction_plan_ref === plan.plan_number
                ? { ...b, status: 'Déclaré', destruction_plan_ref: null, destruction_date: null }
                : b
            )
            localStorage.setItem('waste_batches_custom_v1', JSON.stringify(updatedBatches))
          }
        } catch (e) {}

        supabase
          .from('waste_batches')
          .update({ status: 'Déclaré', destruction_plan_ref: null, destruction_date: null })
          .eq('destruction_plan_ref', plan.plan_number)
          .then(() => {})

        toast.info(`Plan rejeté. Les lots associés ont été réintégrés dans le stock actif.`)
      } else {
        toast.success(`Validation enregistrée : ${action} (${role})`)
      }

      // 3. Mise à jour Supabase Cloud (par plan_number unique pour éviter toute erreur UUID)
      const planUpdatePayload: any = { status: newStatus }
      if (isFinalApproval) {
        planUpdatePayload.certificate_number = certNum
      }
      supabase
        .from('destruction_plans')
        .update(planUpdatePayload)
        .eq('plan_number', plan.plan_number)
        .then(() => {})

      broadcastDataMutation({
        entity: "destruction_plans,destruction_validations,waste_batches,waste_movements,audit",
        action: "validate",
        id: plan.plan_number
      })

      try {
        recordAuditLog(
          isFinalApproval ? "Approbation & Sortie Automatique Stock" : "Signature Plan Destruction",
          "Destruction Déchets",
          isFinalApproval
            ? `Approbation finale du plan ${plan.plan_number} par ${role} — Sortie automatique de ${safeItems.length} lot(s) (${Math.round(totalPlanWeight * 10) / 10} Kg) du stock actif.`
            : `Validation et signature (${action}) du plan ${plan.plan_number} par ${role} - Nouveau statut : ${newStatus}`,
          role || "Commission Destruction"
        )
      } catch (e) {}
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setIsProcessing(false)
    }
  }

  const executeDestruction = async () => {
    setIsProcessing(true)
    try {
      const nowIso = new Date().toISOString()
      const certNum = plan.certificate_number || `CERT-DEST-${new Date().getFullYear()}-${plan.plan_number?.replace("DES-", "") || Math.floor(1000 + Math.random() * 9000)}`

      // 1. Mettre à jour l'état React et ouvrir le modal immédiatement (0ms)
      setPlan((prev: any) => ({
        ...prev,
        status: 'Exécuté',
        execution_date: nowIso,
        certificate_number: certNum
      }))
      setShowCertificateModal(true)

      // 2. Mise à jour locale garantie du plan
      try {
        const stored = localStorage.getItem('destruction_plans_custom_v1')
        if (stored) {
          const list = JSON.parse(stored)
          const updated = list.map((p: any) => {
            if (p.id === plan.id || p.plan_number === plan.plan_number) {
              return { 
                ...p, 
                status: 'Exécuté', 
                execution_date: nowIso,
                certificate_number: certNum 
              }
            }
            return p
          })
          localStorage.setItem('destruction_plans_custom_v1', JSON.stringify(updated))
        }
      } catch (localErr) {}

      // 3. Sortie stock garantie & enregistrement du mouvement final dans l'historique (local + Supabase en paquets de 100)
      const exitResult = await executeAutomaticStockExitForPlan({
        supabase,
        plan,
        items: safeItems,
        eventType: "execution",
        actorName: plan.supervisor_name || "Responsable Déchets — ABMeD",
        certificateNumber: certNum,
        timestampIso: nowIso,
      })

      toast.success(
        `Destruction exécutée et certifiée (${exitResult.exitedCount} lot(s), ${exitResult.totalWeight} Kg) !`
      )

      // 4. Mise à jour du plan dans Supabase Cloud
      supabase
        .from('destruction_plans')
        .update({ 
          status: 'Exécuté', 
          execution_date: nowIso, 
          certificate_number: certNum 
        })
        .eq('plan_number', plan.plan_number)
        .then(() => {})

      broadcastDataMutation({
        entity: "destruction_plans,waste_batches,waste_movements,audit",
        action: "execute",
        id: plan.plan_number
      })

      try {
        recordAuditLog(
          "Exécution Destruction",
          "Destruction Déchets",
          `Exécution définitive de la destruction pour le plan ${plan.plan_number} (${safeItems.length} lot(s), ${Math.round(totalPlanWeight * 10) / 10} Kg) — Structure : ${planDestructor.structure}`,
          plan.supervisor_name || "Superviseur Destruction"
        )
      } catch (e) {}
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setIsProcessing(false)
    }
  }

  // ÉTAPE 4A : CONFIRMATION PAR LA DIRECTRICE (LA DESTRUCTION A-T-ELLE EU LIEU + DATE RÉELLE)
  const handleDirectorConfirmDestruction = async () => {
    if (!plan) return
    if (!isDirectorUser) {
      toast.error("Seule la Directrice (DLVS / Direction) connectée est habilitée à confirmer cette étape.")
      return
    }
    if (destructionHappened === "oui" && !realDestructionDate) {
      toast.error("Veuillez saisir la date réelle de la destruction.")
      return
    }

    setIsProcessing(true)
    try {
      const nowIso = new Date().toISOString()
      const directorName = currentUser
        ? `${currentUser.first_name || ""} ${currentUser.last_name || ""}`.trim() +
          (currentUser.fonction ? ` (${currentUser.fonction})` : "")
        : "Directrice DLVS"
      const certNum =
        plan.certificate_number ||
        `CERT-DEST-${new Date().getFullYear()}-${plan.plan_number?.replace("DES-", "") || Math.floor(1000 + Math.random() * 9000)}`

      if (destructionHappened === "non") {
        const updatedObs = upsertClosureTagInObservations(plan.observations, {
          state: "not_done",
          realDestructionDate: "",
          confirmedBy: directorName,
        })

        setPlan((prev: any) => ({
          ...prev,
          status: "En attente exécution",
          director_confirmed: false,
          observations: updatedObs,
        }))

        try {
          const stored = localStorage.getItem("destruction_plans_custom_v1")
          if (stored) {
            const list = JSON.parse(stored)
            const updated = list.map((p: any) =>
              p.id === plan.id || p.plan_number === plan.plan_number
                ? { ...p, status: "En attente exécution", director_confirmed: false, observations: updatedObs }
                : p
            )
            localStorage.setItem("destruction_plans_custom_v1", JSON.stringify(updated))
          }
        } catch (e) {}

        supabase
          .from("destruction_plans")
          .update({ status: "En attente exécution", observations: updatedObs })
          .eq("plan_number", plan.plan_number)
          .then(() => {})

        recordAuditLog(
          "Destruction Non Réalisée (Directrice)",
          "Destruction Déchets",
          `La Directrice (${directorName}) a signalé que la destruction du plan ${plan.plan_number} n'a pas encore eu lieu.`,
          directorName
        )

        toast.warning("Statut enregistré : destruction signalée comme non encore réalisée.")
        return
      }

      // Destruction confirmée comme ayant bien eu lieu à realDestructionDate
      const realDateIso = new Date(`${realDestructionDate}T12:00:00.000Z`).toISOString()
      const updatedObs = upsertClosureTagInObservations(plan.observations, {
        state: "confirmed",
        realDestructionDate,
        confirmedBy: directorName,
      })

      setPlan((prev: any) => ({
        ...prev,
        status: "Exécuté",
        execution_date: realDateIso,
        real_destruction_date: realDestructionDate,
        director_confirmed: true,
        director_confirmed_by: directorName,
        certificate_number: certNum,
        observations: updatedObs,
      }))

      try {
        const stored = localStorage.getItem("destruction_plans_custom_v1")
        if (stored) {
          const list = JSON.parse(stored)
          const updated = list.map((p: any) =>
            p.id === plan.id || p.plan_number === plan.plan_number
              ? {
                  ...p,
                  status: "Exécuté",
                  execution_date: realDateIso,
                  real_destruction_date: realDestructionDate,
                  director_confirmed: true,
                  director_confirmed_by: directorName,
                  certificate_number: certNum,
                  observations: updatedObs,
                }
              : p
          )
          localStorage.setItem("destruction_plans_custom_v1", JSON.stringify(updated))
        }
      } catch (e) {}

      await executeAutomaticStockExitForPlan({
        supabase,
        plan,
        items: safeItems,
        eventType: "execution",
        actorName: directorName,
        certificateNumber: certNum,
        timestampIso: realDateIso,
      })

      supabase
        .from("destruction_plans")
        .update({
          status: "Exécuté",
          execution_date: realDateIso,
          certificate_number: certNum,
          observations: updatedObs,
        })
        .eq("plan_number", plan.plan_number)
        .then(() => {})

      broadcastDataMutation({
        entity: "destruction_plans,waste_batches,waste_movements,audit",
        action: "director_confirm",
        id: plan.plan_number,
      })

      try {
        recordAuditLog(
          "Confirmation Directrice (Date Réelle Destruction)",
          "Destruction Déchets",
          `Confirmation par la Directrice (${directorName}) que la destruction du plan ${plan.plan_number} a bien eu lieu le ${safeFormatDate(realDestructionDate)}.`,
          directorName
        )
      } catch (e) {}

      toast.success(
        `Destruction confirmée par la Directrice pour la date réelle du ${safeFormatDate(realDestructionDate)} ! Vous pouvez maintenant clôturer le plan.`
      )
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de la confirmation.")
    } finally {
      setIsProcessing(false)
    }
  }

  // ÉTAPE 4B : CLÔTURE DÉFINITIVE DU PLAN DE DESTRUCTION (BOUTON CLÔTURER)
  const handleClosePlan = async () => {
    if (!plan) return
    if (!isDirectorUser) {
      toast.error("Seule la Directrice (DLVS / Direction) connectée est habilitée à clôturer ce plan.")
      return
    }
    const effectiveRealDate = planClosure.realDestructionDate || realDestructionDate
    if (!effectiveRealDate) {
      toast.error("Veuillez renseigner la date réelle de destruction avant de clôturer le plan.")
      return
    }
    if (!confirm(`Confirmez-vous la clôture définitive du plan de destruction ${plan.plan_number} (date réelle : ${safeFormatDate(effectiveRealDate)}) ?`)) {
      return
    }

    setIsProcessing(true)
    try {
      const nowIso = new Date().toISOString()
      const realDateIso = new Date(`${effectiveRealDate}T12:00:00.000Z`).toISOString()
      const directorName = currentUser
        ? `${currentUser.first_name || ""} ${currentUser.last_name || ""}`.trim() +
          (currentUser.fonction ? ` (${currentUser.fonction})` : "")
        : "Directrice DLVS"
      const certNum =
        plan.certificate_number ||
        `CERT-DEST-${new Date().getFullYear()}-${plan.plan_number?.replace("DES-", "") || Math.floor(1000 + Math.random() * 9000)}`

      const updatedObs = upsertClosureTagInObservations(plan.observations, {
        state: "closed",
        realDestructionDate: effectiveRealDate,
        confirmedBy: planClosure.confirmedBy || directorName,
        closedAt: nowIso,
      })

      setPlan((prev: any) => ({
        ...prev,
        status: "Exécuté",
        execution_date: realDateIso,
        real_destruction_date: effectiveRealDate,
        director_confirmed: true,
        director_confirmed_by: planClosure.confirmedBy || directorName,
        is_closed: true,
        closed_at: nowIso,
        certificate_number: certNum,
        observations: updatedObs,
      }))

      try {
        const stored = localStorage.getItem("destruction_plans_custom_v1")
        if (stored) {
          const list = JSON.parse(stored)
          const updated = list.map((p: any) =>
            p.id === plan.id || p.plan_number === plan.plan_number
              ? {
                  ...p,
                  status: "Exécuté",
                  execution_date: realDateIso,
                  real_destruction_date: effectiveRealDate,
                  director_confirmed: true,
                  director_confirmed_by: planClosure.confirmedBy || directorName,
                  is_closed: true,
                  closed_at: nowIso,
                  certificate_number: certNum,
                  observations: updatedObs,
                }
              : p
          )
          localStorage.setItem("destruction_plans_custom_v1", JSON.stringify(updated))
        }
      } catch (e) {}

      await executeAutomaticStockExitForPlan({
        supabase,
        plan,
        items: safeItems,
        eventType: "execution",
        actorName: directorName,
        certificateNumber: certNum,
        timestampIso: realDateIso,
      })

      supabase
        .from("destruction_plans")
        .update({
          status: "Exécuté",
          execution_date: realDateIso,
          certificate_number: certNum,
          observations: updatedObs,
        })
        .eq("plan_number", plan.plan_number)
        .then(() => {})

      broadcastDataMutation({
        entity: "destruction_plans,waste_batches,waste_movements,audit",
        action: "close",
        id: plan.plan_number,
      })

      try {
        recordAuditLog(
          "Clôture Définitive Plan Destruction",
          "Destruction Déchets",
          `Clôture définitive du plan ${plan.plan_number} par ${directorName} (Date réelle de destruction : ${safeFormatDate(effectiveRealDate)}, ${safeItems.length} lot(s), ${Math.round(totalPlanWeight * 10) / 10} Kg).`,
          directorName
        )
      } catch (e) {}

      toast.success(`Plan de destruction ${plan.plan_number} clôturé définitivement avec succès !`)
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de la clôture du plan.")
    } finally {
      setIsProcessing(false)
    }
  }

  const handleDeletePlan = async () => {
    if (!plan) return
    const isExecuted = plan.status === 'Exécuté' || plan.status === 'Archivé'
    const confirmMsg = isExecuted
      ? `Attention : Le plan ${plan.plan_number} est déjà marqué comme "${plan.status}". Confirmez-vous sa suppression ?`
      : `Confirmez-vous la suppression du plan de destruction ${plan.plan_number} ?\n\nLes lots de déchets associés seront immédiatement réintégrés dans les stocks actifs de déchets.`

    if (!confirm(confirmMsg)) return
    setIsProcessing(true)

    try {
      try {
        const stored = localStorage.getItem('destruction_plans_custom_v1')
        if (stored) {
          const list = JSON.parse(stored)
          const updated = list.filter((p: any) => p.id !== plan.id && p.plan_number !== plan.plan_number)
          localStorage.setItem('destruction_plans_custom_v1', JSON.stringify(updated))
        }

        const storedBatches = localStorage.getItem('waste_batches_custom_v1')
        if (storedBatches) {
          const batches = JSON.parse(storedBatches)
          const updatedBatches = batches.map((b: any) => {
            if (b.destruction_plan_ref === plan.plan_number || (plan.items && plan.items.some((it: any) => it.waste_batch_id === b.id || it.waste_batch?.batch_number === b.batch_number))) {
              return { ...b, status: "Déclaré", destruction_plan_ref: null }
            }
            return b
          })
          localStorage.setItem('waste_batches_custom_v1', JSON.stringify(updatedBatches))
        }
      } catch (e) {}

      await Promise.all([
        supabase.from('destruction_plans').delete().or(`id.eq.${plan.id},plan_number.eq.${plan.plan_number}`),
        supabase.from('waste_batches').update({ status: 'Déclaré', destruction_plan_ref: null }).eq('destruction_plan_ref', plan.plan_number)
      ]).catch(err => console.warn("Notice delete Supabase:", err))

      try {
        recordAuditLog(
          "Suppression Plan Destruction",
          "Destruction Déchets",
          `Suppression du plan de destruction ${plan.plan_number} depuis la page de détails`,
          "Agent ABMeD"
        )
      } catch (e) {}

      broadcastDataMutation({
        entity: "destruction_plans,waste_batches,waste_movements,audit",
        action: "delete",
        id: plan.plan_number
      })

      toast.success(`Plan de destruction ${plan.plan_number} supprimé avec succès.`)
      router.push("/dashboard/destructions")
    } catch (err: any) {
      toast.error(`Erreur: ${err.message}`)
      setIsProcessing(false)
    }
  }

  if (loading) return <div className="p-8 text-center text-muted-foreground animate-pulse">Chargement du plan de destruction...</div>
  if (!plan) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-destructive font-bold">Plan de destruction introuvable.</p>
        <Button asChild variant="outline">
          <Link href="/dashboard/destructions"><ArrowLeft className="mr-2 h-4 w-4" /> Retour aux plans de destruction</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300 max-w-5xl mx-auto pb-20">
      
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-card/80 backdrop-blur-md p-4 rounded-xl border border-border/50 shadow-sm sticky top-20 z-10">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" asChild className="h-10 w-10 shrink-0 rounded-full">
            <Link href="/dashboard/destructions"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
              Plan de Destruction {plan.plan_number}
              <Badge variant="outline" className={`ml-2 ${planClosure.isClosed ? 'bg-slate-900 text-white border-slate-900' : 'bg-background'}`}>
                {planClosure.isClosed
                  ? 'Clôturé'
                  : plan.status === 'Validation Qualité'
                    ? 'Validation DLVS'
                    : plan.status}
              </Badge>
            </h2>
            <p className="text-muted-foreground text-xs">Détails et flux de validation (Principe des Quatre Yeux)</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button 
            variant="outline" 
            onClick={handleDownloadCertificatePdf} 
            className="gap-2 cursor-pointer text-[#1B5C2E] border-[#1B5C2E]/30 hover:bg-[#1B5C2E]/10"
          >
            <Download className="h-4 w-4" /> {plan.status === 'Exécuté' ? 'Certificat PDF' : 'Plan PDF'}
          </Button>
          {plan.status === 'Exécuté' && (
            <Button 
              onClick={() => setShowCertificateModal(true)} 
              className="gap-2 cursor-pointer bg-[#1B5C2E] hover:bg-[#144723] text-white shadow-sm font-bold"
            >
              <Award className="h-4 w-4" /> Certificat de Destruction
            </Button>
          )}
          {plan.status !== 'Exécuté' && (
            <>
              <Button 
                variant="outline" 
                asChild 
                className="gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50 hover:text-blue-700 text-xs font-bold"
              >
                <Link href={`/dashboard/destructions/new?edit=${encodeURIComponent(plan.plan_number || plan.id)}`}>
                  <Pencil className="h-3.5 w-3.5" /> Modifier
                </Link>
              </Button>
              <Button 
                variant="outline" 
                onClick={handleDeletePlan} 
                disabled={isProcessing}
                className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 text-xs font-bold cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Supprimer
              </Button>
            </>
          )}
          {plan.status === 'En attente exécution' && (
            <Button onClick={executeDestruction} disabled={isProcessing} className="gap-2 shadow-md bg-destructive hover:bg-destructive/90 text-white font-bold cursor-pointer">
              <Flame className="h-4 w-4" /> Confirmer Exécution Finale
            </Button>
          )}
        </div>
      </div>

      {/* BANDEAU PÉRIODE, SITE & CO-SIGNATAIRES */}
      <Card className="shadow-xs border-border/60 bg-muted/20">
        <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
              <Calendar className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[10.5px] uppercase font-bold text-muted-foreground block">Période Planifiée</span>
              <span className="font-bold text-foreground">
                {planDates.isPeriod
                  ? `Du ${safeFormatDate(planDates.startDate)} au ${safeFormatDate(planDates.endDate)}`
                  : (planDates.startDate ? `Le ${safeFormatDate(planDates.startDate)}` : 'Période non définie')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-800">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[10.5px] uppercase font-bold text-muted-foreground block">Structure & Site de Destruction</span>
              <span className="font-bold text-foreground">{planDestructor.structure}</span>
              <span className="text-[10px] text-muted-foreground block">
                {plan.destruction_method}{planDestructor.representative ? ` • Resp : ${planDestructor.representative}` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-800">
              <User className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[10.5px] uppercase font-bold text-muted-foreground block">Initié par</span>
              <span className="font-bold text-foreground">{planInitiator}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[10.5px] uppercase font-bold text-muted-foreground block">Responsable ABMeD</span>
              <span className="font-bold text-foreground">{plan.supervisor_name || "Admin EGED"}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-3 gap-6">
        
        {/* Colonne de gauche: Infos & Lots avec Structures Déposantes */}
        <div className="md:col-span-2 space-y-6">
          <Card className="shadow-sm border-border/50">
            <CardHeader className="bg-muted/20 border-b border-border/50 pb-4">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Trash2 className="h-4 w-4 text-primary" />
                  Lots concernés par la destruction ({safeItems.length})
                </CardTitle>
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className="bg-background text-xs font-mono font-bold text-foreground">
                    Masse totale : {Math.round(totalPlanWeight * 10) / 10} Kg
                  </Badge>
                  {isPlanApproved && (
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]">
                      {plan.status === 'Exécuté' ? 'Sortis du stock & Détruits' : 'Approuvé — Sortis automatiquement du stock'}
                    </Badge>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0 p-0">
              <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                <Table>
                  <TableHeader className="bg-muted/50 sticky top-0 z-10 backdrop-blur-sm">
                    <TableRow>
                      <TableHead className="pl-6 text-[11px] font-bold uppercase">N° Lot (Déchet)</TableHead>
                      <TableHead className="text-[11px] font-bold uppercase">Structure Déposante</TableHead>
                      <TableHead className="text-[11px] font-bold uppercase">Classification & Produits</TableHead>
                      <TableHead className="text-right pr-6 text-[11px] font-bold uppercase whitespace-nowrap">Poids du Lot (Kg)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {safeItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="h-24 text-center text-xs text-muted-foreground">
                          Aucun lot rattaché à ce plan de destruction.
                        </TableCell>
                      </TableRow>
                    ) : (
                      safeItems.map((item: any, idx: number) => {
                        const b = item?.waste_batch || item || {}
                        const batchNum = b.batch_number || item?.waste_batch_id || `Lot-${idx + 1}`
                        const source = b.source_structure || item?.source_structure || "Dépôt interne ABMed"
                        const wasteType = b.waste_type || item?.waste_type || "Déchet pharmaceutique"
                        const commName = b.commercial_name || item?.commercial_name || ""
                        const weightVal = Number(item?.quantity ?? b.quantity ?? item?.weight ?? b.weight ?? 0)
                        const unit = b.unit || item?.unit || 'Kg'

                        return (
                          <TableRow key={item?.id || idx} className="text-xs hover:bg-muted/30 transition-colors">
                            <TableCell className="pl-6 font-mono font-bold text-foreground whitespace-nowrap">
                              {batchNum}
                            </TableCell>
                            <TableCell className="font-semibold text-foreground">
                              {source ? (
                                <div className="flex items-center gap-1.5">
                                  <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                  <span>{source}</span>
                                </div>
                              ) : (
                                <span className="text-muted-foreground italic">Dépôt interne ABMed</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <p className="font-medium text-foreground">{wasteType}</p>
                              {commName && (
                                <p className="text-[10px] text-muted-foreground truncate max-w-xs">{commName}</p>
                              )}
                            </TableCell>
                            <TableCell className="text-right pr-6 font-black tabular-nums text-foreground whitespace-nowrap">
                              <span className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800 text-xs">
                                {Math.round(weightVal * 10) / 10} {unit}
                              </span>
                            </TableCell>
                          </TableRow>
                        )
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Colonne de droite: Workflow de validation */}
        <div className="space-y-6">
          <Card className="shadow-sm border-border/50">
            <CardHeader className="bg-orange-50 border-b border-orange-100 pb-4">
              <CardTitle className="text-lg flex items-center text-orange-800"><ShieldCheck className="mr-2 h-5 w-5" /> Circuit d'Approbation</CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-6">
              
              {/* Etape 1: Resp Déchets */}
              <div className="relative pl-6 pb-6 border-l-2 border-muted">
                <div className={`absolute -left-[9px] top-0 h-4 w-4 rounded-full border-2 bg-background ${isRespDechetsValidated ? 'border-emerald-500 bg-emerald-500' : 'border-orange-500'}`}></div>
                <h4 className="font-semibold text-sm leading-none">1. Validation Opérationnelle</h4>
                <p className="text-xs text-muted-foreground mt-1 mb-3">Responsable Déchets</p>
                
                {isRespDechetsValidated ? (
                  <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200"><CheckCircle2 className="mr-1 h-3 w-3" /> Approuvé</Badge>
                ) : (
                  plan.status === 'En préparation' && (
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200" onClick={() => handleValidation('Responsable Déchets', 'Approuver')} disabled={isProcessing}>Approuver</Button>
                      <Button size="sm" variant="outline" className="bg-red-50 hover:bg-red-100 text-red-700 border-red-200" onClick={() => handleValidation('Responsable Déchets', 'Rejeter')} disabled={isProcessing}>Rejeter</Button>
                    </div>
                  )
                )}
              </div>

              {/* Etape 2: Approbation DLVS */}
              <div className="relative pl-6 pb-6 border-l-2 border-muted">
                <div className={`absolute -left-[9px] top-0 h-4 w-4 rounded-full border-2 bg-background ${isQualiteValidated ? 'border-emerald-500 bg-emerald-500' : (isRespDechetsValidated ? 'border-orange-500' : 'border-muted')}`}></div>
                <h4 className="font-semibold text-sm leading-none">2. Approbation DLVS &amp; Sortie Stock</h4>
                <p className="text-xs text-muted-foreground mt-1 mb-2">
                  DLVS (Direction / Responsable DLVS) — L&apos;approbation déduit immédiatement ces lots du stock actif.
                </p>
                
                {isQualiteValidated ? (
                  <div className="space-y-1.5">
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200"><CheckCircle2 className="mr-1 h-3 w-3" /> Approuvé par la DLVS &amp; Sorti du stock</Badge>
                    <p className="text-[11px] font-semibold text-emerald-700">
                      -{Math.round(totalPlanWeight * 10) / 10} Kg ({safeItems.length} lots) déduits du stock actif
                    </p>
                  </div>
                ) : (
                  plan.status === 'Validation Qualité' && (
                    isDLVSUser ? (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 cursor-pointer font-semibold" onClick={() => handleValidation('DLVS', 'Approuver')} disabled={isProcessing}>Approuver (DLVS) &amp; Sortir du stock</Button>
                        <Button size="sm" variant="outline" className="bg-red-50 hover:bg-red-100 text-red-700 border-red-200 cursor-pointer" onClick={() => handleValidation('DLVS', 'Rejeter')} disabled={isProcessing}>Rejeter</Button>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 text-[11px] text-purple-900 dark:text-purple-200 space-y-0.5">
                        <p className="font-bold flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-purple-700" />
                          En attente de validation par la DLVS
                        </p>
                        <p className="text-[10.5px] text-purple-700 dark:text-purple-300">
                          Cette étape est réservée au compte DLVS lors de sa connexion.
                        </p>
                      </div>
                    )
                  )
                )}
              </div>

              {/* Etape 3: Exécution */}
              <div className="relative pl-6 pb-6 border-l-2 border-muted">
                <div className={`absolute -left-[9px] top-0 h-4 w-4 rounded-full border-2 bg-background ${(plan.status === 'Exécuté' || planClosure.isConfirmed) ? 'border-emerald-500 bg-emerald-500' : (isQualiteValidated ? 'border-orange-500' : 'border-muted')}`}></div>
                <h4 className="font-semibold text-sm leading-none">3. Exécution Destruction</h4>
                <p className="text-xs text-muted-foreground mt-1">
                  {plan.status === 'Exécuté' || planClosure.isConfirmed
                    ? (plan.execution_date ? `Exécuté le ${safeFormatDate(planClosure.realDestructionDate || plan.execution_date)}` : 'Destruction effectuée')
                    : (planDates.isPeriod
                        ? `Période planifiée : du ${safeFormatDate(planDates.startDate)} au ${safeFormatDate(planDates.endDate)}`
                        : (planDates.startDate ? `Prévue le ${safeFormatDate(planDates.startDate)}` : 'Date non planifiée')
                      )
                  }
                </p>
                {(plan.status === 'Exécuté' || planClosure.isConfirmed) && (
                  <Badge className="mt-2 bg-destructive/10 text-destructive border-destructive/20">
                    <Flame className="mr-1 h-3 w-3" /> Incinéré / Détruit
                  </Badge>
                )}
              </div>

              {/* Etape 4: Confirmation de la Directrice (Date réelle) & Clôture définitive */}
              <div className="relative pl-6">
                <div className={`absolute -left-[9px] top-0 h-4 w-4 rounded-full border-2 bg-background ${
                  planClosure.isClosed
                    ? 'border-[#1B5C2E] bg-[#1B5C2E]'
                    : planClosure.isConfirmed
                      ? 'border-emerald-500 bg-emerald-500'
                      : isPlanApproved
                        ? 'border-purple-600'
                        : 'border-muted'
                }`}></div>
                <h4 className="font-semibold text-sm leading-none">4. Confirmation Directrice &amp; Clôture</h4>
                <p className="text-xs text-muted-foreground mt-1 mb-2.5">
                  Confirmation effective de la destruction, saisie de la date réelle et clôture du plan.
                </p>

                {planClosure.isClosed ? (
                  <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1 text-[11px]">
                    <Badge className="bg-slate-900 text-white border-0 text-[10px]">
                      <Lock className="mr-1 h-3 w-3" /> Plan Clôturé Définitivement
                    </Badge>
                    <p className="text-emerald-900 dark:text-emerald-200 font-semibold pt-1">
                      Date réelle de destruction : {safeFormatDate(planClosure.realDestructionDate)}
                    </p>
                    {planClosure.confirmedBy && (
                      <p className="text-[10.5px] text-emerald-700 dark:text-emerald-400">
                        Confirmé &amp; clôturé par : {planClosure.confirmedBy}
                      </p>
                    )}
                    {planClosure.closedAt && (
                      <p className="text-[10px] text-muted-foreground">
                        Clôturé le {safeFormatDate(planClosure.closedAt)}
                      </p>
                    )}
                  </div>
                ) : isPlanApproved ? (
                  isDirectorUser ? (
                    <div className="p-3 rounded-xl bg-muted/40 border border-border/70 space-y-3">
                      {planClosure.isConfirmed ? (
                        <div className="space-y-1.5 text-[11px]">
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
                            <CheckCircle2 className="mr-1 h-3 w-3" /> Destruction confirmée par la Directrice
                          </Badge>
                          <p className="font-semibold text-foreground">
                            Date réelle enregistrée : <span className="text-[#1B5C2E]">{safeFormatDate(planClosure.realDestructionDate)}</span>
                          </p>
                          {planClosure.confirmedBy && (
                            <p className="text-[10.5px] text-muted-foreground">Par : {planClosure.confirmedBy}</p>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1.5">
                            <span className="text-[11px] font-bold text-foreground block">
                              La destruction a-t-elle eu lieu ?
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant={destructionHappened === "oui" ? "default" : "outline"}
                                onClick={() => setDestructionHappened("oui")}
                                className={`h-7 text-[11px] font-bold cursor-pointer ${
                                  destructionHappened === "oui" ? "bg-[#1B5C2E] hover:bg-[#144723] text-white" : ""
                                }`}
                              >
                                Oui, réalisée
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={destructionHappened === "non" ? "destructive" : "outline"}
                                onClick={() => setDestructionHappened("non")}
                                className="h-7 text-[11px] font-bold cursor-pointer"
                              >
                                Non réalisée
                              </Button>
                            </div>
                          </div>

                          {destructionHappened === "oui" && (
                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-foreground block">
                                Date réelle de destruction <span className="text-red-500">*</span>
                              </label>
                              <Input
                                type="date"
                                value={realDestructionDate}
                                onChange={(e) => setRealDestructionDate(e.target.value)}
                                className="h-8 text-xs bg-background"
                              />
                            </div>
                          )}

                          <Button
                            size="sm"
                            onClick={handleDirectorConfirmDestruction}
                            disabled={isProcessing}
                            className="w-full h-8 text-xs font-bold bg-[#1B5C2E] hover:bg-[#144723] text-white cursor-pointer"
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            {destructionHappened === "oui" ? "Confirmer la destruction" : "Signaler non réalisée"}
                          </Button>
                        </>
                      )}

                      {/* BOUTON SÉPARÉ : CLÔTURER */}
                      <div className="pt-2 border-t border-border/60">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={handleClosePlan}
                          disabled={isProcessing || (!planClosure.isConfirmed && destructionHappened !== "oui")}
                          className="w-full h-8 text-xs font-black bg-slate-900 hover:bg-slate-800 text-white border-slate-900 cursor-pointer gap-1.5"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          Clôturer
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 text-[11px] text-purple-900 dark:text-purple-200 space-y-0.5">
                      <p className="font-bold flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-purple-700" />
                        {planClosure.isConfirmed
                          ? `Confirmé (${safeFormatDate(planClosure.realDestructionDate)}) — En attente de clôture`
                          : "En attente de confirmation de la Directrice"}
                      </p>
                      <p className="text-[10.5px] text-purple-700 dark:text-purple-300">
                        La saisie de la date réelle et la clôture sont réservées à la Directrice.
                      </p>
                    </div>
                  )
                ) : (
                  <p className="text-[11px] text-muted-foreground italic">
                    Disponible après approbation du plan par la DLVS.
                  </p>
                )}
              </div>

            </CardContent>
          </Card>

          {/* CARTE HISTORIQUE & TRAÇABILITÉ DU PLAN */}
          <Card className="shadow-sm border-border/50">
            <CardHeader className="bg-muted/30 border-b border-border/50 pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                  <History className="h-4 w-4 text-[#1B5C2E]" />
                  Historique &amp; Traçabilité
                </CardTitle>
                <Button variant="ghost" size="sm" asChild className="h-7 px-2 text-[11px] font-bold text-[#1B5C2E] hover:bg-emerald-50">
                  <Link href="/dashboard/waste/movements">Tout voir →</Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <div className="h-2 w-2 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                <div>
                  <p className="font-semibold text-foreground">Création du plan {plan.plan_number}</p>
                  <p className="text-[11px] text-muted-foreground">
                    Initié par <strong className="text-foreground">{planInitiator}</strong>
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {safeFormatDate(plan.created_at)} • {safeItems.length} lot(s) ({Math.round(totalPlanWeight * 10) / 10} Kg)
                  </p>
                </div>
              </div>

              {isRespDechetsValidated && (
                <div className="flex items-start gap-2.5">
                  <div className="h-2 w-2 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-foreground">Validation Opérationnelle (Resp. Déchets)</p>
                    <p className="text-[11px] text-muted-foreground">
                      {safeFormatDate(safeValidations.find((v: any) => v?.role === 'Responsable Déchets')?.validation_date || plan.updated_at)}
                    </p>
                  </div>
                </div>
              )}

              {isPlanApproved && (
                <div className="flex items-start gap-2.5">
                  <div className="h-2 w-2 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-emerald-800 dark:text-emerald-400">
                      Approbation DLVS &amp; Sortie automatique du stock
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {safeFormatDate(
                        plan.approved_at ||
                        safeValidations.find((v: any) => v?.role === 'DLVS' || v?.role === 'Responsable Qualité')?.validation_date ||
                        plan.execution_date ||
                        plan.updated_at
                      )} • -{Math.round(totalPlanWeight * 10) / 10} Kg déduits
                    </p>
                  </div>
                </div>
              )}

              {(plan.status === 'Exécuté' || planClosure.isConfirmed) && (
                <div className="flex items-start gap-2.5">
                  <div className="h-2 w-2 rounded-full bg-red-600 mt-1.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-red-700 dark:text-red-400">
                      {planClosure.isConfirmed ? "Destruction confirmée par la Directrice" : "Destruction exécutée"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Date réelle : {safeFormatDate(planClosure.realDestructionDate || plan.execution_date)}
                      {planClosure.confirmedBy ? ` • ${planClosure.confirmedBy}` : ""}
                    </p>
                  </div>
                </div>
              )}

              {planClosure.isClosed && (
                <div className="flex items-start gap-2.5">
                  <div className="h-2 w-2 rounded-full bg-slate-900 mt-1.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-foreground">
                      Plan clôturé définitivement
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {safeFormatDate(planClosure.closedAt || plan.updated_at)} • Réf. {plan.certificate_number || plan.plan_number}
                    </p>
                  </div>
                </div>
              )}

              {plan.status === 'Rejeté' && (
                <div className="flex items-start gap-2.5">
                  <div className="h-2 w-2 rounded-full bg-destructive mt-1.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-destructive">Plan rejeté — Lots réintégrés en stock</p>
                    <p className="text-[11px] text-muted-foreground">{safeFormatDate(plan.updated_at)}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

      </div>

      {/* MODAL DU CERTIFICAT / ATTESTATION OFFICIELLE DE DESTRUCTION */}
      <Dialog open={showCertificateModal} onOpenChange={setShowCertificateModal}>
        <DialogContent className="max-w-4xl sm:max-w-4xl w-[95vw] md:w-full bg-card border-border/70 p-4 sm:p-6 rounded-2xl max-h-[92vh] overflow-y-auto print:max-w-full print:m-0 print:p-0 print:border-none print:shadow-none">
          <DialogHeader className="print:hidden">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-base font-bold flex items-center gap-2 text-foreground">
                <Award className="h-5 w-5 text-[#1B5C2E]" />
                {plan.status === 'Exécuté' 
                  ? "Certificat Officiel de Destruction (Attestation à délivrer)" 
                  : "Document Officiel du Plan de Destruction (Co-signature)"}
              </DialogTitle>
              <Badge className="bg-[#1B5C2E]/10 text-[#1B5C2E] border-[#1B5C2E]/20 text-[10px]">
                {plan.status === 'Exécuté'
                  ? "Destruction certifiée"
                  : isPlanApproved
                    ? "Approuvé — Sorti du stock"
                    : "Planification"}
              </Badge>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Document officiel co-signé par un responsable de l&apos;ABMeD et un responsable de la structure en charge de la destruction.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2 text-xs">
            
            {/* SÉLECTEUR DE STRUCTURE (SI PLUSIEURS STRUCTURES DANS LE MÊME PLAN) */}
            {structuresInPlan.length > 1 && (
              <div className="print:hidden flex items-center justify-between p-3 bg-muted/40 border border-border/60 rounded-xl">
                <span className="text-xs font-semibold text-muted-foreground">Filtrer le document pour :</span>
                <Select value={selectedCertStructure} onValueChange={(val) => setSelectedCertStructure(val || "all")}>
                  <SelectTrigger className="h-8 text-xs bg-background w-64">
                    <SelectValue placeholder="Choisir la structure" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Toutes les structures (Consolidé)</SelectItem>
                    {structuresInPlan.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* DOCUMENT OFFICIEL FORMAT PLAN / CERTIFICAT (A4 PRINTABLE) */}
            <div id="printable-destruction-cert" className="bg-white text-slate-900 p-6 sm:p-8 rounded-xl border border-slate-300 shadow-sm space-y-5 print:border-none print:p-4 print:shadow-none">
              
              {/* EN-TÊTE OFFICIEL : MINISTÈRE DE LA SANTÉ (GAUCHE) & ABMeD (DROITE) */}
              <OfficialAttestationHeader
                documentNumber={plan.status === 'Exécuté'
                  ? (plan.certificate_number || `CERT-DEST-2026-${plan.plan_number?.replace('DES-', '') || '001'}`)
                  : plan.plan_number}
                documentDate={safeFormatDate(plan.execution_date || plan.approved_at || new Date())}
                directionSubtitle="Direction de la Gestion des Déchets Pharmaceutiques (PSQIF)"
                title={plan.status === 'Exécuté'
                  ? "CERTIFICAT OFFICIEL DE DESTRUCTION DE DÉCHETS PHARMACEUTIQUES"
                  : "PLAN & ORDRE OFFICIEL DE DESTRUCTION DE DÉCHETS PHARMACEUTIQUES"}
              />

              {/* GRILLE 2 CADRES : STRUCTURE & OPÉRATION */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                
                {/* CADRE 1 : STRUCTURE BÉNÉFICIAIRE */}
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 pb-1">
                    1. Identification du Plan &amp; Structure Déposante
                  </p>
                  <p className="pt-1">
                    <span className="text-slate-500">Établissement :</span>{" "}
                    <strong className="text-slate-900">
                      {selectedCertStructure === 'all' ? 'ABMeD' : selectedCertStructure}
                    </strong>
                  </p>
                  <p><span className="text-slate-500">Réf. Plan ABMeD :</span> <span className="font-mono font-semibold">{plan.plan_number}</span></p>
                  <p><span className="text-slate-500">Initié par :</span> <span className="font-semibold text-slate-900">{planInitiator}</span></p>
                  <p>
                    <span className="text-slate-500">Période planifiée :</span>{" "}
                    <span className="font-semibold">
                      {planDates.isPeriod
                        ? `Du ${safeFormatDate(planDates.startDate)} au ${safeFormatDate(planDates.endDate)}`
                        : (planDates.startDate ? `Le ${safeFormatDate(planDates.startDate)}` : "Non définie")}
                    </span>
                  </p>
                  <p>
                    <span className="text-slate-500">Statut stock :</span>{" "}
                    <strong className="text-emerald-700">
                      {plan.status === 'Exécuté'
                        ? "Détruit & Radié des stocks"
                        : isPlanApproved
                          ? "Approuvé & Sorti automatiquement du stock"
                          : "En cours d'approbation"}
                    </strong>
                  </p>
                </div>

                {/* CADRE 2 : DÉTAILS DE L'OPÉRATION & PRESTATAIRE */}
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 pb-1">
                    2. Modalités &amp; Structure en charge de la Destruction
                  </p>
                  <p className="pt-1"><span className="text-slate-500">Structure destructrice :</span> <strong className="text-slate-900">{planDestructor.structure}</strong></p>
                  <p><span className="text-slate-500">Site d&apos;opération :</span> {plan.destruction_site || "Centre d'Incinération Agréé Cotonou"}</p>
                  <p><span className="text-slate-500">Méthode :</span> {plan.destruction_method || "Incinération haute température (>1200°C)"}</p>
                  <p><span className="text-slate-500">Responsable ABMeD :</span> {plan.supervisor_name || "Responsable Déchets — ABMeD"}</p>
                </div>

              </div>

              {/* TABLEAU DES DÉCHETS DÉTRUITS */}
              <div className="space-y-1">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  3. Inventaire des Lots de Déchets Neutralisés
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border border-slate-300 rounded overflow-hidden">
                    <thead className="bg-[#1B5C2E] text-white text-[11px]">
                      <tr>
                        <th className="p-2 border-r border-[#1B5C2E]/30 whitespace-nowrap">N° Lot Déchet</th>
                        <th className="p-2 border-r border-[#1B5C2E]/30">Récépissé Initial &amp; Structure Apporteur</th>
                        <th className="p-2 border-r border-[#1B5C2E]/30">Classification &amp; Produits</th>
                        <th className="p-2 text-right whitespace-nowrap">Poids du Lot (Kg)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(selectedCertStructure === 'all'
                        ? safeItems
                        : safeItems.filter((it: any) => (it?.waste_batch?.source_structure || it?.source_structure) === selectedCertStructure)
                      ).map((item: any, idx: number) => {
                        const b = item?.waste_batch || item || {}
                        const batchNum = b.batch_number || item?.waste_batch_id || `Lot-${idx + 1}`
                        const recNum = b.reception_number || item?.reception_number || "Bordereau Initial"
                        const source = b.source_structure || item?.source_structure || "Dépôt direct"
                        const wasteType = b.waste_type || item?.waste_type || "Déchet pharmaceutique"
                        const commName = b.commercial_name || item?.commercial_name || ""
                        const weightVal = Number(item?.quantity ?? b.quantity ?? item?.weight ?? b.weight ?? 0)
                        const unit = b.unit || item?.unit || 'Kg'

                        return (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-2 font-mono font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                              {batchNum}
                            </td>
                            <td className="p-2 border-r border-slate-200">
                              <p className="font-mono font-bold text-[11px] text-[#1B5C2E]">{recNum}</p>
                              <p className="text-[11px] font-semibold text-slate-800">{source}</p>
                            </td>
                            <td className="p-2 border-r border-slate-200">
                              <p className="font-semibold text-slate-900">{wasteType}</p>
                              {commName && (
                                <p className="text-[10px] text-slate-600">{commName}</p>
                              )}
                            </td>
                            <td className="p-2 text-right font-black text-slate-900 whitespace-nowrap">
                              {Math.round(weightVal * 10) / 10} {unit}
                            </td>
                          </tr>
                        )
                      })}
                      <tr className="bg-slate-100 font-bold">
                        <td colSpan={3} className="p-2 text-right border-r border-slate-300">
                          MASSE TOTALE DÉTRUITE :
                        </td>
                        <td className="p-2 text-right font-black text-[#1B5C2E] whitespace-nowrap">
                          {(selectedCertStructure === 'all'
                            ? safeItems
                            : safeItems.filter((it: any) => (it?.waste_batch?.source_structure || it?.source_structure) === selectedCertStructure)
                          ).reduce((acc: number, it: any) => {
                            const b = it?.waste_batch || it || {}
                            const w = Number(it?.quantity ?? b.quantity ?? it?.weight ?? b.weight ?? 0)
                            return acc + (isNaN(w) ? 0 : w)
                          }, 0).toFixed(1)} Kg
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* ATTESTATION LÉGALE DE DESTRUCTION ET SORTIE DE STOCK */}
              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg text-emerald-950 text-[11px] leading-relaxed">
                <p className="font-bold flex items-center gap-1.5 mb-1">
                  <ShieldCheck className="h-4 w-4 text-[#1B5C2E]" />
                  {plan.status === 'Exécuté'
                    ? "Attestation & Certification Légale de Destruction Définitive"
                    : "Engagement Conjoint de Prise en Charge & Destruction Réglementaire"}
                </p>
                <p>
                  {plan.status === 'Exécuté'
                    ? "L'Agence Béninoise du Médicament et des Autres Produits de Santé (ABMeD) et la structure en charge de la destruction certifient conjointement que les déchets pharmaceutiques ci-dessus listés ont été intégralement, définitivement et irréversiblement détruits conformément aux normes environnementales et directives sanitaires nationales. Ces lots sont définitivement sortis et radiés des stocks."
                    : "L'Agence Béninoise du Médicament et des Autres Produits de Santé (ABMeD) et la structure agréée en charge de la destruction approuvent le présent plan de destruction. Dès approbation officielle, les lots listés sortent automatiquement du stock actif pour prise en charge et neutralisation conforme aux normes sanitaires et environnementales en vigueur."}
                </p>
              </div>

              {/* DOUBLE BLOC DE CO-SIGNATURE OFFICIEL : ABMeD & STRUCTURE EN CHARGE DE LA DESTRUCTION */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs">
                
                {/* CO-SIGNATURE 1 : RESPONSABLE ABMeD */}
                <div className="border border-slate-300 rounded-lg p-3.5 min-h-[125px] flex flex-col justify-between bg-white">
                  <div className="space-y-0.5">
                    <p className="font-black text-[#1B5C2E] uppercase text-[10px] tracking-wide">
                      POUR L&apos;ABMeD — LE RESPONSABLE DÉSIGNÉ
                    </p>
                    <p className="text-[11px] font-semibold text-slate-900">
                      {plan.supervisor_name || "Nom & Prénom : _________________________"}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Agence Béninoise du Médicament et des Autres Produits de Santé (ABMeD)
                    </p>
                  </div>
                  <div className="border-t border-dashed border-slate-300 pt-1.5 flex items-center justify-between text-[9px] text-slate-500">
                    <span>Signature &amp; Cachet officiel ABMeD</span>
                    <span>Date : ___/___/______</span>
                  </div>
                </div>

                {/* CO-SIGNATURE 2 : RESPONSABLE DE LA STRUCTURE EN CHARGE DE LA DESTRUCTION */}
                <div className="border border-slate-300 rounded-lg p-3.5 min-h-[125px] flex flex-col justify-between bg-white">
                  <div className="space-y-0.5">
                    <p className="font-black text-slate-900 uppercase text-[10px] tracking-wide">
                      POUR LA STRUCTURE EN CHARGE DE LA DESTRUCTION
                    </p>
                    <p className="text-[11px] font-semibold text-slate-900">
                      {planDestructor.representative || "Le Responsable / Représentant habilité"}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {planDestructor.structure}
                    </p>
                  </div>
                  <div className="border-t border-dashed border-slate-300 pt-1.5 flex items-center justify-between text-[9px] text-slate-500">
                    <span>Signature &amp; Cachet de la structure</span>
                    <span>Date : ___/___/______</span>
                  </div>
                </div>

              </div>

              {/* PIED DE PAGE */}
              <div className="text-[9px] text-center text-slate-400 pt-2 border-t border-slate-200">
                Document officiel délivré par le Système de Gestion de l&apos;Échantillothèque et des Déchets (eGED - ABMeD) — République du Bénin
              </div>

            </div>

            {/* BOUTONS ACTIONS MODAL */}
            <div className="print:hidden flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-border/60">
              <Button variant="outline" size="sm" onClick={() => setShowCertificateModal(false)}>
                Fermer
              </Button>
              <div className="flex items-center gap-2">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleDownloadCertificatePdf}
                  className="gap-1.5 text-xs text-[#1B5C2E] border-[#1B5C2E]/30 hover:bg-[#1B5C2E]/10 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> {plan.status === 'Exécuté' ? 'Télécharger Certificat (PDF)' : 'Télécharger Plan (PDF)'}
                </Button>
                <Button 
                  size="sm" 
                  onClick={() => window.print()}
                  className="gap-1.5 text-xs font-bold bg-[#1B5C2E] hover:bg-[#144723] text-white shadow-sm cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Imprimer pour Co-signature
                </Button>
              </div>
            </div>

          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

