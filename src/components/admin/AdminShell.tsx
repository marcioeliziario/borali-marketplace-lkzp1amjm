import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Store,
  ClipboardList,
  BarChart3,
  Receipt,
  CreditCard,
  ShoppingCart,
  Tags,
  MapPin,
  ScrollText,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Search,
  Bell,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { BoraliLogo } from '@/components/brand/BoraliLogo'
import { useAuth } from '@/contexts/AuthContext'
import { AdminGlobalSearch } from '@/components/admin/AdminGlobalSearch'
import { useAdminNotifications } from '@/components/admin/useAdminNotifications'
import { AdminNotificationsPanel } from '@/components/admin/AdminNotificationsPanel'

/**
 * Shell da Central Borali — área administrativa INDEPENDENTE do marketplace.
 * Não usa Header/Footer/Cart/CityContext do consumidor: menu lateral recolhível,
 * cabeçalho administrativo com busca global, sino de pendências e logout.
 */

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
  end?: boolean
}

const NAV_MAIN: NavItem[] = [
  { to: '/admin', label: 'Visão geral', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { to: '/admin/estabelecimentos', label: 'Estabelecimentos', icon: <Store className="w-4 h-4" /> },
  {
    to: '/admin/solicitacoes',
    label: 'Solicitações',
    icon: <ClipboardList className="w-4 h-4" />,
  },
  { to: '/admin/relatorios', label: 'Relatórios', icon: <BarChart3 className="w-4 h-4" /> },
  { to: '/admin/mensalidades', label: 'Mensalidades', icon: <Receipt className="w-4 h-4" /> },
  {
    to: '/admin/gestao-mensalidades',
    label: 'Gestão de mensalidades',
    icon: <CreditCard className="w-4 h-4" />,
  },
  { to: '/admin/pedidos', label: 'Pedidos', icon: <ShoppingCart className="w-4 h-4" /> },
]

const NAV_CATALOG: NavItem[] = [
  { to: '/admin/categorias', label: 'Categorias', icon: <Tags className="w-4 h-4" /> },
  { to: '/admin/cidades', label: 'Cidades', icon: <MapPin className="w-4 h-4" /> },
]

const NAV_GOVERNANCE: NavItem[] = [
  { to: '/admin/auditoria', label: 'Auditoria', icon: <ScrollText className="w-4 h-4" /> },
]

function initials(name: string, email: string): string {
  const source = name?.trim() || email.split('@')[0]
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

interface AdminShellProps {
  children: React.ReactNode
}

export const AdminShell: React.FC<AdminShellProps> = ({ children }) => {
  const { user, logout, isLoading, isAdmin } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const notifications = useAdminNotifications(!isLoading && !!user && isAdmin)

  // Fecha a gaveta ao trocar de seção e ao voltar para desktop.
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1024) setMobileOpen(false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // A rota do shell fica fora do Layout do marketplace, então a proteção
  // precisa existir aqui. Sem ela, visitantes e lojistas poderiam renderizar
  // a central administrativa antes de qualquer regra do painel.
  useEffect(() => {
    if (!isLoading && (!user || !isAdmin)) navigate('/login', { replace: true })
  }, [isLoading, isAdmin, user, navigate])

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70',
      isActive ? 'bg-white/15 text-white' : 'text-blue-100 hover:bg-white/10 hover:text-white',
      collapsed && 'justify-center px-2',
    )

  const renderNav = (items: NavItem[]) =>
    items.map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        className={navLinkClass}
        title={item.label}
      >
        {item.icon}
        {!collapsed && <span className="truncate">{item.label}</span>}
      </NavLink>
    ))

  const sidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          'flex h-14 items-center gap-2 border-b border-white/10 px-4',
          collapsed && 'justify-center px-2',
        )}
      >
        <BoraliLogo size="sm" inverted className="shrink-0" />
        {!collapsed && (
          <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-200">
            Central de Gestão
          </span>
        )}
      </div>
      <nav
        aria-label="Menu administrativo"
        className="flex-1 space-y-1 overflow-y-auto px-2 py-3"
        onClick={onNavigate}
      >
        {renderNav(NAV_MAIN)}
        <p
          className={cn(
            'px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-blue-300/70',
            collapsed && 'px-1 text-center',
          )}
        >
          {!collapsed ? 'Catálogo' : '•••'}
        </p>
        {renderNav(NAV_CATALOG)}
        <p
          className={cn(
            'px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-blue-300/70',
            collapsed && 'px-1 text-center',
          )}
        >
          {!collapsed ? 'Governança' : '•••'}
        </p>
        {renderNav(NAV_GOVERNANCE)}
      </nav>
      <div className="border-t border-white/10 p-2">
        <button
          type="button"
          onClick={handleLogout}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-blue-100',
            'hover:bg-white/10 hover:text-white',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70',
            collapsed && 'justify-center px-2',
          )}
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          {!collapsed && <span>Sair</span>}
        </button>
      </div>
    </div>
  )

  if (isLoading || !user || !isAdmin) return null

  const name = user.name || user.email.split('@')[0] || 'Administrador'
  const email = user?.email || ''

  return (
    <div className="min-h-dvh bg-slate-100">
      {/* Sidebar desktop */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden lg:flex flex-col bg-[#1754AE] transition-[width] duration-200',
          collapsed ? 'w-16' : 'w-64',
        )}
      >
        {sidebarContent()}
      </aside>

      {/* Gaveta mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 left-0 w-64 bg-[#1754AE] shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fechar menu"
              className="absolute right-2 top-4 rounded-md p-1 text-blue-100 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            {sidebarContent(() => setMobileOpen(false))}
          </div>
        </div>
      )}

      {/* Conteúdo */}
      <div
        className={cn(
          'flex min-h-dvh flex-col transition-[padding] duration-200',
          collapsed ? 'lg:pl-16' : 'lg:pl-64',
        )}
      >
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/95 px-3 sm:px-4 backdrop-blur">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Abrir menu"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex"
            aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-5 h-5" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-5 h-5" aria-hidden="true" />
            )}
          </Button>

          {/* Busca global administrativa */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Abrir busca global"
            className={cn(
              'flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5',
              'text-sm text-slate-400 transition-colors hover:border-slate-300 hover:bg-white',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1754AE]',
              'max-w-[180px] sm:max-w-xs md:max-w-sm',
            )}
          >
            <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline truncate">Buscar no painel…</span>
            <kbd className="ml-auto hidden shrink-0 rounded border border-slate-200 bg-white px-1 font-sans text-[10px] text-slate-400 md:inline">
              /
            </kbd>
          </button>

          <div className="flex-1" />

          {/* Sino de pendências administrativas */}
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label={`Pendências administrativas${notifications.total ? ` (${notifications.total})` : ''}`}
            aria-expanded={notifOpen}
            className="relative rounded-full p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1754AE]"
          >
            <Bell className="w-5 h-5" aria-hidden="true" />
            {notifications.total > 0 && (
              <span
                className={cn(
                  'absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center',
                  'rounded-full bg-red-500 px-1 text-[10px] font-bold text-white',
                )}
              >
                {notifications.total > 99 ? '99+' : notifications.total}
              </span>
            )}
          </button>

          {isLoading ? null : (
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block text-right">
                <p className="text-xs font-semibold text-slate-900 leading-tight">{name}</p>
                <p className="text-[10px] text-slate-500 leading-tight">{email}</p>
              </div>
              <div
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1754AE] text-[11px] font-bold text-white"
              >
                {initials(name, email)}
              </div>
            </div>
          )}
        </header>
        <main className="flex-1 px-3 py-4 sm:px-6 sm:py-6">{children}</main>
      </div>

      <AdminGlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <AdminNotificationsPanel
        open={notifOpen}
        onOpenChange={setNotifOpen}
        groups={notifications.groups}
        loading={notifications.loading}
        onRefresh={notifications.refresh}
      />
    </div>
  )
}
