"use client"

import { useEffect, useMemo, useState } from "react"
import { ProtectedRoute } from "@/components/auth/ProtectedRoute"
import { AdminLayout } from "@/components/layout/AdminLayout"
import { useAuth } from "@/contexts/auth-context"
import { PageLoader } from "@/components/ui/loading"
import { ErrorMessage, EmptyState } from "@/components/ui/error-message"
import { adminAPI } from "@/lib/apiEndpoints"
import toast from "react-hot-toast"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Banknote,
  ExternalLink,
  RotateCcw,
  Search,
  Ticket,
  X,
} from "lucide-react"

interface PendingRefund {
  payment_id: string
  booking_id: string
  booking_reference: string
  booking_status: string
  event_title: string
  buyer_name: string | null
  buyer_email: string | null
  buyer_phone: string | null
  number_of_tickets: number
  amount: number | string
  currency: string
  provider: "dialog" | "koko" | string
  gateway_reference: string | null
  refund_reason: string | null
  requested_at: string
}

const formatLkr = (n: number | string) => {
  const v = typeof n === "string" ? Number(n) : n
  return `LKR ${(v || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// Koko's merchant portal has no direct per-order deep link we can construct —
// this just points staff at the login page; the gateway_reference (koko_order_id)
// shown alongside is what they search for once inside.
const KOKO_PORTAL_URL = "https://merchant.paykoko.com"

function ProviderBadge({ provider }: { provider: string }) {
  if (provider === "koko") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-xs font-medium text-violet-600 dark:text-violet-400">
        Koko
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      Dialog
    </span>
  )
}

export default function RefundsPage() {
  const { user } = useAuth()
  const [rows, setRows] = useState<PendingRefund[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Search + provider filter — client-side only. The pending-refund queue
  // is small by nature (bounded to whatever's currently unresolved), so
  // there's no need for a server-side search endpoint.
  const [search, setSearch] = useState("")
  const [providerFilter, setProviderFilter] = useState<"all" | "dialog" | "koko">("all")

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (providerFilter !== "all" && r.provider !== providerFilter) return false
      if (!q) return true
      return [r.booking_reference, r.event_title, r.buyer_name, r.buyer_email, r.buyer_phone, r.gateway_reference]
        .some((f) => (f || "").toLowerCase().includes(q))
    })
  }, [rows, search, providerFilter])

  // Action modal — shared by both the Dialog (gateway call) and Koko (manual
  // record) paths, distinguished by `target.provider`.
  const [target, setTarget] = useState<PendingRefund | null>(null)
  const [reason, setReason] = useState("")
  const [submitting, setSubmitting] = useState(false)
  // Dialog rows default to the automatic (gateway-calling) path. Staff flip
  // this when they've already refunded the card directly in Dialog's own
  // dashboard — same shape as Koko's always-manual path, just opt-in here
  // since the automatic path should stay the default for Dialog.
  const [manualMode, setManualMode] = useState(false)
  // Only meaningful in a manual path (Koko's, or Dialog's opt-in) — the
  // automatic Dialog path always refunds the full payment via the gateway
  // call itself, so there's nothing to type there.
  const [amountText, setAmountText] = useState("")

  const load = async () => {
    try {
      setLoading(true)
      setError(null)
      const res = await adminAPI.getPendingRefunds()
      setRows(res.data?.data ?? [])
    } catch (e: any) {
      setError(e?.response?.data?.message || "Failed to load pending refunds.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const openAction = (row: PendingRefund) => {
    setTarget(row)
    setReason(row.refund_reason || "")
    setManualMode(false)
    setAmountText(String(row.amount))
  }

  const closeAction = () => {
    if (submitting) return
    setTarget(null)
    setReason("")
    setManualMode(false)
    setAmountText("")
  }

  const submit = async () => {
    if (!target) return
    if (!reason.trim()) { toast.error("Enter a reason."); return }
    // Empty/invalid/full amount all fall back to a full refund server-side —
    // only send a value when it's a genuine partial (less than the full
    // amount), so a blank field never accidentally shrinks the recorded sum.
    const parsedAmount = Number(amountText)
    const partialAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount < Number(target.amount)
      ? parsedAmount
      : undefined
    setSubmitting(true)
    try {
      if (target.provider === "koko") {
        await adminAPI.refundBookingKokoManual(target.booking_id, reason.trim(), partialAmount)
        toast.success("Refund recorded.")
      } else if (manualMode) {
        await adminAPI.refundBookingDialogManual(target.booking_id, reason.trim(), partialAmount)
        toast.success("Refund recorded.")
      } else {
        await adminAPI.refundBooking(target.booking_id, reason.trim())
        toast.success("Refund processed via Dialog.")
      }
      setTarget(null)
      setReason("")
      setAmountText("")
      setManualMode(false)
      load()
    } catch (e: any) {
      toast.error(e?.response?.data?.message || "Refund failed.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ProtectedRoute>
      <AdminLayout user={user ?? undefined}>
        <div className="p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <RotateCcw className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Refunds</h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Bookings queued for a refund — from buyer requests, organizer/admin actions, or event cancellations.
                </p>
              </div>
            </div>
            {!loading && !error && rows.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-card p-2 shadow-sm dark:ring-1 dark:ring-white/10">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search booking, buyer, event…"
                    className="h-9 w-64 rounded-lg bg-muted pl-8 pr-3 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <div className="flex gap-1 rounded-lg bg-muted p-1">
                  {(["all", "dialog", "koko"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setProviderFilter(p)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                        providerFilter === p
                          ? "bg-card text-primary shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <PageLoader />
          ) : error ? (
            <div className="space-y-2">
              <ErrorMessage message={error} />
              <button type="button" onClick={load} className="text-xs text-primary hover:underline">
                Retry
              </button>
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="No pending refunds"
              description="Refund requests from buyers, organizers, or event cancellations show up here."
              icon={RotateCcw}
            />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              title="No matching refunds"
              description="Try a different search term or provider filter."
              icon={Search}
            />
          ) : (
            <div className="overflow-hidden rounded-2xl bg-card shadow-sm dark:ring-1 dark:ring-white/10">
              <Table>
                <TableHeader>
                  <TableRow>
                    {["Requested", "Booking", "Buyer", "Tickets", "Amount", "Provider", "Reason", "Actions"].map(h => (
                      <TableHead key={h}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map(r => (
                    <TableRow key={r.payment_id}>
                      <TableCell className="text-muted-foreground">
                        {new Date(r.requested_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium font-mono text-xs text-foreground">{r.booking_reference}</div>
                        <div className="text-xs text-muted-foreground truncate max-w-48">{r.event_title}</div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">{r.buyer_name || "—"}</div>
                        <div className="text-xs text-muted-foreground">{r.buyer_email || r.buyer_phone || ""}</div>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Ticket className="h-3.5 w-3.5" /> {r.number_of_tickets}
                        </span>
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">
                        {formatLkr(r.amount)}
                      </TableCell>
                      <TableCell>
                        <ProviderBadge provider={r.provider} />
                        {r.gateway_reference && (
                          <div className="mt-1 font-mono text-[10px] text-muted-foreground truncate max-w-32" title={r.gateway_reference}>
                            {r.gateway_reference}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-muted-foreground" title={r.refund_reason || ""}>
                        {r.refund_reason || "—"}
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => openAction(r)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90"
                        >
                          {r.provider === "koko" ? "Mark refunded" : "Process refund"}
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        {/* Action modal */}
        {target && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={closeAction}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-card p-6 shadow-lg dark:ring-1 dark:ring-white/10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold text-foreground">
                  {target.provider === "koko"
                    ? "Mark refunded via Koko"
                    : manualMode
                      ? "Record manual Dialog refund"
                      : "Process Dialog refund"}
                </h2>
                <button type="button" onClick={closeAction} aria-label="Close" title="Close" className="rounded-md p-1 text-muted-foreground hover:bg-muted">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div className="rounded-lg bg-muted/60 p-3 text-sm">
                  <div className="font-medium text-foreground">{target.booking_reference} — {target.event_title}</div>
                  <div className="text-muted-foreground">{target.buyer_name} · {formatLkr(target.amount)}</div>
                </div>

                {target.provider === "koko" ? (
                  <div className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                    Koko has no refund API — process this refund in Koko&apos;s merchant portal <em>first</em>, using the
                    order reference below, then confirm here. This only records that it was done; it does not move any money.
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-background/60 px-2 py-1.5 font-mono text-[11px]">
                      <span className="truncate">{target.gateway_reference || "(no Koko order id on file)"}</span>
                      <a
                        href={KOKO_PORTAL_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-primary hover:underline"
                      >
                        Open portal <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                ) : (
                  <>
                    {manualMode ? (
                      <div className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                        Use this only if you already refunded this card directly in Dialog&apos;s merchant dashboard.
                        This does <strong>not</strong> call Dialog — it only records the
                        refund in MyScope, cancels the booking, releases inventory, and notifies the buyer. If you
                        haven&apos;t refunded on Dialog&apos;s side yet, do that first — otherwise the buyer never gets their money.
                        <div className="mt-2 font-mono text-[11px] text-amber-800 dark:text-amber-200">
                          {target.gateway_reference || "(no transaction id on file)"}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg bg-primary/5 p-3 text-xs text-muted-foreground">
                        This calls Dialog&apos;s refund API directly — the buyer&apos;s card will actually be refunded when you confirm.
                      </div>
                    )}
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={manualMode}
                        onChange={(e) => setManualMode(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-input"
                      />
                      I already refunded this manually on Dialog&apos;s dashboard
                    </label>
                  </>
                )}

                {(target.provider === "koko" || manualMode) && (
                  <div>
                    <label htmlFor="refund-amount" className="mb-1.5 block text-sm font-medium text-foreground">
                      Amount actually refunded
                    </label>
                    <input
                      id="refund-amount"
                      type="number"
                      min={0}
                      max={Number(target.amount)}
                      step="0.01"
                      value={amountText}
                      onChange={(e) => setAmountText(e.target.value)}
                      className="w-full rounded-lg bg-muted px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Defaults to the full {formatLkr(target.amount)}. Lower this if you only sent back part of it —
                      the booking still gets fully cancelled either way, only the recorded/emailed amount changes.
                    </p>
                  </div>
                )}

                <div>
                  <label htmlFor="refund-reason" className="mb-1.5 block text-sm font-medium text-foreground">Reason</label>
                  <textarea
                    id="refund-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={3}
                    className="w-full resize-none rounded-lg bg-muted px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
                    placeholder="Why is this being refunded?"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeAction}
                    disabled={submitting}
                    className="rounded-lg bg-muted px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={submit}
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
                  >
                    <Banknote className="h-4 w-4" />
                    {submitting
                      ? "Processing…"
                      : target.provider === "koko" || manualMode
                        ? "Confirm refunded"
                        : "Process refund"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </AdminLayout>
    </ProtectedRoute>
  )
}
