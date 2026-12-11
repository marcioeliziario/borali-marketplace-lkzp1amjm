/* Main App Component - Handles routing (using react-router-dom), query client and other providers */
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import Layout from './components/Layout'
import MarketplaceHome from './pages/MarketplaceHome'
import StoreFront from './pages/StoreFront'
import Login from './pages/Login'
import { MerchantDashboard } from './pages/MerchantDashboard'
import { MerchantOrdersPage } from './pages/MerchantOrdersPage'
import AdminDashboard from './pages/AdminDashboard'
import RoadmapPage from './pages/RoadmapPage'
import CartPage from './pages/CartPage'
import ProfilePage from './pages/ProfilePage'
import NotFound from './pages/NotFound'
import AccountPage from './pages/AccountPage'
import AccountAddressesPage from './pages/AccountAddressesPage'
import MyOrdersPage from './pages/MyOrdersPage'
import OrderDetailPage from './pages/OrderDetailPage'
import { PasswordPage } from './pages/PasswordPage'
import { AuthProvider } from './contexts/AuthContext'
import { CityProvider } from './contexts/CityContext'
import { CartProvider } from './contexts/CartContext'
import { CONSOLIDACAO_V0_0_45 } from './version-consolidacao'
import CheckoutPage from './pages/CheckoutPage'
import { SellOnBoraliPage } from './pages/SellOnBoraliPage'
import { StoreApplyPage } from './pages/StoreApplyPage'

// Marcador da rodada de recuperação/consolidação v0.0.45 (sem efeito em runtime).
void CONSOLIDACAO_V0_0_45

const App = () => (
  <BrowserRouter>
    <AuthProvider>
      <CityProvider>
        <CartProvider>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <Routes>
              <Route element={<Layout />}>
                {/* Rota inicial redireciona para a primeira cidade piloto Óbidos */}
                <Route path="/" element={<Navigate to="/obidos" replace />} />

                {/* Rota da Cidade / Marketplace */}
                <Route path="/:citySlug" element={<MarketplaceHome />} />

                {/* Conta do Cliente (Onda 1A) — aninhada sob /:citySlug */}
                <Route path="/:citySlug/conta" element={<AccountPage />} />
                <Route path="/:citySlug/conta/senha" element={<PasswordPage mode="change" />} />
                <Route
                  path="/:citySlug/conta/senha/redefinir"
                  element={<PasswordPage mode="reset" />}
                />
                <Route path="/:citySlug/enderecos" element={<AccountAddressesPage />} />
                <Route path="/:citySlug/pedidos" element={<MyOrdersPage />} />
                <Route path="/:citySlug/pedidos/:orderId" element={<OrderDetailPage />} />

                {/* Checkout (Etapa 2) — ANTES da rota genérica /:citySlug/:storeSlug */}
                <Route path="/:citySlug/checkout" element={<CheckoutPage />} />

                {/* Loja Virtual no formato /cidade/estabelecimento */}
                <Route path="/:citySlug/:storeSlug" element={<StoreFront />} />

                {/* Autenticação & Perfil */}
                <Route path="/login" element={<Login />} />
                <Route path="/perfil" element={<ProfilePage />} />

                {/* Carrinho / Pedidos */}
                <Route path="/carrinho" element={<CartPage />} />
                <Route path="/pedidos" element={<CartPage />} />

                {/* Painéis Protegidos */}
                <Route path="/painel-lojista" element={<MerchantDashboard />} />
                <Route path="/painel-lojista/pedidos" element={<MerchantOrdersPage />} />
                <Route path="/admin" element={<AdminDashboard />} />

                {/* Documentação de Roadmap do Projeto (v0.1 a v1.0) */}
                <Route path="/roadmap" element={<RoadmapPage />} />

                {/* Venda no Borali — cadastro de novos estabelecimentos (mock) */}
                <Route path="/venda-no-borali" element={<SellOnBoraliPage />} />
                <Route path="/venda-no-borali/solicitar" element={<StoreApplyPage />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </TooltipProvider>
        </CartProvider>
      </CityProvider>
    </AuthProvider>
  </BrowserRouter>
)

export default App
