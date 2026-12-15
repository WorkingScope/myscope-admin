"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ProtectedRoute } from "@/components/auth/ProtectedRoute"
import { AdminLayout } from "@/components/layout/AdminLayout"
import { useAuth } from "@/contexts/auth-context"
import { PageLoader } from "@/components/ui/loading"
import { ErrorMessage, EmptyState } from "@/components/ui/error-message"
import { adminSecurityAPI } from "@/lib/apiEndpoints"
import toast from "react-hot-toast"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  ShieldAlert,
  ShieldCheck,
  Ban,
  KeyRound,
  Fingerprint,
  Lock,
  CreditCard,
  AlertTriangle,
  Flame,
  Eye,
} from "lucide-react"

// -----------------------------------------------------------------------------
// Types — mirror routes/adminSecurity.js response shapes.
// -----------------------------------------------------------------------------
interface OverviewCounts {
  loginFailed: number
  registrationBlocked: number
  rateLimitExceeded: number
  turnstileFailed: number
  paymentFailed: number
  criticalIncidents: number
  highIncidents: number
}

interface SecurityAlert {
  id: string
  event_type: string
  severity: string
  email: string | null
  ip: string | null
  endpoint: string | null
  metadata: Record<string, unknown>
  created_at: string
}

interface SuspiciousUser {
  id: string
  name: string
  email: string
  role: string
  status?: string
  created_at: string
  riskScore: number
  riskLevel: "low" | "medium" | "high"
  reasons: string[]
  signals: { clusterCount: number; failedPaymentCount: number; disposableDomain: boolean }
}

interface SecurityEventRow {
  id: string
  event_type: string
  severity: string
  email: string | null
  ip: string | null
  endpoint: string | null
  created_at: string
}

type Tab = "overview" | "suspicious" | "events"

export default function SecurityCenterPage() {
  const router = useRouter()
  const { user: currentUser } = useAuth()
  const [tab, setTab] = useState<Tab>("overview")

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [counts, setCounts] = useState<OverviewCounts | null>(null)
  const [alerts, setAlerts] = useState<SecurityAlert[]>([])
  const [suspiciousUsers, setSuspiciousUsers] = useState<SuspiciousUser[]>([])
  const [events, setEvents] = useState<SecurityEventRow[]>([])

  useEffect(() => {
    fetchAll()
  }, [])

  const fetchAll = async () => {
    try {
      setLoading(true)
      setError(null)
      const [overviewRes, suspiciousRes, eventsRes] = await Promise.all([
        adminSecurityAPI.getOverview(),
        adminSecurityAPI.getSuspiciousUsers({ limit: 100 }),
        adminSecurityAPI.getEvents({ limit: 50 }),
      ])
      setCounts(overviewRes.data?.data?.counts || null)
      setAlerts(overviewRes.data?.data?.recentAlerts || [])
      setSuspiciousUsers(suspiciousRes.data?.data?.users || [])
      setEvents(eventsRes.data?.data?.events || [])
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to load security data")
      toast.error("Failed to load security data")
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <ProtectedRoute requiredRoles={["superadmin"]}>
        <AdminLayout user={currentUser || undefined}>
          <PageLoader />
        </AdminLayout>
      </ProtectedRoute>
    )
  }

  return (
    <ProtectedRoute requiredRoles={["superadmin"]}>
      <AdminLayout user={currentUser || undefined}>
        <div className="space-y-6">
          {/* Header — same recipe as Users page */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  Security Center
                </h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Authentication, abuse, and fraud signals — last 24 hours
                </p>
              </div>
            </div>
          </div>

          {error && <ErrorMessage type="error" title="Error loading security data" message={error} onRetry={fetchAll} />}

          {/* Stat cards */}
          {counts && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard title="Failed Logins" value={counts.loginFailed} tone="destructive" icon={Lock} />
              <StatCard title="Registrations Blocked" value={counts.registrationBlocked} tone="warning" icon={Ban} />
              <StatCard title="Rate-Limit Hits" value={counts.rateLimitExceeded} tone="warning" icon={Flame} />
              <StatCard title="Turnstile Failures" value={counts.turnstileFailed} tone="destructive" icon={Fingerprint} />
              <StatCard title="Failed Payments" value={counts.paymentFailed} tone="destructive" icon={CreditCard} />
              <StatCard title="High-Severity Events" value={counts.highIncidents} tone="warning" icon={AlertTriangle} />
              <StatCard title="Critical Incidents" value={counts.criticalIncidents} tone="destructive" icon={ShieldAlert} />
              <StatCard title="Flagged Accounts" value={suspiciousUsers.length} tone="accent" icon={ShieldCheck} />
            </div>
          )}

          {/* Tabs — same pill pattern used elsewhere (Organizers page) */}
          <div className="flex gap-2 rounded-2xl bg-card p-1.5 shadow-sm dark:ring-1 dark:ring-white/10">
            {([
              ["overview", "Recent Alerts"],
              ["suspicious", `Suspicious Users (${suspiciousUsers.length})`],
              ["events", "Event Log"],
            ] as [Tab, string][]).map(([value, label]) => (
              <button
                key={value}
                onClick={() => setTab(value)}
                className={`flex-1 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                  tab === value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "overview" && <AlertsTable alerts={alerts} />}
          {tab === "suspicious" && (
            <SuspiciousUsersTable
              users={suspiciousUsers}
              onInvestigate={(id) => router.push(`/users/${id}`)}
            />
          )}
          {tab === "events" && <EventsTable events={events} />}
        </div>
      </AdminLayout>
    </ProtectedRoute>
  )
}

// -----------------------------------------------------------------------------
// Stat card — identical recipe to users/page.tsx's StatCard, generalized to
// accept any icon (the Users page's version is hardcoded to the Users icon).
// -----------------------------------------------------------------------------
type Tone = "primary" | "accent" | "success" | "warning" | "destructive"
const TONE_CLASSES: Record<Tone, { bg: string; text: string }> = {
  primary: { bg: "bg-primary/10", text: "text-primary" },
  accent: { bg: "bg-violet-500/10", text: "text-violet-600 dark:text-violet-400" },
  success: { bg: "bg-emerald-500/10", text: "text-emerald-600 dark:text-emerald-400" },
  warning: { bg: "bg-amber-500/10", text: "text-amber-600 dark:text-amber-400" },
  destructive: { bg: "bg-destructive/10", text: "text-destructive" },
}

function StatCard({
  title,
  value,
  tone = "primary",
  icon: Icon,
}: {
  title: string
  value: number
  tone?: Tone
  icon: React.ComponentType<{ className?: string }>
}) {
  const t = TONE_CLASSES[tone]
  return (
    <div className="rounded-2xl bg-card p-5 shadow-sm transition-shadow hover:shadow-md dark:ring-1 dark:ring-white/10">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-foreground">{value}</p>
        </div>
        <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${t.bg}`}>
          <Icon className={`h-4 w-4 ${t.text}`} />
        </span>
      </div>
    </div>
  )
}

const SEVERITY_BADGE: Record<string, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  high: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  critical: "bg-destructive/10 text-destructive",
}

function SeverityBadge({ severity }: { severity: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${SEVERITY_BADGE[severity] || SEVERITY_BADGE.low}`}>
      {severity}
    </span>
  )
}

function formatEventType(eventType: string) {
  return eventType.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
}

function AlertsTable({ alerts }: { alerts: SecurityAlert[] }) {
  if (alerts.length === 0) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="No security alerts"
        description="No medium-or-higher severity events in the last 24 hours."
      />
    )
  }
  return (
    <div className="rounded-2xl bg-card shadow-sm dark:ring-1 dark:ring-white/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Event</TableHead>
            <TableHead>Severity</TableHead>
            <TableHead>Email / IP</TableHead>
            <TableHead>Endpoint</TableHead>
            <TableHead>When</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {alerts.map((a) => (
            <TableRow key={a.id}>
              <TableCell className="font-medium text-foreground">{formatEventType(a.event_type)}</TableCell>
              <TableCell><SeverityBadge severity={a.severity} /></TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {a.email || <span className="text-muted-foreground/60">—</span>}
                {a.ip && <div className="font-mono text-xs">{a.ip}</div>}
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{a.endpoint || "—"}</TableCell>
              <TableCell className="text-sm text-muted-foreground">{new Date(a.created_at).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function EventsTable({ events }: { events: SecurityEventRow[] }) {
  if (events.length === 0) {
    return (
      <EmptyState
        icon={KeyRound}
        title="No events logged yet"
        description="Security events will appear here as they're recorded."
      />
    )
  }
  return (
    <div className="rounded-2xl bg-card shadow-sm dark:ring-1 dark:ring-white/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Event</TableHead>
            <TableHead>Severity</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>IP</TableHead>
            <TableHead>Endpoint</TableHead>
            <TableHead>When</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((e) => (
            <TableRow key={e.id}>
              <TableCell className="font-medium text-foreground">{formatEventType(e.event_type)}</TableCell>
              <TableCell><SeverityBadge severity={e.severity} /></TableCell>
              <TableCell className="text-sm text-muted-foreground">{e.email || "—"}</TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{e.ip || "—"}</TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{e.endpoint || "—"}</TableCell>
              <TableCell className="text-sm text-muted-foreground">{new Date(e.created_at).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

const RISK_BADGE: Record<string, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  high: "bg-destructive/10 text-destructive",
}

function SuspiciousUsersTable({
  users,
  onInvestigate,
}: {
  users: SuspiciousUser[]
  onInvestigate: (id: string) => void
}) {
  if (users.length === 0) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="No suspicious accounts flagged"
        description="No non-Google accounts currently match the clustering, repeated-failed-payment, or disposable-domain signals."
      />
    )
  }
  return (
    <div className="rounded-2xl bg-card shadow-sm dark:ring-1 dark:ring-white/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Account</TableHead>
            <TableHead>Risk</TableHead>
            <TableHead>Reasons</TableHead>
            <TableHead>Joined</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((u) => (
            <TableRow key={u.id}>
              <TableCell>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground">{u.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{u.email}</div>
                </div>
              </TableCell>
              <TableCell>
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${RISK_BADGE[u.riskLevel]}`}>
                  {u.riskLevel} · {u.riskScore}
                </span>
              </TableCell>
              <TableCell className="max-w-sm text-xs text-muted-foreground">
                <ul className="list-disc space-y-0.5 pl-4">
                  {u.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">{new Date(u.created_at).toLocaleDateString()}</TableCell>
              <TableCell className="text-right">
                <button
                  onClick={() => onInvestigate(u.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Investigate
                </button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
