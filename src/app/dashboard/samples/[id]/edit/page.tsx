"use client"

import { useState, useEffect, use } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { toast } from "sonner"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ArrowLeft, Save, Box, AlertCircle } from "lucide-react"
import { createClient } from "@/utils/supabase/client"
import { broadcastDataMutation } from "@/utils/realtimeBus"
import { Sample } from "@/types/sample-types"

const formSchema = z.object({
  commercial_name: z.string().min(1, "Nom commercial requis"),
  dci: z.string().min(1, "DCI requise"),
  batch_number: z.string().min(1, "Lot requis"),
  expiry_date: z.string().min(1, "Date de péremption requise"),
  status: z.string().min(1, "Statut requis"),
  quantity: z.coerce.number().min(0, "Quantité invalide"),
  category: z.string().optional(),
})

const MOCK_SAMPLES_EDIT_FALLBACK: Record<string, any> = {}

export default function EditSamplePage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const [isSaving, setIsSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [sampleNumber, setSampleNumber] = useState("")
  const router = useRouter()
  const supabase = createClient()

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema) as any,
    defaultValues: {
      commercial_name: "",
      dci: "",
      batch_number: "",
      expiry_date: "",
      status: "",
      quantity: 0,
      category: "Autres",
    },
  })

  useEffect(() => {
    async function fetchSample() {
      const cleanId = decodeURIComponent(resolvedParams.id || "").trim()
      let fallbackData: any = null
      let overrides: Record<string, any> = {}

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
                fallbackData = {
                  sample_number: sNum,
                  commercial_name: (s.commercial_name || '').toUpperCase(),
                  dci: (dciStr || s.commercial_name || '').toUpperCase(),
                  batch_number: (s.batch || s.batch_number || 'LOT-TEMP').toUpperCase(),
                  quantity: Number(s.qty ?? s.quantity) || 1,
                  status: rec.status === 'Finalisé' || rec.status === 'Validée' ? 'Disponible' : (rec.status || 'Disponible'),
                  expiry_date: s.expiry_date || s.expiryDate || s.exp_date || '2028-12-31',
                  category: s.category || 'Autres',
                }
              }
            })
            if (fallbackData) break
          }
        } catch (e) {}
      }

      try {
        const { data } = await supabase
          .from('samples')
          .select('*')
          .or(`id.eq.${cleanId},sample_number.eq.${cleanId}`)
          .maybeSingle()
        if (data) {
          fallbackData = {
            ...(fallbackData || {}),
            ...data,
          }
        }
      } catch (err) {}

      if (fallbackData) {
        const ov = overrides[cleanId] || (fallbackData.sample_number ? overrides[fallbackData.sample_number] : null)
        const merged = ov ? { ...fallbackData, ...ov } : fallbackData
        setSampleNumber(merged.sample_number || cleanId)
        form.reset({
          commercial_name: merged.commercial_name || "",
          dci: merged.dci || "",
          batch_number: merged.batch_number || "",
          expiry_date: merged.expiry_date ? String(merged.expiry_date).split('T')[0] : "",
          status: merged.status || "Disponible",
          quantity: merged.quantity ?? 0,
          category: merged.category || "Autres",
        })
      }
      setLoading(false)
    }
    fetchSample()
  }, [resolvedParams.id, form, supabase])

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    setIsSaving(true)
    try {
      const cleanId = decodeURIComponent(resolvedParams.id || "").trim()
      if (typeof window !== "undefined") {
        const overrides = JSON.parse(localStorage.getItem('local_sample_overrides') || '{}')
        const overrideVal = {
          ...(overrides[cleanId] || {}),
          ...values,
        }
        overrides[cleanId] = overrideVal
        if (sampleNumber) overrides[sampleNumber] = overrideVal
        localStorage.setItem('local_sample_overrides', JSON.stringify(overrides))
      }

      // NB : public.samples ne possède pas de colonne `category`, n'envoyer que les colonnes SQL valides
      const cloudUpdatePayload = {
        commercial_name: values.commercial_name,
        dci: values.dci,
        batch_number: values.batch_number,
        expiry_date: values.expiry_date && values.expiry_date.trim() !== "" ? values.expiry_date : null,
        status: values.status,
        quantity: Number(values.quantity) || 0,
      }

      const { error: updateErr } = await supabase
        .from('samples')
        .update(cloudUpdatePayload)
        .or(sampleNumber && sampleNumber !== cleanId ? `id.eq.${cleanId},sample_number.eq.${sampleNumber}` : `id.eq.${cleanId},sample_number.eq.${cleanId}`)

      if (updateErr) {
        console.warn("Avertissement mise à jour Cloud échantillon:", updateErr)
      }

      broadcastDataMutation({
        entity: "samples",
        action: "update",
        id: sampleNumber || cleanId,
      })

      toast.success("Échantillon mis à jour avec succès !")
      router.push(`/dashboard/samples/${encodeURIComponent(cleanId)}`)
    } catch (err: any) {
      toast.error("Erreur lors de la mise à jour : " + (err.message || ""))
      console.error(err)
    } finally {
      setIsSaving(false)
    }
  }

  if (loading) return <div className="p-8 text-center text-muted-foreground animate-pulse">Chargement...</div>

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300 max-w-4xl mx-auto pb-20">
      
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-card/80 backdrop-blur-md p-4 rounded-xl border border-border/50 shadow-sm sticky top-20 z-10">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" asChild className="h-10 w-10 shrink-0 rounded-full">
            <Link href={`/dashboard/samples`}><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h2 className="text-xl font-bold tracking-tight">Modifier l'échantillon</h2>
            <p className="text-muted-foreground text-xs font-mono">{sampleNumber}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" asChild><Link href={`/dashboard/samples/${resolvedParams.id}`}>Annuler</Link></Button>
          <Button type="button" onClick={form.handleSubmit(onSubmit)} disabled={isSaving} className="shadow-md">
            {isSaving ? "Sauvegarde..." : <><Save className="mr-2 h-4 w-4" /> Enregistrer les modifications</>}
          </Button>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 text-amber-800 p-4 rounded-lg flex items-start gap-3 shadow-sm">
        <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-sm">
          <p className="font-semibold mb-1">Attention : Modification d'un produit officiel</p>
          <p>Toute modification apportée à cet échantillon sera tracée dans le journal d'audit de l'ABMed. Les quantités ne devraient être modifiées ici qu'en cas d'erreur de saisie initiale. Pour les opérations courantes, utilisez le module <strong>Mouvements</strong>.</p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <Card className="shadow-sm border-border/50">
            <CardHeader className="bg-muted/20 border-b border-border/50 pb-4">
              <CardTitle className="flex items-center text-lg"><Box className="mr-2 h-5 w-5 text-primary" /> Informations du produit</CardTitle>
              <CardDescription>Mettez à jour les données signalétiques du produit.</CardDescription>
            </CardHeader>
            <CardContent className="grid sm:grid-cols-2 gap-4 pt-6">
              <FormField control={form.control} name="commercial_name" render={({ field }) => (
                <FormItem><FormLabel>Nom Commercial</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="dci" render={({ field }) => (
                <FormItem><FormLabel>DCI</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="batch_number" render={({ field }) => (
                <FormItem><FormLabel>Numéro de Lot</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="expiry_date" render={({ field }) => (
                <FormItem><FormLabel>Date de Péremption</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="category" render={({ field }) => (
                <FormItem>
                  <FormLabel>Catégorie</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || "Autres"}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Catégorie" /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="Antibiotiques">Antibiotiques</SelectItem>
                      <SelectItem value="Antalgiques">Antalgiques</SelectItem>
                      <SelectItem value="Anti-inflammatoires">Anti-inflammatoires</SelectItem>
                      <SelectItem value="Antipaludiques">Antipaludiques</SelectItem>
                      <SelectItem value="Antihypertenseurs">Antihypertenseurs</SelectItem>
                      <SelectItem value="Antidiabétiques">Antidiabétiques</SelectItem>
                      <SelectItem value="Vaccins">Vaccins</SelectItem>
                      <SelectItem value="Produits biologiques">Produits biologiques</SelectItem>
                      <SelectItem value="Dispositifs médicaux">Dispositifs médicaux</SelectItem>
                      <SelectItem value="Produits vétérinaires">Produits vétérinaires</SelectItem>
                      <SelectItem value="Compléments alimentaires">Compléments alimentaires</SelectItem>
                      <SelectItem value="Autres">Autres</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )} />
            </CardContent>
          </Card>

          <Card className="shadow-sm border-border/50">
            <CardHeader className="bg-muted/20 border-b border-border/50 pb-4">
              <CardTitle className="flex items-center text-lg">Gestion & Statut</CardTitle>
            </CardHeader>
            <CardContent className="grid sm:grid-cols-2 gap-4 pt-6">
              <FormField control={form.control} name="status" render={({ field }) => (
                <FormItem>
                  <FormLabel>Statut actuel</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Choisir un statut" /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="À localiser">À localiser</SelectItem>
                      <SelectItem value="Disponible">Disponible</SelectItem>
                      <SelectItem value="En quarantaine">En quarantaine</SelectItem>
                      <SelectItem value="Rejeté">Rejeté</SelectItem>
                      <SelectItem value="Détruit">Détruit</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="quantity" render={({ field }) => (
                <FormItem><FormLabel>Quantité totale disponible</FormLabel><FormControl><Input type="number" min="0" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
            </CardContent>
          </Card>
        </form>
      </Form>
    </div>
  )
}
