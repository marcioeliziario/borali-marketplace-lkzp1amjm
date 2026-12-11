import React, { useMemo, useState } from 'react'
import {
  Store as StoreIcon,
  Search,
  Download,
  CheckCircle2,
  PauseCircle,
  Tag,
  MapPin,
  ScrollText,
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
import { Pagination, StatusBadge, exportCsv } from '@/components/admin/AdminShared'
import type { Category, City, Store } from '@/types'

const PAGE_SIZE = 10

export function demoBadge(store: Store) {
  return store.is_demo ? (
    <Badge variant="outline" className="text-[10px] border-slate-300 text-slate-500">
      Demonstrativo
    </Badge>
  ) : null
}

/* ---------------------- Estabelecimentos ---------------------- */

interface StoresModuleProps {
  stores: Store[]
  cities: City[]
  onApprove: (s: Store) => void
  onSuspend: (s: Store) => void
}

export const AdminStoresModule: React.FC<StoresModuleProps> = ({
  stores,
  cities,
  onApprove,
  onSuspend,
}) => {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return stores.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false
      if (!q) return true
      return (
        s.name?.toLowerCase().includes(q) ||
        s.description?.toLowerCase().includes(q) ||
        s.expand?.city_id?.name?.toLowerCase().includes(q)
      )
    })
  }, [stores, query, statusFilter])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages)
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const exportStoresCsv = () => {
    exportCsv(
      'estabelecimentos-borali',
      ['Nome', 'Cidade', 'Status', 'Demonstrativo', 'Criado em'],
      filtered.map((s) => [
        s.name,
        s.expand?.city_id?.name || s.city_id,
        s.status,
        s.is_demo ? 'sim' : 'não',
        s.created || '',
      ]),
    )
  }

  const actionButtons = (s: Store, compact: boolean) => (
    <>
      {s.status !== 'approved' && (
        <Button
          size="sm"
          variant="outline"
          className="text-[11px] h-7"
          onClick={() => onApprove(s)}
        >
          <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" aria-hidden="true" /> Aprovar
        </Button>
      )}
      {s.status !== 'suspended' && (
        <Button
          size="sm"
          variant="outline"
          className="text-[11px] h-7"
          onClick={() => onSuspend(s)}
        >
          <PauseCircle className="w-3 h-3 mr-1 text-amber-600" aria-hidden="true" /> Suspender
        </Button>
      )}
    </>
  )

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
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="Nome do estabelecimento ou cidade…"
              className="pl-9 text-xs h-9"
            />
          </div>
        </div>
        <div className="space-y-1.5 sm:w-44">
          <Label htmlFor="stores-status">Situação</Label>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v)
              setPage(1)
            }}
          >
            <SelectTrigger id="stores-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              <SelectItem value="active">Ativos</SelectItem>
              <SelectItem value="pending">Aguardando aprovação</SelectItem>
              <SelectItem value="suspended">Suspensos</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" size="sm" className="text-xs h-9" onClick={exportStoresCsv}>
          <Download className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> Exportar CSV
        </Button>
      </div>

      {filtered.length === 0 ? (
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
                {visible.map((s) => (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="p-3">
                      <span className="font-semibold text-slate-900">{s.name}</span> {demoBadge(s)}
                    </td>
                    <td className="p-3 text-slate-500">{s.expand?.city_id?.name || s.city_id}</td>
                    <td className="p-3">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                      {actionButtons(s, false)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards mobile */}
          <div className="md:hidden space-y-2">
            {visible.map((s) => (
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
                  <div className="flex flex-wrap gap-2 pt-1">{actionButtons(s, true)}</div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Pagination page={safePage} pages={pages} total={filtered.length} onChange={setPage} />
        </>
      )}
    </div>
  )
}

/* ---------------------- Categorias ---------------------- */

export const AdminCategoriesModule: React.FC<{ categories: Category[] }> = ({ categories }) => (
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

/* ---------------------- Cidades ---------------------- */

export const AdminCitiesModule: React.FC<{ cities: City[]; stores: Store[] }> = ({
  cities,
  stores,
}) => (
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

/* ---------------------- Auditoria ---------------------- */

interface AuditModuleProps {
  rows: any[]
}

export const AdminAuditModule: React.FC<AuditModuleProps> = ({ rows }) => {
  const [query, setQuery] = useState('')
  const [actionFilter, setActionFilter] = useState('all')
  const [roleFilter, setRoleFilter] = useState('all')
  const [page, setPage] = useState(1)

  const actions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.action).filter(Boolean))).sort() as string[],
    [rows],
  )
  const roles = useMemo(
    () => Array.from(new Set(rows.map((r) => r.role).filter(Boolean))).sort() as string[],
    [rows],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (actionFilter !== 'all' && r.action !== actionFilter) return false
      if (roleFilter !== 'all' && r.role !== roleFilter) return false
      if (!q) return true
      return (
        r.action?.toLowerCase().includes(q) ||
        r.user_email?.toLowerCase().includes(q) ||
        r.collection?.toLowerCase().includes(q) ||
        r.record_id?.toLowerCase().includes(q)
      )
    })
  }, [rows, query, actionFilter, roleFilter])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages)
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const exportAuditCsv = () => {
    exportCsv(
      'auditoria-borali',
      ['Quando', 'Ação', 'Papel', 'Usuário', 'Coleção', 'Registro'],
      filtered.map((r) => [
        r.created || '',
        r.action || '',
        r.role || '',
        r.user_email || r.user_id || '',
        r.collection || '',
        r.record_id || '',
      ]),
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-bold text-slate-900 text-lg">Auditoria de Ações</h3>
        <p className="text-xs text-slate-500">
          {rows.length} registro(s) na trilha de auditoria — inclui execuções automáticas e
          registros de homologações anteriores.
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
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="Ação, e-mail, coleção…"
              className="pl-9 text-xs h-9"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="audit-action">Ação</Label>
          <Select
            value={actionFilter}
            onValueChange={(v) => {
              setActionFilter(v)
              setPage(1)
            }}
          >
            <SelectTrigger id="audit-action">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as ações</SelectItem>
              {actions.map((a) => (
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
            value={roleFilter}
            onValueChange={(v) => {
              setRoleFilter(v)
              setPage(1)
            }}
          >
            <SelectTrigger id="audit-role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os papéis</SelectItem>
              {roles.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex justify-end">
        <Button variant="outline" size="sm" className="text-xs h-9" onClick={exportAuditCsv}>
          <Download className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> Exportar CSV
        </Button>
      </div>

      {filtered.length === 0 ? (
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
                {visible.map((r) => (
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

          <div className="md:hidden space-y-2">
            {visible.map((r) => (
              <Card key={r.id} className="border-slate-200 bg-white">
                <CardContent className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-[11px] text-[#1754AE]">{r.action}</code>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                      {r.created ? new Date(r.created).toLocaleString('pt-BR') : '—'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 break-words">
                    {r.user_email || r.user_id || 'sistema'} • {r.collection || '—'}
                    {r.role ? ` • ${r.role}` : ''}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Pagination page={safePage} pages={pages} total={filtered.length} onChange={setPage} />
        </>
      )}
    </div>
  )
}
