import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Store as StoreIcon, ShoppingBag, MapPin, Tags, ClipboardList, Receipt } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { adminGlobalSearch, type AdminSearchResult } from '@/services/adminSearch'

/**
 * Busca global da Central Borali (topo da shell administrativa).
 * Consulta coleções já autorizadas (stores, orders, cities, categories,
 * solicitações em memória, merchant_dues), agrupa por tipo e navega ao módulo.
 */

interface GroupDef {
  type: AdminSearchResult['type']
  label: string
  icon: React.ReactNode
}

const GROUPS: GroupDef[] = [
  { type: 'store', label: 'Estabelecimentos', icon: <StoreIcon className="w-3.5 h-3.5" /> },
  { type: 'order', label: 'Pedidos', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
  { type: 'city', label: 'Cidades', icon: <MapPin className="w-3.5 h-3.5" /> },
  { type: 'category', label: 'Categorias', icon: <Tags className="w-3.5 h-3.5" /> },
  { type: 'application', label: 'Solicitações', icon: <ClipboardList className="w-3.5 h-3.5" /> },
  { type: 'dues', label: 'Mensalidades', icon: <Receipt className="w-3.5 h-3.5" /> },
]

export const AdminGlobalSearch: React.FC<{ open: boolean; onOpenChange: (v: boolean) => void }> = ({
  open,
  onOpenChange,
}) => {
  const navigate = useNavigate()
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<AdminSearchResult[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setTerm('')
    setResults(null)
    setActive(0)
    const t = setTimeout(() => inputRef.current?.focus(), 50)
    return () => clearTimeout(t)
  }, [open])

  // Busca com debounce — 1 consulta por tipo de registro por termo.
  useEffect(() => {
    if (!open) return
    const q = term.trim()
    if (q.length < 2) {
      setResults(null)
      setLoading(false)
      return
    }
    setLoading(true)
    let cancelled = false
    const t = setTimeout(async () => {
      try {
        const r = await adminGlobalSearch(q)
        if (!cancelled) setResults(r)
      } catch {
        if (!cancelled) setResults([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [term, open])

  const flat = useMemo(() => results ?? [], [results])

  const go = (r: AdminSearchResult) => {
    onOpenChange(false)
    navigate(r.route)
  }

  // Navegação por teclado no campo de busca.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!flat.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % flat.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i - 1 + flat.length) % flat.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const r = flat[active]
      if (r) go(r)
    }
  }

  const renderGroup = (g: GroupDef) => {
    const items = flat.filter((r) => r.type === g.type)
    if (!items.length) return null
    return (
      <div key={g.type} className="py-1">
        <p className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {g.icon}
          {g.label}
        </p>
        <ul role="listbox" aria-label={g.label}>
          {items.map((r) => {
            const idx = flat.indexOf(r)
            return (
              <li key={`${r.type}-${r.id}`}>
                <button
                  type="button"
                  role="option"
                  aria-selected={idx === active}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => go(r)}
                  className={cn(
                    'flex w-full items-center gap-2 px-3 py-2 text-left text-sm',
                    idx === active ? 'bg-blue-50 text-[#1754AE]' : 'text-slate-700',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {r.title}
                    {r.subtitle && (
                      <span className="ml-1.5 text-xs text-slate-400">{r.subtitle}</span>
                    )}
                  </span>
                  {r.badge && (
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {r.badge}
                    </Badge>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0 sm:max-w-2xl" aria-describedby={undefined}>
        <DialogHeader className="sr-only">
          <DialogTitle>Busca global administrativa</DialogTitle>
          <DialogDescription>
            Busque estabelecimentos, pedidos, cidades, categorias, solicitações e mensalidades.
          </DialogDescription>
        </DialogHeader>
        <div className="border-b border-slate-100 p-3">
          <Input
            ref={inputRef}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Buscar por nome, código, protocolo ou mês de referência…"
            aria-label="Termo de busca administrativa"
            type="search"
          />
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {loading && (
            <div className="space-y-2 p-3" aria-live="polite">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-3/4" />
              <Skeleton className="h-9 w-2/3" />
            </div>
          )}
          {!loading && term.trim().length < 2 && (
            <p className="p-4 text-sm text-slate-500">
              Digite ao menos 2 caracteres para buscar em estabelecimentos, pedidos, cidades,
              categorias, solicitações e mensalidades.
            </p>
          )}
          {!loading && term.trim().length >= 2 && results !== null && !results.length && (
            <p className="p-4 text-sm text-slate-500" role="status">
              Nenhum resultado para “{term.trim()}”.
            </p>
          )}
          {!loading && GROUPS.map((g) => renderGroup(g))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
