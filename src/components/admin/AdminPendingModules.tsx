import React from 'react'
import { Package, Megaphone, MessageSquare, Settings, ShieldAlert } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'

/**
 * Estados vazios dos módulos SEM backend no Borali Marketplace.
 * NADA é simulado: cada módulo explica exatamente qual mudança de backend
 * é necessária e para onde a pendência foi encaminhada
 * (src/lib/adminPendingRequirements.ts).
 */

interface PendingModuleEmptyProps {
  icon?: React.ReactNode
  title: string
  description: string
  requirementRef: string
  detail: string
}

export const PendingModuleEmpty: React.FC<PendingModuleEmptyProps> = ({
  icon,
  title,
  description,
  requirementRef,
  detail,
}) => (
  <div className="space-y-4">
    <div>
      <h3 className="font-bold text-slate-900 text-lg">{title}</h3>
      <p className="text-xs text-slate-500">{description}</p>
    </div>
    <EmptyState
      icon={icon}
      title="Módulo aguardando estrutura no banco de dados"
      description={detail}
      className="max-w-xl"
    />
    <p className="text-[11px] text-slate-400 max-w-xl">
      Pendência registrada para a branch integrada de homologação — referência:{' '}
      <code className="font-mono">{requirementRef}</code>.
    </p>
  </div>
)

/** Módulo 6 — Catálogo central de produtos (aguarda a Fase 4A). */
export const AdminCentralCatalogPlaceholder: React.FC = () => (
  <PendingModuleEmpty
    icon={<Package className="w-6 h-6" />}
    title="Catálogo Central de Produtos"
    description="Base única de produtos com taxonomia própria, usada depois como referência pelos estabelecimentos (Fase 4A do roadmap)."
    requirementRef="AdminPendingModules.centralCatalog"
    detail="O catálogo central depende da Fase 4A do roadmap (coleções de taxonomia central + produtos centrais), que ainda não existe no banco. Quando criada, este módulo passa a listar e gerenciar os produtos da base única — sem preço e sem estoque, que permanecem por estabelecimento."
  />
)

/** Módulo 9 — Marketing, banners e destaques. */
export const AdminMarketingPlaceholder: React.FC = () => (
  <PendingModuleEmpty
    icon={<Megaphone className="w-6 h-6" />}
    title="Marketing, Banners e Destaques"
    description="Campanhas visuais da vitrine: banners de cidade, lojas em destaque e produtos promovidos."
    requirementRef="AdminPendingModules.marketing"
    detail="A plataforma ainda não possui coleção de banners/campanhas no banco de dados. O destaque de lojas existente hoje (is_featured na vitrine) continua funcionando pela tela de estabelecimentos; quando a coleção de banners for criada, este módulo ganha o gerenciador visual completo."
  />
)

/** Módulo 10 — Atendimento e reclamações. */
export const AdminSupportPlaceholder: React.FC = () => (
  <PendingModuleEmpty
    icon={<MessageSquare className="w-6 h-6" />}
    title="Atendimento e Reclamações"
    description="Central de ocorrências de clientes e lojistas: reclamações de pedido, mediação e acompanhamento."
    requirementRef="AdminPendingModules.support"
    detail="Não há coleção de atendimento/reclamações no banco de dados ainda. A criação do módulo exige coleção própria com vínculo a pedidos e às duas partes (cliente e estabelecimento), além de regras de privacidade — pendência encaminhada à branch integrada de homologação."
  />
)

/** Módulo 11 — Administradores e permissões. */
export const AdminAdminsPlaceholder: React.FC = () => (
  <PendingModuleEmpty
    icon={<ShieldAlert className="w-6 h-6" />}
    title="Administradores e Permissões"
    description="Gestão das contas administrativas da plataforma e dos papéis de acesso."
    requirementRef="AdminPendingModules.admins"
    detail="A regra atual da base de usuários impede a listagem de contas pela administração (cada usuário só enxerga o próprio registro) e não há fluxo de criação de administradores na interface. A habilitação exige mudança de regras de segurança no backend e será feita na branch integrada de homologação."
  />
)

/** Módulo 13 — Configurações gerais. */
export const AdminSettingsPlaceholder: React.FC = () => (
  <PendingModuleEmpty
    icon={<Settings className="w-6 h-6" />}
    title="Configurações Gerais"
    description="Parâmetros globais da plataforma: regras de comissão, textos institucionais, padrões de cidade e integrações."
    requirementRef="AdminPendingModules.settings"
    detail="Não existe coleção de configurações gerais no banco de dados. Os parâmetros usados hoje (fuso do cron de mensalidades, regras de bloqueio etc.) estão definidos no backend e não são editáveis pela interface. Quando a coleção for criada, este módulo passa a editar cada parâmetro com trilha de auditoria."
  />
)
