import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertBanner,
  BTN_SECONDARY,
  INPUT_CLASS,
  PageHeader,
  PaginationBar,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { FileTextIcon, RefreshIcon, SearchIcon } from '../../design-system/Icons.tsx'
import { StatusBadge, type BadgeTone } from '../../design-system/StatusBadge.tsx'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { formatMxn } from '../../guards/billingBi.ts'
import { ROLE_LABELS } from '../../guards/policy.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { createAgendaClient, type AgendaAppointmentDto } from '../../services/agendaClient.ts'
import {
  createBillingClient,
  type BillingAdjustmentDto,
  type BillingPatientPaymentDto,
  type BillingSpecialistCutDto,
} from '../../services/billingClient.ts'

type AuditModule = 'PERSONAL' | 'AGENDA' | 'COBRANZA'

interface ClinicAuditEntry {
  id: string
  occurredAtGmt6: string
  module: AuditModule
  event: string
  actor: string
  detail: string
  tone: BadgeTone
}

const MODULE_LABELS: Record<AuditModule, string> = {
  PERSONAL: 'Personal',
  AGENDA: 'Agenda',
  COBRANZA: 'Cobranza',
}

const MODULE_TONES: Record<AuditModule, BadgeTone> = {
  PERSONAL: 'info',
  AGENDA: 'neutral',
  COBRANZA: 'positive',
}

const PAGE_SIZE = 10

export function ClinicAuditLogPage() {
  const {
    currentTenant,
    authMode,
    identityDirectory,
    refreshIdentityDirectory,
    accounts,
    appointments,
    payments,
    cuts,
    agendaApiUrl,
    billingApiUrl,
  } = useMockStore()

  const [moduleFilter, setModuleFilter] = useState<'ALL' | AuditModule>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [liveAppointments, setLiveAppointments] = useState<AgendaAppointmentDto[]>([])
  const [livePayments, setLivePayments] = useState<BillingPatientPaymentDto[]>([])
  const [liveCuts, setLiveCuts] = useState<BillingSpecialistCutDto[]>([])
  const [liveAdjustments, setLiveAdjustments] = useState<BillingAdjustmentDto[]>([])

  const isLive = authMode === 'identity'

  const handleRefresh = useCallback(() => {
    setLoading(true)
    setError('')
    setRevision((r) => r + 1)
  }, [])

  useEffect(() => {
    if (!isLive) return
    let cancelled = false
    const agendaClient = createAgendaClient(agendaApiUrl)
    const billingClient = createBillingClient(billingApiUrl)

    void Promise.allSettled([
      refreshIdentityDirectory(),
      agendaClient.listAppointments(),
      billingClient.listPayments(),
      billingClient.listCuts(),
      billingClient.listAdjustments(),
    ])
      .then(([, apptsRes, payRes, cutsRes, adjRes]) => {
        if (cancelled) return
        if (apptsRes.status === 'fulfilled') setLiveAppointments(apptsRes.value.items)
        if (payRes.status === 'fulfilled') setLivePayments(payRes.value.items)
        if (cutsRes.status === 'fulfilled') setLiveCuts(cutsRes.value.items)
        if (adjRes.status === 'fulfilled') setLiveAdjustments(adjRes.value.items)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError((err as Error).message)
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [agendaApiUrl, billingApiUrl, isLive, refreshIdentityDirectory, revision])

  const entries = useMemo<ClinicAuditEntry[]>(() => {
    if (!currentTenant) return []
    const result: ClinicAuditEntry[] = []

    const staffList = isLive
      ? (identityDirectory?.accounts ?? [])
      : accounts.filter((a) => a.tenantId === currentTenant.id)

    for (const member of staffList) {
      result.push({
        id: `staff-create-${member.id}`,
        occurredAtGmt6: member.createdAtGmt6,
        module: 'PERSONAL',
        event: 'Alta de cuenta',
        actor: member.fullName,
        detail: `${ROLE_LABELS[member.role]}${member.active ? '' : ' (desactivada)'}`,
        tone: 'info',
      })

      for (const audit of member.roleAuditLog) {
        result.push({
          id: `staff-audit-${audit.id}`,
          occurredAtGmt6: audit.occurredAtGmt6,
          module: 'PERSONAL',
          event: 'Cambio de rol o facultades',
          actor: audit.actorName,
          detail: `${member.fullName}: ${ROLE_LABELS[audit.previousRole]} → ${ROLE_LABELS[audit.nextRole]}${audit.note ? ` (${audit.note})` : ''}`,
          tone: 'info',
        })
      }
    }

    if (isLive) {
      for (const apt of liveAppointments) {
        result.push({
          id: `apt-${apt.id}`,
          occurredAtGmt6: apt.updatedAtGmt6 || apt.createdAtGmt6,
          module: 'AGENDA',
          event: `Cita ${apt.status.toLowerCase()}`,
          actor: apt.createdByName || 'Personal de clínica',
          detail: `Programada para ${formatDateTimeGmt6(apt.scheduledStartGmt6)} (${apt.durationMinutes} min)`,
          tone: apt.status === 'CANCELADA' ? 'warning' : 'neutral',
        })
      }

      for (const pay of livePayments) {
        result.push({
          id: `pay-${pay.id}`,
          occurredAtGmt6: pay.paidAtGmt6,
          module: 'COBRANZA',
          event: `Cobro ${pay.folio}`,
          actor: pay.collectedByName || 'Personal autorizado',
          detail: `Cobro registrado por ${formatMxn(pay.amountMxn)} (${pay.method})`,
          tone: 'positive',
        })
      }

      for (const cut of liveCuts) {
        result.push({
          id: `cut-${cut.id}`,
          occurredAtGmt6: cut.preparedAtGmt6,
          module: 'COBRANZA',
          event: `Corte ${cut.folio} (${cut.status})`,
          actor: cut.preparedByName || cut.specialistName,
          detail: `${cut.specialistName} · ${formatMxn(cut.totalMxn)}`,
          tone: cut.status === 'OBSERVADO' ? 'warning' : 'positive',
        })
      }

      for (const adj of liveAdjustments) {
        result.push({
          id: `adj-${adj.id}`,
          occurredAtGmt6: adj.createdAtGmt6,
          module: 'COBRANZA',
          event: `Ajuste ${adj.folio}`,
          actor: adj.actorName,
          detail: `${adj.targetType} · ${formatMxn(adj.deltaMxn)} · ${adj.reason}`,
          tone: 'warning',
        })
      }
    } else {
      for (const apt of appointments.filter((a) => a.tenantId === currentTenant.id)) {
        result.push({
          id: `apt-${apt.id}`,
          occurredAtGmt6: apt.scheduledStartGmt6,
          module: 'AGENDA',
          event: `Cita ${apt.status.toLowerCase()}`,
          actor: 'Personal de clínica',
          detail: `Programada para ${formatDateTimeGmt6(apt.scheduledStartGmt6)}`,
          tone: apt.status === 'CANCELADA' ? 'warning' : 'neutral',
        })
      }

      for (const pay of payments.filter((p) => p.tenantId === currentTenant.id)) {
        result.push({
          id: `pay-${pay.id}`,
          occurredAtGmt6: pay.paidAtGmt6,
          module: 'COBRANZA',
          event: `Cobro ${pay.folio}`,
          actor: pay.collectedByName,
          detail: `Cobro registrado por ${formatMxn(pay.amountMxn)} (${pay.method})`,
          tone: 'positive',
        })
      }

      for (const cut of cuts.filter((c) => c.tenantId === currentTenant.id)) {
        result.push({
          id: `cut-${cut.id}`,
          occurredAtGmt6: cut.preparedAtGmt6,
          module: 'COBRANZA',
          event: `Corte ${cut.folio} (${cut.status})`,
          actor: cut.preparedByName || cut.specialistName,
          detail: `${formatMxn(cut.totalMxn)}`,
          tone: cut.status === 'OBSERVADO' ? 'warning' : 'positive',
        })
      }
    }

    return result.sort((a, b) => b.occurredAtGmt6.localeCompare(a.occurredAtGmt6))
  }, [
    accounts,
    appointments,
    currentTenant,
    cuts,
    identityDirectory,
    isLive,
    liveAdjustments,
    liveAppointments,
    liveCuts,
    livePayments,
    payments,
  ])

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return entries.filter((entry) => {
      if (moduleFilter !== 'ALL' && entry.module !== moduleFilter) return false
      if (!q) return true
      return (
        entry.event.toLowerCase().includes(q) ||
        entry.actor.toLowerCase().includes(q) ||
        entry.detail.toLowerCase().includes(q)
      )
    })
  }, [entries, moduleFilter, searchQuery])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  if (!currentTenant) return null

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Administración' }, { label: 'Bitácora' }]}
        icon={<FileTextIcon className="h-5 w-5" />}
        title="Bitácora operativa de la clínica"
        description={`Registro cronológico de eventos administrativos de personal, agenda y cobranza en ${currentTenant.name} sin exponer contenido médico.`}
      />

      {error ? (
        <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} />
      ) : null}

      <SectionCard
        title="Actividad reciente"
        description={`${filtered.length} evento(s) registrado(s) en los módulos administrativos.`}
        actions={
          <button
            type="button"
            className={BTN_SECONDARY}
            disabled={loading}
            onClick={handleRefresh}
          >
            <RefreshIcon className="h-4 w-4" />
            <span>{loading ? 'Actualizando...' : 'Actualizar'}</span>
          </button>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[1fr_14rem]">
            <div>
              <label htmlFor="clinic-audit-search" className="block text-xs font-semibold text-ink">
                Buscar evento, responsable o detalle
              </label>
              <div className="relative mt-1">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="clinic-audit-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setPage(1)
                  }}
                  placeholder="Ej. Alta, cita, cobro, nombre..."
                  className={`${INPUT_CLASS} mt-0 pl-9`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="clinic-audit-module" className="block text-xs font-semibold text-ink">
                Módulo
              </label>
              <select
                id="clinic-audit-module"
                value={moduleFilter}
                onChange={(e) => {
                  setModuleFilter(e.target.value as 'ALL' | AuditModule)
                  setPage(1)
                }}
                className={INPUT_CLASS}
              >
                <option value="ALL">Todos los módulos</option>
                <option value="PERSONAL">Personal</option>
                <option value="AGENDA">Agenda</option>
                <option value="COBRANZA">Cobranza</option>
              </select>
            </div>
          </div>

          {paged.length === 0 ? (
            <p className="rounded-md border border-divider bg-slate-50 p-4 text-sm text-ink-muted">
              No hay eventos que coincidan con los filtros seleccionados.
            </p>
          ) : (
            <div className="table-wrapper rounded-lg border border-divider bg-surface">
              <table className="vital-table">
                <caption className="sr-only">Bitácora operativa de {currentTenant.name}</caption>
                <thead>
                  <tr>
                    <th scope="col">Fecha (GMT-6)</th>
                    <th scope="col" className="text-center">Módulo</th>
                    <th scope="col">Evento</th>
                    <th scope="col">Responsable</th>
                    <th scope="col">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((entry) => (
                    <tr key={entry.id}>
                      <td data-label="Fecha (GMT-6)" className="font-mono text-xs whitespace-nowrap text-ink-muted">
                        {formatDateTimeGmt6(entry.occurredAtGmt6)}
                      </td>
                      <td data-label="Módulo" className="text-center">
                        <StatusBadge tone={MODULE_TONES[entry.module]} label={MODULE_LABELS[entry.module]} />
                      </td>
                      <td data-label="Evento" className="font-semibold text-ink">
                        {entry.event}
                      </td>
                      <td data-label="Responsable" className="text-sm text-ink">
                        {entry.actor}
                      </td>
                      <td data-label="Detalle" className="text-xs text-ink-muted">
                        {entry.detail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <PaginationBar
            page={safePage}
            pageSize={PAGE_SIZE}
            totalCount={filtered.length}
            noun="eventos"
            onPageChange={setPage}
          />
        </div>
      </SectionCard>
    </div>
  )
}
