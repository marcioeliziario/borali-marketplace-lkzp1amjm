import { useEffect } from 'react'
import { setInOnboardingFlow } from '@/lib/pwaState'

/**
 * Sincroniza o estado de "onboarding em andamento" com o PWA (usado pela
 * camada de atualização para adiar recargas durante o fluxo guiado).
 * Usado dentro do MerchantDashboard (a UI de onboarding vive lá).
 */
export function useMerchantOnboardingPWA(onboardingActive: boolean): void {
  useEffect(() => {
    setInOnboardingFlow(onboardingActive)
  }, [onboardingActive])
}
