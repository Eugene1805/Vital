import type { ReactNode } from 'react'
import {
  CalendarIcon,
  ChartBarIcon,
  ClockIcon,
  FileTextIcon,
  FolderIcon,
  HomeIcon,
  KeyIcon,
  UsersIcon,
  WalletIcon,
} from '../design-system/Icons.tsx'
import { useMockStore } from '../mocks/useMockStore.ts'
import { AppShell } from './AppShell.tsx'
import { integratedProfile } from '../services/integratedProfile.ts'

export function AdminClinicLayout({ children }: { children: ReactNode }) {
  const { currentUser, currentTenant } = useMockStore()

  const navItems =
    currentUser?.role === 'ADMIN_CLINICA'
      ? [
          { to: '/admin/staff', label: 'Personal', icon: <UsersIcon className="h-4 w-4" /> },
          { to: '/admin/patients', label: 'Pacientes', icon: <FolderIcon className="h-4 w-4" /> },
          { to: '/admin/appointments', label: 'Agenda', icon: <CalendarIcon className="h-4 w-4" /> },
          { to: '/admin/schedules', label: 'Horarios', icon: <ClockIcon className="h-4 w-4" /> },
          { to: '/admin/exceptional-access', label: 'Accesos excepcionales', icon: <KeyIcon className="h-4 w-4" /> },
          { to: '/admin/billing', label: 'Cobranza y cortes', icon: <WalletIcon className="h-4 w-4" /> },
          { to: '/admin/bi', label: 'Indicadores', icon: <ChartBarIcon className="h-4 w-4" /> },
          { to: '/admin/audit', label: 'Bitácora', icon: <FileTextIcon className="h-4 w-4" /> },
          ...(!integratedProfile ? [{ to: '/admin/plan', label: 'Plan y vigencia' }] : []),
        ]
      : [
          { to: '/admin/workspace', label: 'Mi ámbito', icon: <HomeIcon className="h-4 w-4" /> },
          { to: '/admin/appointments', label: 'Agenda', icon: <CalendarIcon className="h-4 w-4" /> },
          { to: '/admin/patients', label: 'Pacientes', icon: <UsersIcon className="h-4 w-4" /> },
          { to: '/admin/exceptional-access', label: 'Acceso excepcional', icon: <KeyIcon className="h-4 w-4" /> },
          { to: '/admin/billing', label: 'Cobranza y cortes', icon: <WalletIcon className="h-4 w-4" /> },
        ]

  return (
    <AppShell
      accent="admin"
      brandIcon={<UsersIcon className="h-5 w-5" />}
      contextBadge={
        currentUser?.role === 'ADMIN_CLINICA' ? 'Admin de Clínica' : 'Auxiliar Administrativo'
      }
      subtitle={
        currentTenant
          ? `${currentTenant.name} (${currentTenant.slug})`
          : 'Administración de clínica'
      }
      navItems={integratedProfile
        ? navItems.filter(item => item.to !== '/admin/exceptional-access')
        : navItems}
    >
      {children}
    </AppShell>
  )
}
