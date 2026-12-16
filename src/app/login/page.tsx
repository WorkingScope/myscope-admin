"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import toast from "react-hot-toast"
import { useGoogleLogin } from "@react-oauth/google"
import { useAuth } from "@/contexts/auth-context"
import { adminAPI, adminMfaAPI } from "@/lib/apiEndpoints"
import { canAccessRoute } from "@/lib/rbac"
import Image from "next/image"
import { AlertCircle, Loader, ShieldCheck, ArrowLeft } from "lucide-react"
import { useTheme } from "@/components/theme-provider"

const safeRedirectFor = (role: string): string => {
  const saved = localStorage.getItem('redirectAfterLogin')
  localStorage.removeItem('redirectAfterLogin')
  if (saved && canAccessRoute(role, saved)) return saved
  return '/dashboard'
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615Z"/>
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18Z"/>
      <path fill="#FBBC05" d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332Z"/>
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 6.294C4.672 4.167 6.656 3.58 9 3.58Z"/>
    </svg>
  )
}

export default function LoginPage() {
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const { login, isAuthenticated, isLoading: authLoading } = useAuth()
  const { resolvedTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const wordmarkSrc =
    mounted && resolvedTheme === "dark"
      ? "/images/navbar_logo_dark.png"
      : "/images/navbar_logo_light.png"

  // MFA second-step state. mfaToken is the short-lived, scope-narrow JWT the
  // backend hands back instead of a real session when the admin has SMS 2FA
  // enabled — the real session only gets issued once /verify-login succeeds.
  const [mfaToken, setMfaToken] = useState<string | null>(null)
  const [maskedPhone, setMaskedPhone] = useState("")
  const [mfaCode, setMfaCode] = useState("")
  const [mfaSubmitting, setMfaSubmitting] = useState(false)
  const [resending, setResending] = useState(false)

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      router.push('/dashboard')
    }
  }, [isAuthenticated, authLoading, router])

  const completeLogin = (data: { token?: string; user: { id: string; name: string; email: string; role: string } }) => {
    login(data.token ?? 'cookie', {
      id: data.user.id,
      name: data.user.name,
      email: data.user.email,
      role: data.user.role,
    })
    toast.success("Welcome back!")
    setTimeout(() => router.push(safeRedirectFor(data.user.role)), 500)
  }

  const googleSignIn = useGoogleLogin({
    onSuccess: async ({ access_token }) => {
      setError("")
      setLoading(true)
      const loadingToast = toast.loading("Signing in…")
      try {
        const res = await adminAPI.googleLogin(access_token, true)
        const data = res.data

        if (data.mfaRequired) {
          toast.dismiss(loadingToast)
          setMfaToken(data.mfaToken)
          setMaskedPhone(data.maskedPhone || "")
          setLoading(false)
          return
        }

        toast.dismiss(loadingToast)
        completeLogin(data)
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || 'Google login failed'
        toast.error(msg, { id: loadingToast })
        setError(msg)
        setLoading(false)
      }
    },
    onError: () => {
      setError("Google sign-in was cancelled or failed. Try again.")
    },
  })

  const submitMfaCode = async () => {
    if (!mfaToken || mfaCode.trim().length < 6) return
    setMfaSubmitting(true)
    const loadingToast = toast.loading("Verifying…")
    try {
      const res = await adminMfaAPI.verifyLogin(mfaToken, mfaCode.trim())
      toast.dismiss(loadingToast)
      if (res.data.warning) toast(res.data.warning, { icon: "⚠️" })
      completeLogin(res.data)
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Verification failed'
      toast.error(msg, { id: loadingToast })
      setMfaCode("")
      setMfaSubmitting(false)
    }
  }

  const resendCode = async () => {
    if (!mfaToken) return
    setResending(true)
    const loadingToast = toast.loading("Resending code…")
    try {
      const res = await adminMfaAPI.resendLoginCode(mfaToken)
      setMaskedPhone(res.data?.data?.maskedPhone || maskedPhone)
      toast.success("Code resent.", { id: loadingToast })
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not resend code', { id: loadingToast })
    } finally {
      setResending(false)
    }
  }

  const backToSignIn = () => {
    setMfaToken(null)
    setMfaCode("")
    setError("")
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-sm">

        {/* Brand */}
        <div className="mb-8 flex flex-col items-center gap-2">
          <Image
            src={wordmarkSrc}
            alt="MyScope"
            width={275}
            height={80}
            className="h-20 w-auto"
            style={{ width: "auto" }}
            priority
          />
          <p className="text-sm text-muted-foreground">
            {mfaToken ? "Enter your verification code" : "Sign in to access the admin panel"}
          </p>
        </div>

        {/* Card */}
        <div className="rounded-2xl border border-border bg-card p-8 shadow-sm dark:ring-1 dark:ring-white/10">

          {error && (
            <div className="mb-6 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!mfaToken ? (
            <>
              <button
                type="button"
                onClick={() => googleSignIn()}
                disabled={loading}
                className="flex w-full items-center justify-center gap-3 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground shadow-xs transition-colors hover:bg-muted disabled:opacity-60"
              >
                {loading ? <Loader className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
                {loading ? "Signing in…" : "Continue with Google"}
              </button>

              <div className="mt-6 border-t border-border pt-6">
                <p className="text-center text-xs leading-relaxed text-muted-foreground">
                  Only authorized administrators can access this panel. Contact your superadmin to request access.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="mb-5 flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <p className="text-xs text-muted-foreground">
                  We sent a 6-digit code to <span className="font-medium text-foreground">{maskedPhone || "your phone"}</span>.
                </p>
              </div>

              <label htmlFor="mfa-code" className="mb-1.5 block text-xs font-medium text-foreground">
                Verification code
              </label>
              <input
                id="mfa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={10}
                placeholder="123456"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\s/g, ""))}
                onKeyDown={(e) => { if (e.key === "Enter") submitMfaCode() }}
                className="mb-4 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-center text-lg font-semibold tracking-[0.3em] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                autoFocus
              />

              <button
                type="button"
                onClick={submitMfaCode}
                disabled={mfaSubmitting || mfaCode.trim().length < 6}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
              >
                {mfaSubmitting && <Loader className="h-4 w-4 animate-spin" />}
                {mfaSubmitting ? "Verifying…" : "Verify and sign in"}
              </button>

              <div className="mt-4 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={backToSignIn}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-3 w-3" /> Back
                </button>
                <button
                  type="button"
                  onClick={resendCode}
                  disabled={resending}
                  className="text-primary hover:underline disabled:opacity-60"
                >
                  {resending ? "Resending…" : "Resend code"}
                </button>
              </div>

              <p className="mt-4 text-center text-[11px] leading-relaxed text-muted-foreground">
                Lost access to your phone? You can also enter one of your backup recovery codes.
              </p>
            </>
          )}
        </div>

      </div>
    </div>
  )
}
