import { FlaskConical } from 'lucide-react'

/**
 * Banner de identificação de MODO DEMONSTRAÇÃO — exibido em todas as telas do
 * fluxo de candidatura de estabelecimentos (/venda-no-borali e solicitar).
 *
 * O envio NÃO vai para o banco nem para a rede: fica só na memória da sessão
 * (src/lib/storeApplicationsMock.ts).
 */
export const DemoModeBanner: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`flex items-start gap-2.5 rounded-xl border border-dashed border-amber-300 bg-amber-50 px-4 py-3 ${className}`}
    role="note"
    aria-label="Ambiente de demonstração"
  >
    <FlaskConical className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" aria-hidden="true" />
    <div>
      <p className="text-xs font-bold text-amber-900">Ambiente de demonstração</p>
      <p className="text-[11px] text-amber-800 leading-relaxed mt-0.5">
        Nenhuma informação é enviada ou armazenada — o envio não sai do seu navegador e nada é
        gravado no banco do Borali. <strong>Use apenas dados fictícios</strong>; ao recarregar a
        página, tudo é descartado.
      </p>
    </div>
  </div>
)

export default DemoModeBanner
