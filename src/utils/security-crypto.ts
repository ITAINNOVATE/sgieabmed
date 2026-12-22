/**
 * Utilitaires cryptographiques et d'assainissement de données (côté client & serveur).
 * Utilise Web Crypto API (SHA-256) pour les empreintes d'intégrité réglementaires.
 */

export async function computeIntegrityHash(
  prefix: string,
  payload: Record<string, unknown>
): Promise<string> {
  const canonical = JSON.stringify(
    Object.keys(payload)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = payload[k]
        return acc
      }, {})
  )

  try {
    if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
      const data = new TextEncoder().encode(canonical)
      const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", data)
      const hex = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()
      return `${prefix}-SHA256-${hex.slice(0, 24)}`
    }
  } catch {
    // Fallback déterministe si crypto.subtle indisponible (HTTP non-localhost ancien navigateur)
  }

  // Fallback FNV-1a 64-bit étendu (jamais basé sur Math.random)
  let h1 = 0xdeadbeef ^ canonical.length
  let h2 = 0x41c6ce57 ^ canonical.length
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const hex = (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")
  return `${prefix}-DIGEST-${hex.toUpperCase()}`
}

/**
 * Protège les exports CSV / Excel contre l'injection de formules tableur (DDE / Formula Injection).
 */
export function sanitizeSpreadsheetCell(value: unknown): string | number {
  if (value === null || value === undefined) return ""
  if (typeof value === "number") return value
  const str = String(value)
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`
  }
  return str
}
