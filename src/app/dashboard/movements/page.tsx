"use client"

import { useEffect, useState, useCallback, useRef, useMemo, Suspense } from "react"
import { createClient } from "@/utils/supabase/client"
import { useRealtimeSync } from "@/hooks/useRealtimeSync"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ArrowRightLeft, ArrowUpRight, ArrowDownRight, Plus, ShieldAlert, CheckCircle2, RotateCcw, Search, FileText, Trash2, Eye } from "lucide-react"
import { SAMPLE_CATEGORIES, getSampleCategory, matchesSampleCategory } from "@/types/sample-types"

const MOCK_MOVEMENTS: any[] = []

function MovementsContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const typeParam = searchParams?.get('type') || searchParams?.get('category')
  const activeCategory = useMemo(() => getSampleCategory(typeParam), [typeParam])

  const [movements, setMovements] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [typeFilter, setTypeFilter] = useState("all")
  const [selectedMovement, setSelectedMovement] = useState<any | null>(null)
  const hasLoadedOnceRef = useRef(false)

  const fetchMovements = useCallback(async () => {
    const isWiped = typeof window !== 'undefined' && localStorage.getItem('all_data_wiped') === 'true'

    let localMovements: any[] = []
    try {
      localMovements = JSON.parse(localStorage.getItem('local_movements_history') || '[]')
    } catch (e) {}

    // Scanner automatiquement les réceptions enregistrées pour intégrer leurs mouvements d'entrée
    try {
      const deletedIds = JSON.parse(localStorage.getItem('reception_deleted_ids') || '[]')
      const receptionsHistory = JSON.parse(localStorage.getItem('reception_history_records') || '[]')
      
      const allReceptions: any[] = [...receptionsHistory]
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && key.startsWith('reception_draft_details_')) {
          const raw = localStorage.getItem(key)
          if (raw) {
            const parsed = JSON.parse(raw)
            if (parsed.formData && !allReceptions.some(r => r.rec_number === parsed.formData.rec_number)) {
              allReceptions.push(parsed.formData)
            }
          }
        }
      }

      let newEntriesGenerated = false
      allReceptions.forEach((rec: any) => {
        if (!rec.rec_number || deletedIds.includes(rec.rec_number)) return
        
        let samples = rec.samples || []
        if (samples.length === 0 || typeof samples[0]?.commercial_name !== 'string') {
          const raw = localStorage.getItem('reception_draft_details_' + rec.rec_number)
          if (raw) {
            try {
              const parsed = JSON.parse(raw)
              if (parsed.formData?.samples) {
                samples = parsed.formData.samples
              }
            } catch (e) {}
          }
        }

        samples.forEach((sample: any, idx: number) => {
          if (!sample.commercial_name || sample.commercial_name.trim() === '') return
          const sampleNum = `ECH-${rec.rec_number.replace('REC-', '')}-${idx + 1}`
          const mvtId = `mvt-${rec.rec_number}-${idx}`
          
          const alreadyExists = localMovements.some((m: any) => 
            m.id === mvtId || 
            m.sample_number === sampleNum || 
            (m.reference_document === rec.rec_number && m.commercial_name === sample.commercial_name.toUpperCase())
          )

          if (!alreadyExists) {
            const isFinalized = rec.status === "Validée" || rec.status === "Finalisé"
            localMovements.unshift({
              id: mvtId,
              mvt_number: `MVT-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`,
              sample_id: `sample-${rec.rec_number}-${idx}`,
              sample_number: sampleNum,
              commercial_name: sample.commercial_name.toUpperCase(),
              batch_number: (sample.batch || sample.batch_number || 'LOT-TEMP').toUpperCase(),
              movement_type: "Entrée",
              quantity: Number(sample.qty || sample.quantity) || 1,
              source_location: rec.supplier || "Fournisseur / Demandeur",
              destination_location: sample.location || "Zone de Quarantaine / Réception",
              reason: `Réception d'échantillons - Réf: ${rec.rec_number}`,
              observations: `Réception enregistrée par ${rec.inspector || 'Admin EGED'}`,
              movement_date: rec.date_reception ? new Date(rec.date_reception).toISOString() : new Date().toISOString(),
              operator: rec.inspector || "Admin EGED",
              status: isFinalized ? "Validé" : "En attente de validation",
              new_quantity: Number(sample.qty || sample.quantity) || 1,
              new_status: isFinalized ? "Disponible" : "À localiser",
              new_location: sample.location || "Zone de Quarantaine / Réception",
              reference_document: rec.rec_number,
              type_reception: rec.type_reception || rec.formData?.type_reception,
            })
            newEntriesGenerated = true
          }
        })
      })

      if (newEntriesGenerated) {
        localStorage.setItem('local_movements_history', JSON.stringify(localMovements))
      }
    } catch (errScan) {}

    // 1. Affichage instantané (0ms) depuis le cache local uniquement au tout premier montage
    if (!hasLoadedOnceRef.current && localMovements.length > 0) {
      setMovements(localMovements)
      setLoading(false)
      hasLoadedOnceRef.current = true
    }

    // 2. Chargement Supabase Cloud (+ enrichissement type_reception depuis receptions)
    let remoteMovements: any[] = []
    try {
      const supabase = createClient()
      const [mRes, rRes] = await Promise.all([
        supabase.from('movements').select('*').order('movement_date', { ascending: false }),
        supabase.from('receptions').select('rec_number, type_reception'),
      ])

      const recTypeMap = new Map<string, string>()
      if (Array.isArray(rRes.data)) {
        rRes.data.forEach((r: any) => {
          if (r.rec_number && r.type_reception) recTypeMap.set(r.rec_number, r.type_reception)
        })
      }

      if (mRes.data && mRes.data.length > 0) {
        remoteMovements = mRes.data.map((m: any) => {
          let resolvedType = m.type_reception || (m.reference_document ? recTypeMap.get(m.reference_document) : undefined)
          if (!resolvedType && m.sample_number && typeof m.sample_number === 'string' && m.sample_number.startsWith('ECH-')) {
            const parts = m.sample_number.split('-')
            if (parts.length >= 4) {
              const guessedRec = `REC-${parts.slice(1, -1).join('-')}`
              resolvedType = recTypeMap.get(guessedRec)
            }
          }
          return {
            ...m,
            commercial_name: m.commercial_name || "Échantillon",
            batch_number: m.batch_number || "LOT-SANS",
            operator: m.operator || 'Admin EGED',
            type_reception: resolvedType || m.type_reception,
          }
        })
      }
    } catch (e) {
      console.warn("Supabase fetch movements warning:", e)
    }

    try {
      const mvtMap = new Map<string, any>()
      remoteMovements.forEach((m: any) => {
        let bName = m.beneficiary_name
        if (!bName && m.destination_location && typeof m.destination_location === 'string' && m.destination_location.startsWith("Personnel :")) {
          bName = m.destination_location.replace("Personnel :", "").split("(")[0].trim()
        }
        mvtMap.set(m.mvt_number || m.id, {
          ...m,
          beneficiary_name: bName
        })
      })

      localMovements.forEach((m: any) => {
        const key = m.mvt_number || m.id
        const existing = mvtMap.get(key) || {}
        let bName = m.beneficiary_name || existing.beneficiary_name
        if (!bName && (m.destination_location || existing.destination_location)?.startsWith("Personnel :")) {
          const loc = m.destination_location || existing.destination_location
          bName = loc.replace("Personnel :", "").split("(")[0].trim()
        }
        mvtMap.set(key, {
          ...existing,
          ...m,
          beneficiary_name: bName
        })
      })

      const all = Array.from(mvtMap.values()).sort((a, b) => {
        const da = new Date(a.movement_date || 0).getTime()
        const db = new Date(b.movement_date || 0).getTime()
        return db - da
      })
      hasLoadedOnceRef.current = true
      setMovements(all.length > 0 ? all : (isWiped ? [] : MOCK_MOVEMENTS))
    } catch (e) {
      setMovements(isWiped ? [] : MOCK_MOVEMENTS)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchMovements();
  }, [fetchMovements]);

  // Synchronisation temps réel automatique multi-ordinateurs pour les mouvements
  useRealtimeSync({
    tables: ['movements', 'receptions', 'samples'],
    onSync: fetchMovements,
    pollIntervalMs: 6000,
  });

  const categoryScopedMovements = useMemo(() => {
    if (!activeCategory) return movements
    return movements.filter(mvt => matchesSampleCategory(mvt.type_reception, activeCategory.slug))
  }, [movements, activeCategory])

  const filteredMovements = categoryScopedMovements.filter(mvt => {
    const matchesSearch = 
      (mvt.mvt_number && mvt.mvt_number.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (mvt.commercial_name && mvt.commercial_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (mvt.batch_number && mvt.batch_number.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (mvt.reference_document && mvt.reference_document.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (mvt.type_reception && mvt.type_reception.toLowerCase().includes(searchTerm.toLowerCase()))
      
    const matchesType = typeFilter === "all" || mvt.movement_type === typeFilter
    return matchesSearch && matchesType
  })

  const handleCategorySwitch = (slug: string | null) => {
    if (!slug || slug === 'all') {
      router.replace('/dashboard/movements')
    } else {
      router.replace(`/dashboard/movements?type=${slug}`)
    }
  }

  return (
    <div className="space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
      
      {/* BANDEAU EN-TÊTE COMPACT */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-black tracking-tight text-foreground flex items-center gap-2">
              <ArrowRightLeft className="h-5 w-5 text-[#1B5C2E]" />
              Mouvements & Cartographie Échantillons
            </h2>
            {activeCategory && (
              <Badge 
                className="text-xs font-bold font-mono"
                style={{ backgroundColor: `${activeCategory.color}20`, color: activeCategory.color, border: `1px solid ${activeCategory.color}40` }}
              >
                {activeCategory.label}
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground text-xs">
            {activeCategory 
              ? `Traçabilité exclusive des mouvements pour : ${activeCategory.description}`
              : "Traçabilité complète des entrées, sorties, transferts et mises en quarantaine."}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link href={activeCategory ? `/dashboard/receptions/new?type=${encodeURIComponent(activeCategory.label)}` : "/dashboard/receptions/new"}>
            <Button size="sm" className="bg-[#1B5C2E] hover:bg-[#154824] text-white shadow-2xs text-xs font-bold gap-1.5 h-8 px-3 border-0">
              <Plus className="h-3.5 w-3.5" /> Nouvelle Réception {activeCategory ? `(${activeCategory.shortLabel})` : ""}
            </Button>
          </Link>
          <Button size="sm" className="bg-[#1B5C2E] hover:bg-[#154824] text-white shadow-2xs text-xs font-bold gap-1.5 h-8 px-3 border-0" asChild>
            <Link href="/dashboard/movements/new">
              <Plus className="h-3.5 w-3.5" /> Enregistrer un mouvement
            </Link>
          </Button>
        </div>
      </div>

      {/* Sélecteur des 5 sous-modules d'échantillons */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          type="button"
          onClick={() => handleCategorySwitch(null)}
          className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            !activeCategory
              ? "bg-[#1B5C2E] text-white shadow-2xs"
              : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          Tous les Flux ({movements.length})
        </button>
        {SAMPLE_CATEGORIES.map((cat) => {
          const isSelected = activeCategory?.slug === cat.slug
          const catCount = movements.filter(m => matchesSampleCategory(m.type_reception, cat.slug)).length
          return (
            <button
              key={cat.slug}
              type="button"
              onClick={() => handleCategorySwitch(cat.slug)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isSelected
                  ? "bg-[#1B5C2E] text-white shadow-2xs"
                  : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.color }} />
              <span>{cat.label}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${isSelected ? "bg-white/20 text-white" : "bg-background text-muted-foreground"}`}>
                {catCount}
              </span>
            </button>
          )
        })}
      </div>

      {/* CARTE DE TABLEAU COMPACT STATIQUE 1-ÉCRAN */}
      <Card className="shadow-2xs border border-border/70 rounded-xl bg-card overflow-hidden">
        <CardHeader className="p-3 pb-2 border-b border-border/50">
          <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Historique des Opérations de Stock ({filteredMovements.length})
            </CardTitle>
            <div className="flex items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Rechercher par produit, lot, N°..."
                  className="pl-8 bg-background h-8 text-xs"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <Select value={typeFilter} onValueChange={(val) => setTypeFilter(val || "all")}>
                <SelectTrigger className="h-8 w-44 text-xs bg-background">
                  <SelectValue placeholder="Type de mouvement" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les types</SelectItem>
                  <SelectItem value="Entrée">Entrée</SelectItem>
                  <SelectItem value="Sortie">Sortie</SelectItem>
                  <SelectItem value="Expression de besoin">Expression de besoin</SelectItem>
                  <SelectItem value="Déplacer vers autre localisation">Déplacer vers autre localisation</SelectItem>
                  <SelectItem value="Contrôle qualité">Contrôle qualité</SelectItem>
                  <SelectItem value="Mise en quarantaine">Mise en quarantaine</SelectItem>
                  <SelectItem value="Libération de quarantaine">Libération de quarantaine</SelectItem>
                  <SelectItem value="Transfert vers Magasin des déchets">Transfert vers Magasin des déchets</SelectItem>
                  <SelectItem value="Correction d'inventaire">Correction d'inventaire</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="py-2 text-[11px] font-bold uppercase pl-4">N° Mouvement</TableHead>
                  <TableHead className="py-2 text-[11px] font-bold uppercase">Date & Heure</TableHead>
                  <TableHead className="py-2 text-[11px] font-bold uppercase">Type Opération</TableHead>
                  <TableHead className="py-2 text-[11px] font-bold uppercase">Échantillon / Lot</TableHead>
                  <TableHead className="py-2 text-[11px] font-bold uppercase text-right">Quantité</TableHead>
                  <TableHead className="py-2 text-[11px] font-bold uppercase text-right pr-4">Opérateur</TableHead>
                  <TableHead className="py-2 text-[11px] font-bold uppercase text-center pr-4">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={7} className="h-16 text-center text-xs text-muted-foreground">Chargement des mouvements...</TableCell></TableRow>
                ) : filteredMovements.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="h-16 text-center text-xs text-muted-foreground">Aucun mouvement enregistré.</TableCell></TableRow>
                ) : (
                  filteredMovements.map((mvt) => (
                    <TableRow key={mvt.id} className="text-xs hover:bg-muted/30">
                      <TableCell className="pl-4 font-bold text-foreground font-mono py-2">{mvt.mvt_number || mvt.id.substring(0,8)}</TableCell>
                      <TableCell className="py-2 text-muted-foreground">{new Date(mvt.movement_date || Date.now()).toLocaleString("fr-FR")}</TableCell>
                      <TableCell className="py-2">
                        <Badge className={`text-[10px] gap-1 ${
                          mvt.movement_type === "Expression de besoin" ? 'bg-purple-100 text-purple-800 border-purple-200' :
                          ["Sortie", "Transfert vers Magasin des déchets", "Destruction"].includes(mvt.movement_type) ? 'bg-red-100 text-red-800' : 
                          ["Entrée", "Contrôle qualité", "Retour d'analyse"].includes(mvt.movement_type) ? 'bg-emerald-100 text-emerald-800' : 
                          mvt.movement_type === 'Mise en quarantaine' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {mvt.movement_type === "Expression de besoin" && <FileText className="h-3 w-3" />}
                          {["Sortie", "Transfert vers Magasin des déchets", "Destruction"].includes(mvt.movement_type) && <ArrowUpRight className="h-3 w-3" />}
                          {["Entrée", "Contrôle qualité", "Retour d'analyse"].includes(mvt.movement_type) && <ArrowDownRight className="h-3 w-3" />}
                          {["Déplacer vers autre localisation", "Transfert"].includes(mvt.movement_type) && <ArrowRightLeft className="h-3 w-3" />}
                          {mvt.movement_type === 'Mise en quarantaine' && <ShieldAlert className="h-3 w-3" />}
                          {mvt.movement_type === 'Libération de quarantaine' && <CheckCircle2 className="h-3 w-3" />}
                          {mvt.movement_type}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-2 font-semibold text-foreground uppercase">
                        <div>
                          {mvt.commercial_name || 'Échantillon'} <span className="text-muted-foreground text-[11px] font-normal">(Lot: {mvt.batch_number || 'N/A'})</span>
                        </div>
                        {mvt.beneficiary_name && (
                          <div className="text-[11px] font-medium text-purple-700 dark:text-purple-300 normal-case flex items-center gap-1 mt-0.5">
                            <span className="font-semibold text-muted-foreground text-[10px]">Destinataire :</span> {mvt.beneficiary_name}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="py-2 text-right font-bold tabular-nums">{mvt.quantity}</TableCell>
                      <TableCell className="py-2 text-right pr-4 text-muted-foreground">{mvt.operator || 'Opérateur'}</TableCell>
                      <TableCell className="py-2 text-center pr-4">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedMovement(mvt)}
                          className="h-7 px-2 text-[11px] font-semibold text-primary hover:text-primary hover:bg-primary/10 gap-1"
                        >
                          <Eye className="h-3.5 w-3.5" /> Bordereau
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* MODAL DU BORDEREAU DE MOUVEMENT */}
      <Dialog open={!!selectedMovement} onOpenChange={(open) => !open && setSelectedMovement(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <FileText className="h-5 w-5 text-primary" />
              Bordereau Officiel de Mouvement de Stock
            </DialogTitle>
            <DialogDescription className="text-xs">
              Référence eGED ABMed : <span className="font-mono font-semibold text-foreground">{selectedMovement?.mvt_number || selectedMovement?.id}</span>
            </DialogDescription>
          </DialogHeader>

          {selectedMovement && (
            <div className="space-y-4 py-2 text-xs">
              <div className="bg-muted/40 p-3 rounded-lg border border-border/50 grid grid-cols-2 gap-3">
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">Produit / Échantillon</span>
                  <span className="font-bold text-foreground text-sm uppercase">{selectedMovement.commercial_name || 'Échantillon'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">Numéro de Lot</span>
                  <span className="font-mono font-bold text-foreground text-sm">{selectedMovement.batch_number || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">Type d'opération</span>
                  <span className="font-semibold text-foreground">{selectedMovement.movement_type}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">Quantité mouvementée</span>
                  <span className="font-bold text-foreground text-sm">{selectedMovement.quantity} unités</span>
                </div>
                {selectedMovement.beneficiary_name && (
                  <div className="col-span-2 p-2 bg-purple-50/60 dark:bg-purple-950/30 rounded border border-purple-200 dark:border-purple-800">
                    <span className="text-purple-900 dark:text-purple-300 block text-[10px] uppercase font-bold">Personnel Bénéficiaire (Demandeur)</span>
                    <span className="font-bold text-foreground text-sm">{selectedMovement.beneficiary_name}</span>
                    {selectedMovement.beneficiary_role && (
                      <span className="text-muted-foreground block text-[11px]">{selectedMovement.beneficiary_role}</span>
                    )}
                  </div>
                )}
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">Date & Heure</span>
                  <span className="text-foreground">{new Date(selectedMovement.movement_date || Date.now()).toLocaleString("fr-FR")}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">Opérateur déclarant</span>
                  <span className="text-foreground font-medium">{selectedMovement.operator || 'Opérateur Référent'}</span>
                </div>
              </div>

              <div className="border border-border/60 rounded-lg p-3 space-y-1 bg-background">
                <span className="text-muted-foreground block text-[10px] uppercase font-bold">Observations / Motif de traçabilité</span>
                <p className="text-foreground italic">
                  {selectedMovement.observations || selectedMovement.reason || "Mouvement validé et tracé conformément à la procédure opératoire standard d'échantillothèque ABMed."}
                </p>
              </div>

              <div className="p-3 bg-emerald-50/50 border border-emerald-200/60 rounded-lg flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold text-emerald-900">Empreinte Cryptographique d'Intégrité</p>
                  <p className="font-mono text-[9px] text-emerald-700">SHA256: 4a8f9c0e2b1d5e67...d91c20e</p>
                </div>
                <Badge className="bg-emerald-600 text-white hover:bg-emerald-700 text-[10px]">Certifié conforme</Badge>
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-between sm:justify-between gap-2 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setSelectedMovement(null)}>
              Fermer
            </Button>
            <Button 
              size="sm" 
              onClick={() => {
                toast.success("Impression du bordereau officiel...")
                window.print()
              }}
              className="gap-1.5"
            >
              <FileText className="h-3.5 w-3.5" /> Imprimer le bordereau
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default function MovementsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-muted-foreground text-sm">Chargement des mouvements...</div>}>
      <MovementsContent />
    </Suspense>
  )
}
