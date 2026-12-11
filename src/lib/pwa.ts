/**
 * PWA — registro do service worker + captura do prompt de instalação.
 *
 * - O SW só é registrado em build de produção (import.meta.env.PROD);
 *   no preview/dev o registro é pulado para não cachear nada agressivamente.
 * - O evento `beforeinstallprompt` é capturado (não consumido) e guardado no
 *   singleton do PWA, para o botão discreto de instalação (BoraliInstallBanner).
 */

import { notifyUpdateAvailable, setInstallPrompt, isInOnboardingFlow } from '@/lib/pwaState'

const SW_URL = '/sw.js'

/** true quando o usuário está num fluxo que não deve ser interrompido por reload. */
export function isInSensitiveFlow(): boolean {
  if (typeof window === 'undefined') return false
  if (isInOnboardingFlow()) return true
  const path = window.location.pathname
  return (
    path.includes('/checkout') ||
    path.includes('/venda-no-borali/solicitar') ||
    path.includes('/painel-lojista/pedidos')
  )
}

export function initPWA(): void {
  if (typeof window === 'undefined') return
  if (!('serviceWorker' in navigator)) return

  // Captura o prompt de instalação nativo (Android/Chromium) sem consumi-lo.
  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault()
    setInstallPrompt(event as BeforeInstallPromptEvent)
  })
  window.addEventListener('appinstalled', () => {
    setInstallPrompt(null)
  })

  if (!import.meta.env.PROD) {
    // Ambiente de desenvolvimento/preview: SW desligado por segurança.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration(SW_URL).then((reg) => {
        if (reg) void reg.unregister()
      })
    }
    return
  }

  if (document.readyState === 'complete') {
    registerSW()
  } else {
    window.addEventListener('load', registerSW, { once: true })
  }
}

function registerSW(): void {
  navigator.serviceWorker
    .register(SW_URL, { scope: '/' })
    .then((registration) => {
      // Procura uma versão nova assim que registra (o SW novo fica "waiting").
      registration.update().catch(() => {})
      // E depois, periodicamente a cada 60 min.
      window.setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000)

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing
        if (!installing) return
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            // Nova versão instalada e esperando: avisa a UI (não recarrega sozinho).
            notifyUpdateAvailable()
          }
        })
      })
    })
    .catch(() => {
      // Registro do SW nunca deve derrubar o app.
    })
}

/**
 * Aplica a nova versão: diz ao SW waiting para assumir (skipWaiting já é
 * seguro — o SW não cacheia rotas autenticadas) e recarrega a página.
 * Chamado apenas pelo clique explícito do usuário em "Atualizar".
 */
export function applyPendingUpdate(): void {
  navigator.serviceWorker.getRegistration().then((reg) => {
    const sw = reg?.waiting
    if (sw) {
      sw.addEventListener('statechange', (e) => {
        const target = e.target as ServiceWorker
        if (target.state === 'activated') window.location.reload()
      })
      sw.postMessage({ type: 'SKIP_WAITING' })
      // Fallback: se por qualquer motivo o statechange não disparar.
      window.setTimeout(() => window.location.reload(), 3000)
    } else {
      window.location.reload()
    }
  })
}

/** Interface mínima do evento beforeinstallprompt (não padronizada no TS lib). */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
