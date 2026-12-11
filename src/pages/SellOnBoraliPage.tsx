import React from 'react'
import { Link } from 'react-router-dom'
import {
  BadgeCheck,
  CalendarCheck,
  CreditCard,
  Megaphone,
  ShoppingCart,
  Store as StoreIcon,
  TrendingUp,
  Truck,
  Wallet,
  ArrowRight,
  Info,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { DemoModeBanner } from '@/components/public/DemoModeBanner'

/**
 * Página pública "Venda no Borali" — apresentação comercial do marketplace.
 *
 * REGRAS DESTA RODADA:
 *  - Modelo por MENSALIDADE, sem comissão sobre vendas (comunicado como política).
 *  - NENHUM valor de mensalidade, prazo ou condição contratual é exibido:
 *    onde o valor apareceria há um espaço de consulta ("consulte a
 *    administração"), pois o valor é pendente de configuração.
 *  - O botão leva ao formulário de solicitação de cadastro (MODO
 *    DEMONSTRAÇÃO — não escreve no banco nem vai à rede; os dados ficam só na
 *    memória da sessão; ver src/lib/storeApplicationsMock.ts). Todas as telas
 *    do fluxo exibem o DemoModeBanner de identificação.
 */

const BENEFITS = [
  {
    icon: ShoppingCart,
    title: 'Vitrine digital completa',
    description:
      'Sua loja com catálogo, fotos, promoções, variações e complementos, acessível por clientes da sua cidade.',
  },
  {
    icon: Truck,
    title: 'Entrega e retirada',
    description:
      'Defina se atende por entrega, retirada no balcão ou ambos, com as regras da sua operação.',
  },
  {
    icon: Wallet,
    title: 'Mensalidade, sem comissão',
    description:
      'Você paga uma mensalidade fixa à plataforma e NÃO pagamos percentual sobre suas vendas: o faturamento do pedido é seu.',
  },
  {
    icon: Megaphone,
    title: 'Presença digital local',
    description:
      'Divulgação do seu estabelecimento dentro do marketplace da sua cidade, junto de outros comércios locais.',
  },
  {
    icon: CalendarCheck,
    title: 'Gestão simples no painel',
    description:
      'Pedidos em tempo real, controle de estoque, categorias internas e relatórios no painel do comerciante.',
  },
  {
    icon: BadgeCheck,
    title: 'Acompanhamento na aprovação',
    description:
      'Cada solicitação passa por análise da administração, com status claro em todas as etapas.',
  },
]

export const SellOnBoraliPage: React.FC = () => {
  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#F5F7FA] py-8" aria-labelledby="sell-title">
      <div className="max-w-5xl mx-auto px-4 space-y-8">
        <DemoModeBanner />
        {/* HERO */}
        <section className="rounded-2xl bg-gradient-to-br from-[#1754AE] to-[#0E3B7C] text-white p-8 md:p-10 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <Badge className="bg-white/15 text-white border-white/30 text-[10px] font-bold">
              PARA ESTABELECIMENTOS
            </Badge>
            <Badge className="bg-amber-400/90 text-amber-950 border-amber-200 text-[10px] font-bold uppercase tracking-wide">
              Demonstração
            </Badge>
          </div>
          <h1 id="sell-title" className="text-3xl md:text-4xl font-extrabold leading-tight">
            Venda no Borali
          </h1>
          <p className="mt-3 text-sm md:text-base text-blue-100 max-w-2xl leading-relaxed">
            Coloque seu comércio no marketplace de Óbidos e região. O Borali trabalha com modelo de{' '}
            <strong className="text-white">mensalidade fixa</strong> —{' '}
            <strong className="text-white">sem comissão sobre suas vendas</strong>. Você mantém 100%
            do faturamento dos seus pedidos.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Button asChild size="lg" className="bg-white text-[#1754AE] hover:bg-blue-50">
              <Link to="/venda-no-borali/solicitar">
                Solicitar cadastro
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-white/40 text-white hover:bg-white/10"
            >
              <Link to="/obidos">Conhecer o marketplace</Link>
            </Button>
          </div>
          <p className="mt-4 flex items-start gap-1.5 text-[11px] text-blue-100">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Valor da mensalidade, formas de pagamento e condições contratuais:{' '}
              <strong className="text-white">consulte a administração</strong> — os valores ainda
              estão pendentes de configuração pela equipe Borali.
            </span>
          </p>
        </section>

        {/* COMO FUNCIONA */}
        <section aria-labelledby="how-title" className="space-y-4">
          <div>
            <h2 id="how-title" className="text-xl font-bold text-slate-900">
              Como funciona
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Do cadastro à loja ativa, em etapas acompanhadas pela administração.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['1', 'Solicitação', 'Você envia os dados do estabelecimento pelo formulário.'],
              ['2', 'Análise', 'A administração Borali analisa e pode aprovar ou pedir ajustes.'],
              [
                '3',
                'Configuração inicial',
                'Lojista aprovado completa perfil, horários e catálogo.',
              ],
              ['4', 'Ativação', 'Após conferência, a administração ativa sua loja no marketplace.'],
            ].map(([n, t, d]) => (
              <Card key={n} className="border-slate-200 bg-white">
                <CardContent className="p-4 space-y-2">
                  <div className="w-8 h-8 rounded-full bg-[#1754AE] text-white text-sm font-bold flex items-center justify-center">
                    {n}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{t}</h3>
                  <p className="text-xs text-slate-500 leading-relaxed">{d}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* BENEFÍCIOS */}
        <section aria-labelledby="benefits-title" className="space-y-4">
          <div>
            <h2 id="benefits-title" className="text-xl font-bold text-slate-900">
              Benefícios para o seu estabelecimento
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {BENEFITS.map((b) => (
              <Card key={b.title} className="border-slate-200 bg-white">
                <CardContent className="p-5 space-y-2.5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1754AE] flex items-center justify-center">
                    <b.icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{b.title}</h3>
                  <p className="text-xs text-slate-500 leading-relaxed">{b.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* MODELO COMERCIAL */}
        <section aria-labelledby="pricing-title">
          <Card className="border-slate-200 bg-white">
            <CardContent className="p-6 space-y-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-[#1754AE]" aria-hidden="true" />
                <h2 id="pricing-title" className="text-lg font-bold text-slate-900">
                  Modelo comercial
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4" aria-hidden="true" /> Sem comissão
                  </p>
                  <p className="text-xs text-emerald-700 mt-1">
                    Nada é descontado do valor dos seus pedidos. O preço que você define é o que o
                    cliente paga.
                  </p>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <p className="text-xs font-semibold text-[#1754AE] flex items-center gap-1.5">
                    <Wallet className="w-4 h-4" aria-hidden="true" /> Mensalidade fixa
                  </p>
                  <p className="text-xs text-blue-800 mt-1">
                    Valor mensal por estabelecimento. <strong>Consulte a administração</strong> — o
                    valor ainda não foi configurado nesta homologação.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <Info className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" aria-hidden="true" />
                <p className="text-[11px] text-amber-800">
                  Esta página apresenta o modelo de forma resumida. Termos de utilização, condições
                  e valores oficiais serão publicados pela administração — até lá, nenhuma condição
                  contratual é exibida aqui.
                </p>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* CTA FINAL */}
        <section className="rounded-2xl bg-white border border-slate-200 p-6 md:p-8 text-center shadow-sm">
          <StoreIcon className="w-10 h-10 mx-auto text-[#1754AE] mb-3" aria-hidden="true" />
          <h2 className="text-xl font-bold text-slate-900">Pronto para vender no Borali?</h2>
          <p className="text-xs text-slate-500 mt-1 mb-5 max-w-xl mx-auto">
            Envie a solicitação de cadastro do seu estabelecimento. A análise é feita pela
            administração e você acompanha o status em todas as etapas.
          </p>
          <Button asChild size="lg" className="bg-[#1754AE] hover:bg-[#12428C] text-white">
            <Link to="/venda-no-borali/solicitar">
              Solicitar cadastro
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </Link>
          </Button>
        </section>
      </div>
    </div>
  )
}

export default SellOnBoraliPage
