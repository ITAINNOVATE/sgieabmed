"use client"

import { useState, useEffect, use } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { 
  ArrowLeft, Printer, Download, Edit, MapPin, 
  History, FileText, MessageSquare, ShieldAlert, 
  Info, Box, Calendar, Activity, Building2, Beaker,
  ArrowRightLeft, ArrowUpRight, ArrowDownRight, CheckCircle2, RotateCcw, Scan
} from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import Link from "next/link"
import { createClient } from "@/utils/supabase/client"
import { Sample } from "@/types/sample-types"
import { resolveCenterCode } from "@/utils/centers-storage"

type DetailedSample = Sample & {
  form?: string
  dosage?: string
  manufacturer?: string
  storage_condition?: string
  category?: string
}
import { generateQRCodeDataUrl, formatSampleQRText } from "@/utils/qrCode"
import { LabelPrintDialog } from "@/components/label-print-dialog"
import { SampleLocationDialog } from "@/components/sample-location-dialog"
import { toast } from "sonner"

const MOCK_SAMPLES_MAP: Record<string, DetailedSample> = {}

const MOCK_SAMPLE_MOVEMENTS: Record<string, any[]> = {}

export default function SampleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const [sample, setSample] = useState<DetailedSample | null>(null)
  const [movements, setMovements] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [qrCodeUrl, setQrCodeUrl] = useState("")
  const supabase = createClient()

  const fetchSampleData = async () => {
    const cleanId = decodeURIComponent(resolvedParams.id || "").trim()
    let foundSample: DetailedSample | null = null
    let localMvtsMatched: any[] = []
    let overrides: Record<string, any> = {}

    // 1. Recherche dans les réceptions locales et overrides
    if (typeof window !== 'undefined') {
      try {
        overrides = JSON.parse(localStorage.getItem('local_sample_overrides') || '{}')
        const historyRecords = JSON.parse(localStorage.getItem('reception_history_records') || '[]')
        for (const rec of historyRecords) {
          const rawDetails = localStorage.getItem('reception_draft_details_' + rec.rec_number)
          const samplesList = rawDetails
            ? (JSON.parse(rawDetails)?.formData?.samples || [])
            : (Array.isArray(rec.samples_data) ? rec.samples_data : [])

          samplesList.forEach((s: any, idx: number) => {
            const sId = `local-sample-${rec.rec_number}-${idx}`
            const sNum = s.sample_number || `ECH-${rec.rec_number.replace('REC-', '')}-${idx + 1}`
            if (sId === cleanId || sNum === cleanId || s.id === cleanId) {
              const dciStr = Array.isArray(s.dci_list)
                ? s.dci_list.map((d: any) => `${d.dci} ${d.dosage || ''}`).join(', ')
                : (s.dci || '')
              foundSample = {
                id: sId,
                sample_number: sNum,
                reception_ref: rec.rec_number,
                commercial_name: (s.commercial_name || '').toUpperCase(),
                dci: (dciStr || s.commercial_name || '').toUpperCase(),
                batch_number: (s.batch || s.batch_number || 'LOT-TEMP').toUpperCase(),
                quantity: Number(s.qty ?? s.quantity) || 1,
                status: rec.status === 'Finalisé' || rec.status === 'Validée' ? 'Disponible' : (rec.status || 'Disponible'),
                expiry_date: s.expiry_date || s.expiryDate || s.exp_date || '2028-12-31',
                current_location: s.location || 'Zone de Réception / Quarantaine',
                dosage: s.dosage || '',
                form: s.presentation || s.form || s.dosage_form || 'Unité',
                manufacturer: rec.manufacturer || rec.supplier || 'Fabricant non précisé',
                supplier_name: rec.supplier || 'ABMed',
              }
            }
          })
          if (foundSample) break
        }

        const localMvts = JSON.parse(localStorage.getItem('local_movements_history') || '[]')
        localMvtsMatched = localMvts.filter((m: any) =>
          m.sample_id === cleanId ||
          m.sample_number === cleanId ||
          (foundSample && (m.sample_id === (foundSample as any).id || m.sample_number === (foundSample as any).sample_number))
        )
      } catch (e) {}
    }

    // 2. Recherche distante Supabase (par id OU par sample_number, sans erreur UUID)
    let remoteMvts: any[] = []
    try {
      const { data: remoteSample } = await supabase
        .from('samples')
        .select('*')
        .or(`id.eq.${cleanId},sample_number.eq.${cleanId}`)
        .maybeSingle()

      if (remoteSample) {
        foundSample = {
          ...(foundSample || {}),
          ...remoteSample,
          manufacturer: remoteSample.manufacturer_name || (foundSample as any)?.manufacturer || remoteSample.supplier_name,
        }
      } else if (!foundSample) {
        // Fallback dans receptions.samples_data si la table samples n'a pas encore la ligne
        const { data: recs } = await supabase.from('receptions').select('*').limit(100)
        if (Array.isArray(recs)) {
          for (const rec of recs) {
            const sList = Array.isArray(rec.samples_data) ? rec.samples_data : []
            sList.forEach((s: any, idx: number) => {
              const sNum = s.sample_number || `ECH-${String(rec.rec_number || '').replace('REC-', '')}-${idx + 1}`
              const sId = `local-sample-${rec.rec_number}-${idx}`
              if (sNum === cleanId || sId === cleanId || s.id === cleanId) {
                foundSample = {
                  id: sNum,
                  sample_number: sNum,
                  reception_ref: rec.rec_number,
                  commercial_name: (s.commercial_name || '').toUpperCase(),
                  dci: (s.dci || s.commercial_name || '').toUpperCase(),
                  batch_number: (s.batch || s.batch_number || 'LOT-TEMP').toUpperCase(),
                  quantity: Number(s.qty ?? s.quantity) || 1,
                  status: rec.status === 'Finalisé' || rec.status === 'Validée' ? 'Disponible' : 'À localiser',
                  expiry_date: s.exp_date || s.expiry_date || '2028-12-31',
                  current_location: s.location || 'Zone de Réception / Quarantaine',
                  dosage: s.dosage || '',
                  form: s.presentation || s.form || 'Unité',
                  manufacturer: rec.manufacturer || rec.supplier || 'Fabricant non précisé',
                  supplier_name: rec.supplier || 'ABMed',
                }
              }
            })
            if (foundSample) break
          }
        }
      }

      const targetNum = (foundSample as any)?.sample_number || cleanId
      const targetId = (foundSample as any)?.id || cleanId
      const mvtFilter = targetNum !== targetId
        ? `sample_id.eq.${targetId},sample_number.eq.${targetNum}`
        : `sample_id.eq.${targetId},sample_number.eq.${targetId}`
      const { data: mvtData } = await supabase
        .from('movements')
        .select('*')
        .or(mvtFilter)
        .order('movement_date', { ascending: false })
      if (Array.isArray(mvtData)) remoteMvts = mvtData
    } catch (e) {}

    // 3. Appliquer les overrides locaux synchronisés (localisation, mouvements, modifications)
    if (foundSample) {
      const s = foundSample as DetailedSample
      const comboKey = s.commercial_name && s.batch_number
        ? `${s.commercial_name.toUpperCase()}___${s.batch_number.toUpperCase()}`
        : null
      const ov =
        overrides[cleanId] ||
        (s.sample_number ? overrides[s.sample_number] : null) ||
        (s.id ? overrides[s.id] : null) ||
        (comboKey ? overrides[comboKey] : null)
      if (ov) {
        foundSample = {
          ...s,
          commercial_name: ov.commercial_name || s.commercial_name,
          dci: ov.dci || s.dci,
          batch_number: ov.batch_number || s.batch_number,
          expiry_date: ov.expiry_date || s.expiry_date,
          quantity: ov.quantity !== undefined ? Number(ov.quantity) : s.quantity,
          status: ov.status || s.status,
          current_location: ov.current_location || s.current_location,
        }
      }
    }

    // Fusionner et dédupliquer les mouvements (Cloud + Local)
    const mvtMap = new Map<string, any>()
    remoteMvts.forEach((m: any) => mvtMap.set(m.mvt_number || m.id, m))
    localMvtsMatched.forEach((m: any) => {
      const k = m.mvt_number || m.id
      if (!mvtMap.has(k)) mvtMap.set(k, m)
    })
    const mergedMvts = Array.from(mvtMap.values()).sort(
      (a, b) => new Date(b.movement_date || 0).getTime() - new Date(a.movement_date || 0).getTime()
    )

    setSample(foundSample)
    setMovements(mergedMvts)
    setLoading(false)
  }

  useEffect(() => {
    fetchSampleData()
  }, [resolvedParams.id])

  // Générer le QR Code contenant le récapitulatif complet du produit
  useEffect(() => {
    if (!sample) return
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://eged-abmed.gov.bj'
    const qrText = formatSampleQRText({
      id: sample.id,
      sample_number: sample.sample_number,
      reception_ref: sample.reception_ref,
      commercial_name: sample.commercial_name,
      dci: sample.dci,
      dosage: sample.dosage,
      pharmaceutical_form: sample.form || (sample as any).presentation,
      batch_number: sample.batch_number,
      expiry_date: sample.expiry_date,
      quantity: sample.quantity,
      unit: (sample as any).unit,
      manufacturer_name: sample.manufacturer,
      current_location: sample.current_location,
      status: sample.status
    }, origin)

    generateQRCodeDataUrl(qrText).then(qrUrl => setQrCodeUrl(qrUrl)).catch(() => {})
  }, [sample])

  const [isPrintDialogOpen, setIsPrintDialogOpen] = useState(false)
  const [isLocationDialogOpen, setIsLocationDialogOpen] = useState(false)

  const handlePrint = () => {
    setIsPrintDialogOpen(true)
  }

  const handleDownloadQrPng = () => {
    if (!qrCodeUrl) return
    const a = document.createElement('a')
    a.href = qrCodeUrl
    a.download = `QR-${sample?.sample_number || 'echantillon'}.png`
    a.click()
    toast.success("QR Code téléchargé au format PNG !")
  }

  const handleDownloadPdf = () => {
    window.print()
  }

  const refreshSample = async () => {
    await fetchSampleData()
  }

  if (loading) return <div className="p-8 text-center text-muted-foreground animate-pulse">Chargement de la fiche échantillon...</div>
  if (!sample) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-destructive font-bold">Échantillon introuvable.</p>
        <Button asChild variant="outline">
          <Link href="/dashboard/samples"><ArrowLeft className="mr-2 h-4 w-4" /> Retour aux stocks d&apos;échantillons</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300 max-w-6xl mx-auto">
      
      {/* Header Fiche */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-card p-4 sm:p-6 rounded-xl border border-border/50 shadow-sm">
        <div className="flex items-start gap-4">
          <Button variant="outline" size="icon" asChild className="shrink-0 mt-1">
            <Link href="/dashboard/samples"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">{sample.commercial_name || sample.dci}</h1>
              <Badge variant={
                sample.status === "Rejeté" ? "destructive" :
                sample.status === "En quarantaine" ? "secondary" :
                sample.status === "À localiser" ? "outline" : "default"
              } className={`shadow-sm ${
                sample.status === "En quarantaine" ? "bg-amber-100 text-amber-800 hover:bg-amber-100 border-amber-300" :
                sample.status === "À localiser" ? "bg-blue-50 text-blue-700 hover:bg-blue-50 border-blue-200" :
                sample.status === "Rejeté" ? "" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-50 border-emerald-200"
              }`}>
                {sample.status || 'À localiser'}
              </Badge>
            </div>
            <p className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Box className="h-3 w-3" /> N° {sample.sample_number} • Lot {sample.batch_number} • <Link href={`/dashboard/receptions`} className="text-primary hover:underline ml-1">Origine: {sample.reception_ref || "REC-2026-001"}</Link>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="bg-background" asChild><Link href={`/dashboard/samples/${sample.id}/edit`}><Edit className="mr-2 h-4 w-4" /> Modifier</Link></Button>
          {(!sample.shelf_id || sample.status === 'À localiser') && (
            <Button size="sm" onClick={() => setIsLocationDialogOpen(true)} className="bg-orange-600 hover:bg-orange-700 text-white gap-2">
              <MapPin className="h-4 w-4" /> Assigner un emplacement
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handlePrint} className="bg-background cursor-pointer"><Printer className="mr-2 h-4 w-4" /> Imprimer l&apos;étiquette</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Tabs Content */}
        <div className="lg:col-span-2">
          {/* Contenu en Onglets */}
          <Tabs defaultValue="general" className="w-full">
            <TabsList className="flex w-full overflow-x-auto h-auto p-1 bg-muted/50 rounded-xl mb-6 gap-1">
              <TabsTrigger value="general"   className="flex-1 min-w-fit flex items-center justify-center gap-1.5 py-2 rounded-lg data-[state=active]:shadow-sm text-xs sm:text-sm whitespace-nowrap"><Info        className="h-4 w-4 shrink-0" /><span className="hidden sm:inline">Général</span></TabsTrigger>
              <TabsTrigger value="location"  className="flex-1 min-w-fit flex items-center justify-center gap-1.5 py-2 rounded-lg data-[state=active]:shadow-sm text-xs sm:text-sm whitespace-nowrap"><MapPin      className="h-4 w-4 shrink-0" /><span className="hidden sm:inline">Localisation</span></TabsTrigger>
              <TabsTrigger value="history"   className="flex-1 min-w-fit flex items-center justify-center gap-1.5 py-2 rounded-lg data-[state=active]:shadow-sm text-xs sm:text-sm whitespace-nowrap"><History     className="h-4 w-4 shrink-0" /><span className="hidden sm:inline">Historique</span></TabsTrigger>
              <TabsTrigger value="documents" className="flex-1 min-w-fit flex items-center justify-center gap-1.5 py-2 rounded-lg data-[state=active]:shadow-sm text-xs sm:text-sm whitespace-nowrap"><FileText    className="h-4 w-4 shrink-0" /><span className="hidden sm:inline">Documents</span></TabsTrigger>
              <TabsTrigger value="comments"  className="flex-1 min-w-fit flex items-center justify-center gap-1.5 py-2 rounded-lg data-[state=active]:shadow-sm text-xs sm:text-sm whitespace-nowrap"><MessageSquare className="h-4 w-4 shrink-0" /><span className="hidden sm:inline">Notes</span></TabsTrigger>
              <TabsTrigger value="audit"     className="flex-1 min-w-fit flex items-center justify-center gap-1.5 py-2 rounded-lg data-[state=active]:shadow-sm text-xs sm:text-sm whitespace-nowrap"><ShieldAlert className="h-4 w-4 shrink-0" /><span className="hidden sm:inline">Audit</span></TabsTrigger>
            </TabsList>
            
            {/* ONGLET 1: GENERAL */}
            <TabsContent value="general" className="mt-0 focus-visible:ring-0 focus-visible:outline-none">
              <div className="grid md:grid-cols-2 gap-6">
                <Card className="shadow-sm border-border/50">
                  <CardHeader className="bg-muted/20 pb-4 border-b border-border/50">
                    <CardTitle className="text-base flex items-center"><Beaker className="mr-2 h-5 w-5 text-primary" /> Informations Cliniques</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-6 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1">Nom Commercial</p>
                        <p className="text-sm font-semibold text-foreground">{sample.commercial_name || '-'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1">DCI</p>
                        <p className="text-sm font-semibold text-foreground">{sample.dci || '-'}</p>
                      </div>
                      {/* Additional fields mocked */}
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1">Forme Pharmaceutique</p>
                        <p className="text-sm font-semibold text-foreground">Comprimé pelliculé</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1">Dosage</p>
                        <p className="text-sm font-semibold text-foreground">500 mg</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="shadow-sm border-border/50">
                  <CardHeader className="bg-muted/20 pb-4 border-b border-border/50">
                    <CardTitle className="text-base flex items-center"><Activity className="mr-2 h-5 w-5 text-primary" /> Détails Réglementaires</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-6 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1">Numéro de Lot</p>
                        <p className="text-sm font-semibold text-foreground">{sample.batch_number}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1">Quantité Actuelle</p>
                        <p className="text-sm font-semibold text-foreground">{sample.quantity} Unité(s)</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1 flex items-center"><Calendar className="h-3 w-3 mr-1"/> Date de Péremption</p>
                        <p className="text-sm font-semibold text-destructive">{new Date(sample.expiry_date).toLocaleDateString("fr-FR")}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="shadow-sm border-border/50 md:col-span-2">
                  <CardHeader className="bg-[#1B5C2E]/5 pb-3 border-b border-border/50">
                    <CardTitle className="text-base flex items-center text-[#1B5C2E]">
                      <Building2 className="mr-2 h-5 w-5" /> Centre Apporteur & Provenance
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Structure ayant déposé l&apos;échantillon auprès de l&apos;ABMed.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <p className="text-xs text-muted-foreground font-medium mb-1">Structure / Centre</p>
                      {(() => {
                        const supplierName = sample.supplier_name || (sample as any).manufacturer || "ABMed"
                        const resolvedCode = sample.center_code || resolveCenterCode(supplierName)
                        return (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-bold text-foreground">{supplierName}</p>
                            {resolvedCode && (
                              <Badge variant="secondary" className="text-xs font-mono font-bold bg-emerald-50 text-emerald-800 border-emerald-300">
                                {resolvedCode}
                              </Badge>
                            )}
                          </div>
                        )
                      })()}
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-medium mb-1">Bordereau Réception Source</p>
                      <p className="text-sm font-semibold font-mono text-foreground">{sample.reception_ref || "N/A"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-medium mb-1">Statut en Stock</p>
                      <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-300 text-xs font-bold">
                        {sample.status || "Disponible"}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>

                <Card className="shadow-sm border-border/50 md:col-span-2">
                  <CardHeader className="bg-muted/20 pb-4 border-b border-border/50">
                    <CardTitle className="text-base flex items-center"><Building2 className="mr-2 h-5 w-5 text-primary" /> Informations Fabricant</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-6">
                     <div className="grid grid-cols-3 gap-4">
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1">Laboratoire</p>
                        <p className="text-sm font-semibold text-foreground">SANOFI AVENTIS</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground font-medium mb-1">Pays d'origine</p>
                        <p className="text-sm font-semibold text-foreground">France</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            {/* ONGLET 2: LOCALISATION */}
            <TabsContent value="location" className="mt-0 focus-visible:ring-0 focus-visible:outline-none">
              <Card className="shadow-sm border-border/50">
                <CardHeader>
                  <CardTitle>Traçabilité Physique</CardTitle>
                  <CardDescription>Position exacte du produit dans l'échantillothèque.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-4 bg-muted/20 p-6 rounded-xl border border-border/50">
                    <div className="bg-primary/10 p-4 rounded-full">
                      <MapPin className="h-8 w-8 text-primary" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <Badge variant="outline" className="bg-background">Magasin Central</Badge>
                        <ArrowLeft className="h-3 w-3 rotate-180 text-muted-foreground" />
                        <Badge variant="outline" className="bg-background">Zone A (Stockage froid)</Badge>
                        <ArrowLeft className="h-3 w-3 rotate-180 text-muted-foreground" />
                        <Badge variant="outline" className="bg-background border-primary text-primary">Armoire 2, Étagère 4</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground mt-2">Dernière vérification physique lors de l'inventaire du 01/07/2026.</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ONGLET 3: HISTORIQUE DES MOUVEMENTS */}
            <TabsContent value="history" className="mt-0 focus-visible:ring-0">
              <Card className="shadow-sm border-border/50">
                <CardHeader>
                  <CardTitle>Historique des Mouvements</CardTitle>
                  <CardDescription>Tous les événements liés à cet échantillon depuis sa réception.</CardDescription>
                </CardHeader>
                <CardContent>
                  {movements.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground bg-muted/20 rounded-xl">Aucun mouvement enregistré.</div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-border/50">
                      <Table>
                        <TableHeader className="bg-muted/30">
                          <TableRow>
                            <TableHead>N° Mouvement</TableHead>
                            <TableHead>Date</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead className="text-right">Quantité Impactée</TableHead>
                            <TableHead>Motif</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {movements.map((mvt) => (
                            <TableRow key={mvt.id}>
                              <TableCell className="font-medium text-xs">{mvt.mvt_number || mvt.id.substring(0,8)}</TableCell>
                              <TableCell className="text-muted-foreground">{new Date(mvt.movement_date || mvt.created_at || Date.now()).toLocaleString("fr-FR")}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={
                                  ["Sortie", "Destruction"].includes(mvt.movement_type) ? 'text-destructive border-destructive/30 bg-destructive/5' : 
                                  ["Entrée", "Retour d'analyse"].includes(mvt.movement_type) ? 'text-emerald-500 border-emerald-500/30 bg-emerald-500/5' : 
                                  mvt.movement_type === 'Mise en quarantaine' ? 'text-warning border-warning/30 bg-warning/5' :
                                  'text-primary border-primary/30 bg-primary/5'
                                }>
                                  {["Sortie", "Destruction"].includes(mvt.movement_type) && <ArrowUpRight className="mr-1 h-3 w-3" />}
                                  {["Entrée", "Retour d'analyse"].includes(mvt.movement_type) && <ArrowDownRight className="mr-1 h-3 w-3" />}
                                  {mvt.movement_type === 'Transfert' && <ArrowRightLeft className="mr-1 h-3 w-3" />}
                                  {mvt.movement_type === 'Mise en quarantaine' && <ShieldAlert className="mr-1 h-3 w-3" />}
                                  {mvt.movement_type === 'Libération de quarantaine' && <CheckCircle2 className="mr-1 h-3 w-3" />}
                                  {mvt.movement_type === "Correction d'inventaire" && <RotateCcw className="mr-1 h-3 w-3" />}
                                  {mvt.movement_type}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right font-medium">{mvt.quantity}</TableCell>
                              <TableCell className="text-sm truncate max-w-[200px]" title={mvt.reason}>{mvt.reason || "-"}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
            <TabsContent value="documents" className="mt-0 focus-visible:ring-0">
              <Card className="shadow-sm border-border/50"><CardContent className="p-8 text-center text-muted-foreground">Aucun certificat d'analyse attaché.</CardContent></Card>
            </TabsContent>
            <TabsContent value="comments" className="mt-0 focus-visible:ring-0">
              <Card className="shadow-sm border-border/50"><CardContent className="p-8 text-center text-muted-foreground">Espace de discussion vide.</CardContent></Card>
            </TabsContent>
            <TabsContent value="audit" className="mt-0 focus-visible:ring-0">
              <Card className="shadow-sm border-border/50"><CardContent className="p-8 text-center text-muted-foreground">Journal de sécurité chiffré.</CardContent></Card>
            </TabsContent>
          </Tabs>
        </div>

        {/* Right Column: QR Code & Traçabilité Card */}
        <div className="space-y-6">
          <Card className="shadow-sm border-border/50 rounded-2xl sticky top-24">
            <CardHeader className="bg-muted/10 border-b border-border/50 pb-4">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Scan className="h-5 w-5 text-primary" /> Identifiant & QR Code
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6 flex flex-col items-center text-center space-y-4">
              <div className="bg-white p-3 rounded-xl border border-border/60 shadow-sm flex items-center justify-center">
                {qrCodeUrl ? (
                  <img src={qrCodeUrl} alt="Sample QR Code" className="w-40 h-40" />
                ) : (
                  <div className="w-40 h-40 bg-muted/30 animate-pulse rounded-lg" />
                )}
              </div>
              
              <div className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Identifiant Unique</p>
                <p className="text-sm font-mono font-bold bg-muted/50 px-3 py-1.5 rounded-lg border border-border/40 inline-block text-primary">
                  {sample.sample_number}
                </p>
              </div>

              <div className="w-full pt-4 border-t border-border/50 space-y-2">
                <Button 
                  onClick={handlePrint}
                  className="w-full h-10 rounded-xl gap-2 font-semibold shadow-sm cursor-pointer"
                >
                  <Printer className="h-4 w-4" /> Imprimer l&apos;étiquette
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button 
                    variant="outline" 
                    onClick={handleDownloadQrPng}
                    className="h-9 rounded-xl text-xs gap-1 border-border/60 hover:bg-muted cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> PNG
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={handleDownloadPdf}
                    className="h-9 rounded-xl text-xs gap-1 border-border/60 hover:bg-muted cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" /> PDF
                  </Button>
                </div>
              </div>
              
              <p className="text-[10px] text-muted-foreground leading-relaxed">
                Collez cette étiquette standard (60x40mm) sur le contenant du produit pour permettre un accès et une traçabilité rapides.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {sample && (
        <LabelPrintDialog 
          isOpen={isPrintDialogOpen}
          onClose={() => setIsPrintDialogOpen(false)}
          type="sample"
          items={[sample]}
        />
      )}

      <SampleLocationDialog
        open={isLocationDialogOpen}
        onOpenChange={setIsLocationDialogOpen}
        sample={sample}
        onSuccess={refreshSample}
      />
    </div>
  )
}
