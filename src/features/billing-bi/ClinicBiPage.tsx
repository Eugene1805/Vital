import { useEffect, useState } from 'react'
import { DEV_TOOLS_ENABLED } from '../../config/devTools.ts'
import {
  BTN_SECONDARY,
  HeaderStatCard,
  INPUT_CLASS,
  PageHeader,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import {
  CalendarIcon,
  ChartBarIcon,
  CheckCircleIcon,
  UsersIcon,
  WalletIcon,
} from '../../design-system/Icons.tsx'
import {
  BiDonutChart,
  BiHeadlineCard,
  BiHorizontalBarList,
  BiVerticalBarChart,
} from './BiCharts.tsx'
import { formatDateTimeGmt6, nowGmt6Iso, todayGmt6Date } from '../../design-system/gmt6.ts'
import type {
  AppointmentActivityData,
  ClinicKpiKey,
  CompletedConsultationsData,
  CutsStatusData,
  KpiEnvelope,
  OperatingRoomUsageData,
  RecordedPaymentsData,
} from '../../domain/types.ts'
import { PAYMENT_METHOD_LABELS, evaluateClinicKpis, formatMxn } from '../../guards/billingBi.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { BiApiError, createBiClient } from '../../services/biClient.ts'
import { createBillingClient, type BillingAdjustmentDto } from '../../services/billingClient.ts'
import { listVisiblePatients } from '../../services/clinicalClient.ts'
import { integratedProfile } from '../../services/integratedProfile.ts'
import { KpiCard } from './KpiCard.tsx'

interface LiveClinicBiState {
  key: string
  agendaActivity: KpiEnvelope<ClinicKpiKey, AppointmentActivityData>
  completedConsultations: KpiEnvelope<ClinicKpiKey, CompletedConsultationsData>
  recordedPayments: KpiEnvelope<ClinicKpiKey, RecordedPaymentsData>
  cutsStatus: KpiEnvelope<ClinicKpiKey, CutsStatusData>
  operatingRoomsUsage: KpiEnvelope<ClinicKpiKey, OperatingRoomUsageData>
  adjustments: BillingAdjustmentDto[]
}

function unavailableClinicState(key: string, reason: string): LiveClinicBiState {
  const evaluatedAtGmt6 = nowGmt6Iso()
  return {
    key,
    agendaActivity: {
      kpiKey: 'AGENDA_ACTIVITY',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
    completedConsultations: {
      kpiKey: 'COMPLETED_CONSULTATIONS',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
    recordedPayments: {
      kpiKey: 'RECORDED_PAYMENTS',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
    cutsStatus: {
      kpiKey: 'CUTS_STATUS',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
    operatingRoomsUsage: {
      kpiKey: 'OPERATING_ROOM_USAGE',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
    adjustments: [],
  }
}

async function fetchLiveClinicBiState(params: {
  key: string
  biClient: ReturnType<typeof createBiClient>
  billingClient: ReturnType<typeof createBillingClient>
  periodStart: string
  periodEnd: string
  faultAgenda: boolean
  faultClinical: boolean
  faultBilling: boolean
}): Promise<LiveClinicBiState> {
  const {
    key,
    biClient,
    billingClient,
    periodStart,
    periodEnd,
    faultAgenda,
    faultClinical,
    faultBilling,
  } = params
  const evaluatedAtGmt6 = nowGmt6Iso()
  const from = periodStart || undefined
  const to = periodEnd || undefined

  const dashboardPromise = biClient.getClinicDashboard(from, to).catch((err: unknown) => {
    const reason =
      err instanceof BiApiError
        ? err.problem.message
        : 'No fue posible consultar los indicadores de la clínica en este momento.'
    return unavailableClinicState(key, reason)
  })

  const adjustmentsPromise: Promise<BillingAdjustmentDto[]> = faultBilling
    ? Promise.resolve([])
    : billingClient
        .listAdjustments()
        .then((res) => res.items)
        .catch(() => [])

  const [dashboard, adjustments] = await Promise.all([dashboardPromise, adjustmentsPromise])

  return {
    key,
    agendaActivity: faultAgenda
      ? {
          kpiKey: 'AGENDA_ACTIVITY',
          status: 'UNAVAILABLE',
          data: null,
          evaluatedAtGmt6,
          reason: 'La información de agenda no está disponible temporalmente.',
        }
      : dashboard.agendaActivity,
    completedConsultations: faultClinical
      ? {
          kpiKey: 'COMPLETED_CONSULTATIONS',
          status: 'UNAVAILABLE',
          data: null,
          evaluatedAtGmt6,
          reason: 'La información de consultas realizadas no está disponible temporalmente.',
        }
      : dashboard.completedConsultations,
    recordedPayments: faultBilling
      ? {
          kpiKey: 'RECORDED_PAYMENTS',
          status: 'UNAVAILABLE',
          data: null,
          evaluatedAtGmt6,
          reason: 'La información de cobros no está disponible temporalmente.',
        }
      : dashboard.recordedPayments,
    cutsStatus: faultBilling
      ? {
          kpiKey: 'CUTS_STATUS',
          status: 'UNAVAILABLE',
          data: null,
          evaluatedAtGmt6,
          reason: 'La información de cortes no está disponible temporalmente.',
        }
      : dashboard.cutsStatus,
    operatingRoomsUsage: faultAgenda
      ? {
          kpiKey: 'OPERATING_ROOM_USAGE',
          status: 'UNAVAILABLE',
          data: null,
          evaluatedAtGmt6,
          reason: 'La información de quirófanos no está disponible temporalmente.',
        }
      : dashboard.operatingRoomsUsage,
    adjustments,
  }
}

export function ClinicBiPage() {
  const {
    currentTenant,
    accounts,
    patients,
    identityDirectory,
    refreshIdentityDirectory,
    authMode,
    biApiUrl,
    billingApiUrl,
    appointments,
    encounters,
    payments,
    cuts,
    operatingRooms,
    operatingRoomReservations,
  } = useMockStore()

  const [biClient] = useState(() => createBiClient(biApiUrl))
  const [billingClient] = useState(() => createBillingClient(billingApiUrl))

  const [periodStart, setPeriodStart] = useState(() => integratedProfile ? todayGmt6Date().slice(0, 7) + '-01' : '2026-11-01')
  const [periodEnd, setPeriodEnd] = useState(() => integratedProfile ? todayGmt6Date() : '2026-11-30')
  const [faultAgenda, setFaultAgenda] = useState(false)
  const [faultClinical, setFaultClinical] = useState(false)
  const [faultBilling, setFaultBilling] = useState(false)

  const [liveBiState, setLiveBiState] = useState<LiveClinicBiState | null>(null)
  const [livePatientsCount, setLivePatientsCount] = useState<{ key: string; count: number } | null>(
    null,
  )

  const isLive = authMode === 'identity'
  const validPeriod = Boolean(periodStart && periodEnd && periodStart <= periodEnd)
  const liveKey =
    isLive && currentTenant && (!integratedProfile || validPeriod)
      ? `${currentTenant.id}:${periodStart}:${periodEnd}:${faultAgenda}:${faultClinical}:${faultBilling}`
      : ''

  useEffect(() => {
    if (integratedProfile && isLive) void refreshIdentityDirectory()
  }, [isLive, refreshIdentityDirectory])

  useEffect(() => {
    if (!liveKey) return
    let cancelled = false

    void fetchLiveClinicBiState({
      key: liveKey,
      biClient,
      billingClient,
      periodStart,
      periodEnd,
      faultAgenda,
      faultClinical,
      faultBilling,
    }).then((next) => {
      if (!cancelled) {
        setLiveBiState(next)
      }
    })

    return () => {
      cancelled = true
    }
  }, [biClient, billingClient, faultAgenda, faultBilling, faultClinical, liveKey, periodEnd, periodStart])

  useEffect(() => {
    if (!isLive || !currentTenant) return
    const controller = new AbortController()
    void listVisiblePatients({ page: 1, pageSize: 1 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setLivePatientsCount({ key: currentTenant.id, count: res.totalCount })
        }
      })
      .catch(() => {
        // Conserva indicador sin bloquear el tablero BI
      })
    return () => controller.abort()
  }, [isLive, currentTenant])

  if (!currentTenant) return null

  const directoryAccounts = isLive
    ? (identityDirectory?.accounts ?? [])
    : accounts.filter((a) => a.tenantId === currentTenant.id)
  const activeAccounts = directoryAccounts.filter((a) => a.active)
  const activeCount =
    isLive && identityDirectory ? identityDirectory.activeCount : activeAccounts.length
  const quotaMax =
    isLive && identityDirectory
      ? identityDirectory.maxActiveAccounts
      : currentTenant.plan.maxActiveAccounts
  const availableSlots = Math.max(0, quotaMax - activeCount)
  const adminCount = activeAccounts.filter((a) => a.role === 'ADMIN_CLINICA').length
  const specialistCount = activeAccounts.filter((a) => a.role === 'ESPECIALISTA').length
  const auxiliaryCount = activeAccounts.filter((a) => a.role === 'AUXILIAR').length
  const totalPatients = isLive
    ? livePatientsCount?.key === currentTenant.id
      ? livePatientsCount.count
      : null
    : patients.filter((p) => p.tenantId === currentTenant.id).length

  const mockKpis = evaluateClinicKpis({
    tenant: currentTenant,
    appointments,
    encounters,
    payments,
    cuts,
    operatingRooms,
    operatingRoomReservations,
    periodStartGmt6: periodStart,
    periodEndGmt6: periodEnd,
    evaluatedAtGmt6: nowGmt6Iso(),
    faults: {
      agenda: faultAgenda,
      clinical: faultClinical,
      billing: faultBilling,
    },
  })

  const activeLive = isLive && liveBiState && liveBiState.key === liveKey ? liveBiState : null
  const kpis = isLive
    ? (activeLive ?? unavailableClinicState(liveKey, 'Consultando indicadores de la clínica...'))
    : mockKpis

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Administración' }, { label: 'Indicadores' }]}
        icon={<ChartBarIcon className="h-5 w-5" />}
        title="Indicadores de la clínica"
        description={`Indicadores de agenda, consultas realizadas, cobros y cortes de ${currentTenant.name} sin exponer notas médicas.`}
        stats={
          <HeaderStatCard
            icon={<CheckCircleIcon className="h-5 w-5" />}
            label="Plazas disponibles"
            value={availableSlots}
            tone={availableSlots === 0 ? 'amber' : 'blue'}
          />
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BiHeadlineCard
          label="Pacientes en la clínica"
          value={totalPatients ?? '—'}
          subtitle="Expedientes registrados en la clínica"
          icon={<UsersIcon className="h-5 w-5" />}
        />
        <BiHeadlineCard
          label="Cuentas activas"
          value={`${activeCount} / ${quotaMax}`}
          subtitle={`${availableSlots} plazas disponibles`}
          percent={quotaMax > 0 ? Math.round((activeCount / quotaMax) * 100) : 0}
          icon={<UsersIcon className="h-5 w-5" />}
        />
        <BiHeadlineCard
          label="Consultas realizadas"
          value={
            kpis.completedConsultations.status === 'AVAILABLE' && kpis.completedConsultations.data
              ? kpis.completedConsultations.data.total
              : '—'
          }
          subtitle="Atenciones finalizadas en periodo"
          icon={<CalendarIcon className="h-5 w-5" />}
        />
        <BiHeadlineCard
          label="Ingresos registrados"
          value={
            kpis.recordedPayments.status === 'AVAILABLE' && kpis.recordedPayments.data
              ? formatMxn(kpis.recordedPayments.data.totalMxn)
              : kpis.recordedPayments.status === 'NOT_APPLICABLE'
                ? 'No aplica'
                : '—'
          }
          subtitle={
            kpis.recordedPayments.status === 'AVAILABLE' && kpis.recordedPayments.data
              ? `${kpis.recordedPayments.data.paymentCount} cobro(s) en periodo`
              : 'Módulo de cobranza'
          }
          icon={<WalletIcon className="h-5 w-5" />}
        />
      </div>

      <SectionCard
        title="Distribución de personal por rol"
        description={`Total de ${activeCount} cuentas activas sobre una cuota máxima de ${quotaMax}.`}
      >
        <BiDonutChart
          ariaLabel="Distribución de cuentas activas por rol"
          centerValue={`${activeCount}/${quotaMax}`}
          centerLabel="Activas"
          segments={[
            { label: 'Administradores', value: adminCount, color: '#1e3a8a' },
            { label: 'Especialistas', value: specialistCount, color: '#0f766e' },
            { label: 'Auxiliares', value: auxiliaryCount, color: '#0284c7' },
          ]}
        />
      </SectionCard>

      <SectionCard title="Periodo de consulta">
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="clinic-bi-start" className="block text-xs font-semibold text-ink">
                Desde
              </label>
              <input
                id="clinic-bi-start"
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="clinic-bi-end" className="block text-xs font-semibold text-ink">
                Hasta
              </label>
              <input
                id="clinic-bi-end"
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            {DEV_TOOLS_ENABLED ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPeriodStart('2026-11-01')
                    setPeriodEnd('2026-11-30')
                  }}
                  className={BTN_SECONDARY}
                >
                  Noviembre 2026
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPeriodStart('2025-01-01')
                    setPeriodEnd('2025-01-31')
                  }}
                  className={BTN_SECONDARY}
                >
                  Periodo vacío (probar 0)
                </button>
              </div>
            ) : null}
          </div>

          {DEV_TOOLS_ENABLED ? (
            <fieldset className="flex flex-wrap gap-4 border-t border-divider pt-3 text-xs">
              <legend className="sr-only">Simulación de indisponibilidad de fuentes de clínica</legend>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={faultAgenda}
                  onChange={(e) => setFaultAgenda(e.target.checked)}
                />
                <span>Simular fallo en Agenda</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={faultClinical}
                  onChange={(e) => setFaultClinical(e.target.checked)}
                />
                <span>Simular fallo en Clinical</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={faultBilling}
                  onChange={(e) => setFaultBilling(e.target.checked)}
                />
                <span>Simular fallo en Billing</span>
              </label>
            </fieldset>
          ) : null}
        </div>
      </SectionCard>

      {integratedProfile && !validPeriod ? <p role="alert">Selecciona un periodo válido en GMT-6.</p> :
        integratedProfile && !activeLive ? <p role="status">Consultando indicadores de la clínica…</p> :
      <div className="grid gap-5 lg:grid-cols-2">
        <KpiCard
          title="Actividad de agenda"
          sourceLabel="Agenda"
          envelope={kpis.agendaActivity}
          renderData={(data) => (
            <BiVerticalBarChart
              ariaLabel="Actividad de agenda de la clínica por estado"
              defaultColor="#0f766e"
              bars={[
                { label: 'Prog.', value: data.byStatus.PROGRAMADA, color: '#3b82f6' },
                { label: 'Conf.', value: data.byStatus.CONFIRMADA, color: '#0284c7' },
                { label: 'Curso', value: data.byStatus.EN_CURSO, color: '#0ea5e9' },
                { label: 'Compl.', value: data.byStatus.COMPLETADA, color: '#0f766e' },
                { label: 'Canc.', value: data.byStatus.CANCELADA, color: '#dc2626' },
                { label: 'Inasist.', value: data.byStatus.NO_ASISTIO, color: '#d97706' },
              ]}
            />
          )}
        />

        <KpiCard
          title="Consultas realizadas"
          sourceLabel="Atenciones"
          hint="Contabiliza atenciones finalizadas dentro del periodo seleccionado."
          envelope={kpis.completedConsultations}
          renderData={(data) => (
            <div className="space-y-4">
              <p className="font-mono text-3xl font-bold text-ink tabular-nums">{data.total}</p>
              <BiHorizontalBarList
                defaultColor="#0f766e"
                emptyMessage="Sin atenciones finalizadas en el periodo."
                items={data.bySpecialist.map((s) => ({
                  label:
                    identityDirectory?.accounts.find((account) => account.id === s.specialistName)
                      ?.fullName ?? s.specialistName,
                  value: s.count,
                  formattedValue: `${s.count}`,
                  color: '#0f766e',
                }))}
              />
            </div>
          )}
        />

        <KpiCard
          title="Cobros registrados"
          sourceLabel="Cobranza"
          hint="Desglose de cobros registrados en el periodo por método de pago."
          envelope={kpis.recordedPayments}
          renderData={(data) => (
            <BiDonutChart
              ariaLabel="Distribución de cobros por método de pago"
              centerValue={formatMxn(data.totalMxn)}
              centerLabel={`${data.paymentCount} cobro(s)`}
              segments={[
                {
                  label: PAYMENT_METHOD_LABELS.EFECTIVO,
                  value: data.byMethod.EFECTIVO,
                  formattedValue: formatMxn(data.byMethod.EFECTIVO),
                  color: '#0f766e',
                },
                {
                  label: PAYMENT_METHOD_LABELS.TARJETA,
                  value: data.byMethod.TARJETA,
                  formattedValue: formatMxn(data.byMethod.TARJETA),
                  color: '#1e3a8a',
                },
                {
                  label: PAYMENT_METHOD_LABELS.TRANSFERENCIA,
                  value: data.byMethod.TRANSFERENCIA,
                  formattedValue: formatMxn(data.byMethod.TRANSFERENCIA),
                  color: '#0284c7',
                },
              ]}
            />
          )}
        />

        <KpiCard
          title="Estado de cortes"
          sourceLabel="Cobranza"
          hint="Resumen de cortes preparados, observados y confirmados en el periodo."
          envelope={kpis.cutsStatus}
          renderData={(data) => (
            <div className="space-y-3">
              <BiVerticalBarChart
                ariaLabel="Estado de cortes de especialistas"
                defaultColor="#0f766e"
                bars={[
                  { label: 'Preparado', value: data.preparadoCount, color: '#0284c7' },
                  { label: 'Observado', value: data.observadoCount, color: '#d97706' },
                  { label: 'Confirmado', value: data.confirmadoCount, color: '#0f766e' },
                ]}
              />
              <p className="font-mono text-xs text-ink-muted">
                Observado: {formatMxn(data.observedAmountMxn)} · Confirmado:{' '}
                {formatMxn(data.confirmedAmountMxn)}
              </p>
            </div>
          )}
        />

        <KpiCard
          title="Tasa de asistencia y cancelación"
          sourceLabel="Agenda (derivado)"
          hint="Proporción de citas completadas, canceladas e inasistencias sobre el total del periodo."
          envelope={kpis.agendaActivity}
          renderData={(data) => {
            const total = data.total
            const active =
              data.byStatus.PROGRAMADA + data.byStatus.CONFIRMADA + data.byStatus.EN_CURSO
            const pct = total > 0 ? `${((data.byStatus.COMPLETADA / total) * 100).toFixed(0)}%` : '0%'
            return (
              <BiDonutChart
                ariaLabel="Tasa de asistencia y cancelación en la clínica"
                centerValue={pct}
                centerLabel="Asistencia"
                segments={[
                  { label: 'Completadas', value: data.byStatus.COMPLETADA, color: '#0f766e' },
                  { label: 'Programadas / Curso', value: active, color: '#3b82f6' },
                  { label: 'Canceladas', value: data.byStatus.CANCELADA, color: '#dc2626' },
                  { label: 'Inasistencias', value: data.byStatus.NO_ASISTIO, color: '#d97706' },
                ]}
              />
            )
          }}
        />

        <KpiCard
          title="Ticket promedio por consulta cobrada"
          sourceLabel="Cobranza (derivado)"
          hint="Importe promedio por cobro registrado en el periodo."
          envelope={kpis.recordedPayments}
          renderData={(data) => {
            const avg = data.paymentCount > 0 ? data.totalMxn / data.paymentCount : 0
            return (
              <div className="space-y-4">
                <p className="font-mono text-3xl font-bold text-ink tabular-nums">
                  {formatMxn(avg)}
                </p>
                <BiHorizontalBarList
                  defaultColor="#0f766e"
                  items={[
                    {
                      label: PAYMENT_METHOD_LABELS.EFECTIVO,
                      value: data.byMethod.EFECTIVO,
                      formattedValue: formatMxn(data.byMethod.EFECTIVO),
                      color: '#0f766e',
                    },
                    {
                      label: PAYMENT_METHOD_LABELS.TARJETA,
                      value: data.byMethod.TARJETA,
                      formattedValue: formatMxn(data.byMethod.TARJETA),
                      color: '#1e3a8a',
                    },
                    {
                      label: PAYMENT_METHOD_LABELS.TRANSFERENCIA,
                      value: data.byMethod.TRANSFERENCIA,
                      formattedValue: formatMxn(data.byMethod.TRANSFERENCIA),
                      color: '#0284c7',
                    },
                  ]}
                />
              </div>
            )
          }}
        />
      </div>}

      {isLive && activeLive && activeLive.adjustments.length > 0 ? (
        <section className="rounded-lg border border-divider bg-surface p-4 text-xs">
          <h2 className="text-sm font-bold text-ink">
            Ajustes compensatorios vinculados
          </h2>
          <ul className="mt-2 space-y-1.5">
            {activeLive.adjustments.map((adj) => (
              <li
                key={adj.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-divider bg-slate-50 px-3 py-2"
              >
                <span>
                  <strong className="font-mono">{adj.folio}</strong> [{adj.targetType}] · {adj.reason} ({adj.actorName} · {formatDateTimeGmt6(adj.createdAtGmt6)})
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {adj.deltaMxn > 0 ? `+${formatMxn(adj.deltaMxn)}` : formatMxn(adj.deltaMxn)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <SectionCard
        title="Reporte de uso de quirófanos"
        description="Ocupación, reservas por estado y horas quirúrgicas acumuladas por sala en el periodo consultado."
        actions={
          kpis.operatingRoomsUsage.status === 'AVAILABLE' &&
          kpis.operatingRoomsUsage.data &&
          kpis.operatingRoomsUsage.data.byRoom.length > 0 ? (
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => {
                const usage = kpis.operatingRoomsUsage.data
                if (!usage) return
                const header = [
                  'Codigo',
                  'Quirofano',
                  'Activo',
                  'TotalReservas',
                  'Confirmadas',
                  'Completadas',
                  'Pendientes',
                  'Rechazadas',
                  'Canceladas',
                  'HorasConfirmadas',
                  'UtilizacionPct',
                ].join(',')
                const rows = usage.byRoom.map((row) =>
                  [
                    row.roomCode,
                    `"${row.roomName.replaceAll('"', '""')}"`,
                    row.active ? 'Si' : 'No',
                    row.totalReservations,
                    row.confirmedCount,
                    row.completedCount,
                    row.pendingCount,
                    row.rejectedCount,
                    row.cancelledCount,
                    row.confirmedHours.toFixed(2),
                    row.utilizationRatePct.toFixed(1),
                  ].join(','),
                )
                const csvContent = `\uFEFF${[header, ...rows].join('\n')}`
                const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
                const url = URL.createObjectURL(blob)
                const link = document.createElement('a')
                link.href = url
                link.download = `reporte-uso-quirofanos-${periodStart || 'inicio'}-${periodEnd || 'fin'}.csv`
                document.body.appendChild(link)
                link.click()
                document.body.removeChild(link)
                URL.revokeObjectURL(url)
              }}
            >
              Exportar reporte CSV
            </button>
          ) : undefined
        }
      >
        {kpis.operatingRoomsUsage.status !== 'AVAILABLE' || !kpis.operatingRoomsUsage.data ? (
          <p className="text-sm text-ink-muted">
            {kpis.operatingRoomsUsage.reason ??
              'El reporte de uso de quirófanos no está disponible en este momento.'}
          </p>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border border-divider bg-slate-50 p-3">
                <p className="text-xs text-ink-muted">Quirófanos activos</p>
                <p className="mt-1 font-mono text-xl font-bold text-ink">
                  {kpis.operatingRoomsUsage.data.activeOperatingRooms} /{' '}
                  {kpis.operatingRoomsUsage.data.totalOperatingRooms}
                </p>
              </div>
              <div className="rounded-md border border-divider bg-slate-50 p-3">
                <p className="text-xs text-ink-muted">Reservas confirmadas / completadas</p>
                <p className="mt-1 font-mono text-xl font-bold text-ink">
                  {kpis.operatingRoomsUsage.data.byStatus.CONFIRMADA +
                    kpis.operatingRoomsUsage.data.byStatus.COMPLETADA}{' '}
                  / {kpis.operatingRoomsUsage.data.totalReservations}
                </p>
              </div>
              <div className="rounded-md border border-divider bg-slate-50 p-3">
                <p className="text-xs text-ink-muted">Horas confirmadas</p>
                <p className="mt-1 font-mono text-xl font-bold text-ink">
                  {kpis.operatingRoomsUsage.data.confirmedHours.toFixed(1)} h
                </p>
              </div>
              <div className="rounded-md border border-divider bg-slate-50 p-3">
                <p className="text-xs text-ink-muted">Pendientes por confirmar</p>
                <p className="mt-1 font-mono text-xl font-bold text-ink">
                  {kpis.operatingRoomsUsage.data.byStatus.PENDIENTE_CONFIRMACION} (
                  {kpis.operatingRoomsUsage.data.pendingHours.toFixed(1)} h)
                </p>
              </div>
            </div>

            <BiHorizontalBarList
              defaultColor="#0f766e"
              emptyMessage="No hay quirófanos registrados para evaluar ocupación."
              items={kpis.operatingRoomsUsage.data.byRoom.map((room) => ({
                label: `${room.roomCode} (${room.roomName})`,
                value: room.confirmedHours,
                formattedValue: `${room.confirmedHours.toFixed(1)} h (${room.utilizationRatePct.toFixed(1)}%)`,
                color: room.active ? '#0f766e' : '#64748b',
              }))}
            />

            {kpis.operatingRoomsUsage.data.byRoom.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-divider text-ink-muted">
                      <th className="px-2 py-2 font-semibold">Código</th>
                      <th className="px-2 py-2 font-semibold">Quirófano</th>
                      <th className="px-2 py-2 text-right font-semibold">Reservas</th>
                      <th className="px-2 py-2 text-right font-semibold">Confirmadas</th>
                      <th className="px-2 py-2 text-right font-semibold">Completadas</th>
                      <th className="px-2 py-2 text-right font-semibold">Pendientes</th>
                      <th className="px-2 py-2 text-right font-semibold">Horas confirmadas</th>
                      <th className="px-2 py-2 text-right font-semibold">% Utilización</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kpis.operatingRoomsUsage.data.byRoom.map((row) => (
                      <tr key={row.operatingRoomId} className="border-b border-divider/60">
                        <td className="px-2 py-2 font-mono font-semibold text-ink">
                          {row.roomCode}
                        </td>
                        <td className="px-2 py-2 text-ink">{row.roomName}</td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums">
                          {row.totalReservations}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums">
                          {row.confirmedCount}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums">
                          {row.completedCount}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums">
                          {row.pendingCount}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums">
                          {row.confirmedHours.toFixed(2)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums">
                          {row.utilizationRatePct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        )}
      </SectionCard>
    </div>
  )
}
