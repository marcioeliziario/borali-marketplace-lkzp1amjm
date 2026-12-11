import React, { useMemo, useState } from 'react'
import {
  LayoutDashboard,
  Store as StoreIcon,
  Users,
  ShoppingBag,
  Wallet,
  Package,
  Tags,
  MapPin,
  Megaphone,
  MessageSquare,
  ShieldAlert,
  ScrollText,
  Settings,
  Activity,
  Menu,
  Search,
  Download,
  CheckCircle2,
  PauseCircle,
  Building2,
  Tag,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EmptyState } from '@/components/common/EmptyState'
import { PAGE_SIZE, StatusBadge, Pagination, demoBadge } from '@/components/admin/AdminShared'
import { AdminMetricCard } from '@/components/admin/AdminMetricCard'
import { DuesAdminPanel } from '@/components/admin/DuesAdminPanel'

import { AdminOrdersPanel } from '@/components/admin/AdminOrdersPanel'
import { AdminHealthPanel } from '@/components/admin/AdminHealthPanel'
import { AdminCustomersPlaceholder } from '@/components/admin/AdminCustomersPlaceholder'
import {
  AdminCentralCatalogPlaceholder,
  AdminMarketingPlaceholder,
  AdminSupportPlaceholder,
  AdminAdminsPlaceholder,
  AdminSettingsPlaceholder,
} from '@/components/admin/AdminPendingModules'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import pb from '@/lib/pocketbase/client'
import {
  getCities,
  getAllCitiesAdmin,
  getAllStoresAdmin,
  getCategories,
  getAllOrdersAdmin,
  getAllDuesAuditInfo,
  approveStore,
  suspendStore,
  getAuditLogs,
  logAudit,
} from '@/services/adminApi'
import type { City, Store, Category, Order, AuditLog } from '@/types'
import { formatBRL } from '@/lib/catalog'

type AdminModuleId =
  | 'overview'
  | 'stores'
  | 'customers'
  | 'orders'
  | 'finance'
  | 'central-catalog'
  | 'categories'
  | 'cities'
  | 'marketing'
  | 'support'
  | 'admins'
  | 'audit'
  | 'settings'
  | 'health'

interface AdminModule {
  id: AdminModuleId
  label: string
  icon: React.ElementType
  group: 'Gestão' | 'Operação' | 'Plataforma'
  badge?: string
}

const MODULES: AdminModule[] = [
  { id: 'overview', label: 'Visão geral', icon: LayoutDashboard, group: 'Gestão' },
  { id: 'stores', label: 'Estabelecimentos', icon: StoreIcon, group: 'Gestão' },
  { id: 'customers', label: 'Clientes', icon: Users, group: 'Gestão' },
  { id: 'orders', label: 'Pedidos', icon: ShoppingBag, group: 'Gestão' },
  { id: 'finance', label: 'Financeiro e mensalidades', icon: Wallet, group: 'Gestão' },
  { id: 'central-catalog', label: 'Catálogo central', icon: Package, group: 'Operação' },
  { id: 'categories', label: 'Categorias', icon: Tags, group: 'Operação' },
  { id: 'cities', label: 'Cidades', icon: MapPin, group: 'Operação' },
  { id: 'marketing', label: 'Marketing e banners', icon: Megaphone, group: 'Operação' },
  { id: 'support', label: 'Atendimento', icon: MessageSquare, group: 'Operação' },
  { id: 'admins', label: 'Administradores', icon: ShieldAlert, group: 'Plataforma' },
  { id: 'audit', label: 'Auditoria', icon: ScrollText, group: 'Plataforma' },
  { id: 'settings', label: 'Configurações', icon: Settings, group: 'Plataforma' },
  { id: 'health', label: 'Saúde operacional', icon: Activity, group: 'Plataforma' },
]

export const AdminDashboard: React.FC = () => {
  const { toast } = useToast()
  const [activeModule, setActiveModule] = useState<AdminModuleId>('overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // Dados reais
  const [cities, setCities] = useState<City[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [duesSummary, setDuesSummary] = useState<{
    total: number
    pending: number
    paid: number
    overdue: number
    cancelled: number
    postponed: number
  } | null>(null)
  const [auditRows, setAuditRows] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null)
  const [backendLatencyMs, setBackendLatencyMs] = useState<number | null>(null)

  // Filtros — estabelecimentos
  const [storeQuery, setStoreQuery] = useState('')
  const [storeStatusFilter, setStoreStatusFilter] = useState('all')
  const [storePage, setStorePage] = useState(1)

  // Filtros — auditoria
  const [auditQuery, setAuditQuery] = useState('')
  const [auditActionFilter, setAuditActionFilter] = useState('all')
  const [auditRoleFilter, setAuditRoleFilter] = useState('all')
  const [auditPage, setAuditPage] = useState(1)

  const loadCore = React.useCallback(async () => {
    setLoading(true)
    try {
      const [allCities, catRows, orderRows, allStores, auditLogs] = await Promise.all([
        getAllCitiesAdmin(),
        getCategories(),
        getAllOrdersAdmin(),
        getAllStoresAdmin(),
        getAuditLogs(),
      ])
      setCities(allCities)
      setCategories(catRows)
      setOrders(orderRows)
      setStores(allStores)
      setAuditRows(auditLogs)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados da plataforma',
        description: err?.message,
      })
    } finally {
      setLoading(false)
    }
  }, [toast])

  React.useEffect(() => {
    loadCore()
    getAllDuesAuditInfo()
      .then(setDuesSummary)
      .catch(() => setDuesSummary(null))
    getBackendPing()
  }, [loadCore])

  async function getBackendPing() {
    setBackendOnline(null)
    const started = performance.now()
    try {
      await pb.collection('cities').getList(1, 1)
      setBackendLatencyMs(Math.round(performance.now() - started))
      setBackendOnline(true)
    } catch {
      setBackendLatencyMs(null)
      setBackendOnline(false)
    }
  }

  /** Última execução REAL do ciclo diário de mensalidades (audit_log). */
  const lastDuesCronLog = useMemo(() => {
    return (
      auditRows.find(
        (r) => r.action === 'dues.cycle' || r.action === 'dues_cycle' || r.action === 'cron.dues',
      ) ?? null
    )
  }, [auditRows])

  const refreshStores = React.useCallback(async () => {
    await loadCore()
  }, [loadCore])

  const handleApprove = async (store: Store) => {
    try {
      await approveStore(store.id)
      logAudit('store.approve', 'stores', store.id, { name: store.name })
      toast({ title: 'Estabelecimento aprovado', description: store.name })
      await refreshStores()
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erro ao aprovar', description: err?.message })
    }
  }

  const handleSuspend = async (store: Store) => {
    try {
      await suspendStore(store.id)
      logAudit('store.suspend', 'stores', store.id, { name: store.name })
      toast({ title: 'Estabelecimento suspenso', description: store.name })
      await refreshStores()
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erro ao suspender', description: err?.message })
    }
  }

  // ---- Estabelecimentos: filtro + paginação + CSV ----
  const filteredStores = useMemo(() => {
    const q = storeQuery.trim().toLowerCase()
    return stores.filter((s) => {
      if (storeStatusFilter !== 'all' && s.status !== storeStatusFilter) return false
      if (!q) return true
      return (
        s.name?.toLowerCase().includes(q) ||
        s.description?.toLowerCase().includes(q) ||
        s.expand?.city_id?.name?.toLowerCase().includes(q)
      )
    })
  }, [stores, storeQuery, storeStatusFilter])

  const storePages = Math.max(1, Math.ceil(filteredStores.length / PAGE_SIZE))
  const safeStorePage = Math.min(storePage, storePages)
  const visibleStores = filteredStores.slice(
    (safeStorePage - 1) * PAGE_SIZE,
    safeStorePage * PAGE_SIZE,
  )

  const exportStoresCsv = () => {
    const header = ['Nome', 'Cidade', 'Status', 'Demonstrativo', 'Criado em']
    const lines = filteredStores.map((s) =>
      [
        s.name,
        s.expand?.city_id?.name || s.city_id,
        s.status,
        s.is_demo ? 'sim' : 'não',
        s.created || '',
      ]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(';'),
    )
    const csv = '\uFEFF' + [header.join(';'), ...lines].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `estabelecimentos-borali-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // ---- Auditoria: filtro + paginação ----
  const auditActions = useMemo(
    () => Array.from(new Set(auditRows.map((r) => r.action).filter(Boolean))).sort(),
    [auditRows],
  )
  const auditRoles = useMemo(
    () => Array.from(new Set(auditRows.map((r) => r.role).filter(Boolean))).sort(),
    [auditRows],
  )
  const filteredAudit = useMemo(() => {
    const q = auditQuery.trim().toLowerCase()
    return auditRows.filter((r) => {
      if (auditActionFilter !== 'all' && r.action !== auditActionFilter) return false
      if (auditRoleFilter !== 'all' && r.role !== auditRoleFilter) return false
      if (!q) return true
      return (
        r.action?.toLowerCase().includes(q) ||
        r.user_email?.toLowerCase().includes(q) ||
        r.collection?.toLowerCase().includes(q) ||
        r.record_id?.toLowerCase().includes(q)
      )
    })
  }, [auditRows, auditQuery, auditActionFilter, auditRoleFilter])
  const auditPages = Math.max(1, Math.ceil(filteredAudit.length / PAGE_SIZE))
  const safeAuditPage = Math.min(auditPage, auditPages)
  const visibleAudit = filteredAudit.slice(
    (safeAuditPage - 1) * PAGE_SIZE,
    safeAuditPage * PAGE_SIZE,
  )

  if (loading) {
    return (
      <div className="p-10 text-center text-slate-400 text-sm">Carregando central de gestão…</div>
    )
  }

  const activeStores = stores.filter((s) => s.status === 'approved').length
  const suspendedStores = stores.filter((s) => s.status === 'suspended').length
  const demoStores = stores.filter((s) => s.is_demo).length

  const renderModule = () => {
    switch (activeModule) {
      case 'overview':
        return <OverviewModule />
      case 'stores':
        return <StoresModule />
      case 'customers':
        return <AdminCustomersPlaceholder />
      case 'orders':
        return <AdminOrdersPanel />
      case 'finance':
        return <DuesAdminPanel stores={stores} />
      case 'central-catalog':
        return <AdminCentralCatalogPlaceholder />
      case 'categories':
        return <CategoriesModule />
      case 'cities':
        return <CitiesModule />
      case 'marketing':
        return <AdminMarketingPlaceholder />
      case 'support':
        return <AdminSupportPlaceholder />
      case 'admins':
        return <AdminAdminsPlaceholder />
      case 'audit':
        return <AuditModule />
      case 'settings':
        return <AdminSettingsPlaceholder />
      case 'health':
        return (
          <AdminHealthPanel
            backendOnline={backendOnline}
            backendLatencyMs={backendLatencyMs}
            onRecheck={getBackendPing}
            lastDuesCronLog={lastDuesCronLog}
          />
        )
      default:
        return null
    }
  }

  return (
    <div className="min-h-dvh bg-slate-50">
      <div className="flex">
        {/* Sidebar desktop */}
        <aside
          className="hidden lg:flex flex-col w-64 bg-[#0F2E5C] text-white min-h-dvh sticky top-0"
          aria-label="Menu de módulos administrativos"
        >
          <SidebarContent
            activeModule={activeModule}
            onSelect={setActiveModule}
            counts={{ stores: stores.length, orders: orders.length }}
          />
        </aside>

        {/* Gaveta mobile */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
            <button
              className="absolute inset-0 bg-slate-900/50"
              onClick={() => setSidebarOpen(false)}
              aria-label="Fechar menu de módulos"
            />
            <aside className="relative w-72 max-w-[85%] h-dvh bg-[#0F2E5C] text-white overflow-y-auto">
              <SidebarContent
                activeModule={activeModule}
                onSelect={(id) => {
                  setActiveModule(id)
                  setSidebarOpen(false)
                }}
                counts={{ stores: stores.length, orders: orders.length }}
              />
            </aside>
          </div>
        )}

        <main className="flex-1 min-w-0">
          <header className="lg:hidden sticky top-0 z-40 bg-[#0F2E5C] text-white p-3 flex items-center justify-between">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 rounded-lg hover:bg-white/10"
              aria-label="Abrir menu de módulos"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-bold">Central Borali</p>
            <span className="w-9" aria-hidden="true" />
          </header>

          <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto">{renderModule()}</div>
        </main>
      </div>
    </div>
  )

  /* ---------- módulos inline (dados reais já carregados no pai) ---------- */

  function OverviewModule() {
    const activeCities = cities.filter((c) => c.is_active).length
    return (
      <div className="space-y-6">
        <div>
          <h3 className="font-bold text-slate-900 text-lg">Visão geral</h3>
          <p className="text-xs text-slate-500">
            Indicadores calculados em tempo real a partir das coleções da plataforma (cities,
            stores, categories, orders, merchant_dues e audit_log) — nenhum valor fixo no código.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <AdminMetricCard
            label="Cidades"
            value={cities.length}
            hint={`${activeCities} ativa(s)`}
            icon={Building2}
          />
          <AdminMetricCard
            label="Estabelecimentos"
            value={stores.length}
            hint={`${activeStores} em operação • ${suspendedStores} suspenso(s)`}
            icon={StoreIcon}
          />
          <AdminMetricCard label="Pedidos" value={orders.length} icon={ShoppingBag} />
          <AdminMetricCard label="Categorias" value={categories.length} icon={Tags} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <AdminMetricCard
            label="Mensalidades pagas"
            value={duesSummary ? formatBRL(duesSummary.paid) : '—'}
            hint={
              duesSummary ? `de ${formatBRL(duesSummary.total)} cobradas` : 'sem dados carregados'
            }
            icon={Wallet}
            iconClass="bg-emerald-50 text-emerald-600"
          />
          <AdminMetricCard
            label="Mensalidades pendentes"
            value={duesSummary ? duesSummary.pending : '—'}
            hint={
              duesSummary && duesSummary.overdue > 0
                ? `${duesSummary.overdue} vencida(s)`
                : undefined
            }
            icon={Wallet}
            iconClass="bg-amber-50 text-amber-600"
          />
          <AdminMetricCard
            label="Estabelecimentos demonstrativos"
            value={demoStores}
            hint="marcador is_demo na base"
            icon={StoreIcon}
          />
          <AdminMetricCard
            label="Trilha de auditoria"
            value={auditRows.length}
            hint="registros em audit_log"
            icon={ScrollText}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            className="text-xs"
            onClick={() => setActiveModule('stores')}
          >
            Gerenciar estabelecimentos
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-xs"
            onClick={() => setActiveModule('orders')}
          >
            Ver pedidos
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-xs"
            onClick={() => setActiveModule('finance')}
          >
            Financeiro e mensalidades
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-xs"
            onClick={() => setActiveModule('audit')}
          >
            Trilha de auditoria
          </Button>
        </div>
      </div>
    )
  }

  function StoresModule() {
    return (
      <div className="space-y-4">
        <div>
          <h3 className="font-bold text-slate-900 text-lg">Estabelecimentos</h3>
          <p className="text-xs text-slate-500">
            {stores.length} estabelecimento(s) cadastrado(s) em {cities.length} cidade(s).
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <div className="space-y-1.5 flex-1">
            <Label htmlFor="stores-search">Buscar</Label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <Input
                id="stores-search"
                value={storeQuery}
                onChange={(e) => {
                  setStoreQuery(e.target.value)
                  setStorePage(1)
                }}
                placeholder="Nome do estabelecimento ou cidade…"
                className="pl-9 text-xs h-9"
              />
            </div>
          </div>
          <div className="space-y-1.5 sm:w-44">
            <Label htmlFor="stores-status">Situação</Label>
            <Select
              value={storeStatusFilter}
              onValueChange={(v) => {
                setStoreStatusFilter(v)
                setStorePage(1)
              }}
            >
              <SelectTrigger id="stores-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                <SelectItem value="approved">Aprovados</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="pending">Aguardando aprovação</SelectItem>
                <SelectItem value="suspended">Suspensos</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="sm" className="text-xs h-9" onClick={exportStoresCsv}>
            <Download className="w-3.5 h-3.5 mr-1" /> CSV
          </Button>
        </div>

        {filteredStores.length === 0 ? (
          <EmptyState
            icon={<StoreIcon className="w-6 h-6" />}
            title="Nenhum estabelecimento encontrado"
            description="Ajuste a busca ou o filtro de situação para ver outros resultados."
          />
        ) : (
          <>
            {/* Tabela desktop */}
            <div className="hidden md:block rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-left">
                    <th className="p-3 font-semibold">Estabelecimento</th>
                    <th className="p-3 font-semibold">Cidade</th>
                    <th className="p-3 font-semibold">Situação</th>
                    <th className="p-3 font-semibold text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStores.map((s) => (
                    <tr key={s.id} className="border-t border-slate-100">
                      <td className="p-3">
                        <span className="font-semibold text-slate-900">{s.name}</span>{' '}
                        {demoBadge(s)}
                      </td>
                      <td className="p-3 text-slate-500">{s.expand?.city_id?.name || s.city_id}</td>
                      <td className="p-3">
                        <StatusBadge status={s.status} />
                      </td>
                      <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                        {s.status !== 'approved' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-[11px] h-7"
                            onClick={() => handleApprove(s)}
                          >
                            <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" /> Aprovar
                          </Button>
                        )}
                        {s.status !== 'suspended' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-[11px] h-7"
                            onClick={() => handleSuspend(s)}
                          >
                            <PauseCircle className="w-3 h-3 mr-1 text-amber-600" /> Suspender
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Cards mobile */}
            <div className="md:hidden space-y-2">
              {visibleStores.map((s) => (
                <Card key={s.id} className="border-slate-200 bg-white">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900">{s.name}</span>
                      <StatusBadge status={s.status} />
                    </div>
                    {demoBadge(s)}
                    <p className="text-[11px] text-slate-500">
                      {s.expand?.city_id?.name || s.city_id}
                    </p>
                    <div className="flex gap-2 pt-1">
                      {s.status !== 'approved' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-[11px] h-8"
                          onClick={() => handleApprove(s)}
                        >
                          <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" /> Aprovar
                        </Button>
                      )}
                      {s.status !== 'suspended' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-[11px] h-8"
                          onClick={() => handleSuspend(s)}
                        >
                          <PauseCircle className="w-3 h-3 mr-1 text-amber-600" /> Suspender
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Pagination
              page={safeStorePage}
              pages={storePages}
              total={filteredStores.length}
              onChange={setStorePage}
            />
          </>
        )}
      </div>
    )
  }

  function CategoriesModule() {
    return (
      <div className="space-y-4">
        <div>
          <h3 className="font-bold text-slate-900 text-lg">Categorias</h3>
          <p className="text-xs text-slate-500">
            {categories.length} categoria(s) usada(s) na vitrine do marketplace.
          </p>
        </div>
        {categories.length === 0 ? (
          <EmptyState
            icon={<Tag className="w-6 h-6" />}
            title="Nenhuma categoria cadastrada"
            description="As categorias aparecem aqui assim que forem criadas na base de dados."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {categories.map((c) => (
              <Card key={c.id} className="border-slate-200 bg-white">
                <CardContent className="p-4 flex items-center gap-3">
                  <span className="text-2xl" aria-hidden="true">
                    {c.icon || '🏷️'}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{c.name}</p>
                    {c.description && (
                      <p className="text-[11px] text-slate-500 truncate">{c.description}</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    )
  }

  function CitiesModule() {
    return (
      <div className="space-y-4">
        <div>
          <h3 className="font-bold text-slate-900 text-lg">Cidades</h3>
          <p className="text-xs text-slate-500">{cities.length} cidade(s) com operação Borali.</p>
        </div>
        {cities.length === 0 ? (
          <EmptyState
            icon={<MapPin className="w-6 h-6" />}
            title="Nenhuma cidade cadastrada"
            description="As cidades atendidas pela plataforma aparecerão aqui."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {cities.map((c) => (
              <Card key={c.id} className="border-slate-200 bg-white">
                <CardContent className="p-4 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {c.name} — {c.state}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {stores.filter((s) => s.city_id === c.id).length} estabelecimento(s)
                    </p>
                  </div>
                  {c.is_active ? (
                    <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                      Ativa
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px]">
                      Inativa
                    </Badge>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    )
  }

  function AuditModule() {
    return (
      <div className="space-y-4">
        <div>
          <h3 className="font-bold text-slate-900 text-lg">Auditoria de Ações</h3>
          <p className="text-xs text-slate-500">
            {auditRows.length} registro(s) na trilha de auditoria (inclui execuções automáticas e
            testes de homologação anteriores).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="audit-search">Buscar</Label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <Input
                id="audit-search"
                value={auditQuery}
                onChange={(e) => {
                  setAuditQuery(e.target.value)
                  setAuditPage(1)
                }}
                placeholder="Ação, e-mail, coleção…"
                className="pl-9 text-xs h-9"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-action">Ação</Label>
            <Select
              value={auditActionFilter}
              onValueChange={(v) => {
                setAuditActionFilter(v)
                setAuditPage(1)
              }}
            >
              <SelectTrigger id="audit-action">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as ações</SelectItem>
                {auditActions.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-role">Papel</Label>
            <Select
              value={auditRoleFilter}
              onValueChange={(v) => {
                setAuditRoleFilter(v)
                setAuditPage(1)
              }}
            >
              <SelectTrigger id="audit-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os papéis</SelectItem>
                {auditRoles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {filteredAudit.length === 0 ? (
          <EmptyState
            icon={<ScrollText className="w-6 h-6" />}
            title="Nenhum registro de auditoria corresponde"
            description="Ajuste a busca ou os filtros de ação e papel."
          />
        ) : (
          <>
            <div className="hidden md:block rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-left">
                    <th className="p-3 font-semibold">Quando</th>
                    <th className="p-3 font-semibold">Ação</th>
                    <th className="p-3 font-semibold">Papel</th>
                    <th className="p-3 font-semibold">Usuário</th>
                    <th className="p-3 font-semibold">Coleção / registro</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAudit.map((r) => (
                    <tr key={r.id} className="border-t border-slate-100 align-top">
                      <td className="p-3 text-slate-500 whitespace-nowrap">
                        {r.created ? new Date(r.created).toLocaleString('pt-BR') : '—'}
                      </td>
                      <td className="p-3">
                        <code className="font-mono text-[11px] text-[#1754AE]">{r.action}</code>
                      </td>
                      <td className="p-3 text-slate-500">{r.role || '—'}</td>
                      <td className="p-3 text-slate-500 truncate max-w-[16rem]">
                        {r.user_email || r.user_id || 'sistema'}
                      </td>
                      <td className="p-3 text-slate-500">
                        {r.collection || '—'}
                        {r.record_id ? (
                          <span className="block font-mono text-[10px] text-slate-400 truncate max-w-[10rem]">
                            {r.record_id}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Cards mobile */}
            <div className="md:hidden space-y-2">
              {visibleAudit.map((r) => (
                <Card key={r.id} className="border-slate-200 bg-white">
                  <CardContent className="p-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <code className="font-mono text-[11px] text-[#1754AE]">{r.action}</code>
                      <span className="text-[10px] text-slate-400">
                        {r.created ? new Date(r.created).toLocaleString('pt-BR') : '—'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {r.user_email || r.user_id || 'sistema'} • {r.collection || '—'}
                      {r.role ? ` • ${r.role}` : ''}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Pagination
              page={safeAuditPage}
              pages={auditPages}
              total={filteredAudit.length}
              onChange={setAuditPage}
            />
          </>
        )}
      </div>
    )
  }
}

/* ---------------- componentes de apoio (fora do componente principal) ---------------- */

function SidebarContent({
  activeModule,
  onSelect,
  counts,
}: {
  activeModule: AdminModuleId
  onSelect: (id: AdminModuleId) => void
  counts: { stores: number; orders: number }
}) {
  const groups: Array<'Gestão' | 'Operação' | 'Plataforma'> = ['Gestão', 'Operação', 'Plataforma']
  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-white/10">
        <p className="font-bold text-sm">Central Borali</p>
        <p className="text-[10px] text-white/60">Gestão do marketplace</p>
      </div>
      <nav className="flex-1 p-2 space-y-4 overflow-y-auto">
        {groups.map((g) => (
          <div key={g}>
            <p className="px-2 pt-2 pb-1 text-[10px] uppercase tracking-wider text-white/40 font-semibold">
              {g}
            </p>
            <ul className="space-y-0.5">
              {MODULES.filter((m) => m.group === g).map((m) => {
                const Icon = m.icon
                const badgeValue =
                  m.id === 'stores' ? counts.stores : m.id === 'orders' ? counts.orders : undefined
                const active = activeModule === m.id
                return (
                  <li key={m.id}>
                    <button
                      onClick={() => onSelect(m.id)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                        active
                          ? 'bg-white/15 text-white'
                          : 'text-white/75 hover:bg-white/10 hover:text-white',
                      )}
                    >
                      <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                      <span className="flex-1 truncate">{m.label}</span>
                      {badgeValue !== undefined && badgeValue > 0 && (
                        <span className="text-[10px] bg-white/15 rounded-full px-1.5 py-0.5">
                          {badgeValue}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  )
}

export default AdminDashboard
