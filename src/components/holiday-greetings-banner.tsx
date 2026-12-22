"use client"

import { useEffect, useState } from "react"
import { Sparkles, X } from "lucide-react"

// Expiration automatique le 15 janvier 2027 à 00h00 (heure du Bénin, WAT / UTC+1)
const BANNER_EXPIRY_ISO = "2027-01-15T00:00:00+01:00"
const BANNER_EXPIRY_MS = new Date(BANNER_EXPIRY_ISO).getTime()
const DISMISS_SESSION_KEY = "eged_dg_wishes_2027_dismissed"

const GREETING_SEGMENTS = [
  "Le Directeur Général de l'Agence Béninoise du Médicament et des autres produits de santé (ABMeD) vous souhaite un Joyeux Noël et une Bonne et Heureuse Année 2027 !",
  "Meilleurs vœux de santé, de prospérité, d'excellence et de réussite partagée à l'ensemble du personnel, aux structures apportrices et à nos partenaires.",
]

export function HolidayGreetingsBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const checkVisibility = () => {
      if (Date.now() >= BANNER_EXPIRY_MS) {
        setVisible(false)
        return
      }
      try {
        if (sessionStorage.getItem(DISMISS_SESSION_KEY) === "true") {
          setVisible(false)
          return
        }
      } catch {}
      setVisible(true)
    }

    checkVisibility()

    // Vérification périodique pour disparition automatique exacte le 15 janvier 2027
    const remaining = BANNER_EXPIRY_MS - Date.now()
    if (remaining > 0 && remaining < 2147483647) {
      const timer = window.setTimeout(() => setVisible(false), remaining)
      return () => window.clearTimeout(timer)
    }
  }, [])

  const handleDismiss = () => {
    setVisible(false)
    try {
      sessionStorage.setItem(DISMISS_SESSION_KEY, "true")
    } catch {}
  }

  if (!visible) return null

  return (
    <div
      role="region"
      aria-label="Vœux du Directeur Général de l'ABMeD pour Noël et l'année 2027"
      className="print:hidden relative w-full shrink-0 overflow-hidden bg-gradient-to-r from-[#0E3B1D] via-[#1B5C2E] to-[#003B5C] text-white border-b border-amber-400/50 shadow-xs z-30"
    >
      {/* Fin filet lumineux festif doré en haut */}
      <div className="h-[2px] w-full bg-gradient-to-r from-emerald-400 via-amber-300 to-rose-400 opacity-85" />

      <div className="flex items-center h-9 sm:h-10 px-2 sm:px-3 gap-2 sm:gap-3">
        {/* Badge fixe institutionnel à gauche */}
        <div className="shrink-0 flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-300/45 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-extrabold tracking-wide text-amber-200 uppercase shadow-2xs">
          <Sparkles className="h-3 w-3 text-amber-300 shrink-0" />
          <span className="whitespace-nowrap">Vœux DG • ABMeD 2027</span>
        </div>

        {/* Bandeau défilant continu (pause au survol) */}
        <div className="relative flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_3%,black_97%,transparent)]">
          <div className="eged-marquee-track flex w-max items-center whitespace-nowrap text-xs sm:text-[13px] font-semibold tracking-wide">
            {[0, 1].map((dupIndex) => (
              <div
                key={dupIndex}
                aria-hidden={dupIndex === 1}
                className="flex items-center shrink-0"
              >
                {GREETING_SEGMENTS.map((text, idx) => (
                  <span key={`${dupIndex}-${idx}`} className="inline-flex items-center gap-2.5 pr-10 sm:pr-14">
                    <span className="text-amber-300 text-sm" aria-hidden="true">🎄</span>
                    <span>
                      {idx === 0 ? (
                        <>
                          Le <strong className="text-amber-200 font-extrabold">Directeur Général de l&apos;ABMeD</strong> vous souhaite un{" "}
                          <strong className="text-amber-300 font-extrabold">Joyeux Noël</strong> et une{" "}
                          <strong className="text-amber-300 font-extrabold">Bonne et Heureuse Année 2027</strong> !
                        </>
                      ) : (
                        text
                      )}
                    </span>
                    <span className="text-amber-300/90 text-xs" aria-hidden="true">✨ ✦ ✨</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* Bouton discret pour masquer durant la session courante */}
        <button
          type="button"
          onClick={handleDismiss}
          title="Masquer pour cette session"
          aria-label="Masquer la bannière de vœux"
          className="shrink-0 p-1 rounded-md text-white/70 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
