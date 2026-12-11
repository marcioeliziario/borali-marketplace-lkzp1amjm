import React from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { APPLICATION_STATUS_META, type StoreApplication } from '@/lib/storeApplicationsMock'

/** Tela "Solicitação recebida" exibida após o envio (mock) do formulário. */
export const StoreApplyConfirmation: React.FC<{ application: StoreApplication }> = ({
  application,
}) => {
  const navigate = useNavigate()
  const meta = APPLICATION_STATUS_META.recebida
  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#F5F7FA] py-10">
      <div className="max-w-lg mx-auto px-4">
        <Card className="border-emerald-200">
          <CardContent className="p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7 text-emerald-600" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">{meta.label}</h1>
            <p className="text-sm text-slate-600">
              Recebemos a solicitação de cadastro de <strong>{application.trade_name}</strong>. A
              administração Borali vai analisar os dados e você será contactado pelo e-mail
              informado.
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs text-slate-600 space-y-1">
              <p>
                <span className="font-semibold text-slate-800">Protocolo:</span>{' '}
                {application.protocol}
              </p>
              <p>
                <span className="font-semibold text-slate-800">Status atual:</span> {meta.label} —{' '}
                {meta.description}
              </p>
              <p className="text-[10px] text-amber-700 flex items-start gap-1 pt-1">
                <Lock className="w-3 h-3 mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  Registro em modo demonstração (não gravado no banco). Persistência real disponível
                  após homologação.
                </span>
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
              <Button variant="outline" onClick={() => navigate('/obidos')}>
                Voltar ao marketplace
              </Button>
              <Button onClick={() => window.location.reload()}>Nova solicitação</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default StoreApplyConfirmation
