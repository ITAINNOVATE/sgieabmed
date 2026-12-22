"use client"

import writeXlsxFile, { type Row } from "write-excel-file/browser"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import { LOGO_MINISTERE_SANTE_BASE64, LOGO_ABMED_BASE64 } from "./officialLogosBase64"
import { sanitizeSpreadsheetCell } from "./security-crypto"

/**
 * Dessine l'en-tête officiel réglementaire de l'ABMeD
 * Logo Ministère de la Santé à gauche, Logo ABMeD à droite
 */
export function drawOfficialDocumentHeader(
  doc: jsPDF,
  title: string,
  subtitle = "Direction de la Gestion des Déchets Pharmaceutiques (PSQIF)",
  refNumber?: string,
  dateStr?: string
) {
  try {
    // Logo Ministère de la Santé (gauche) : 44mm x 13.2mm (ratio 3.33)
    doc.addImage(LOGO_MINISTERE_SANTE_BASE64, "PNG", 14, 6, 44, 13.2)
    // Logo ABMeD (droite) : 38mm x 13.7mm (ratio 2.78)
    doc.addImage(LOGO_ABMED_BASE64, "PNG", 158, 6, 38, 13.7)
  } catch (err) {
    console.warn("Logo rendering fallback in PDF", err)
  }

  // Ligne séparatrice sous les logos
  doc.setDrawColor(203, 213, 225)
  doc.setLineWidth(0.4)
  doc.line(14, 22, 196, 22)

  // Direction et Référence / Date
  doc.setFontSize(7.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(71, 85, 105)
  doc.text(subtitle, 14, 26.5)

  if (refNumber || dateStr) {
    doc.setFontSize(8)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(27, 92, 46)
    const rightInfo = [refNumber, dateStr ? `Date : ${dateStr}` : ""].filter(Boolean).join("  |  ")
    doc.text(rightInfo, 196, 26.5, { align: "right" })
  }

  // Cartouche Titre Officiel du Document
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(226, 232, 240)
  doc.setLineWidth(0.3)
  doc.roundedRect(14, 29.5, 182, 8, 1, 1, "FD")

  doc.setFontSize(9.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text(title, 105, 34.8, { align: "center" })
}

// 1. Export CSV (protégé contre l'injection de formules tableur)
export function exportToCSV(data: any[], headers: string[], filename: string) {
  const csvRows = []
  
  // Add headers
  csvRows.push(headers.map(h => `"${String(sanitizeSpreadsheetCell(h)).replace(/"/g, '""')}"`).join(","))
  
  // Add data rows
  for (const row of data) {
    const values = headers.map(header => {
      const rawVal = row[header] !== undefined && row[header] !== null ? row[header] : ""
      const safeVal = String(sanitizeSpreadsheetCell(rawVal))
      // Escape double quotes
      const escaped = safeVal.replace(/"/g, '""')
      return `"${escaped}"`
    })
    csvRows.push(values.join(","))
  }
  
  const csvContent = "\uFEFF" + csvRows.join("\n")
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.setAttribute("href", url)
  link.setAttribute("download", `${filename}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

// 2. Export Excel (.xlsx via write-excel-file sécurisé, sans vulnérabilités xlsx@0.18.5)
export function exportToExcel(data: any[], headers: string[], filename: string) {
  const headerRow: Row = headers.map((h) => ({
    value: String(sanitizeSpreadsheetCell(h)),
    fontWeight: "bold",
  }))

  const dataRows: Row[] = data.map((item) =>
    headers.map((h) => {
      const safeVal = sanitizeSpreadsheetCell(item[h])
      if (typeof safeVal === "number" && Number.isFinite(safeVal)) {
        return { value: safeVal, type: Number }
      }
      return { value: String(safeVal), type: String }
    })
  )

  const sheetData: Row[] = [headerRow, ...dataRows]
  const safeFileName = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`

  void writeXlsxFile(sheetData, { sheet: "Données" })
    .toFile(safeFileName)
    .catch((err) => {
      console.error("Erreur génération export Excel:", err)
    })
}

// 3. Export PDF (Generic Table)
export function exportToPDF(title: string, headers: string[], rows: any[][], filename: string) {
  const doc = new jsPDF()
  
  // ABMed Header branding
  doc.setFontSize(16)
  doc.setTextColor(30, 41, 59) // slate-800
  doc.text("ABMed - eGED", 14, 20)
  
  doc.setFontSize(10)
  doc.setTextColor(100, 116, 139) // slate-500
  doc.text(`Généré le : ${new Date().toLocaleDateString("fr-FR")} à ${new Date().toLocaleTimeString("fr-FR")}`, 14, 26)
  
  doc.setDrawColor(226, 232, 240) // border-slate-200
  doc.line(14, 30, 196, 30)
  
  // Title
  doc.setFontSize(14)
  doc.setTextColor(79, 70, 229) // indigo-600
  doc.text(title, 14, 40)
  
  autoTable(doc, {
    startY: 46,
    head: [headers],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255] },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    margin: { left: 14, right: 14 }
  })
  
  doc.save(`${filename}.pdf`)
}

// 4. Export Reception Voucher PDF (Attestation & Bon de Réception d'Échantillons)
export function exportReceptionVoucherPDF(reception: any, samples: any[]) {
  const doc = new jsPDF()
  const nowStr = new Date().toLocaleDateString("fr-FR")

  // Official ABMed Header: Ministère de la Santé (gauche) & ABMeD (droite)
  drawOfficialDocumentHeader(
    doc,
    "ATTESTATION & BON DE RÉCEPTION D'ÉCHANTILLONS",
    "Direction de la Réglementation Pharmaceutique et du Contrôle de Qualité",
    reception.rec_number ? `Réf : ${reception.rec_number}` : undefined,
    nowStr
  )

  // Two side-by-side summary boxes
  // Box 1: Structure / Demandeur (Light Slate tint + Dark border)
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(148, 163, 184)
  doc.setLineWidth(0.35)
  doc.roundedRect(14, 43, 88, 42, 2, 2, "FD")

  doc.setFontSize(8.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(27, 92, 46)
  doc.text("1. DEMANDEUR / STRUCTURE DÉPOSANTE", 18, 50)
  doc.setDrawColor(203, 213, 225)
  doc.line(18, 52, 98, 52)

  doc.setFont("helvetica", "normal")
  doc.setFontSize(8)
  const supplierDisplay = reception.center_code ? `${reception.supplier || "N/A"} [${reception.center_code}]` : (reception.supplier || "N/A")
  doc.text(`Demandeur : ${supplierDisplay.substring(0, 42)}`, 18, 58)
  doc.text(`Fabricant : ${(reception.manufacturer || "N/A").substring(0, 34)}`, 18, 64)
  doc.text(`Pays / Transport : ${reception.country || "Bénin"} (${reception.transport_mode || "Standard"})`, 18, 70)
  doc.text(`Objet : ${reception.type_reception || "Standard"}`, 18, 76)
  doc.text(`Réf. Courrier : ${reception.ref_document || "N/A"}`, 18, 82)

  // Box 2: Réception & Conformité ABMed (Light Emerald tint + Green border)
  doc.setFillColor(240, 253, 244)
  doc.setDrawColor(27, 92, 46)
  doc.setLineWidth(0.35)
  doc.roundedRect(108, 43, 88, 42, 2, 2, "FD")

  doc.setFontSize(8.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(27, 92, 46)
  doc.text("2. PRISE EN CHARGE & VALIDATION ABMed", 112, 50)
  doc.setDrawColor(187, 247, 208)
  doc.line(112, 52, 192, 52)

  doc.setFont("helvetica", "normal")
  doc.setFontSize(8)
  doc.setTextColor(15, 23, 42)
  doc.text(`Date & Heure : ${reception.date_reception || nowStr} ${reception.time_reception || ""}`, 112, 58)
  doc.text(`Agent Réception : ${(reception.inspector || "Agent ABMed").substring(0, 30)}`, 112, 64)
  doc.text(`Statut Dossier : ${reception.status || "Validée / Finalisée"}`, 112, 70)
  doc.text(`Conformité : ${reception.check_conform !== false ? "CONFORME" : "NON CONFORME / RÉSERVES"}`, 112, 76)
  doc.text(`Décision : ${reception.decision || "Accepté pour analyse / archivage"}`, 112, 82)

  // Section 3: Contrôle de Conformité Physique
  doc.setFontSize(9.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text("3. CONTRÔLE DE CONFORMITÉ À LA RÉCEPTION", 14, 94)

  const getConformSymbol = (val: boolean) => (val !== false ? "[X] Conforme" : "[ ] Non conforme")
  doc.setFont("helvetica", "normal")
  doc.setFontSize(8)
  doc.setTextColor(51, 65, 85)
  doc.text(`Emballage : ${getConformSymbol(reception.check_packaging)}`, 14, 100)
  doc.text(`Boîtes/Colis : ${getConformSymbol(reception.check_boxes)}`, 80, 100)
  doc.text(`Scellés : ${getConformSymbol(reception.check_seals)}`, 145, 100)
  doc.text(`Quantité reçue : ${getConformSymbol(reception.check_qty)}`, 14, 106)
  doc.text(`Documents joints : ${getConformSymbol(reception.check_docs)}`, 80, 106)
  doc.text(`Intégrité physique : ${getConformSymbol(reception.check_damage)}`, 145, 106)

  // Section 4: Table of received samples
  doc.setFontSize(9.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text("4. DÉTAIL DES PRODUITS ET ÉCHANTILLONS RÉCEPTIONNÉS", 14, 116)

  const safeSamples = Array.isArray(samples) && samples.length > 0 ? samples : [
    {
      commercial_name: reception.commercial_name || "Échantillon pharmaceutique",
      dci: reception.dci || "Contrôle Qualité ABMed",
      category: reception.category || "Médicament",
      batch: reception.batch_number || "LOT-STD",
      exp_date: reception.expiry_date || "-",
      qty: typeof reception.samples === "number" ? reception.samples : 1,
      unit: "Boîtes"
    }
  ]

  const tableHeaders = ["#", "Désignation Commerciale / DCI", "Catégorie / Forme", "N° de Lot", "Péremption", "Quantité"]
  const tableRows = safeSamples.map((s, idx) => [
    String(idx + 1),
    `${s.commercial_name || "Échantillon"}${s.dci ? ` (${s.dci})` : ""}`,
    `${s.category || "Médicament"}${s.dosage ? ` - ${s.dosage}` : ""}`,
    s.batch || s.batch_number || "N/A",
    s.exp_date || s.expiry_date || "N/A",
    `${s.qty || s.quantity || 1} ${s.unit || "Boîtes"}`
  ])

  autoTable(doc, {
    startY: 120,
    head: [tableHeaders],
    body: tableRows,
    theme: "grid",
    headStyles: { fillColor: [27, 92, 46], textColor: [255, 255, 255], fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.5 },
    margin: { left: 14, right: 14 }
  })

  let finalY = (doc as any).lastAutoTable.finalY + 8

  if (reception.anomalies || reception.observations) {
    doc.setFontSize(8.5)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(15, 23, 42)
    doc.text("Observations / Réserves :", 14, finalY)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.setTextColor(71, 85, 105)
    doc.text(String(reception.anomalies || reception.observations), 55, finalY)
    finalY += 8
  }

  // Legal attestation paragraph
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(203, 213, 225)
  doc.roundedRect(14, finalY, 182, 16, 1.5, 1.5, "FD")
  doc.setFontSize(8)
  doc.setFont("helvetica", "italic")
  doc.setTextColor(30, 41, 59)
  doc.text(
    "La présente attestation certifie que les échantillons ci-dessus ont été réceptionnés et enregistrés par l'ABMed",
    18,
    finalY + 6
  )
  doc.text(
    "dans le Système de Gestion Intégrée des Échantillons (eGED) conformément aux procédures réglementaires en vigueur.",
    18,
    finalY + 11.5
  )

  // Signatures block
  const sigY = finalY + 24
  doc.setFont("helvetica", "bold")
  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)

  // Left signature: Depositing party
  doc.rect(14, sigY, 85, 28)
  doc.text("LE DÉPOSANT / REPRÉSENTANT", 56.5, sigY + 6, { align: "center" })
  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.5)
  doc.setTextColor(100, 116, 139)
  doc.text(reception.supplier || "Signature précédée de la mention Lu et Approuvé", 56.5, sigY + 11, { align: "center" })

  // Right signature: ABMed Agent / Validator
  doc.setFont("helvetica", "bold")
  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.rect(111, sigY, 85, 28)
  doc.text("POUR L'ABMed (RÉCEPTION & VALIDATION)", 153.5, sigY + 6, { align: "center" })
  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.5)
  doc.setTextColor(100, 116, 139)
  doc.text(reception.validator_name || reception.inspector || "Cachet et Signature de l'Agent", 153.5, sigY + 11, { align: "center" })

  // Footer
  doc.setFontSize(7)
  doc.setTextColor(148, 163, 184)
  doc.text(
    `Document généré électroniquement via ABMed-eGED le ${nowStr} — Réf : ${reception.rec_number || "N/A"}`,
    105,
    287,
    { align: "center" }
  )

  doc.save(`Attestation_Reception_${reception.rec_number || "ABMed"}.pdf`)
}

// 5. Export Waste Reception Slip & Attestation PDF (Bordereau / Attestation de Réception de Déchets)
export function exportWasteReceptionSlipPDF(slipData: {
  reception_number: string
  reception_date: string
  reception_time?: string
  warehouse?: string
  exercise_years?: string[] | string
  transfer_cost_mode?: string
  transfer_cost_amount?: number
  abmed_fee_8_percent?: number | string
  delivery_slip_ref?: string
  recipient_agent?: string
  source_structure: string
  center_code?: string
  source_type?: string
  city?: string
  depositor_name?: string
  depositor_phone?: string
  depositor_id_card?: string
  general_observations?: string
  items: Array<{
    batch_number: string
    waste_type: string
    product_nature?: string
    product_category?: string
    commercial_name?: string
    original_batch?: string
    quantity: number
    unit: string
    packaging?: string
    packaging_type?: string
    packages_count?: number
    location?: string
    storage_location?: string
    observations?: string
    rejection_reason?: string
  }>
}) {
  const doc = new jsPDF()

  // En-tête officiel ABMed : Ministère de la Santé (gauche) & ABMeD (droite)
  drawOfficialDocumentHeader(
    doc,
    "ATTESTATION & BORDEREAU DE RÉCEPTION DE DÉCHETS PHARMACEUTIQUES",
    "Direction de la Gestion des Déchets Pharmaceutiques (PSQIF)",
    slipData.reception_number ? `Réf : ${slipData.reception_number}` : undefined,
    `${slipData.reception_date || new Date().toLocaleDateString('fr-FR')} ${slipData.reception_time || ''}`.trim()
  )

  // N° Bordereau & Date
  doc.setFontSize(9.5)
  doc.setTextColor(27, 92, 46)
  doc.setFont("helvetica", "bold")
  doc.text(`RÉCÉPISSÉ N° : ${slipData.reception_number || 'REC-DECH-2026-0001'}`, 14, 45)

  doc.setFontSize(8.5)
  doc.setTextColor(100, 116, 139)
  doc.setFont("helvetica", "normal")
  doc.text(`Date & heure : ${slipData.reception_date || new Date().toLocaleDateString('fr-FR')} ${slipData.reception_time || ''}`, 196, 45, { align: "right" })

  // Section 1 : Structure Apportrice (Cadre gauche)
  doc.setDrawColor(203, 213, 225)
  doc.setFillColor(248, 250, 252)
  doc.roundedRect(14, 50, 88, 48, 2, 2, "FD")

  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.setFont("helvetica", "bold")
  doc.text("1. STRUCTURE / ÉTABLISSEMENT DÉPOSANT", 18, 56)
  doc.line(18, 58, 98, 58)

  doc.setFontSize(7.5)
  doc.setFont("helvetica", "normal")
  const centerDisplay = slipData.center_code ? `${slipData.source_structure} [${slipData.center_code}]` : (slipData.source_structure || 'Non précisé')
  doc.text(`Établissement : ${centerDisplay}`, 18, 64)
  doc.text(`Type : ${slipData.source_type || 'Officine / Établissement'}`, 18, 70)
  doc.text(`Localité : ${slipData.city || 'Cotonou / Bénin'}`, 18, 76)
  doc.text(`Déposant : ${slipData.depositor_name || 'Non précisé'}`, 18, 82)
  doc.text(`Contact : ${slipData.depositor_phone || 'N/A'} (ID: ${slipData.depositor_id_card || 'N/A'})`, 18, 88)

  // Section 2 : Réception ABMed & Transport (Cadre droit)
  doc.setDrawColor(203, 213, 225)
  doc.setFillColor(248, 250, 252)
  doc.roundedRect(108, 50, 88, 48, 2, 2, "FD")

  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.setFont("helvetica", "bold")
  doc.text("2. PRISE EN CHARGE ABMed", 112, 56)
  doc.line(112, 58, 192, 58)

  doc.setFontSize(7.5)
  doc.setFont("helvetica", "normal")
  doc.text(`Magasin de dépôt : ${slipData.warehouse || 'Magasin Cotonou'}`, 112, 64)
  doc.text(`Agent récepteur : ${slipData.recipient_agent || 'Admin EGED'}`, 112, 70)
  doc.text(`Service : Surveillance Marché & PSQIF`, 112, 76)
  doc.text(`Bordereau apport : ${slipData.delivery_slip_ref || 'Remise directe sur site'}`, 112, 82)
  doc.text(`Nombre de lots reçus : ${slipData.items?.length || 1} lot(s)`, 112, 88)

  // Section 3 : Valorisation & Années d'exercice
  const exerciseYearsText = Array.isArray(slipData.exercise_years) 
    ? slipData.exercise_years.join(', ') 
    : (slipData.exercise_years || 'Non renseignée')

  let costText = "Non renseigné"
  let feeText = "NA"
  if (slipData.transfer_cost_mode === "chiffre") {
    const amt = Number(slipData.transfer_cost_amount) || 0
    costText = `${amt.toLocaleString('fr-FR')} FCFA`
    feeText = `${Math.round(amt * 0.08).toLocaleString('fr-FR')} FCFA`
  } else if (slipData.transfer_cost_mode === "na") {
    costText = "NA (Non Applicable)"
    feeText = "NA"
  } else if (slipData.transfer_cost_mode === "dons") {
    costText = "Dons"
    feeText = "Exonéré (Dons)"
  }

  doc.setFillColor(240, 253, 244)
  doc.setDrawColor(187, 247, 208)
  doc.roundedRect(14, 101, 182, 14, 2, 2, "FD")
  doc.setFontSize(7.5)
  doc.setTextColor(22, 101, 52)
  doc.setFont("helvetica", "bold")
  doc.text(`Année(s) d'exercice des produits : ${exerciseYearsText}`, 18, 106)
  doc.text(`Coût total de cession : ${costText}   |   Prix à payer au compte ABMed (8%) : ${feeText}`, 18, 111)

  // Tableau des Déchets Réceptionnés
  doc.setFontSize(9.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text("4. INVENTAIRE DES PRODUITS & DÉCHETS REÇUS", 14, 122)

  const headers = [
    "N° Lot Déchet",
    "Catégorie & Nature",
    "Classification / Détail",
    "Conditionnement",
    "Quantité / Poids",
    "Zone Stockage"
  ]

  const rows = (slipData.items || []).map((item) => {
    const catShort = item.product_category ? item.product_category.split(':')[0] : 'Cat. standard'
    const nature = item.product_nature ? `[${item.product_nature}]` : ''
    const designation = item.commercial_name || item.waste_type || 'Déchets'

    return [
      item.batch_number || 'N/A',
      `${catShort}\n${nature}`,
      `${designation}${item.original_batch ? `\n(Lot orig: ${item.original_batch})` : ''}`,
      item.packaging || 'Cartons fermés',
      `${item.quantity} ${item.unit || 'Kg'}`,
      item.location || 'Magasin Déchets'
    ]
  })

  if (slipData.items && slipData.items.length > 1) {
    const totalQty = slipData.items.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0)
    rows.push([
      "TOTAL DÉPÔT",
      `${slipData.items.length} lots`,
      "-",
      "-",
      `${totalQty.toFixed(2)} (Total)`,
      "-"
    ])
  }

  autoTable(doc, {
    startY: 125,
    head: [headers],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [27, 92, 46], textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: {
      0: { cellWidth: 30, fontStyle: 'bold' },
      1: { cellWidth: 35 },
      2: { cellWidth: 40 },
      3: { cellWidth: 30 },
      4: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
      5: { cellWidth: 22 }
    },
    margin: { left: 14, right: 14 }
  })

  const currentY = (doc as any).lastAutoTable.finalY + 8

  // Texte officiel d'attestation de décharge
  doc.setFillColor(241, 245, 249)
  doc.roundedRect(14, currentY, 182, 22, 2, 2, "F")
  doc.setFontSize(7.5)
  doc.setFont("helvetica", "italic")
  doc.setTextColor(51, 65, 85)
  const attestationText = 
    "ATTESTATION ET DÉCHARGE RÉGLEMENTAIRE : L'Agence Béninoise du Médicament (ABMed) atteste par la présente avoir réceptionné " +
    "ce jour les produits pharmaceutiques avariés, périmés ou non conformes ci-dessus mentionnés aux fins de neutralisation et destruction sécurisée. " +
    "La structure déposante est déchargée de la détention physique de ces produits sous réserve de l'exactitude des déclarations fournies."
  doc.text(doc.splitTextToSize(attestationText, 174), 18, currentY + 6)

  // Blocs de Signatures
  const sigY = currentY + 28
  
  // Signature Déposant
  doc.setDrawColor(148, 163, 184)
  doc.roundedRect(14, sigY, 86, 38, 2, 2, "D")
  doc.setFontSize(8.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text("POUR LA STRUCTURE DÉPOSANTE", 18, sigY + 7)
  doc.setFontSize(7.5)
  doc.setFont("helvetica", "normal")
  doc.text(`Nom : ${slipData.depositor_name || slipData.source_structure || ''}`, 18, sigY + 14)
  doc.text("Mention : « Remis pour destruction conforme »", 18, sigY + 20)
  doc.text("Date & Signature :", 18, sigY + 26)

  // Signature ABMed
  doc.setDrawColor(148, 163, 184)
  doc.roundedRect(110, sigY, 86, 38, 2, 2, "D")
  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.setFont("helvetica", "bold")
  doc.text("POUR L'ABMed (AGENT RÉCEPTEUR)", 114, sigY + 7)
  doc.setFontSize(7.5)
  doc.setFont("helvetica", "normal")
  doc.text(`Agent : ${slipData.recipient_agent || 'Admin EGED'}`, 114, sigY + 14)
  doc.text("Direction de la Gestion des Déchets", 114, sigY + 20)
  doc.text("Signature & Cachet officiel :", 114, sigY + 26)

  // Pied de page
  doc.setFontSize(7)
  doc.setTextColor(148, 163, 184)
  doc.text("Document généré par le Système de Gestion de l'Échantillothèque et des Déchets (eGED - ABMed) — République du Bénin", 14, 290)

  doc.save(`${slipData.reception_number || 'attestation-dechets'}.pdf`)
}

// 6. Export Official Destruction Certificate PDF (Certificat / Attestation de Destruction à délivrer à la structure)
export function exportDestructionCertificatePDF(certData: {
  certificate_number: string
  destruction_date: string
  plan_number: string
  plan_status?: string
  planned_period?: string
  document_title?: string
  destruction_method?: string
  destruction_site?: string
  source_structure: string
  source_type?: string
  city?: string
  supervisor_name?: string
  initiated_by?: string
  quality_manager_name?: string
  destructor_structure?: string
  destructor_representative?: string
  items: Array<{
    batch_number: string
    waste_type: string
    commercial_name?: string
    quantity: number
    unit: string
    reception_number?: string
    source_structure?: string
  }>
}) {
  const doc = new jsPDF()
  const isExecuted = certData.plan_status === "Exécuté" || (!certData.plan_status && certData.certificate_number?.startsWith("CERT-"))
  const docTitle =
    certData.document_title ||
    (isExecuted
      ? "CERTIFICAT OFFICIEL DE DESTRUCTION DE DÉCHETS PHARMACEUTIQUES"
      : "PLAN & ORDRE OFFICIEL DE DESTRUCTION DE DÉCHETS PHARMACEUTIQUES")
  const destructorStructure = certData.destructor_structure || certData.destruction_site || "Structure Agréée de Destruction"
  const destructorRep = certData.destructor_representative || "Le Responsable / Représentant habilité"

  // En-tête officiel ABMed : Ministère de la Santé (gauche) & ABMeD (droite)
  drawOfficialDocumentHeader(
    doc,
    docTitle,
    "Direction de la Gestion des Déchets Pharmaceutiques (PSQIF)",
    certData.certificate_number ? `Réf : ${certData.certificate_number}` : undefined,
    certData.destruction_date || new Date().toLocaleDateString("fr-FR")
  )

  // N° Document & Date
  doc.setFontSize(9.5)
  doc.setTextColor(27, 92, 46)
  doc.setFont("helvetica", "bold")
  doc.text(
    `${isExecuted ? "CERTIFICAT" : "PLAN"} N° : ${certData.certificate_number || certData.plan_number || 'DES-2026-0001'}`,
    14,
    45
  )

  doc.setFontSize(8.5)
  doc.setTextColor(100, 116, 139)
  doc.setFont("helvetica", "normal")
  doc.text(
    `${isExecuted ? "Date d'exécution" : "Date d'édition"} : ${certData.destruction_date || new Date().toLocaleDateString('fr-FR')}`,
    196,
    45,
    { align: "right" }
  )

  // Section 1 : Identification du Plan & Structures Déposantes (Cadre gauche)
  doc.setDrawColor(203, 213, 225)
  doc.setFillColor(248, 250, 252)
  doc.roundedRect(14, 52, 88, 50, 2, 2, "FD")

  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.setFont("helvetica", "bold")
  doc.text("1. PLAN & STRUCTURE DÉPOSANTE", 18, 59)
  doc.line(18, 61, 98, 61)

  doc.setFontSize(8)
  doc.setFont("helvetica", "normal")
  const displayEstablishment = certData.source_structure && !certData.source_structure.includes(",")
    ? certData.source_structure.slice(0, 40)
    : "ABMeD"
  doc.text(`Établissement : ${displayEstablishment}`, 18, 67.5)
  doc.text(`Réf. Plan ABMeD : ${certData.plan_number || 'DES-2026-0001'}`, 18, 73.5)
  doc.text(`Initié par : ${(certData.initiated_by || certData.supervisor_name || 'Agent ABMeD').slice(0, 38)}`, 18, 79.5)
  doc.text(`Période : ${(certData.planned_period || certData.destruction_date || 'Non définie').slice(0, 40)}`, 18, 85.5)
  doc.text(`Localité : ${certData.city || 'Cotonou / Bénin'}`, 18, 91.5)
  const displayStatus = certData.plan_status === "Validation Qualité" ? "Validation DLVS" : (certData.plan_status || (isExecuted ? 'Exécuté' : 'Approuvé'))
  doc.text(`Statut : ${displayStatus}`, 18, 97.5)

  // Section 2 : Détails de l'Opération & Structure en charge (Cadre droit)
  doc.setDrawColor(203, 213, 225)
  doc.setFillColor(248, 250, 252)
  doc.roundedRect(108, 52, 88, 50, 2, 2, "FD")

  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.setFont("helvetica", "bold")
  doc.text("2. STRUCTURE & MODALITÉS DE DESTRUCTION", 112, 59)
  doc.line(112, 61, 192, 61)

  doc.setFontSize(8)
  doc.setFont("helvetica", "normal")
  doc.text(`Structure : ${destructorStructure.slice(0, 40)}`, 112, 67.5)
  doc.text(`Site : ${(certData.destruction_site || "Centre d'Incinération Agréé Cotonou").slice(0, 42)}`, 112, 73.5)
  doc.text(`Méthode : ${(certData.destruction_method || 'Incinération haute température (>1200°C)').slice(0, 40)}`, 112, 79.5)
  doc.text(`Resp. ABMeD : ${(certData.supervisor_name || 'Responsable Déchets ABMeD').slice(0, 38)}`, 112, 85.5)
  doc.text(`Approbation : DLVS — Procédure à Quatre Yeux`, 112, 91.5)

  // Tableau des Déchets
  doc.setFontSize(10)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text(
    isExecuted ? "3. INVENTAIRE DES LOTS DÉTRUITS" : "3. INVENTAIRE DES LOTS CONCERNÉS PAR LE PLAN",
    14,
    111
  )

  const headers = [
    "N° Lot Déchet",
    "Classification / Désignation",
    "Récépissé Initial & Structure Apporteur",
    "Poids du Lot (Kg)"
  ]

  const rows = (certData.items || []).map((item) => {
    const recNum = item.reception_number || "Bordereau Initial"
    const recWithStructure = item.source_structure
      ? `${recNum}\n${item.source_structure}`
      : recNum
    return [
      item.batch_number || 'N/A',
      `${item.waste_type || 'Déchets pharmaceutiques'}${item.commercial_name ? ` (${item.commercial_name})` : ''}`,
      recWithStructure,
      `${item.quantity} ${item.unit || 'Kg'}`
    ]
  })

  const totalQty = (certData.items || []).reduce((acc, i) => acc + (Number(i.quantity) || 0), 0)
  if (certData.items && certData.items.length > 0) {
    rows.push([
      "MASSE TOTALE",
      `${certData.items.length} lot(s) concerné(s)`,
      "-",
      `${totalQty.toFixed(1)} Kg`
    ])
  }

  autoTable(doc, {
    startY: 115,
    head: [headers],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [27, 92, 46], textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 7.8, cellPadding: 2.5 },
    columnStyles: {
      0: { cellWidth: 34, fontStyle: 'bold' },
      1: { cellWidth: 66 },
      2: { cellWidth: 56 },
      3: { cellWidth: 26, halign: 'right', fontStyle: 'bold' }
    },
    margin: { left: 14, right: 14 }
  })

  let currentY = (doc as any).lastAutoTable.finalY + 8

  // Saut de page automatique si espace insuffisant pour l'attestation + co-signatures (78mm requis)
  if (currentY + 78 > 282) {
    doc.addPage()
    currentY = 20
  }

  // Texte officiel d'attestation / engagement conjoint
  doc.setFillColor(241, 245, 249)
  doc.roundedRect(14, currentY, 182, 24, 2, 2, "F")
  doc.setFontSize(7.5)
  doc.setFont("helvetica", "italic")
  doc.setTextColor(51, 65, 85)
  const attestationText = isExecuted
    ? "CERTIFICATION LÉGALE DE DESTRUCTION DÉFINITIVE : L'Agence Béninoise du Médicament et des Autres Produits de Santé (ABMeD) et la structure en charge de la destruction certifient conjointement que les déchets pharmaceutiques détaillés ci-dessus ont été intégralement, définitivement et irréversiblement détruits conformément aux normes sanitaires et environnementales en vigueur. Ces lots sont définitivement sortis et radiés des stocks."
    : "ENGAGEMENT CONJOINT DE DESTRUCTION RÉGLEMENTAIRE : L'Agence Béninoise du Médicament et des Autres Produits de Santé (ABMeD) et la structure agréée en charge de la destruction approuvent le présent plan de destruction. Dès approbation officielle, les lots listés sortent automatiquement du stock actif pour prise en charge et neutralisation conforme aux normes sanitaires et environnementales en vigueur."
  doc.text(doc.splitTextToSize(attestationText, 174), 18, currentY + 6)

  // DOUBLE BLOC DE CO-SIGNATURES : RESPONSABLE ABMeD & RESPONSABLE STRUCTURE DE DESTRUCTION
  const sigY = currentY + 30

  // Co-signature Gauche : Responsable ABMeD
  doc.setDrawColor(148, 163, 184)
  doc.setLineWidth(0.35)
  doc.roundedRect(14, sigY, 86, 42, 2, 2, "D")
  doc.setFontSize(8)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(27, 92, 46)
  doc.text("POUR L'ABMeD — LE RESPONSABLE DÉSIGNÉ", 18, sigY + 7)
  doc.setFontSize(7.5)
  doc.setTextColor(15, 23, 42)
  doc.setFont("helvetica", "normal")
  doc.text(`Nom : ${(certData.supervisor_name || 'Responsable ABMeD').slice(0, 38)}`, 18, sigY + 13.5)
  doc.setTextColor(100, 116, 139)
  doc.text("Agence Béninoise du Médicament (ABMeD)", 18, sigY + 19)
  doc.setDrawColor(203, 213, 225)
  doc.line(18, sigY + 33, 96, sigY + 33)
  doc.setFontSize(7)
  doc.text("Signature & Cachet ABMeD          Date : ..../..../......", 18, sigY + 38)

  // Co-signature Droite : Responsable de la structure qui s'occupe de la destruction
  doc.setDrawColor(148, 163, 184)
  doc.roundedRect(110, sigY, 86, 42, 2, 2, "D")
  doc.setFontSize(7.8)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text("POUR LA STRUCTURE DE DESTRUCTION", 114, sigY + 7)
  doc.setFontSize(7.5)
  doc.setFont("helvetica", "normal")
  doc.text(`Responsable : ${destructorRep.slice(0, 34)}`, 114, sigY + 13.5)
  doc.setTextColor(100, 116, 139)
  doc.text(`Structure : ${destructorStructure.slice(0, 36)}`, 114, sigY + 19)
  doc.setDrawColor(203, 213, 225)
  doc.line(114, sigY + 33, 192, sigY + 33)
  doc.setFontSize(7)
  doc.text("Signature & Cachet structure     Date : ..../..../......", 114, sigY + 38)

  // Pied de page
  doc.setFontSize(7)
  doc.setTextColor(148, 163, 184)
  doc.text("Document officiel délivré par le Système de Gestion de l'Échantillothèque et des Déchets (eGED - ABMeD) — République du Bénin", 14, 290)

  const fileSlug = isExecuted
    ? (certData.certificate_number || `certificat-destruction-${certData.plan_number}`)
    : `plan-destruction-${certData.plan_number || 'ABMeD'}`
  doc.save(`${fileSlug}.pdf`)
}

// 7. Export Waste Inventory Report PDF (Procès-Verbal de Contrôle & Inventaire Déchets)
export function exportWasteInventoryReportPDF(inventoryData: {
  inv_number: string
  name: string
  date: string
  completed_at?: string | null
  inventory_type: string
  location: string
  status: string
  controller?: string
  system_weight: number
  physical_weight: number
  diff: number
  items_count: number
  observations?: string
  items: Array<{
    batch_number: string
    commercial_name: string
    waste_type: string
    packaging?: string
    current_location?: string
    system_quantity: number
    physical_quantity: number | null
    diff?: number
    discrepancy_reason?: string | null
  }>
}) {
  const doc = new jsPDF()

  // En-tête officiel ABMed : Ministère de la Santé (gauche) & ABMeD (droite)
  drawOfficialDocumentHeader(
    doc,
    "PROCÈS-VERBAL DE CONTRÔLE D'INVENTAIRE PHYSIQUE DES DÉCHETS",
    "Direction de la Gestion des Déchets Pharmaceutiques (PSQIF)",
    inventoryData.inv_number ? `Réf : ${inventoryData.inv_number}` : undefined,
    inventoryData.date || new Date().toLocaleDateString("fr-FR")
  )

  // Informations de la session d'inventaire
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(226, 232, 240)
  doc.roundedRect(14, 45, 182, 34, 2, 2, "FD")

  doc.setFontSize(7.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(100, 116, 139)
  doc.text("N° INVENTAIRE DÉCHET :", 18, 52)
  doc.text("DATE D'OUVERTURE :", 18, 59)
  doc.text("ZONE DE STOCKAGE :", 18, 66)
  doc.text("STATUT SESSION :", 18, 73)

  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text(inventoryData.inv_number || "INV-W-2026", 62, 52)
  doc.setFont("helvetica", "normal")
  doc.text(new Date(inventoryData.date).toLocaleDateString("fr-FR"), 62, 59)
  doc.text(inventoryData.location || "MAGASIN DES DECHETS", 62, 66)
  doc.text(inventoryData.status || "Validé", 62, 73)

  doc.setFont("helvetica", "bold")
  doc.setTextColor(100, 116, 139)
  doc.text("NOM DE SESSION :", 108, 52)
  doc.text("DATE CLÔTURE :", 108, 59)
  doc.text("TYPE D'INVENTAIRE :", 108, 66)
  doc.text("RESPONSABLE CONTRÔLE :", 108, 73)

  doc.setFont("helvetica", "normal")
  doc.setTextColor(15, 23, 42)
  doc.text(inventoryData.name || "Inventaire Déchets", 146, 52)
  doc.text(inventoryData.completed_at ? new Date(inventoryData.completed_at).toLocaleDateString("fr-FR") : "—", 146, 59)
  doc.text(inventoryData.inventory_type || "Périodique", 146, 66)
  doc.text(inventoryData.controller || "Admin EGED", 146, 73)

  // Synthèse comparative des masses (3 boîtes KPI)
  const kpiY = 82
  // Masse théorique
  doc.setFillColor(241, 245, 249)
  doc.setDrawColor(203, 213, 225)
  doc.roundedRect(14, kpiY, 57, 18, 1.5, 1.5, "FD")
  doc.setFontSize(7)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(100, 116, 139)
  doc.text("MASSE SYSTÈME (SI)", 42.5, kpiY + 6, { align: "center" })
  doc.setFontSize(11)
  doc.setTextColor(15, 23, 42)
  doc.text(`${inventoryData.system_weight} Kg`, 42.5, kpiY + 14, { align: "center" })

  // Masse réelle pesée
  doc.roundedRect(76.5, kpiY, 57, 18, 1.5, 1.5, "FD")
  doc.setFontSize(7)
  doc.setTextColor(100, 116, 139)
  doc.text("MASSE RÉELLE PESÉE", 105, kpiY + 6, { align: "center" })
  doc.setFontSize(11)
  doc.setTextColor(15, 23, 42)
  doc.text(`${inventoryData.physical_weight} Kg`, 105, kpiY + 14, { align: "center" })

  // Écart global
  const isZeroDiff = inventoryData.diff === 0
  if (isZeroDiff) {
    doc.setFillColor(236, 253, 245)
    doc.setDrawColor(167, 243, 208)
  } else {
    doc.setFillColor(254, 242, 242)
    doc.setDrawColor(254, 202, 202)
  }
  doc.roundedRect(139, kpiY, 57, 18, 1.5, 1.5, "FD")
  doc.setFontSize(7)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(isZeroDiff ? 5 : 185, isZeroDiff ? 150 : 28, isZeroDiff ? 105 : 28)
  doc.text("ÉCART GLOBAL RELEVÉ", 167.5, kpiY + 6, { align: "center" })
  doc.setFontSize(11)
  doc.text(`${inventoryData.diff > 0 ? `+${inventoryData.diff}` : inventoryData.diff} Kg`, 167.5, kpiY + 14, { align: "center" })

  // Tableau détaillé des lots contrôlés
  const tableHeaders = ["N° Lot Déchet", "Désignation & Catégorie", "Contenant", "Stock SI", "Pesée Réelle", "Écart", "Motif de l'écart"]
  const tableRows = (inventoryData.items || []).map((it) => {
    const phys = it.physical_quantity !== null ? it.physical_quantity : it.system_quantity
    const diff = phys - it.system_quantity
    return [
      it.batch_number || "N/A",
      `${it.commercial_name || "Déchet"}\n(${it.waste_type || "Déchets pharmaceutiques"})`,
      it.packaging || "Fût / Carton",
      `${it.system_quantity} Kg`,
      `${phys} Kg`,
      diff === 0 ? "0 Kg" : `${diff > 0 ? `+${diff}` : diff} Kg`,
      diff === 0 ? "Conforme" : (it.discrepancy_reason || "Non spécifié")
    ]
  })

  autoTable(doc, {
    startY: 104,
    head: [tableHeaders],
    body: tableRows,
    theme: "grid",
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255], fontStyle: "bold" },
    styles: { fontSize: 7.5, cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 26, fontStyle: "bold" },
      1: { cellWidth: 50 },
      2: { cellWidth: 22 },
      3: { cellWidth: 18, halign: "right" },
      4: { cellWidth: 20, halign: "right", fontStyle: "bold" },
      5: { cellWidth: 18, halign: "right" },
      6: { cellWidth: 28 }
    },
    margin: { left: 14, right: 14 }
  })

  let finalY = (doc as any).lastAutoTable.finalY + 6

  // Observations
  if (inventoryData.observations) {
    doc.setFontSize(8)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(15, 23, 42)
    doc.text("Observations & Constats d'audit :", 14, finalY)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.5)
    doc.setTextColor(71, 85, 105)
    doc.text(doc.splitTextToSize(String(inventoryData.observations), 182), 14, finalY + 4)
    finalY += 12
  }

  // Déclaration légale d'inventaire contradictoire
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(203, 213, 225)
  doc.roundedRect(14, finalY, 182, 14, 1.5, 1.5, "FD")
  doc.setFontSize(7)
  doc.setFont("helvetica", "italic")
  doc.setTextColor(51, 65, 85)
  doc.text(
    "Le présent procès-verbal contradictoire atteste de la conformité du décompte physique et des pesées réalisées au sein du local",
    18,
    finalY + 5
  )
  doc.text(
    "déchets de l'ABMed. Les écarts constatés font l'objet d'un ajustement formel des registres de stocks selon la réglementation en vigueur.",
    18,
    finalY + 10
  )

  // Blocs de Signatures
  const sigY = finalY + 18
  doc.setDrawColor(148, 163, 184)

  // Signature Opérateur / Contrôleur
  doc.roundedRect(14, sigY, 86, 32, 2, 2, "D")
  doc.setFontSize(8)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text("L'AGENT CONTRÔLEUR / RESPONSABLE DÉCHET", 18, sigY + 6)
  doc.setFontSize(7)
  doc.setFont("helvetica", "normal")
  doc.text(`Nom : ${inventoryData.controller || "Admin EGED"}`, 18, sigY + 12)
  doc.text("Visa et signature de pesée :", 18, sigY + 18)

  // Signature Resp Qualité / Direction
  doc.roundedRect(110, sigY, 86, 32, 2, 2, "D")
  doc.setFontSize(8)
  doc.setFont("helvetica", "bold")
  doc.text("LE RESPONSABLE ASSURANCE QUALITÉ", 114, sigY + 6)
  doc.setFontSize(7)
  doc.setFont("helvetica", "normal")
  doc.text("Nom : Dr. Christian KOSSOU", 114, sigY + 12)
  doc.text("Visa de validation de l'inventaire :", 114, sigY + 18)

  // Footer
  doc.setFontSize(6.5)
  doc.setTextColor(148, 163, 184)
  doc.text("eGED ABMed — PV Officiel de Contrôle d'Inventaire Déchets — République du Bénin", 14, 290)

  doc.save(`${inventoryData.inv_number || "inventaire-dechets"}.pdf`)
}

// 8. Export Official Report PDF (Rapport Officiel Périodique et Statistique ABMed)
export function exportOfficialReportPDF(params: {
  title: string
  subtitle?: string
  periodLabel: string
  warehouseLabel?: string
  kpis?: Array<{ label: string; value: string }>
  headers: string[]
  rows: any[][]
  filename: string
  orientation?: "p" | "l"
}) {
  const isLandscape = params.orientation === "l"
  const doc = new jsPDF(isLandscape ? "l" : "p", "mm", "a4")
  const pageWidth = isLandscape ? 297 : 210
  const pageHeight = isLandscape ? 210 : 297
  const margin = 14

  // Bannière En-tête Officiel Vert ABMed (#1B5C2E)
  doc.setFillColor(27, 92, 46)
  doc.rect(0, 0, pageWidth, 32, "F")

  // République du Bénin / Ministère
  doc.setFontSize(8)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(255, 255, 255)
  doc.text("RÉPUBLIQUE DU BÉNIN — MINISTÈRE DE LA SANTÉ", margin, 9)

  // Titre principal
  doc.setFontSize(13)
  doc.text(params.title.toUpperCase(), margin, 18)

  // Sous-titre ou description
  doc.setFontSize(8)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(220, 252, 231)
  doc.text(
    params.subtitle || "AUTORITÉ BÉNINOISE DU MÉDICAMENT ET DES AUTRES PRODUITS DE SANTÉ (ABMed) — eGED",
    margin,
    25
  )

  // Badge Période et Magasin à droite
  const badgeWidth = isLandscape ? 85 : 75
  const badgeX = pageWidth - margin - badgeWidth
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(badgeX, 6, badgeWidth, 20, 2, 2, "F")

  doc.setFontSize(7.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(27, 92, 46)
  doc.text(`PÉRIODE : ${params.periodLabel}`, badgeX + badgeWidth / 2, 13, { align: "center" })

  doc.setFontSize(7)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(71, 85, 105)
  doc.text(
    `Site : ${params.warehouseLabel || "Tous les magasins"} | Date : ${new Date().toLocaleDateString("fr-FR")}`,
    badgeX + badgeWidth / 2,
    21,
    { align: "center" }
  )

  let startY = 38

  // Boîtes KPI si fournies (jusqu'à 4 ou 5)
  if (params.kpis && params.kpis.length > 0) {
    const kpiCount = Math.min(params.kpis.length, 5)
    const totalAvailableWidth = pageWidth - margin * 2
    const gap = 3
    const cardWidth = (totalAvailableWidth - (kpiCount - 1) * gap) / kpiCount
    const cardHeight = 15

    params.kpis.slice(0, kpiCount).forEach((kpi, idx) => {
      const x = margin + idx * (cardWidth + gap)
      doc.setFillColor(248, 250, 252)
      doc.setDrawColor(203, 213, 225)
      doc.setLineWidth(0.3)
      doc.roundedRect(x, startY, cardWidth, cardHeight, 1.5, 1.5, "FD")

      doc.setFontSize(6.5)
      doc.setFont("helvetica", "bold")
      doc.setTextColor(100, 116, 139)
      doc.text(kpi.label.toUpperCase(), x + cardWidth / 2, startY + 5, { align: "center" })

      doc.setFontSize(9.5)
      doc.setTextColor(27, 92, 46)
      doc.text(kpi.value, x + cardWidth / 2, startY + 11.5, { align: "center" })
    })

    startY += cardHeight + 5
  }

  // Tableau des données avec autoTable
  autoTable(doc, {
    startY,
    head: [params.headers],
    body: params.rows,
    theme: "striped",
    headStyles: {
      fillColor: [27, 92, 46],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 7.5,
      cellPadding: 2,
    },
    styles: {
      fontSize: 7,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.1,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: margin, right: margin, bottom: 25 },
    didDrawPage: (data) => {
      // Pied de page numéroté
      doc.setFontSize(6.5)
      doc.setTextColor(148, 163, 184)
      doc.text(
        `Système de Gestion Intégrée des Échantillons & Déchets (eGED - ABMed) — Document généré le ${new Date().toLocaleDateString("fr-FR")} à ${new Date().toLocaleTimeString("fr-FR")}`,
        margin,
        pageHeight - 8
      )
      const pageStr = `Page ${data.pageNumber}`
      doc.text(pageStr, pageWidth - margin, pageHeight - 8, { align: "right" })
    },
  })

  let finalY = (doc as any).lastAutoTable?.finalY || startY + 40

  // Si on est trop bas pour les signatures, ajouter une nouvelle page
  if (finalY > pageHeight - 45) {
    doc.addPage()
    finalY = 20
  } else {
    finalY += 8
  }

  // Blocs de signatures officiels ABMed
  const sigBoxWidth = (pageWidth - margin * 2 - 10) / 2
  const sigBoxHeight = 28
  doc.setDrawColor(203, 213, 225)
  doc.setFillColor(255, 255, 255)

  // Bloc 1: Responsable eGED / Échantillothèque & Déchets
  doc.roundedRect(margin, finalY, sigBoxWidth, sigBoxHeight, 2, 2, "D")
  doc.setFontSize(7.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text("LE RESPONSABLE ÉCHANTILLOTHÈQUE & DÉCHETS", margin + 4, finalY + 6)
  doc.setFontSize(6.5)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(100, 116, 139)
  doc.text("Nom & Signature :", margin + 4, finalY + 12)
  doc.text("Mention : « Relevé exact & certifié conforme »", margin + 4, finalY + 18)

  // Bloc 2: Directeur Général ABMed / Visa
  const sig2X = margin + sigBoxWidth + 10
  doc.roundedRect(sig2X, finalY, sigBoxWidth, sigBoxHeight, 2, 2, "D")
  doc.setFontSize(7.5)
  doc.setFont("helvetica", "bold")
  doc.setTextColor(15, 23, 42)
  doc.text("POUR LE DIRECTEUR GÉNÉRAL DE L'ABMed", sig2X + 4, finalY + 6)
  doc.setFontSize(6.5)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(100, 116, 139)
  doc.text("Visa, Sceau & Signature :", sig2X + 4, finalY + 12)
  doc.text("Fait à Cotonou, le " + new Date().toLocaleDateString("fr-FR"), sig2X + 4, finalY + 18)

  doc.save(`${params.filename}.pdf`)
}




