import React from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Clock, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'

export const RoadmapPage: React.FC = () => {
  const versions = [
    {
      version: 'Fase 1',
      title: 'Fundação',
      status: 'planned',
      tag: 'Implementação existente',
      date: 'Sem data definida',
      description: 'Arquitetura multicidade, catálogo por loja, contas e painéis.',
      items: [
        'Identidade visual e categorias comerciais',
        'Catálogo, carrinho e estrutura de pedidos',
      ],
    },
    {
      version: 'Fase 2',
      title: 'Estabilização',
      status: 'planned',
      tag: 'Em validação',
      date: 'Sem data definida',
      description: 'Acabamento e segurança antes da operação comercial.',
      items: [
        'Homologação isolada de pedidos, estoque e permissões',
        'Onboarding real, notificações e PWA',
      ],
    },
    {
      version: 'Fase 3',
      title: 'Catálogo inteligente',
      status: 'planned',
      tag: 'Planejado',
      date: 'Sem data definida',
      description: 'Catálogo central e ofertas independentes por estabelecimento.',
      items: [
        'Taxonomia e EAN/GTIN',
        'Leitura de código de barras e busca global',
        'Comparação de preços e ofertas vigentes',
      ],
    },
    {
      version: 'Fase 4',
      title: 'Experiência de compra',
      status: 'planned',
      tag: 'Planejado',
      date: 'Sem data definida',
      description: 'Recursos para facilitar compras locais.',
      items: [
        'Favoritos e listas inteligentes',
        'Comprar novamente com revalidação',
        'Avaliações verificadas e agendamento',
      ],
    },
    {
      version: 'Fase 5',
      title: 'Assistente consultivo',
      status: 'planned',
      tag: 'Em avaliação',
      date: 'Sem data definida',
      description: 'IA nativa da Skip, condicionada à viabilidade técnica.',
      items: ['Consultas autorizadas e dados reais', 'Busca convencional independente'],
    },
    {
      version: 'Fase 6',
      title: 'Piloto em Óbidos',
      status: 'planned',
      tag: 'Planejado',
      date: 'Sem data definida',
      description: 'Operação comercial após homologação.',
      items: [
        'Mensalidade por loja, sem comissão',
        'Pagamento direto ao estabelecimento',
        'Lojas reais e suporte',
      ],
    },
    {
      version: 'Fase 7',
      title: 'Expansão',
      status: 'planned',
      tag: 'Futuro',
      date: 'Sem data definida',
      description: 'Novas cidades e integrações opcionais.',
      items: [
        'Serviços e entregas avançadas a avaliar',
        'Gestão Comercial e Rural permanecem independentes',
      ],
    },
  ]

  return (
    <div className="min-h-screen bg-[#F5F7FA] py-10 px-4">
      <div className="max-w-5xl mx-auto space-y-10">
        {/* CABEÇALHO */}
        <div className="text-center space-y-3">
          <Badge className="bg-[#1754AE] text-white text-xs px-3 py-1 font-bold">
            EVOLUÇÃO DO BORALI
          </Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            Evolução do Marketplace <span className="text-[#1754AE]">BORALI</span>
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Sua cidade, mais perto de você. Conheça as etapas previstas para a evolução do Borali.
          </p>

          <div className="flex justify-center gap-3 pt-2">
            <Link to="/obidos">
              <Button size="sm" className="bg-[#1754AE] text-white text-xs font-semibold">
                Explorar Marketplace Óbidos
              </Button>
            </Link>
            <Link to="/admin">
              <Button size="sm" variant="outline" className="text-xs">
                Painel Administrativo
              </Button>
            </Link>
          </div>
        </div>

        {/* TIMELINE DO ROADMAP */}
        <div className="space-y-6">
          {versions.map((ver) => {
            const isCompleted = ver.status === 'completed'
            return (
              <Card
                key={ver.version}
                className={`border transition-all duration-200 overflow-hidden ${
                  isCompleted
                    ? 'border-[#1754AE] bg-white shadow-md ring-1 ring-[#1754AE]/20'
                    : 'border-slate-200 bg-white shadow-sm'
                }`}
              >
                <div
                  className={`px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b ${
                    isCompleted
                      ? 'bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-100'
                      : 'bg-slate-50 border-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-black text-lg px-2.5 py-1 rounded-lg ${
                        isCompleted
                          ? 'bg-[#1754AE] text-white shadow-sm'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {ver.version}
                    </span>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base">{ver.title}</h3>
                      <p className="text-xs text-slate-500">{ver.date}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isCompleted ? (
                      <Badge className="bg-emerald-600 text-white text-xs font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {ver.tag}
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-xs text-slate-600 bg-white font-medium"
                      >
                        <Clock className="w-3 h-3 mr-1 text-slate-400" />
                        {ver.tag}
                      </Badge>
                    )}
                  </div>
                </div>

                <CardContent className="p-6 space-y-4">
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {ver.description}
                  </p>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Entregáveis da Fase:
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {ver.items.map((item, itemIdx) => (
                        <div
                          key={itemIdx}
                          className="flex items-start gap-2 text-xs text-slate-700"
                        >
                          <div
                            className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${
                              isCompleted ? 'bg-[#1754AE]' : 'bg-slate-300'
                            }`}
                          />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>

        {/* NOTA DE CONFORMIDADE E ESPECIFICAÇÃO */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <span>Diretrizes do Borali</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            O Borali é um marketplace por assinatura dos estabelecimentos, sem comissão sobre
            vendas. As próximas etapas dependem de validação técnica e operacional.
          </p>
        </div>
      </div>
    </div>
  )
}

export default RoadmapPage
