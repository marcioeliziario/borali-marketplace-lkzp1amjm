/* Layout Component - A component that wraps the main content of the app
   - Use this file to add a header, footer, or other elements that should be present on every page
   - This component is used in the App.tsx file to wrap the main content of the app */

import { Outlet } from 'react-router-dom'
import Header from './layout/Header'
import Footer from './layout/Footer'
import MobileNav from './layout/MobileNav'
import { OfflineBanner } from '@/components/pwa/OfflineBanner'
import { BoraliInstallBanner } from '@/components/pwa/BoraliInstallBanner'
import { PwaUpdatePrompt } from '@/components/pwa/PwaUpdatePrompt'

export default function Layout() {
  return (
    <div className="flex flex-col min-h-dvh bg-[#F5F7FA] text-[#172033] antialiased">
      <OfflineBanner />
      <Header />
      <main className="flex-1 pb-16 md:pb-0">
        <Outlet />
      </main>
      <Footer />
      <MobileNav />
      <BoraliInstallBanner />
      <PwaUpdatePrompt />
    </div>
  )
}
