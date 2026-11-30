import React from "react"

interface OfficialAttestationHeaderProps {
  /** Numéro de certificat / référence officielle (ex: CERT-DEST-2026-4655) */
  documentNumber?: string
  /** Date d'émission ou d'exécution */
  documentDate?: string
  /** Sous-titre ou direction (ex: Direction de la Gestion des Déchets Pharmaceutiques (PSQIF)) */
  directionSubtitle?: string
  /** Titre officiel du document (ex: CERTIFICAT OFFICIEL DE DESTRUCTION DE DÉCHETS PHARMACEUTIQUES) */
  title?: string
  /** Classes CSS supplémentaires */
  className?: string
}

export function OfficialAttestationHeader({
  documentNumber,
  documentDate,
  directionSubtitle,
  title,
  className = "",
}: OfficialAttestationHeaderProps) {
  return (
    <div className={`border-b-2 border-slate-200 pb-3 mb-4 bg-white text-slate-900 ${className}`}>
      {/* Logos officiels : Ministère de la Santé (gauche) & ABMeD (droite) */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center">
          <img
            src="/logo-ministere-sante.png"
            alt="Ministère de la Santé — République du Bénin"
            className="h-12 sm:h-14 md:h-16 w-auto object-contain max-w-[200px] sm:max-w-[280px]"
          />
        </div>
        <div className="flex items-center justify-end">
          <img
            src="/logoabmed.png"
            alt="ABMeD — Agence Béninoise du Médicament"
            className="h-12 sm:h-14 md:h-16 w-auto object-contain max-w-[200px] sm:max-w-[280px]"
          />
        </div>
      </div>

      {/* Ligne d'informations contextuelles et référence */}
      {(directionSubtitle || documentNumber || documentDate) && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-1.5 mt-3 pt-2 border-t border-slate-100 text-xs">
          {directionSubtitle && (
            <p className="text-[11px] font-semibold text-slate-600 tracking-wide">
              {directionSubtitle}
            </p>
          )}
          {(documentNumber || documentDate) && (
            <div className="flex items-center gap-3 sm:ml-auto">
              {documentNumber && (
                <span className="inline-block px-2.5 py-0.5 rounded bg-[#1B5C2E]/10 border border-[#1B5C2E]/30 text-xs font-mono font-bold text-[#1B5C2E]">
                  {documentNumber}
                </span>
              )}
              {documentDate && (
                <span className="text-[11px] text-slate-500 font-medium">
                  Date : {documentDate}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Titre optionnel centré */}
      {title && (
        <div className="text-center py-2 px-3 mt-3 bg-slate-50 rounded border border-slate-200">
          <h2 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide">
            {title}
          </h2>
        </div>
      )}
    </div>
  )
}
