"use client"

import { createClient } from "@/utils/supabase/client"
import { broadcastDataMutation } from "@/utils/realtimeBus"
import { Center } from "./centers-storage"
import { recordAuditLog } from "@/app/dashboard/admin/adminMockData"

export interface ReceptionSchedule {
  id: string
  date: string // Format "YYYY-MM-DD"
  start_time: string // Ex: "08:30"
  end_time: string // Ex: "15:30"
  reception_type: "Échantillons pharmaceutiques" | "Déchets pharmaceutiques" | "Mixte (Échantillons & Déchets)"
  max_capacity: number // Nombre de centres attendus
  booked_count: number // Nombre de places déjà réservées
  location: string // Ex: "Magasin Central ABMed — Guichet Réception"
  instructions?: string
  status: "Ouvert" | "Complet" | "Clôturé" | "Annulé"
  created_by: string
  created_at: string
  updated_at?: string
}

export interface Appointment {
  id: string
  appointment_number: string // Ex: "RDV-2026-10-001"
  schedule_id: string
  date: string // "YYYY-MM-DD"
  time_slot: string // "09:00 - 10:00" ou "08:30"
  center_code: string // Ex: "CTR-2026-0001"
  center_name: string
  center_type: string
  city: string
  contact_phone: string
  contact_email?: string
  type: "Échantillons" | "Déchets" | "Mixte"
  estimated_quantity?: string // Ex: "4 cartons, ~25 kg"
  depositor_name: string // Nom du transporteur / représentant
  depositor_id_card?: string // N° CIP ou CNI
  observations?: string
  status: "Confirmé" | "Effectué" | "Annulé" | "Absent"
  created_at: string
  validated_at?: string
  validated_by?: string
}

export const LOCAL_STORAGE_SCHEDULES_KEY = "abmed_reception_schedules_v3"
export const LOCAL_STORAGE_APPOINTMENTS_KEY = "abmed_appointments_v3"

// Par défaut, aucune donnée fictive : le module démarre entièrement vierge
const DEFAULT_SCHEDULES: ReceptionSchedule[] = []
const DEFAULT_APPOINTMENTS: Appointment[] = []

let memorySchedulesCache: ReceptionSchedule[] | null = null
let memoryAppointmentsCache: Appointment[] | null = null

// Nettoyage automatique des anciens caches d'exemples de test (v1 et v2)
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("abmed_reception_schedules_v1")
    localStorage.removeItem("abmed_appointments_v1")
    localStorage.removeItem("abmed_reception_schedules_v2")
    localStorage.removeItem("abmed_appointments_v2")
  } catch (e) {}
}

// --- GESTION DES JOURNÉES DE RÉCEPTION (CRÉNEAUX ABMED) ---

export function getReceptionSchedulesSync(): ReceptionSchedule[] {
  if (memorySchedulesCache !== null) {
    return memorySchedulesCache
  }
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_SCHEDULES_KEY)
      if (stored !== null) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          memorySchedulesCache = parsed
          return parsed
        }
      }
    } catch (e) {}
  }
  memorySchedulesCache = []
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_SCHEDULES_KEY, JSON.stringify([]))
    } catch (e) {}
  }
  return []
}

// Fonction utilitaire de normalisation de date au format ISO strict "YYYY-MM-DD"
export function normalizeToIsoDate(d: string): string {
  if (!d) return new Date().toISOString().split("T")[0]
  const trimmed = d.trim()
  if (trimmed.includes("/")) {
    const parts = trimmed.split("/")
    if (parts.length === 3) {
      if (parts[2].length === 4) {
        return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`
      }
    }
  }
  if (trimmed.includes("T")) {
    return trimmed.split("T")[0]
  }
  return trimmed
}

export async function getReceptionSchedules(): Promise<ReceptionSchedule[]> {
  const localList = getReceptionSchedulesSync()
  try {
    const supabase = createClient()
    const { data } = await supabase
      .from("waste_movements")
      .select("*")
      .eq("type", "Créneau réception")
      .order("created_at", { ascending: false })

    if (data && data.length > 0) {
      const cloudSchedules: ReceptionSchedule[] = []
      data.forEach((mvt: any) => {
        try {
          if (mvt.observations) {
            const parsed = JSON.parse(mvt.observations)
            if (parsed && parsed.date && parsed.max_capacity) {
              parsed.date = normalizeToIsoDate(parsed.date)
              cloudSchedules.push(parsed)
            }
          }
        } catch {}
      })

      const schedMap = new Map<string, ReceptionSchedule>()
      // 1. Ajouter d'abord les données Cloud
      cloudSchedules.forEach((s) => schedMap.set(s.id, s))

      // 2. Fusionner avec le cache local : si le local est présent et plus récent ou identique, le local prévaut
      localList.forEach((localSched) => {
        const cloudSched = schedMap.get(localSched.id)
        if (!cloudSched) {
          schedMap.set(localSched.id, localSched)
        } else {
          const localTime = new Date(localSched.updated_at || localSched.created_at || 0).getTime()
          const cloudTime = new Date(cloudSched.updated_at || cloudSched.created_at || 0).getTime()
          if (localTime >= cloudTime) {
            schedMap.set(localSched.id, localSched)
          }
        }
      })

      const merged = Array.from(schedMap.values()).sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      )
      memorySchedulesCache = merged
      if (typeof window !== "undefined") {
        localStorage.setItem(LOCAL_STORAGE_SCHEDULES_KEY, JSON.stringify(merged))
      }
      return merged
    }
  } catch (err) {}
  return localList
}

export async function saveReceptionSchedule(schedule: ReceptionSchedule): Promise<boolean> {
  const nowIso = new Date().toISOString()
  schedule.updated_at = nowIso
  schedule.date = normalizeToIsoDate(schedule.date)

  const list = getReceptionSchedulesSync()
  const idx = list.findIndex((s) => s.id === schedule.id)
  let updatedList: ReceptionSchedule[] = []

  if (idx !== -1) {
    updatedList = [...list]
    updatedList[idx] = schedule
  } else {
    updatedList = [schedule, ...list]
  }

  // Tri par date chronologique
  updatedList.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
  memorySchedulesCache = updatedList

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_SCHEDULES_KEY, JSON.stringify(updatedList))
    } catch (e) {}
  }

  // Sauvegarde Cloud dans waste_movements avec compatibilité montante (upsert ou update/insert)
  try {
    const supabase = createClient()
    const isoDateStr = `${schedule.date}T08:00:00.000Z`
    const payload = {
      mvt_number: `SCHED-${schedule.id}`,
      date: isoDateStr,
      type: "Créneau réception",
      batch: `CAPACITE-${schedule.max_capacity}`,
      waste_type: schedule.reception_type,
      commercial_name: `Journée de Réception du ${schedule.date}`,
      quantity: `${schedule.booked_count || 0}/${schedule.max_capacity} centres`,
      operator: schedule.created_by || "Agent ABMeD",
      destination: schedule.location || "Magasin Central ABMeD",
      observations: JSON.stringify(schedule)
    }

    const { error: upsertErr } = await supabase
      .from("waste_movements")
      .upsert([payload], { onConflict: "mvt_number" })

    if (upsertErr) {
      const { data: existing } = await supabase
        .from("waste_movements")
        .select("id")
        .eq("mvt_number", `SCHED-${schedule.id}`)
        .maybeSingle()

      if (existing) {
        await supabase
          .from("waste_movements")
          .update(payload)
          .eq("id", existing.id)
      } else {
        await supabase
          .from("waste_movements")
          .insert([payload])
      }
    }
  } catch (e) {}

  broadcastDataMutation({
    entity: "reception_schedules,appointments",
    action: "schedule_save",
    id: schedule.id
  })

  try {
    recordAuditLog(
      "Programmation Créneau",
      "Planning des Réceptions",
      `Session du ${schedule.date} (${schedule.start_time}-${schedule.end_time}, capacité: ${schedule.max_capacity} centres) - ${schedule.reception_type}`,
      schedule.created_by || "Direction ABMeD"
    )
  } catch (e) {}

  return true
}

export async function deleteReceptionSchedule(scheduleId: string): Promise<boolean> {
  const list = getReceptionSchedulesSync()
  const target = list.find((s) => s.id === scheduleId)
  const updatedList = list.filter((s) => s.id !== scheduleId)
  memorySchedulesCache = updatedList

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_SCHEDULES_KEY, JSON.stringify(updatedList))
    } catch (e) {}
  }

  try {
    const supabase = createClient()
    await supabase.from("waste_movements").delete().eq("mvt_number", `SCHED-${scheduleId}`)
  } catch (e) {}

  broadcastDataMutation({
    entity: "reception_schedules,appointments",
    action: "schedule_delete",
    id: scheduleId
  })

  try {
    recordAuditLog(
      "Suppression Créneau",
      "Planning des Réceptions",
      `Suppression de la session de réception ${target ? `du ${target.date}` : scheduleId}`,
      "Agent ABMeD"
    )
  } catch (e) {}

  return true
}

// --- GESTION DES RENDEZ-VOUS PRIS PAR LES CENTRES ---

export function getAppointmentsSync(): Appointment[] {
  if (memoryAppointmentsCache !== null) {
    return memoryAppointmentsCache
  }
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_APPOINTMENTS_KEY)
      if (stored !== null) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          memoryAppointmentsCache = parsed
          return parsed
        }
      }
    } catch (e) {}
  }
  memoryAppointmentsCache = []
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_APPOINTMENTS_KEY, JSON.stringify([]))
    } catch (e) {}
  }
  return []
}

export async function getAppointments(): Promise<Appointment[]> {
  const localList = getAppointmentsSync()
  try {
    const supabase = createClient()
    const { data } = await supabase
      .from("waste_movements")
      .select("*")
      .eq("type", "Rendez-vous")
      .order("created_at", { ascending: false })

    if (data) {
      const cloudAppointments: Appointment[] = []
      data.forEach((mvt: any) => {
        try {
          if (mvt.observations) {
            const parsed = JSON.parse(mvt.observations)
            if (parsed && (parsed.appointment_number || parsed.id) && parsed.center_code) {
              cloudAppointments.push(parsed)
            }
          }
        } catch {}
      })

      const appMap = new Map<string, Appointment>()
      localList.forEach((a) => {
        const key = a.appointment_number || a.id
        if (key) appMap.set(key, a)
      })
      cloudAppointments.forEach((a) => {
        const key = a.appointment_number || a.id
        if (key) appMap.set(key, a)
      })
      const merged = Array.from(appMap.values()).sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      )
      memoryAppointmentsCache = merged
      if (typeof window !== "undefined") {
        localStorage.setItem(LOCAL_STORAGE_APPOINTMENTS_KEY, JSON.stringify(merged))
      }
      return merged
    }
  } catch (err) {}
  return localList
}

/**
 * Réinitialise et vide intégralement tous les créneaux et rendez-vous du module
 */
export async function clearAllAppointmentsData(): Promise<boolean> {
  memorySchedulesCache = []
  memoryAppointmentsCache = []

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_SCHEDULES_KEY, JSON.stringify([]))
      localStorage.setItem(LOCAL_STORAGE_APPOINTMENTS_KEY, JSON.stringify([]))
      localStorage.removeItem("abmed_reception_schedules_v1")
      localStorage.removeItem("abmed_appointments_v1")
      localStorage.removeItem("abmed_reception_schedules_v2")
      localStorage.removeItem("abmed_appointments_v2")
    } catch (e) {}
  }

  try {
    const supabase = createClient()
    await Promise.allSettled([
      supabase.from("waste_movements").delete().eq("type", "Créneau réception"),
      supabase.from("waste_movements").delete().eq("type", "Rendez-vous"),
      supabase.from("waste_movements").delete().like("mvt_number", "SCHED-%"),
      supabase.from("waste_movements").delete().like("mvt_number", "APP-%"),
    ])
  } catch (err) {}

  broadcastDataMutation({
    entity: "appointments,reception_schedules,waste_movements",
    action: "clear_all",
    id: "all"
  })

  return true
}

/**
 * Génère le numéro séquentiel unique du prochain rendez-vous
 */
export function generateNextAppointmentNumber(existing: Appointment[]): string {
  const year = new Date().getFullYear()
  const month = (new Date().getMonth() + 1).toString().padStart(2, "0")
  const prefix = `RDV-${year}-${month}-`
  let maxSeq = 0
  existing.forEach((a) => {
    if (a.appointment_number && a.appointment_number.startsWith(prefix)) {
      const parts = a.appointment_number.split("-")
      const num = parseInt(parts[parts.length - 1], 10)
      if (!isNaN(num) && num > maxSeq) maxSeq = num
    }
  })
  return `${prefix}${(maxSeq + 1).toString().padStart(3, "0")}`
}

export interface BookAppointmentInput {
  schedule_id: string
  center: Center
  type: "Échantillons" | "Déchets" | "Mixte"
  time_slot?: string
  estimated_quantity?: string
  depositor_name: string
  depositor_id_card?: string
  observations?: string
}

/**
 * Vérifie si la date d'un créneau de réception (YYYY-MM-DD) est antérieure à aujourd'hui.
 */
export function isScheduleDatePassed(dateStr?: string | null): boolean {
  if (!dateStr) return false
  const now = new Date()
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  return String(dateStr).slice(0, 10) < todayStr
}

/**
 * Réserve un créneau pour un centre :
 * - Déduit automatiquement le nombre de places restantes sur la journée
 * - Si le nombre de réservations atteint la capacité maximale, marque la journée comme "Complet"
 * - Enregistre le RDV avec son numéro officiel
 */
export async function bookAppointment(
  input: BookAppointmentInput
): Promise<{ success: boolean; appointment?: Appointment; error?: string }> {
  let schedules = getReceptionSchedulesSync()
  if (!schedules.some((s) => s.id === input.schedule_id)) {
    schedules = await getReceptionSchedules()
  }
  const schedIdx = schedules.findIndex((s) => s.id === input.schedule_id)

  if (schedIdx === -1) {
    return { success: false, error: "Créneau de réception introuvable." }
  }

  const sched = schedules[schedIdx]

  // Bloquer toute réservation si la date du créneau est déjà passée
  if (isScheduleDatePassed(sched.date)) {
    return {
      success: false,
      error: `La date du créneau (${sched.date}) est déjà passée. Les réservations sont fermées.`
    }
  }
  const appointments = await getAppointments()

  // Vérifier si le centre a déjà un rendez-vous actif sur ce même créneau
  const alreadyBooked = appointments.some(
    (a) =>
      a.schedule_id === sched.id &&
      a.center_code === input.center.center_code &&
      a.status !== "Annulé"
  )
  if (alreadyBooked) {
    return {
      success: false,
      error: `Votre centre (${input.center.center_code}) a déjà réservé une place pour cette journée du ${sched.date}.`
    }
  }

  // Vérifier la capacité
  if (sched.booked_count >= sched.max_capacity || sched.status === "Complet") {
    return {
      success: false,
      error: "Cette journée de réception est désormais complète. Veuillez choisir une autre date."
    }
  }

  // 1. Créer le rendez-vous
  const appNumber = generateNextAppointmentNumber(appointments)
  const newAppointment: Appointment = {
    id: `rdv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    appointment_number: appNumber,
    schedule_id: sched.id,
    date: sched.date,
    time_slot: input.time_slot || sched.start_time,
    center_code: input.center.center_code,
    center_name: input.center.name,
    center_type: input.center.center_type,
    city: input.center.city,
    contact_phone: input.center.phone || "",
    contact_email: input.center.email,
    type: input.type,
    estimated_quantity: input.estimated_quantity,
    depositor_name: input.depositor_name.trim(),
    depositor_id_card: input.depositor_id_card?.trim(),
    observations: input.observations?.trim(),
    status: "Confirmé",
    created_at: new Date().toISOString()
  }

  const updatedAppointments = [newAppointment, ...appointments]
  memoryAppointmentsCache = updatedAppointments

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_APPOINTMENTS_KEY, JSON.stringify(updatedAppointments))
    } catch (e) {}
  }

  // 2. Déduire la place sur la journée de réception
  const newBookedCount = sched.booked_count + 1
  const isNowFull = newBookedCount >= sched.max_capacity
  const updatedSchedule: ReceptionSchedule = {
    ...sched,
    booked_count: newBookedCount,
    status: isNowFull ? "Complet" : "Ouvert"
  }

  await saveReceptionSchedule(updatedSchedule)

  // 3. Sauvegarde Cloud du RDV
  try {
    const supabase = createClient()
    await supabase.from("waste_movements").upsert([
      {
        mvt_number: `APP-${newAppointment.appointment_number}`,
        date: newAppointment.date,
        type: "Rendez-vous",
        batch: newAppointment.appointment_number,
        waste_type: newAppointment.type,
        commercial_name: `Rendez-vous ${newAppointment.center_name} (${newAppointment.center_code})`,
        quantity: newAppointment.estimated_quantity || "Apport prévu",
        operator: newAppointment.depositor_name,
        source_structure: newAppointment.center_name,
        depositor_name: newAppointment.depositor_name,
        destination: sched.location,
        observations: JSON.stringify(newAppointment)
      }
    ], { onConflict: "mvt_number" })
  } catch (e) {}

  broadcastDataMutation({
    entity: "appointments,reception_schedules,waste_movements",
    action: "appointment_book",
    id: newAppointment.id
  })

  try {
    recordAuditLog(
      "Réservation RDV",
      "Planning des Réceptions",
      `Réservation du rendez-vous ${newAppointment.appointment_number} (${newAppointment.type}) pour le ${newAppointment.date} par ${newAppointment.center_name} (${newAppointment.center_code}) - Dépositaire : ${newAppointment.depositor_name}`,
      newAppointment.depositor_name || newAppointment.center_name
    )
  } catch (e) {}

  return { success: true, appointment: newAppointment }
}

/**
 * Annule un rendez-vous et libère immédiatement la place sur la session
 */
export async function cancelAppointment(appointmentId: string): Promise<boolean> {
  const appointments = getAppointmentsSync()
  const appIdx = appointments.findIndex((a) => a.id === appointmentId)
  if (appIdx === -1) return false

  const app = appointments[appIdx]
  if (app.status === "Annulé") return true

  const updatedApp: Appointment = {
    ...app,
    status: "Annulé"
  }
  const updatedAppointments = [...appointments]
  updatedAppointments[appIdx] = updatedApp
  memoryAppointmentsCache = updatedAppointments

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_APPOINTMENTS_KEY, JSON.stringify(updatedAppointments))
    } catch (e) {}
  }

  // Restaurer la place sur la journée de réception
  const schedules = getReceptionSchedulesSync()
  const schedIdx = schedules.findIndex((s) => s.id === app.schedule_id)
  if (schedIdx !== -1) {
    const sched = schedules[schedIdx]
    const newBookedCount = Math.max(0, sched.booked_count - 1)
    const updatedSched: ReceptionSchedule = {
      ...sched,
      booked_count: newBookedCount,
      status: "Ouvert" // Dès qu'une place se libère, la session redevient ouverte
    }
    await saveReceptionSchedule(updatedSched)
  }

  // Cloud update
  try {
    const supabase = createClient()
    await supabase
      .from("waste_movements")
      .update({ observations: JSON.stringify(updatedApp) })
      .eq("mvt_number", `APP-${app.appointment_number}`)
  } catch (e) {}

  broadcastDataMutation({
    entity: "appointments,reception_schedules,waste_movements",
    action: "appointment_cancel",
    id: appointmentId
  })

  try {
    recordAuditLog(
      "Annulation RDV",
      "Planning des Réceptions",
      `Annulation du rendez-vous ${app.appointment_number} prévu le ${app.date} pour ${app.center_name} (${app.center_code})`,
      app.center_name
    )
  } catch (e) {}

  return true
}

/**
 * Met à jour le statut d'un rendez-vous (ex: "Effectué", "Absent")
 */
export async function updateAppointmentStatus(
  appointmentId: string,
  newStatus: "Confirmé" | "Effectué" | "Annulé" | "Absent",
  agentName?: string
): Promise<boolean> {
  const appointments = getAppointmentsSync()
  const appIdx = appointments.findIndex((a) => a.id === appointmentId)
  if (appIdx === -1) return false

  const app = appointments[appIdx]
  const updatedApp: Appointment = {
    ...app,
    status: newStatus,
    validated_at: newStatus === "Effectué" ? new Date().toISOString() : app.validated_at,
    validated_by: agentName || app.validated_by
  }

  const updatedAppointments = [...appointments]
  updatedAppointments[appIdx] = updatedApp
  memoryAppointmentsCache = updatedAppointments

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_APPOINTMENTS_KEY, JSON.stringify(updatedAppointments))
    } catch (e) {}
  }

  try {
    const supabase = createClient()
    await supabase
      .from("waste_movements")
      .update({ observations: JSON.stringify(updatedApp) })
      .eq("mvt_number", `APP-${app.appointment_number}`)
  } catch (e) {}

  broadcastDataMutation({
    entity: "appointments,waste_movements",
    action: "appointment_status",
    id: appointmentId
  })

  try {
    recordAuditLog(
      "Mise à jour RDV",
      "Planning des Réceptions",
      `Passage du rendez-vous ${app.appointment_number} (${app.center_name}) au statut "${newStatus}"`,
      agentName || "Agent ABMeD"
    )
  } catch (e) {}

  return true
}
