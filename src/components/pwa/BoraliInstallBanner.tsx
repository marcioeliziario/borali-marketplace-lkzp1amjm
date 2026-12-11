import { useEffect, useState } from 'react'
import { Download, Share, PlusSquare, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getInstallPrompt, subscribeInstall } from '@/lib/pwaState'
import type { BeforeInstallPromptEvent } from '@/lib/pwa'

/**
 * Banner discreto de instalação do PWA.
 *
 * - Android/Chromium: usa o beforeinstallprompt capturado (prompt nativo).
 * - iPhone/iPad: mostra instruções "Adicionar à Tela de Início" (o iOS não
 *   dispara beforeinstallprompt; instruções manuais são a forma correta).
 * - Não aparece se já está instalado (display-mode standalone) e nunca é
 *   intrusivo: aparece apenas após 6s, é dispensável e fica num canto.
 */
export const BoraliInstallBanner = () => {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(() =>
    getInstallPrompt(),
  )
  const [isIOS, setIsIOS] = useState(false)
  const [visible, setVisible] = useState(false)
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem('borali_install_dismissed') === '1'
    } catch {
      return false
    }
  })
  const [standalone, setStandalone] = useState(false)

  useEffect(() => {
    const standaloneNow =
      window.matchMedia('(display-mode: standalone)').matches ||
      // iOS Safari
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    setStandalone(standaloneNow)

    const ua = window.navigator.userAgent
    const isIOSDevice =
      /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in document)
    setIsIOS(isIOSDevice)

    if (standaloneNow) return

    const unsub = subscribeInstall(() => setPromptEvent(getInstallPrompt()))

    // Aparece só depois de 6s, para não atrapalhar a primeira impressão.
    const timer = window.setTimeout(() => setVisible(true), 6000)
    return () => {
      unsub()
      window.clearTimeout(timer)
    }
  }, [])

  if (standalone || dismissed) return null

  const hasPrompt = !!promptEvent && !isIOS
  const showIOSGuide = isIOS

  if (!hasPrompt && !showIOSGuide) return null
  if (!visible) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      window.localStorage.setItem('borali_install_dismissed', '1')
    } catch {
      /* storage indisponível: só não persiste a escolha */
    }
  }

  const handleInstall = async () => {
    if (!promptEvent) return
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    if (choice.outcome === 'accepted') setStandalone(true)
    setPromptEvent(null)
  }

  return (
    <div
      className="fixed bottom-20 md:bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-96 z-50 rounded-xl border border-slate-200 bg-white shadow-lg p-4 space-y-3"
      role="region"
      aria-label="Instalar o Borali"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/icons/icon-192.png"
            alt=""
            width={40}
            height={40}
            className="rounded-lg shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">Instalar o Borali</p>
            <p className="text-[11px] text-slate-500 truncate">
              Acesso rápido pela tela inicial do celular
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          aria-label="Dispensar aviso de instalação"
          onClick={dismiss}
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      {hasPrompt ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            className="bg-[#1754AE] hover:bg-[#12428C] text-white"
            onClick={handleInstall}
          >
            <Download className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Instalar app
          </Button>
          <Button size="sm" variant="outline" onClick={dismiss}>
            Agora não
          </Button>
        </div>
      ) : (
        <ol className="text-[11px] text-slate-600 space-y-1.5 list-none">
          <li className="flex items-center gap-2">
            <span className="w-4 h-4 rounded bg-[#1754AE] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
              1
            </span>
            <Share className="w-3.5 h-3.5 text-[#1754AE] shrink-0" aria-hidden="true" />
            Toque no botão <strong>Compartilhar</strong> do Safari
          </li>
          <li className="flex items-center gap-2">
            <span className="w-4 h-4 rounded bg-[#1754AE] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <PlusSquare className="w-3.5 h-3.5 text-[#1754AE] shrink-0" aria-hidden="true" />
            Escolha <strong>Adicionar à Tela de Início</strong>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-4 h-4 rounded bg-[#1754AE] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
              3
            </span>
            <span className="min-w-0">
              Confirme com <strong>Adicionar</strong> — o Borali abre como app
            </span>
          </li>
        </ol>
      )}
    </div>
  )
}

export default BoraliInstallBanner
