"use client"

// Admin shop-product detail + review actions. Reached from the review queue.
// Superadmin/event-manager/content-manager can approve (→ published) or
// reject (→ rejected, with a required reason the organizer sees on their
// product page).

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ProtectedRoute } from "@/components/auth/ProtectedRoute"
import { AdminLayout } from "@/components/layout/AdminLayout"
import { useAuth } from "@/contexts/auth-context"
import { PageLoader } from "@/components/ui/loading"
import { adminAPI } from "@/lib/apiEndpoints"
import toast from "react-hot-toast"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  AlertCircle, AlertTriangle, ArrowLeft, Archive, CheckCircle, Clock, CreditCard, ExternalLink, ImageIcon,
  Loader2, Mail, MapPin, Package, Percent, RotateCcw, Tag, Trash2, Truck, User, Wallet, WalletMinimal, XCircle,
} from "lucide-react"

type ProductStatus = "draft" | "pending_review" | "published" | "sold_out" | "rejected" | "archived"

interface AdminProduct {
  id: string
  title: string
  description: string | null
  product_type: "event_product" | "shop_product"
  event_id: string | null
  // 'product' — single SKU, price/stock_quantity below are the real fields.
  // 'merch'   — sold as variants (see `variants` on the detail response);
  //             price/stock_quantity here are only a rollup (MIN/SUM).
  kind: "product" | "merch"
  price: number | string
  currency: string
  stock_quantity: number
  fulfillment: "shipping" | "pickup" | "both"
  pickup_location: string | null
  pickup_location_url: string | null
  images: string[]
  category: string | null
  status: ProductStatus
  // Admin-controlled toggle for the 2% customer-paid convenience fee.
  // Default true (fee ON), same as events. Absent on pre-migration rows.
  convenience_fee_enabled?: boolean
  // Admin-controlled toggle for the Koko BNPL payment option, on top of the
  // global Koko feature flag. Default true. Absent on pre-migration rows.
  koko_enabled?: boolean
  // Admin-only fee overrides. null/absent = use the platform-wide default.
  // convenience_fee_pct: charged to the buyer (ignored if the toggle above
  // is off). platform_fee_pct: deducted from the organizer's payout.
  convenience_fee_pct?: number | null
  platform_fee_pct?: number | null
  rejection_reason: string | null
  submitted_at: string | null
  reviewed_at: string | null
  approved_at: string | null
  created_at: string
  organizer: { id: string; name: string; email: string } | null
  event: { id: string; title: string } | null
}

interface ProductVariant {
  id: string
  size: string | null
  color: string | null
  price: number | string
  stock_quantity: number
}

const STATUS_META: Record<ProductStatus, { label: string; className: string }> = {
  draft:          { label: "Draft",     className: "bg-muted text-muted-foreground" },
  pending_review: { label: "In review", className: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  published:      { label: "Live",      className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  sold_out:       { label: "Sold out",  className: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  rejected:       { label: "Rejected",  className: "bg-destructive/10 text-destructive" },
  archived:       { label: "Archived",  className: "bg-muted text-muted-foreground" },
}

const FULFILLMENT_LABEL: Record<string, string> = {
  shipping: "Shipping",
  pickup:   "Pickup",
  both:     "Shipping or pickup",
}

function formatMoney(amount: number | string, currency = "LKR") {
  const n = typeof amount === "number" ? amount : Number(amount)
  if (!Number.isFinite(n)) return `${currency} —`
  return `${currency} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL || "https://www.myscope.lk"

export default function AdminShopProductDetailPage() {
  const { user } = useAuth()
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params?.id

  const [product, setProduct] = useState<AdminProduct | null>(null)
  const [variants, setVariants] = useState<ProductVariant[]>([])
  const [unitsSold, setUnitsSold] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [acting, setActing] = useState(false)
  const [showReject, setShowReject] = useState(false)
  const [rejectReason, setRejectReason] = useState("")
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Optional fee overrides, settable at the moment of approval — percentage
  // strings like "3.5" (not fractions) for a friendlier input; converted to
  // a 0-1 fraction on submit. Blank = leave unset (platform default).
  const [approveFeePctInput, setApproveFeePctInput] = useState("")
  const [approvePlatformFeePctInput, setApprovePlatformFeePctInput] = useState("")

  // Same two overrides, editable any time after approval — seeded from the
  // loaded product, independent "Set" buttons per field.
  const [feePctInput, setFeePctInput] = useState("")
  const [savingFeePct, setSavingFeePct] = useState(false)
  const [platformFeePctInput, setPlatformFeePctInput] = useState("")
  const [savingPlatformFeePct, setSavingPlatformFeePct] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    try {
      setLoading(true)
      setError(null)
      const res = await adminAPI.getShopProductById(id)
      const p = res.data?.data?.product ?? null
      setProduct(p)
      setVariants(res.data?.data?.variants ?? [])
      setUnitsSold(res.data?.data?.units_sold ?? 0)
      setFeePctInput(p?.convenience_fee_pct != null ? String(p.convenience_fee_pct * 100) : "")
      setPlatformFeePctInput(p?.platform_fee_pct != null ? String(p.platform_fee_pct * 100) : "")
    } catch (err: any) {
      setError(err?.response?.data?.message || "Failed to load product")
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  const approve = async () => {
    if (!product) return
    // Blank input = leave unset (platform default); "3.5" -> 0.035.
    const convFee = approveFeePctInput.trim() === "" ? undefined : Number(approveFeePctInput) / 100
    const platFee = approvePlatformFeePctInput.trim() === "" ? undefined : Number(approvePlatformFeePctInput) / 100
    if (convFee !== undefined && (!Number.isFinite(convFee) || convFee < 0 || convFee > 1)) {
      toast.error("Convenience fee % must be a number between 0 and 100.")
      return
    }
    if (platFee !== undefined && (!Number.isFinite(platFee) || platFee < 0 || platFee > 1)) {
      toast.error("Platform fee % must be a number between 0 and 100.")
      return
    }
    setActing(true)
    try {
      await adminAPI.approveShopProduct(product.id, {
        ...(convFee !== undefined ? { convenience_fee_pct: convFee } : {}),
        ...(platFee !== undefined ? { platform_fee_pct: platFee } : {}),
      })
      toast.success("Product approved — now live in the shop.")
      load()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to approve product")
    } finally {
      setActing(false)
    }
  }

  const reject = async () => {
    if (!product || !rejectReason.trim()) return
    setActing(true)
    try {
      await adminAPI.rejectShopProduct(product.id, rejectReason.trim())
      toast.success("Product rejected. The organizer can edit and resubmit.")
      setShowReject(false)
      setRejectReason("")
      load()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to reject product")
    } finally {
      setActing(false)
    }
  }

  const archive = async () => {
    if (!product) return
    setActing(true)
    try {
      await adminAPI.archiveShopProduct(product.id)
      toast.success("Product archived — hidden from the public shop.")
      load()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to archive product")
    } finally {
      setActing(false)
    }
  }

  const restore = async () => {
    if (!product) return
    setActing(true)
    try {
      await adminAPI.restoreShopProduct(product.id)
      toast.success("Product restored to draft.")
      load()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to restore product")
    } finally {
      setActing(false)
    }
  }

  // Per-product convenience-fee override. Only affects NEW orders placed
  // for this product from now on — see PATCH /admin/shop-products/:id/convenience-fee.
  const toggleConvenienceFee = async () => {
    if (!product) return
    const nextEnabled = product.convenience_fee_enabled === false
    setActing(true)
    try {
      await adminAPI.setShopProductConvenienceFee(product.id, nextEnabled)
      toast.success(nextEnabled ? "Convenience fee enabled." : "Convenience fee disabled.")
      load()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to update convenience fee")
    } finally {
      setActing(false)
    }
  }

  // Per-product convenience-fee PERCENTAGE override, on top of the on/off
  // toggle above. Blank input clears the override (back to platform default).
  const saveFeePct = async () => {
    if (!product) return
    const trimmed = feePctInput.trim()
    let pct: number | null = trimmed === "" ? null : Number(trimmed) / 100
    if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 1)) {
      toast.error("Must be a number between 0 and 100.")
      return
    }
    setSavingFeePct(true)
    try {
      await adminAPI.setShopProductConvenienceFeePct(product.id, pct)
      toast.success(pct === null ? "Convenience fee reset to platform default." : `Convenience fee set to ${trimmed}%.`)
      load()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to update convenience fee %")
    } finally {
      setSavingFeePct(false)
    }
  }

  // Per-product PAYOUT platform-fee percentage override — deducted from the
  // organizer's payout, not charged to the buyer. Blank clears the override.
  const savePlatformFeePct = async () => {
    if (!product) return
    const trimmed = platformFeePctInput.trim()
    let pct: number | null = trimmed === "" ? null : Number(trimmed) / 100
    if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 1)) {
      toast.error("Must be a number between 0 and 100.")
      return
    }
    setSavingPlatformFeePct(true)
    try {
      await adminAPI.setShopProductPlatformFeePct(product.id, pct)
      toast.success(pct === null ? "Platform fee reset to platform default." : `Platform fee set to ${trimmed}%.`)
      load()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to update platform fee %")
    } finally {
      setSavingPlatformFeePct(false)
    }
  }

  // Per-product Koko (BNPL) override — on top of the global Koko feature
  // flag. Only affects NEW orders placed for this product from now on — see
  // PATCH /admin/shop-products/:id/koko.
  const toggleKoko = async () => {
    if (!product) return
    const nextEnabled = product.koko_enabled === false
    setActing(true)
    try {
      await adminAPI.setShopProductKoko(product.id, nextEnabled)
      toast.success(nextEnabled ? "Koko payment enabled." : "Koko payment disabled.")
      load()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to update Koko")
    } finally {
      setActing(false)
    }
  }

  const deletePermanently = async () => {
    if (!product) return
    setDeleting(true)
    try {
      await adminAPI.deleteShopProductPermanently(product.id)
      toast.success("Product permanently deleted.")
      router.push("/shop-products")
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to delete product")
      setShowDeleteModal(false)
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <ProtectedRoute requiredRoles={["superadmin", "event-manager", "content-manager"]}>
        <AdminLayout user={user || undefined}><PageLoader /></AdminLayout>
      </ProtectedRoute>
    )
  }

  if (error || !product) {
    return (
      <ProtectedRoute requiredRoles={["superadmin", "event-manager", "content-manager"]}>
        <AdminLayout user={user || undefined}>
          <div className="flex flex-col items-center gap-4 py-24 text-center">
            <AlertCircle className="h-10 w-10 text-destructive" />
            <h2 className="text-xl font-semibold">Product not found</h2>
            <p className="text-muted-foreground">{error}</p>
            <Link href="/shop-products" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              <ArrowLeft className="h-4 w-4" /> Back to products
            </Link>
          </div>
        </AdminLayout>
      </ProtectedRoute>
    )
  }

  const meta = STATUS_META[product.status]
  const isPending = product.status === "pending_review"

  return (
    <ProtectedRoute requiredRoles={["superadmin", "event-manager", "content-manager"]}>
      <AdminLayout user={user || undefined}>
        <div className="max-w-4xl space-y-6">
          <Link href="/shop-products" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back to products
          </Link>

          {/* Header */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{product.title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-semibold ${meta.className}`}>
                  {meta.label}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-0.5 text-xs font-medium text-muted-foreground">
                  {product.product_type === "event_product" ? "Event product" : "Shop product"}
                </span>
                {product.category && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-0.5 text-xs font-medium text-muted-foreground">
                    <Tag className="h-3 w-3" />{product.category}
                  </span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {isPending && (
                <>
                  <button
                    type="button"
                    onClick={approve}
                    disabled={acting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReject(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-destructive/10 px-4 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/20"
                  >
                    <XCircle className="h-4 w-4" /> Reject
                  </button>
                </>
              )}
              {product.status === "published" && (
                <a
                  href={`${WEB_URL}/shop/${product.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/70"
                >
                  View public <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* Rejection reason (if previously rejected) */}
          {product.status === "rejected" && product.rejection_reason && (
            <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Rejection reason</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{product.rejection_reason}</p>
              </div>
            </div>
          )}

          {/* Images */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {product.images.length > 0 ? (
              product.images.map((src, i) => (
                <div key={i} className="aspect-square overflow-hidden rounded-lg bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`${product.title} ${i + 1}`} className="h-full w-full object-cover" />
                </div>
              ))
            ) : (
              <div className="col-span-2 flex aspect-video items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground sm:col-span-4">
                <ImageIcon className="h-8 w-8" />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Description + fulfillment */}
            <div className="space-y-6 lg:col-span-2">
              <Section title="Description">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                  {product.description || "No description provided."}
                </p>
              </Section>

              <Section title="Fulfillment">
                <div className="space-y-3">
                  <InfoRow icon={Truck} label="Method">{FULFILLMENT_LABEL[product.fulfillment] ?? product.fulfillment}</InfoRow>
                  {product.pickup_location && (
                    <InfoRow icon={MapPin} label="Pickup">{product.pickup_location}</InfoRow>
                  )}
                  {product.pickup_location_url && (
                    <a href={product.pickup_location_url} target="_blank" rel="noopener noreferrer"
                       className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                      Map link <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {product.event && (
                    <InfoRow icon={Tag} label="Event">{product.event.title}</InfoRow>
                  )}
                </div>
              </Section>

              {product.organizer && (
                <Section title="Organizer">
                  <div className="space-y-3">
                    <InfoRow icon={User} label="Name">{product.organizer.name}</InfoRow>
                    <InfoRow icon={Mail} label="Email"><span className="truncate">{product.organizer.email}</span></InfoRow>
                  </div>
                </Section>
              )}

              {/* Merch: price/stock on the product row are only a rollup
                  (MIN/SUM across variants) — review the real per-variant
                  breakdown here instead, same read-only list treatment as
                  event ticket types get on the event detail page. */}
              {product.kind === "merch" && (
                <Section title={`Variants (${variants.length})`}>
                  {variants.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No variants added yet.</p>
                  ) : (
                    <div className="divide-y divide-border">
                      {variants.map((v) => {
                        const label = [v.size, v.color].filter(Boolean).join(" / ") || "Default"
                        return (
                          <div key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                            <span className="font-medium text-foreground">{label}</span>
                            <span className="flex items-center gap-4 text-muted-foreground">
                              <span>{formatMoney(v.price, product.currency)}</span>
                              <span className="inline-flex items-center gap-1">
                                <Package className="h-3.5 w-3.5" />
                                {v.stock_quantity}
                              </span>
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </Section>
              )}
            </div>

            {/* Facts sidebar */}
            <div className="space-y-4 lg:col-span-1">
              <div className="rounded-2xl bg-card p-5 shadow-sm dark:ring-1 dark:ring-white/10 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Product info</h3>
                <InfoRow icon={Tag} label="Price">
                  {product.kind === "merch" && "From "}
                  {formatMoney(product.price, product.currency)}
                </InfoRow>
                <InfoRow icon={Package} label="Stock">{product.stock_quantity}</InfoRow>
                <InfoRow icon={Package} label="Sold">{unitsSold}</InfoRow>
                <InfoRow icon={Clock} label="Submitted">
                  {product.submitted_at ? new Date(product.submitted_at).toLocaleString() : "—"}
                </InfoRow>
                {product.approved_at && (
                  <InfoRow icon={CheckCircle} label="Approved">
                    {new Date(product.approved_at).toLocaleDateString()}
                  </InfoRow>
                )}
              </div>

              {/* Housekeeping — same archive/restore/delete controls the
                  organizer has on their own listing, usable here on any
                  organizer's product. */}
              <div className="rounded-2xl bg-card p-5 shadow-sm dark:ring-1 dark:ring-white/10 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Manage listing</h3>
                {/* Per-product convenience fee toggle. Default state is ON —
                    button text reflects whether the next click turns it off
                    (currently on) or on (currently off). Forward-only:
                    changes only affect new orders. */}
                {product.convenience_fee_enabled === false ? (
                  <button
                    type="button"
                    onClick={toggleConvenienceFee}
                    disabled={acting}
                    title="Convenience fee is OFF for this product — new orders won't be charged. Click to enable."
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500/10 px-4 py-2.5 text-sm font-medium text-amber-600 transition-colors hover:bg-amber-500/15 disabled:opacity-60 dark:text-amber-400"
                  >
                    <Wallet className="h-4 w-4" /> Enable conv. fee
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={toggleConvenienceFee}
                    disabled={acting}
                    title="Convenience fee is ON for this product. Click to disable for new orders."
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-muted px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
                  >
                    <WalletMinimal className="h-4 w-4" /> Disable conv. fee
                  </button>
                )}
                {/* Per-product Koko toggle, same shape as the conv. fee
                    toggle above — on top of the global Koko feature flag. */}
                {product.koko_enabled === false ? (
                  <button
                    type="button"
                    onClick={toggleKoko}
                    disabled={acting}
                    title="Koko payment is OFF for this product. Click to enable."
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500/10 px-4 py-2.5 text-sm font-medium text-amber-600 transition-colors hover:bg-amber-500/15 disabled:opacity-60 dark:text-amber-400"
                  >
                    <CreditCard className="h-4 w-4" /> Enable Koko
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={toggleKoko}
                    disabled={acting}
                    title="Koko payment is ON for this product (subject to the global Koko switch). Click to disable."
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-muted px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" /> Disable Koko
                  </button>
                )}

                {/* Fee percentage overrides — independent of the on/off
                    toggles above. Blank + Set clears back to the platform
                    default. convenience fee = buyer-paid; platform fee =
                    deducted from the organizer's payout. */}
                <div className="space-y-1.5 border-t border-border pt-3">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Percent className="h-3.5 w-3.5" /> Convenience fee override (%)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={feePctInput}
                      onChange={(e) => setFeePctInput(e.target.value)}
                      placeholder="Platform default"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={saveFeePct}
                      disabled={savingFeePct}
                      className="shrink-0 rounded-lg bg-muted px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
                    >
                      {savingFeePct ? "..." : "Set"}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Percent className="h-3.5 w-3.5" /> Platform (payout) fee override (%)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={platformFeePctInput}
                      onChange={(e) => setPlatformFeePctInput(e.target.value)}
                      placeholder="Platform default"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={savePlatformFeePct}
                      disabled={savingPlatformFeePct}
                      className="shrink-0 rounded-lg bg-muted px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
                    >
                      {savingPlatformFeePct ? "..." : "Set"}
                    </button>
                  </div>
                </div>

                {product.status !== "archived" ? (
                  <button
                    type="button"
                    onClick={archive}
                    disabled={acting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-muted px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
                  >
                    {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
                    Archive
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={restore}
                      disabled={acting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-muted px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
                    >
                      {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                      Restore to draft
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDeleteModal(true)}
                      disabled={acting || deleting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-destructive/10 px-4 py-2.5 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-60"
                    >
                      <Trash2 className="h-4 w-4" /> Delete permanently
                    </button>
                  </>
                )}
                <p className="text-[11px] text-center text-muted-foreground">
                  {product.status !== "archived"
                    ? "Hides it from the public shop. Reversible."
                    : "Permanent delete is blocked if this product has any order history."}
                </p>
              </div>

              {isPending && (
                <div className="rounded-2xl bg-card p-5 shadow-sm dark:ring-1 dark:ring-white/10 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Review decision</h3>

                  {/* Optional fee overrides, set at the moment of approval —
                      same effect as setting them afterward in "Manage
                      listing" below, just one less trip. Blank = platform
                      default. */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Percent className="h-3.5 w-3.5" /> Convenience fee % (optional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={approveFeePctInput}
                      onChange={(e) => setApproveFeePctInput(e.target.value)}
                      placeholder="Platform default"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Percent className="h-3.5 w-3.5" /> Platform (payout) fee % (optional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={approvePlatformFeePctInput}
                      onChange={(e) => setApprovePlatformFeePctInput(e.target.value)}
                      placeholder="Platform default"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={approve}
                    disabled={acting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                    Approve &amp; publish
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReject(true)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-destructive/10 px-4 py-2.5 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/20"
                  >
                    <XCircle className="h-4 w-4" /> Reject
                  </button>
                  <p className="text-[11px] text-center text-muted-foreground">
                    Approving publishes it to the public shop immediately.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Reject dialog */}
        <AlertDialog open={showReject} onOpenChange={(open) => { if (!open) { setShowReject(false); setRejectReason("") } }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Reject product</AlertDialogTitle>
              <AlertDialogDescription>
                The organizer sees this reason and can edit &amp; resubmit.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <label htmlFor="reject-reason" className="mb-1.5 mt-3 block text-sm font-medium text-foreground">
              Reason <span className="text-destructive">*</span>
            </label>
            <textarea
              id="reject-reason"
              rows={4}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Product images are low quality, or the description is incomplete…"
              className="w-full resize-none rounded-lg bg-muted px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => { setShowReject(false); setRejectReason("") }}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={acting || !rejectReason.trim()}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={(e) => { e.preventDefault(); reject() }}
              >
                {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm rejection"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Delete-permanently confirm dialog */}
        <AlertDialog open={showDeleteModal} onOpenChange={(open) => { if (!open) setShowDeleteModal(false) }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete permanently?</AlertDialogTitle>
              <AlertDialogDescription>
                <span className="font-semibold text-foreground">&ldquo;{product.title}&rdquo;</span> will be
                removed for good — this can&apos;t be undone. Blocked automatically if it has order history.
                The organizer will be notified.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setShowDeleteModal(false)}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={deleting}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={(e) => { e.preventDefault(); deletePermanently() }}
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete permanently"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </AdminLayout>
    </ProtectedRoute>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-card p-5 shadow-sm dark:ring-1 dark:ring-white/10">
      <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {children}
    </div>
  )
}

function InfoRow({ icon: Icon, label, children }: { icon: React.ElementType; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 font-medium text-foreground">{children}</span>
    </div>
  )
}
