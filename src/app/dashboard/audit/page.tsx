import AuditClient from "./AuditClient"

export default function AuditPage() {
  const logs: any[] = []

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Journal d'Audit</h2>
        <p className="text-muted-foreground mt-1">Traçabilité complète des actions effectuées sur la plateforme.</p>
      </div>

      <AuditClient initialLogs={logs} />
    </div>
  )
}
