import type { ReactNode } from 'react'
import {
  CalendarIcon,
  ChartBarIcon,
  ClinicIcon,
  ClockIcon,
  FileTextIcon,
  FolderIcon,
} from '../design-system/Icons.tsx'
import { useMockStore } from '../mocks/useMockStore.ts'
import { integratedProfile } from '../services/integratedProfile.ts'
import { AppShell } from './AppShell.tsx'

export function ClinicalLayout({ children }: { children: ReactNode }) {
  const { currentUser, currentTenant } = useMockStore()

  const badge = currentUser?.specialty
    ? `Espacio Clínico (${currentUser.specialty})`
    : 'Espacio Clínico'

  const navItems = [
    ...(integratedProfile
      ? [{ to: '/clinical/appointments', label: 'Mi agenda', icon: <CalendarIcon className="h-4 w-4" /> }]
      : []),
    { to: '/clinical/records', label: 'Mis expedientes', icon: <FolderIcon className="h-4 w-4" /> },
    { to: '/clinical/open-notes', label: 'Notas abiertas', icon: <FileTextIcon className="h-4 w-4" /> },
    { to: '/clinical/schedule', label: 'Mi disponibilidad', icon: <ClockIcon className="h-4 w-4" /> },
    { to: '/clinical/resources', label: 'Consultorios y quirófanos', icon: <ClinicIcon className="h-4 w-4" /> },
    { to: '/clinical/my-cuts', label: 'Mis cortes', icon: <ChartBarIcon className="h-4 w-4" /> },
    ...(!integratedProfile
      ? [{ to: '/clinical/workspace', label: 'Espacio clínico', icon: <ClinicIcon className="h-4 w-4" /> }]
      : []),
  ]

  return (
    <AppShell
      accent="clinical"
      brandIcon={<ClinicIcon className="h-5 w-5" />}
      contextBadge={badge}
      subtitle={
        currentTenant
          ? `${currentTenant.name} (${currentTenant.slug})`
          : 'Operación clínica por especialidad'
      }
      navItems={navItems}
    >
      {children}
    </AppShell>
  )
}
