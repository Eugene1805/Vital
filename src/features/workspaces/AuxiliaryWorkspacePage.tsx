import { Link } from 'react-router'
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  PageHeader,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { StateView } from '../../design-system/StateView.tsx'
import { StatusBadge } from '../../design-system/StatusBadge.tsx'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { integratedProfile } from '../../services/integratedProfile.ts'
import { useLinkedSpecialists } from './useLinkedSpecialists.ts'

export function AuxiliaryWorkspacePage() {
  return integratedProfile ? <IntegratedAuxiliaryWorkspace /> : <PrototypeAuxiliaryWorkspace />
}

function IntegratedAuxiliaryWorkspace() {
  const { currentUser, currentTenant } = useMockStore()
  const links = useLinkedSpecialists(currentUser?.id, currentTenant?.id)
  if (!currentUser || !currentTenant) return null

  const specialists = links?.specialists ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Espacio operativo auxiliar"
        title="Mi ámbito"
        description={`Sesión operativa de ${currentUser.fullName} en ${currentTenant.name}. Acceso limitado a gestión administrativa, citas y preparaciones dentro de tu ámbito vinculado.`}
      />

      <div className="grid gap-6 md:grid-cols-2">
        <SectionCard
          title="Especialistas vinculados vigentes"
          description="Solo puedes gestionar citas, fichas y preparaciones de pacientes asignados a estos especialistas."
        >
          {!links ? (
            <StateView
              mode="loading"
              title="Consultando especialistas..."
              message="Obteniendo vínculos operativos vigentes."
            />
          ) : links.error ? (
            <StateView
              mode="error"
              title="No fue posible consultar tus vínculos"
              message={links.error}
            />
          ) : specialists.length === 0 ? (
            <StateView
              mode="empty"
              title="Sin especialistas vinculados"
              message="El Administrador de Clínica debe vincularte con al menos un especialista en Personal."
            />
          ) : (
            <ul className="space-y-2.5">
              {specialists.map((specialist) => (
                <li
                  key={specialist.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3.5 py-2.5 text-sm"
                >
                  <span className="font-semibold text-ink">{specialist.fullName}</span>
                  <StatusBadge tone="positive" label="Vínculo activo" />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="Facultades administrativas habilitadas"
          description="Permisos vigentes asignados a tu cuenta dentro de la clínica."
        >
          <ul className="space-y-2.5 text-sm">
            <li className="flex items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3.5 py-2.5">
              <span className="font-medium text-ink">Gestión de citas en ámbito</span>
              <StatusBadge tone="positive" label="Habilitado" />
            </li>
            <li className="flex items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3.5 py-2.5">
              <span className="font-medium text-ink">Registrar pacientes</span>
              <StatusBadge
                tone={currentUser.permissions.canRegisterPatients ? 'positive' : 'neutral'}
                label={currentUser.permissions.canRegisterPatients ? 'Habilitado' : 'No habilitado'}
              />
            </li>
            <li className="flex items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3.5 py-2.5">
              <span className="font-medium text-ink">Asignar responsable inicial</span>
              <StatusBadge
                tone={currentUser.permissions.canAssignInitialPrimary ? 'positive' : 'neutral'}
                label={
                  currentUser.permissions.canAssignInitialPrimary ? 'Habilitado' : 'No habilitado'
                }
              />
            </li>
            <li className="flex items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3.5 py-2.5">
              <span className="font-medium text-ink">Consulta y descarga de estudios PDF</span>
              <StatusBadge tone="info" label="Solo lectura" />
            </li>
          </ul>
        </SectionCard>
      </div>

      <SectionCard
        title="Accesos rápidos"
        description="Navega directamente a las operaciones diarias de tu rol."
      >
        <nav className="flex flex-wrap gap-3" aria-label="Operaciones auxiliares">
          <Link to="/admin/appointments" className={BTN_PRIMARY}>
            Ir a Agenda
          </Link>
          <Link to="/admin/patients" className={BTN_SECONDARY}>
            Pacientes
          </Link>
          {currentUser.permissions.canRegisterPatients ? (
            <Link to="/admin/patients/new" className={BTN_SECONDARY}>
              Registrar paciente
            </Link>
          ) : null}
          <Link to="/admin/billing" className={BTN_SECONDARY}>
            Cobranza y cortes
          </Link>
        </nav>
      </SectionCard>
    </div>
  )
}

function PrototypeAuxiliaryWorkspace() {
  const { currentUser, currentTenant, accounts } = useMockStore()
  if (!currentUser || !currentTenant) return null

  const linkedSpecialists = currentUser.linkedSpecialistIds
    .map((id) => accounts.find((a) => a.id === id && a.tenantId === currentTenant.id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))

  return (
    <div className="space-y-6">
      <div className="border-b border-divider pb-5">
        <p className="text-xs font-medium text-clinical">Mi ámbito de trabajo</p>
        <h1 className="mt-1 text-2xl font-bold text-ink sm:text-3xl">
          Ámbito operativo auxiliar
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Sesión operativa de {currentUser.fullName} en {currentTenant.name}. Sin acceso a notas ni diagnósticos clínicos.
        </p>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-divider bg-surface p-5">
          <h2 className="text-lg font-bold text-ink">Facultades administrativas habilitadas</h2>
          <ul className="mt-3 space-y-2.5 text-sm">
            <li className="flex items-center justify-between gap-2">
              <span>Registrar pacientes de la clínica</span>
              <StatusBadge
                tone={currentUser.permissions.canRegisterPatients ? 'positive' : 'neutral'}
                label={currentUser.permissions.canRegisterPatients ? 'Habilitado' : 'No habilitado'}
              />
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>Asignar responsable inicial</span>
              <StatusBadge
                tone={currentUser.permissions.canAssignInitialPrimary ? 'positive' : 'neutral'}
                label={
                  currentUser.permissions.canAssignInitialPrimary ? 'Habilitado' : 'No habilitado'
                }
              />
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>Cargar estudios PDF en ámbito</span>
              <StatusBadge
                tone={currentUser.permissions.canUploadStudies ? 'positive' : 'neutral'}
                label={currentUser.permissions.canUploadStudies ? 'Habilitado' : 'No habilitado'}
              />
            </li>
          </ul>
        </div>

        <div className="rounded-lg border border-divider bg-surface p-5">
          <h2 className="text-lg font-bold text-ink">
            Especialistas vinculados vigentes ({linkedSpecialists.length})
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Los pacientes con alguno de estos especialistas como responsable principal o tratante integran tu ámbito habitual.
          </p>
          {linkedSpecialists.length === 0 ? (
            <p className="mt-4 rounded-md border border-divider bg-slate-50 p-3 text-sm text-ink-muted">
              No tienes especialistas vinculados actualmente. El Administrador de Clínica debe asignarlos en
              Personal y roles.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {linkedSpecialists.map((spec) => (
                <li
                  key={spec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-semibold text-ink">{spec.fullName}</p>
                    <p className="text-xs text-ink-muted">{spec.specialty ?? 'General'}</p>
                  </div>
                  <StatusBadge
                    tone={spec.active ? 'positive' : 'neutral'}
                    label={spec.active ? 'Vínculo activo' : 'Especialista desactivado'}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="rounded-lg border border-blue-300 bg-info-bg p-4 text-sm text-info-ink">
        <p>
          <strong>Accesos rápidos:</strong> gestiona la{' '}
          <Link to="/admin/appointments" className="font-semibold underline">
            Agenda clínica
          </Link>
          , consulta tu listado de pacientes y captura preparaciones preliminares en{' '}
          <Link to="/admin/patients" className="font-semibold underline">
            Pacientes
          </Link>
          , opera{' '}
          <Link to="/admin/billing" className="font-semibold underline">
            Cobranza y cortes
          </Link>{' '}
          o solicita permisos temporales en{' '}
          <Link to="/admin/exceptional-access" className="font-semibold underline">
            Acceso excepcional
          </Link>
          .
        </p>
      </section>
    </div>
  )
}
