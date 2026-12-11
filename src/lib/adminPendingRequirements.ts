/**
 * PENDÊNCIAS ESTRUTURAIS DO PAINEL ADMINISTRATIVO — Borali Marketplace
 *
 * Este arquivo centraliza os requisitos de BACKEND que a área administrativa
 * precisa para sair do estado vazio. Eles devem ser implementados na branch
 * integrada de homologação (junto da consolidação do Codex), NUNCA em paralelo
 * nesta rodada — nenhuma migração foi criada aqui por decisão explícita.
 *
 * Módulos do painel que dependem de cada pendência:
 *  - Clientes .................... P1
 *  - Administradores/Permissões .. P2 (P1 + regra de criação admin)
 *  - Catálogo Central ............ P3 (Fase 4A já aprovada)
 *  - Marketing/Banners/Destaques . P4
 *  - Atendimento/Reclamações ..... P5
 *  - Configurações Gerais ........ P6
 */

export interface AdminPendingRequirement {
  id: string
  title: string
  description: string
  /** Módulo(ns) do painel que hoje ficam em estado vazio por causa desta pendência. */
  modules: string[]
}

export const ADMIN_PENDING_REQUIREMENTS: AdminPendingRequirement[] = [
  {
    id: 'users-list-rule',
    title: 'Listagem de usuários (clientes e lojistas)',
    description:
      'A coleção users hoje permite que cada usuário leia apenas o próprio registro ' +
      '(listRule/viewRule = id = @request.auth.id). O painel precisa de uma regra ' +
      'admin-only de listagem/visualização (ou uma rota server-side dedicada) para ' +
      'habilitar a gestão de clientes. Enquanto não existir, o módulo Clientes fica ' +
      'em estado vazio real — nada é simulado.',
    modules: ['clientes'],
  },
  {
    id: 'admin-creation-rule',
    title: 'Regra de criação/gestão de administradores',
    description:
      'Não existe fluxo para criar ou promover administradores. A coleção users ' +
      'aceita criação anônima apenas com role="customer" e store_id vazio. A gestão ' +
      'de administradores e permissões precisa de uma rota server-side admin-only ' +
      '(promoção/demotação de papel, convite de admin) com logAudit obrigatório.',
    modules: ['administradores'],
  },
  {
    id: 'catalog-central-fase-4a',
    title: 'Catálogo central de produtos (Fase 4A)',
    description:
      'Fase 4A aprovada: product_categories (taxonomia central) + catalog_products ' +
      '(catálogo central, sem preço/estoque) + campo central_product_id em products. ' +
      'O módulo Catálogo Central aguarda a migração — quando existir, este painel ' +
      'passa a ler as coleções reais.',
    modules: ['catalogo-central'],
  },
  {
    id: 'banners-collection',
    title: 'Coleção de banners e destaques',
    description:
      'Não há coleção para banners, destaques ou campanhas de vitrine. O módulo ' +
      'Marketing precisa de uma coleção (ex.: marketing_banners: cidade, posição, ' +
      'imagem, link, período, ordem) com regras admin-only de escrita.',
    modules: ['marketing'],
  },
  {
    id: 'support-collection',
    title: 'Coleção de atendimento e reclamações',
    description:
      'Não há backend para reclamações de clientes ou atendimento de pedidos ' +
      '(ex.: support_tickets com pedido, cliente, canal, status e histórico). O ' +
      'módulo Atendimento fica em estado vazio até a coleção existir.',
    modules: ['atendimento'],
  },
  {
    id: 'settings-collection',
    title: 'Coleção de configurações gerais da plataforma',
    description:
      'Não há coleção de settings da plataforma (ex.: platform_settings com taxas, ' +
      'prazos de carência, textos institucionais). O módulo Configurações fica em ' +
      'estado vazio até existir — hoje as configurações são por loja ' +
      '(store_settings) e os parâmetros do cron de mensalidades ficam no hook.',
    modules: ['configuracoes'],
  },
]

/** Pendências aplicáveis a um módulo específico. */
export function pendingFor(moduleId: string): AdminPendingRequirement[] {
  return ADMIN_PENDING_REQUIREMENTS.filter((r) => r.modules.includes(moduleId))
}
