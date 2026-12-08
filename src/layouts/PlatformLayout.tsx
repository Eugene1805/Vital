import type { ReactNode } from 'react'
import { ChartBarIcon, ClinicIcon, FileTextIcon, ShieldIcon } from '../design-system/Icons.tsx'
import { AppShell } from './AppShell.tsx'

export function PlatformLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell
      accent="platform"
      brandIcon={<ShieldIcon className="h-5 w-5" />}
      contextBadge="Plataforma"
      subtitle="Gobernanza global de clínicas y planes (sin acceso clínico)"
      navItems={[
        { to: '/platform/clinics', label: 'Clínicas y planes', icon: <ClinicIcon className="h-4 w-4" /> },
        { to: '/platform/bi', label: 'Indicadores', icon: <ChartBarIcon className="h-4 w-4" /> },
        { to: '/platform/audit', label: 'Bitácora', icon: <FileTextIcon className="h-4 w-4" /> },
      ]}
    >
      {children}
    </AppShell>
  )
}
