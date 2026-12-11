/**
 * PWA — estado compartilhado (singletons fora do React).
 *
 * Guarda o evento beforeinstallprompt capturado e notifica subscribers quando
 * surge uma nova versão do app (SW waiting). Mantido fora do React para que o
 * registro do SW (main.tsx) e a UI (componentes) compartilhem o mesmo estado
 * sem acoplamento entre eles.
 */

import type { BeforeInstallPromptEvent } from './pwa'

let installPrompt: BeforeInstallPromptEvent | null = null
const installListeners = new Set<() => void>()

let updateAvailable = false
const updateListeners = new Set<() => void>()

/**
 * Flag paralela: o lojista está no meio do fluxo guiado de onboarding
 * (8 passos, formulários com estado local). Atualização de versão espera.
 */
let onboardingActive = false

export function setInOnboardingFlow(active: boolean): void {
  onboardingActive = active
}

export function isInOnboardingFlow(): boolean {
  return onboardingActive
}

export function getInstallPrompt(): BeforeInstallPromptEvent | null {
  return installPrompt
}

export function setInstallPrompt(event: BeforeInstallPromptEvent | null): void {
  installPrompt = event
  installListeners.forEach((l) => l())
}

export function subscribeInstall(cb: () => void): () => void {
  installListeners.add(cb)
  return () => {
    installListeners.delete(cb)
  }
}

export function isUpdateAvailable(): boolean {
  return updateAvailable
}

export function notifyUpdateAvailable(): void {
  if (updateAvailable) return
  updateAvailable = true
  updateListeners.forEach((l) => l())
}

export function clearUpdateAvailable(): void {
  updateAvailable = false
  updateListeners.forEach((l) => l())
}

export function subscribeUpdate(cb: () => void): () => void {
  updateListeners.add(cb)
  return () => {
    updateListeners.delete(cb)
  }
}
