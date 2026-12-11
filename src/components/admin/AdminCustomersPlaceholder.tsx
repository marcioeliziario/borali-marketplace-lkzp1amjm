import React from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { ShieldCheck, UserCog } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { useAuth } from '@/contexts/AuthContext'
import { pendingFor } from '@/lib/adminPendingRequirements'

/**
 * Módulo 3 — Gestão de Clientes.
 * SEM backend: a coleção users só permite ao próprio registro se listar
 * (listRule = id = @request.auth.id). Nada é simulado aqui — a tela explica
 * a pendência e fica pronta para a listagem real na branch de homologação.
 */
export const AdminCustomersPlaceholder: React.FC = () => {
  const { user } = useAuth()

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-bold text-slate-900 text-lg">Gestão de Clientes</h3>
        <p className="text-xs text-slate-500">
          Contas de compradores da plataforma, com dados de contato e histórico de pedidos.
        </p>
      </div>

      <EmptyState
        icon={<UserCog className="w-6 h-6" />}
        title="Listagem de clientes ainda não habilitada"
        description="A base de dados da plataforma ainda não permite que a administração liste contas de clientes — cada usuário só enxerga o próprio cadastro. Esse acesso será habilitado na branch integrada de homologação, com regra de segurança revisada (sem expor dados pessoais além do necessário)."
        className="max-w-xl"
      />

      <Card className="border-slate-200 bg-white">
        <CardContent className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <ShieldCheck className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />
            Sessão administrativa atual
          </div>
          <p className="text-xs text-slate-500">
            Você está autenticado como <strong className="text-slate-700">
              {user?.email}
            </strong>{' '}
            (função: {user?.role}). Enquanto a listagem de clientes não existir, os dados de
            compradores continuam acessíveis apenas via operações pontuais de pedido — nada é
            exibido em massa aqui.
          </p>
          <p className="text-[11px] text-slate-400">
            Requisito registrado para a branch integrada: regra de leitura de usuários para admins +
            tela de busca com filtro por função. Detalhes em{' '}
            <code className="font-mono">src/lib/adminPendingRequirements.ts</code>.
          </p>
        </CardContent>
      </Card>

      <p className="sr-only">
        Pendências deste módulo:{' '}
        {pendingFor('clientes')
          .map((r) => r.title)
          .join('; ')}
      </p>
    </div>
  )
}
