"use client"

import { useState, useEffect } from "react"
import { ProtectedRoute } from "@/components/auth/ProtectedRoute"
import { AdminLayout } from "@/components/layout/AdminLayout"
import { useAuth } from "@/contexts/auth-context"
import { PageLoader } from "@/components/ui/loading"
import { adminMfaAPI } from "@/lib/apiEndpoints"
import toast from "react-hot-toast"
import {
  ShieldCheck,
  ShieldOff,
  Loader2,
  Smartphone,
  Copy,
  Check,
  KeyRound,
  AlertTriangle,
} from "lucide-react"

interface MfaStatus {
  mfaEnabled: boolean
  enrolledAt: string | null
  hasPhone: boolean
  maskedPhone: string | null
}

export default function AccountSecurityPage() {
  const { user: currentUser } = useAuth()
  const [status, setStatus] = useState<MfaStatus | null>(null)
  const [loading, setLoading] = useState(true)

  // Enrollment flow
  const [enrolling, setEnrolling] = useState(false)
  const [sendingCode, setSendingCode] = useState(false)
  const [enrollCode, setEnrollCode] = useState("")
  const [confirming, setConfirming] = useState(false)
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null)

  // Disable flow
  const [disabling, setDisabling] = useState(false)
  const [disableCodeSent, setDisableCodeSent] = useState(false)
  const [disableCode, setDisableCode] = useState("")
  const [disableSubmitting, setDisableSubmitting] = useState(false)

  const fetchStatus = async () => {
    try {
      setLoading(true)
      const res = await adminMfaAPI.status()
      setStatus(res.data.data as MfaStatus)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to load MFA status")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchStatus()
  }, [])

  const startEnrollment = async () => {
    setEnrolling(true)
    setSendingCode(true)
    const loadingToast = toast.loading("Sending code…")
    try {
      await adminMfaAPI.sendCode()
      toast.success("Code sent.", { id: loadingToast })
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not send code", { id: loadingToast })
      setEnrolling(false)
    } finally {
      setSendingCode(false)
    }
  }

  const resendEnrollCode = async () => {
    setSendingCode(true)
    const loadingToast = toast.loading("Resending code…")
    try {
      await adminMfaAPI.sendCode()
      toast.success("Code resent.", { id: loadingToast })
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not resend code", { id: loadingToast })
    } finally {
      setSendingCode(false)
    }
  }

  const confirmEnrollment = async () => {
    if (enrollCode.trim().length < 6) return
    setConfirming(true)
    const loadingToast = toast.loading("Verifying…")
    try {
      const res = await adminMfaAPI.confirm(enrollCode.trim())
      toast.success("Two-factor authentication enabled.", { id: loadingToast })
      setBackupCodes(res.data.data.backupCodes as string[])
      setEnrollCode("")
      setEnrolling(false)
      fetchStatus()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Incorrect or expired code", { id: loadingToast })
    } finally {
      setConfirming(false)
    }
  }

  const cancelEnrollment = () => {
    setEnrolling(false)
    setEnrollCode("")
  }

  const startDisable = async () => {
    setDisabling(true)
    const loadingToast = toast.loading("Sending code…")
    try {
      await adminMfaAPI.sendCode()
      setDisableCodeSent(true)
      toast.success("Code sent.", { id: loadingToast })
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not send code", { id: loadingToast })
      setDisabling(false)
    }
  }

  const confirmDisable = async () => {
    if (disableCode.trim().length < 6) return
    setDisableSubmitting(true)
    const loadingToast = toast.loading("Disabling…")
    try {
      await adminMfaAPI.disable(disableCode.trim())
      toast.success("Two-factor authentication disabled.", { id: loadingToast })
      setDisabling(false)
      setDisableCodeSent(false)
      setDisableCode("")
      fetchStatus()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Incorrect or expired code", { id: loadingToast })
    } finally {
      setDisableSubmitting(false)
    }
  }

  const cancelDisable = () => {
    setDisabling(false)
    setDisableCodeSent(false)
    setDisableCode("")
  }

  const dismissBackupCodes = () => {
    setBackupCodes(null)
  }

  if (loading) {
    return (
      <ProtectedRoute>
        <AdminLayout user={currentUser || undefined}>
          <PageLoader />
        </AdminLayout>
      </ProtectedRoute>
    )
  }

  return (
    <ProtectedRoute>
      <AdminLayout user={currentUser || undefined}>
        <div className="mx-auto max-w-2xl space-y-6">
          {/* Header */}
          <div className="flex items-center gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Account Security</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Manage two-factor authentication for your own admin account.
              </p>
            </div>
          </div>

          {/* Backup codes reveal — shown once right after enrollment */}
          {backupCodes && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">Save your backup codes</p>
                  <p className="mt-0.5 text-sm text-amber-800/80 dark:text-amber-300/80">
                    Each code can be used once to sign in if you lose access to your phone. They won&rsquo;t be shown again.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {backupCodes.map((code) => (
                      <code
                        key={code}
                        className="rounded-md bg-background px-2 py-1.5 text-center text-xs font-mono text-foreground ring-1 ring-border"
                      >
                        {code}
                      </code>
                    ))}
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <CopyAllButton codes={backupCodes} />
                    <button
                      type="button"
                      onClick={dismissBackupCodes}
                      className="rounded-md px-3 py-1.5 text-sm font-medium text-amber-900 hover:bg-amber-500/20 dark:text-amber-200"
                    >
                      I&rsquo;ve saved these
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Status card */}
          <div className="overflow-hidden rounded-2xl bg-card shadow-sm dark:ring-1 dark:ring-white/10">
            <div className="flex items-center justify-between gap-4 p-5">
              <div className="flex items-start gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                    status?.mfaEnabled ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {status?.mfaEnabled ? <ShieldCheck className="h-5 w-5" /> : <ShieldOff className="h-5 w-5" />}
                </span>
                <div>
                  <p className="font-semibold text-foreground">
                    Two-factor authentication is {status?.mfaEnabled ? "on" : "off"}
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {status?.mfaEnabled
                      ? `A code is sent by SMS to ${status.maskedPhone || "your phone"} each time you sign in.`
                      : "Add a one-time SMS code to your login for extra protection."}
                  </p>
                </div>
              </div>
            </div>

            {!status?.hasPhone && (
              <div className="mx-5 mb-5 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-800 dark:text-amber-300">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0" />
                <span>No phone number on file. Ask a superadmin to add one to your account before enabling 2FA.</span>
              </div>
            )}

            <div className="border-t border-border/60 bg-muted/30 px-5 py-4">
              {!status?.mfaEnabled && !enrolling && (
                <button
                  type="button"
                  onClick={startEnrollment}
                  disabled={!status?.hasPhone || sendingCode}
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                >
                  {sendingCode ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  Enable two-factor authentication
                </button>
              )}

              {enrolling && (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Enter the 6-digit code sent to {status?.maskedPhone || "your phone"}.
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={10}
                      placeholder="123456"
                      value={enrollCode}
                      onChange={(e) => setEnrollCode(e.target.value.replace(/\s/g, ""))}
                      onKeyDown={(e) => { if (e.key === "Enter") confirmEnrollment() }}
                      className="w-full rounded-lg bg-background px-3 py-2 text-center text-sm font-semibold tracking-[0.3em] text-foreground ring-1 ring-border focus:outline-none focus:ring-2 focus:ring-primary/40 sm:w-40"
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={confirmEnrollment}
                        disabled={confirming || enrollCode.trim().length < 6}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                      >
                        {confirming ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEnrollment}
                        className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={resendEnrollCode}
                    disabled={sendingCode}
                    className="text-xs font-medium text-primary hover:underline disabled:opacity-60"
                  >
                    {sendingCode ? "Resending…" : "Resend code"}
                  </button>
                </div>
              )}

              {status?.mfaEnabled && !disabling && (
                <button
                  type="button"
                  onClick={startDisable}
                  className="inline-flex items-center gap-2 rounded-lg bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive transition hover:bg-destructive/20"
                >
                  <ShieldOff className="h-4 w-4" />
                  Disable two-factor authentication
                </button>
              )}

              {disabling && !disableCodeSent && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Sending code…
                </div>
              )}

              {disabling && disableCodeSent && (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Enter the code sent to {status?.maskedPhone || "your phone"} to confirm disabling 2FA.
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={10}
                      placeholder="123456"
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value.replace(/\s/g, ""))}
                      onKeyDown={(e) => { if (e.key === "Enter") confirmDisable() }}
                      className="w-full rounded-lg bg-background px-3 py-2 text-center text-sm font-semibold tracking-[0.3em] text-foreground ring-1 ring-border focus:outline-none focus:ring-2 focus:ring-destructive/40 sm:w-40"
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={confirmDisable}
                        disabled={disableSubmitting || disableCode.trim().length < 6}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition hover:opacity-90 disabled:opacity-50"
                      >
                        {disableSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm disable"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelDisable}
                        className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Info card */}
          <div className="flex items-start gap-3 rounded-2xl bg-card p-5 shadow-sm dark:ring-1 dark:ring-white/10">
            <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Backup codes let you sign in if you lose access to your phone. Each one works only once — if you&rsquo;ve used
              them all, disable and re-enable two-factor authentication to get a fresh set.
            </p>
          </div>
        </div>
      </AdminLayout>
    </ProtectedRoute>
  )
}

function CopyAllButton({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(codes.join("\n"))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex items-center gap-1.5 rounded-md bg-background px-3 py-1.5 text-sm font-medium text-foreground ring-1 ring-border transition hover:bg-muted"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy all"}
    </button>
  )
}
