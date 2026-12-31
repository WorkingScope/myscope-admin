"use client"

// Admin shop-product review queue. Organizers submit products for review
// (draft → pending_review); this page lets admins scan the queue and open
// each one to approve (→ published/live) or reject (→ rejected, with a
// reason the organizer sees). Defaults to the pending tab since that's the
// actionable work; other statuses are viewable via the filter.

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ProtectedRoute } from "@/components/auth/ProtectedRoute"
import { AdminLayout } from "@/components/layout/AdminLayout"
import { useAuth } from "@/contexts/auth-context"
import { PageLoader } from "@/components/ui/loading"
import { ErrorMessage, EmptyState } from "@/components/ui/error-message"
import { adminAPI } from "@/lib/apiEndpoints"
import toast from "react-hot-toast"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Clock, Eye, EyeOff, ImageIcon, Search, ShoppingBag } from "lucide-react"

type ProductStatus = "draft" | "pending_review" | "published" | "sold_out" | "rejected" | "archived"

interface AdminProduct {
  id: string
  title: string
  product_type: "event_product" | "shop_product"
  price: number | string
  currency: string
  stock_quantity: number
  images: string[]
  category: string | null
  status: ProductStatus
  delisted: boolean
  submitted_at: string | null
  created_at: string
  organizer: { id: string; name: string; email: string } | null
  event: { id: string; title: string } | null
}

const STATUS_META: Record<ProductStatus, { label: string; className: string }> = {
  draft:          { label: "Draft",     className: "bg-muted text-muted-foreground" },
  pending_review: { label: "In review", className: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  published:      { label: "Live",      className: "bg-green-500/15 text-green-700 dark:text-green-300" },
  sold_out:       { label: "Sold out",  className: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  rejected:       { label: "Rejected",  className: "bg-red-500/15 text-red-700 dark:text-red-300" },
  archived:       { label: "Archived",  className: "bg-gray-500/15 text-gray-600 dark:text-gray-400" },
}

const FILTERS: Array<{ value: "pending_review" | "all" | ProductStatus; label: string }> = [
  { value: "pending_review", label: "In review" },
  { value: "published",      label: "Live" },
  { value: "rejected",       label: "Rejected" },
  { value: "draft",          label: "Drafts" },
  { value: "all",            label: "All" },
]

function formatMoney(amount: number | string, currency = "LKR") {
  const n = typeof amount === "number" ? amount : Number(amount)
  if (!Number.isFinite(n)) return `${currency} —`
  return `${currency} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDate(iso: string | null) {
  if (!iso) return "—"
  try {
    return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
  } catch {
    return iso
  }
}

export default function ShopProductsReviewPage() {
  const { user } = useAuth()
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [pendingCount, setPendingCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"pending_review" | "all" | ProductStatus>("pending_review")

  const load = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const [listRes, summaryRes] = await Promise.all([
        adminAPI.getShopProducts(statusFilter === "all" ? { limit: 300 } : { status: statusFilter as ProductStatus, limit: 300 }),
        adminAPI.getShopProductsSummary(),
      ])
      setProducts(listRes.data?.data?.products || [])
      setPendingCount(summaryRes.data?.data?.pending_review ?? 0)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load products"
      setError(msg)
    } finally {
      setLoading(false)
    }
  }, [statusFilter])

  useEffect(() => { load() }, [load])

  const handleToggleDelist = async (product: AdminProduct) => {
    const next = !product.delisted
    // Optimistic update so the button flips instantly.
    setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, delisted: next } : p)))
    try {
      await adminAPI.setShopProductDelisted(product.id, next)
      toast.success(next ? "Product hidden from public listings" : "Product visible in listings again")
    } catch (err: unknown) {
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, delisted: !next } : p)))
      const msg = err instanceof Error ? err.message : "Failed to update visibility"
      toast.error(msg)
    }
  }

  const filtered = useMemo(() => {
    if (!search.trim()) return products
    const q = search.trim().toLowerCase()
    return products.filter((p) =>
      p.title.toLowerCase().includes(q) ||
      p.organizer?.name?.toLowerCase().includes(q) ||
      p.organizer?.email?.toLowerCase().includes(q) ||
      p.category?.toLowerCase().includes(q),
    )
  }, [products, search])

  if (loading) {
    return (
      <ProtectedRoute requiredRoles={["superadmin", "event-manager", "content-manager"]}>
        <AdminLayout user={user || undefined}><PageLoader /></AdminLayout>
      </ProtectedRoute>
    )
  }

  return (
    <ProtectedRoute requiredRoles={["superadmin", "event-manager", "content-manager"]}>
      <AdminLayout user={user || undefined}>
        <div className="space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Shop Products</h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Review organizer products before they go live. Approve to publish, or reject with a reason.
                </p>
              </div>
            </div>
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-sm font-medium text-amber-700 dark:text-amber-300">
                <Clock className="h-4 w-4" />
                {pendingCount} awaiting review
              </span>
            )}
          </header>

          {error && <ErrorMessage message={error} onRetry={load} />}

          <div className="rounded-2xl bg-card p-3 shadow-sm dark:ring-1 dark:ring-white/10">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative max-w-sm flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  placeholder="Search by product, organizer or category…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 w-full rounded-lg bg-muted pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="flex flex-wrap gap-1 rounded-xl bg-muted p-1">
                {FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setStatusFilter(f.value)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      statusFilter === f.value
                        ? "bg-card text-primary shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="Nothing here"
              description={statusFilter === "pending_review" ? "No products are awaiting review." : "No products match this view."}
            />
          ) : (
            <div className="overflow-hidden rounded-2xl bg-card shadow-sm dark:ring-1 dark:ring-white/10">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Organizer</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Stock</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Visibility</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((p) => {
                    const cover = Array.isArray(p.images) && p.images[0]
                    const meta = STATUS_META[p.status]
                    return (
                      <TableRow key={p.id}>
                        <TableCell>
                          <Link href={`/shop-products/${p.id}`} className="group flex items-center gap-3">
                            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-muted">
                              {cover ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={cover} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <ImageIcon className="h-full w-full p-3 text-muted-foreground" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-medium text-foreground group-hover:text-primary">{p.title}</div>
                              <div className="text-xs text-muted-foreground">
                                {p.product_type === "event_product" ? "Event product" : "Shop product"}
                                {p.category ? ` · ${p.category}` : ""}
                              </div>
                            </div>
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="text-foreground">{p.organizer?.name ?? "—"}</div>
                          <div className="text-xs text-muted-foreground">{p.organizer?.email}</div>
                        </TableCell>
                        <TableCell className="text-foreground">{formatMoney(p.price, p.currency)}</TableCell>
                        <TableCell className="text-muted-foreground">{p.stock_quantity}</TableCell>
                        <TableCell className="text-muted-foreground">{formatDate(p.submitted_at ?? p.created_at)}</TableCell>
                        <TableCell>
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.className}`}>
                            {meta.label}
                          </span>
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => handleToggleDelist(p)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                              p.delisted
                                ? "bg-slate-500/15 text-slate-600 hover:bg-slate-500/25 dark:text-slate-300"
                                : "bg-muted text-muted-foreground hover:bg-muted/70"
                            }`}
                            title={p.delisted ? "Hidden from public listings — click to show" : "Hide from public listings (direct link still works)"}
                          >
                            {p.delisted ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                            {p.delisted ? "Hidden" : "Hide"}
                          </button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </AdminLayout>
    </ProtectedRoute>
  )
}
