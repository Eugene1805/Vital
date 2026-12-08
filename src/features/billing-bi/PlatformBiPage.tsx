import { useEffect, useState } from 'react'
import { DEV_TOOLS_ENABLED } from '../../config/devTools.ts'
import {
  BTN_SECONDARY,
  INPUT_CLASS,
  PageHeader,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import {
  CalendarIcon,
  ChartBarIcon,
  ClinicIcon,
  FileTextIcon,
  UsersIcon,
} from '../../design-system/Icons.tsx'
import {
  BiDonutChart,
  BiHeadlineCard,
  BiHorizontalBarList,
  BiRadialGauge,
  BiVerticalBarChart,
} from './BiCharts.tsx'
import { nowGmt6Iso, todayGmt6Date } from '../../design-system/gmt6.ts'
import type {
  AppointmentActivityData,
  ClinicsByStatusData,
  DocumentConsumptionData,
  KpiEnvelope,
  PlanOccupancyData,
  PlatformKpiKey,
} from '../../domain/types.ts'
import { evaluatePlatformKpis } from '../../guards/billingBi.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { BiApiError, createBiClient } from '../../services/biClient.ts'
import { createIdentityClient } from '../../services/identityClient.ts'
import { integratedProfile } from '../../services/integratedProfile.ts'
import { KpiCard } from './KpiCard.tsx'

interface LivePlatformBiState {
  key: string
  clinicsByStatus: KpiEnvelope<PlatformKpiKey, ClinicsByStatusData>
  planOccupancy: KpiEnvelope<PlatformKpiKey, PlanOccupancyData>
  appointmentActivity: KpiEnvelope<PlatformKpiKey, AppointmentActivityData>
  documentConsumption: KpiEnvelope<PlatformKpiKey, DocumentConsumptionData>
}

function unavailablePlatformState(key: string, reason: string): LivePlatformBiState {
  const evaluatedAtGmt6 = nowGmt6Iso()
  return {
    key,
    clinicsByStatus: {
      kpiKey: 'CLINICS_BY_STATUS',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
    planOccupancy: {
      kpiKey: 'PLAN_OCCUPANCY',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
    appointmentActivity: {
      kpiKey: 'APPOINTMENT_ACTIVITY',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
    documentConsumption: {
      kpiKey: 'DOCUMENT_CONSUMPTION',
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason,
    },
  }
}

async function fetchLivePlatformBiState(params: {
  key: string
  biClient: ReturnType<typeof createBiClient>
  periodStart: string
  periodEnd: string
  faultIdentity: boolean
  faultAgenda: boolean
  faultDocument: boolean
}): Promise<LivePlatformBiState> {
  const {
    key,
    biClient,
    periodStart,
    periodEnd,
    faultIdentity,
    faultAgenda,
    faultDocument,
  } = params
  const evaluatedAtGmt6 = nowGmt6Iso()
  const from = periodStart || undefined
  const to = periodEnd || undefined

  let dashboard: LivePlatformBiState
  try {
    const result = await biClient.getPlatformDashboard(from, to)
    dashboard = {
      key,
      clinicsByStatus: result.clinicsByStatus,
      planOccupancy: result.planOccupancy,
      appointmentActivity: result.appointmentActivity,
      documentConsumption: result.documentConsumption,
    }
  } catch (err: unknown) {
    const reason =
      err instanceof BiApiError
        ? err.problem.message
        : 'No fue posible consultar los indicadores globales de plataforma.'
    dashboard = unavailablePlatformState(key, reason)
  }

  return {
    key,
    clinicsByStatus: dashboard.clinicsByStatus,
    planOccupancy: faultIdentity
      ? {
          kpiKey: 'PLAN_OCCUPANCY',
          status: 'UNAVAILABLE',
          data: null,
          evaluatedAtGmt6,
          reason: 'No fue posible consultar las cuentas habilitadas en este momento.',
        }
      : dashboard.planOccupancy,
    appointmentActivity: faultAgenda
      ? {
          kpiKey: 'APPOINTMENT_ACTIVITY',
          status: 'UNAVAILABLE',
          data: null,
          evaluatedAtGmt6,
          reason: 'No fue posible consultar la actividad de agenda en este momento.',
        }
      : dashboard.appointmentActivity,
    documentConsumption: faultDocument
      ? {
          kpiKey: 'DOCUMENT_CONSUMPTION',
          status: 'UNAVAILABLE',
          data: null,
          evaluatedAtGmt6,
          reason: 'No fue posible consultar el consumo documental en este momento.',
        }
      : dashboard.documentConsumption,
  }
}

interface GovernanceTenantSummary {
  id: string
  operationalState: string
  mayAuthenticate: boolean
  usesBilling: boolean | null
  initialProvisioning?: { status: string }
}

const platformTenantsApi = createIdentityClient('')

export function PlatformBiPage() {
  const {
    currentUser,
    authMode,
    biApiUrl,
    tenants,
    accounts,
    appointments,
    studies,
  } = useMockStore()
  const [biClient] = useState(() => createBiClient(biApiUrl))
  const [periodStart, setPeriodStart] = useState(() => integratedProfile ? todayGmt6Date().slice(0, 7) + '-01' : '2026-11-01')
  const [periodEnd, setPeriodEnd] = useState(() => integratedProfile ? todayGmt6Date() : '2026-11-30')
  const [faultIdentity, setFaultIdentity] = useState(false)
  const [faultAgenda, setFaultAgenda] = useState(false)
  const [faultDocument, setFaultDocument] = useState(false)
  const [liveBiState, setLiveBiState] = useState<LivePlatformBiState | null>(null)
  const [liveTenants, setLiveTenants] = useState<GovernanceTenantSummary[] | null>(null)

  const isLive = authMode === 'identity' && currentUser?.role === 'SUPER_ADMIN'
  const validPeriod = Boolean(periodStart && periodEnd && periodStart <= periodEnd)
  const liveKey = isLive && (!integratedProfile || validPeriod)
    ? `${currentUser.id}:${periodStart}:${periodEnd}:${faultIdentity}:${faultAgenda}:${faultDocument}`
    : ''

  useEffect(() => {
    if (!liveKey) return
    let cancelled = false

    void fetchLivePlatformBiState({
      key: liveKey,
      biClient,
      periodStart,
      periodEnd,
      faultIdentity,
      faultAgenda,
      faultDocument,
    }).then((next) => {
      if (!cancelled) {
        setLiveBiState(next)
      }
    })

    return () => {
      cancelled = true
    }
  }, [biClient, faultAgenda, faultDocument, faultIdentity, liveKey, periodEnd, periodStart])

  useEffect(() => {
    if (!isLive) return
    const controller = new AbortController()
    void (async () => {
      try {
        const allItems: GovernanceTenantSummary[] = []
        let currentPage = 1
        let totalPages = 1
        do {
          const res = await platformTenantsApi.requestWithAutoRefresh<{
            items: GovernanceTenantSummary[]
            totalPages: number
          }>(`/v1/tenants?page=${currentPage}&pageSize=50`, {
            signal: controller.signal,
          })
          if (controller.signal.aborted) return
          allItems.push(...res.items)
          totalPages = Math.max(1, res.totalPages)
          currentPage += 1
        } while (currentPage <= totalPages)
        if (!controller.signal.aborted) {
          setLiveTenants(allItems)
        }
      } catch {
        // Conserva estado sin bloquear el tablero
      }
    })()
    return () => controller.abort()
  }, [isLive])

  const mockKpis = evaluatePlatformKpis({
    tenants,
    accounts,
    appointments,
    studies,
    periodStartGmt6: periodStart,
    periodEndGmt6: periodEnd,
    evaluatedAtGmt6: nowGmt6Iso(),
    faults: {
      identity: faultIdentity,
      agenda: faultAgenda,
      document: faultDocument,
    },
  })

  const activeLive = isLive && liveBiState && liveBiState.key === liveKey ? liveBiState : null
  const kpis = isLive
    ? (activeLive ?? unavailablePlatformState(liveKey, 'Consultando indicadores globales...'))
    : mockKpis

  const governanceTenants: GovernanceTenantSummary[] = isLive
    ? (liveTenants ?? [])
    : tenants.map((t) => ({
        id: t.id,
        operationalState: t.status,
        mayAuthenticate: t.status === 'ACTIVA',
        usesBilling: t.usesBilling ?? null,
        initialProvisioning: { status: t.status === 'ACTIVA' ? 'COMPLETED' : 'PENDING' },
      }))

  const governanceReady = !isLive || liveTenants !== null
  const evaluatedAtNow = nowGmt6Iso()

  const billingAdoptionEnvelope: KpiEnvelope<PlatformKpiKey, { enabled: number; disabled: number; unconfigured: number; total: number }> = governanceReady
    ? {
        kpiKey: 'CLINICS_BY_STATUS',
        status: 'AVAILABLE',
        data: {
          enabled: governanceTenants.filter((t) => t.usesBilling === true).length,
          disabled: governanceTenants.filter((t) => t.usesBilling === false).length,
          unconfigured: governanceTenants.filter((t) => t.usesBilling === null).length,
          total: governanceTenants.length,
        },
        evaluatedAtGmt6: evaluatedAtNow,
      }
    : {
        kpiKey: 'CLINICS_BY_STATUS',
        status: 'UNAVAILABLE',
        data: null,
        evaluatedAtGmt6: evaluatedAtNow,
        reason: 'Consultando adopción de cobranza...',
      }

  const provisioningEnvelope: KpiEnvelope<PlatformKpiKey, { completed: number; pending: number; failed: number; total: number }> = governanceReady
    ? {
        kpiKey: 'CLINICS_BY_STATUS',
        status: 'AVAILABLE',
        data: {
          completed: governanceTenants.filter((t) => t.initialProvisioning?.status === 'COMPLETED').length,
          pending: governanceTenants.filter(
            (t) => t.initialProvisioning?.status && t.initialProvisioning.status !== 'COMPLETED' && !t.initialProvisioning.status.includes('FAILED'),
          ).length,
          failed: governanceTenants.filter((t) => t.initialProvisioning?.status?.includes('FAILED')).length,
          total: governanceTenants.length,
        },
        evaluatedAtGmt6: evaluatedAtNow,
      }
    : {
        kpiKey: 'CLINICS_BY_STATUS',
        status: 'UNAVAILABLE',
        data: null,
        evaluatedAtGmt6: evaluatedAtNow,
        reason: 'Consultando estado de aprovisionamiento...',
      }

  const accessEnvelope: KpiEnvelope<PlatformKpiKey, { enabled: number; blocked: number; total: number }> = governanceReady
    ? {
        kpiKey: 'CLINICS_BY_STATUS',
        status: 'AVAILABLE',
        data: {
          enabled: governanceTenants.filter((t) => t.mayAuthenticate).length,
          blocked: governanceTenants.filter((t) => !t.mayAuthenticate).length,
          total: governanceTenants.length,
        },
        evaluatedAtGmt6: evaluatedAtNow,
      }
    : {
        kpiKey: 'CLINICS_BY_STATUS',
        status: 'UNAVAILABLE',
        data: null,
        evaluatedAtGmt6: evaluatedAtNow,
        reason: 'Consultando acceso operativo...',
      }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Plataforma' }, { label: 'Indicadores' }]}
        icon={<ChartBarIcon className="h-5 w-5" />}
        accent="platform"
        title="Indicadores de la plataforma"
        description="Cifras consolidadas de clínicas, ocupación de planes, agenda y documentos sin datos clínicos individuales."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BiHeadlineCard
          accent="platform"
          label="Total de clínicas"
          value={kpis.clinicsByStatus.status === 'AVAILABLE' && kpis.clinicsByStatus.data ? kpis.clinicsByStatus.data.total : governanceTenants.length}
          subtitle={
            kpis.clinicsByStatus.status === 'AVAILABLE' && kpis.clinicsByStatus.data
              ? `${kpis.clinicsByStatus.data.activa} activas · ${kpis.clinicsByStatus.data.pendienteAdmin} pendientes`
              : 'Padrón de plataforma'
          }
          icon={<ClinicIcon className="h-5 w-5" />}
        />
        <BiHeadlineCard
          accent="platform"
          label="Ocupación de planes"
          value={
            kpis.planOccupancy.status === 'AVAILABLE' && kpis.planOccupancy.data
              ? `${kpis.planOccupancy.data.occupancyPercent}%`
              : '—'
          }
          subtitle={
            kpis.planOccupancy.status === 'AVAILABLE' && kpis.planOccupancy.data
              ? `${kpis.planOccupancy.data.activeAccounts} / ${kpis.planOccupancy.data.totalQuota} cupos`
              : 'Capacidad contratada'
          }
          percent={
            kpis.planOccupancy.status === 'AVAILABLE' && kpis.planOccupancy.data
              ? kpis.planOccupancy.data.occupancyPercent
              : undefined
          }
          icon={<UsersIcon className="h-5 w-5" />}
        />
        <BiHeadlineCard
          accent="platform"
          label="Citas en periodo"
          value={
            kpis.appointmentActivity.status === 'AVAILABLE' && kpis.appointmentActivity.data
              ? kpis.appointmentActivity.data.total
              : '—'
          }
          subtitle={
            kpis.appointmentActivity.status === 'AVAILABLE' && kpis.appointmentActivity.data
              ? `${kpis.appointmentActivity.data.byStatus.COMPLETADA} completadas`
              : 'Agenda global'
          }
          icon={<CalendarIcon className="h-5 w-5" />}
        />
        <BiHeadlineCard
          accent="platform"
          label="Consumo documental"
          value={
            kpis.documentConsumption.status === 'AVAILABLE' && kpis.documentConsumption.data
              ? `${kpis.documentConsumption.data.totalDocuments} PDF`
              : '—'
          }
          subtitle={
            kpis.documentConsumption.status === 'AVAILABLE' && kpis.documentConsumption.data
              ? `${kpis.documentConsumption.data.totalSizeKb} KB almacenados`
              : 'Estudios clínicos'
          }
          icon={<FileTextIcon className="h-5 w-5" />}
        />
      </div>

      <SectionCard title="Periodo de consulta">
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="platform-bi-start" className="block text-xs font-semibold text-ink">
                Desde
              </label>
              <input
                id="platform-bi-start"
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="platform-bi-end" className="block text-xs font-semibold text-ink">
                Hasta
              </label>
              <input
                id="platform-bi-end"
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
              <legend className="sr-only">Simulación de indisponibilidad de fuentes BI</legend>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={faultIdentity}
                  onChange={(e) => setFaultIdentity(e.target.checked)}
                />
                <span>Simular fallo en Identity</span>
              </label>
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
                  checked={faultDocument}
                  onChange={(e) => setFaultDocument(e.target.checked)}
                />
                <span>Simular fallo en Document</span>
              </label>
            </fieldset>
          ) : null}
        </div>
      </SectionCard>

      {integratedProfile && !validPeriod ? <p role="alert">Selecciona un periodo válido en GMT-6.</p> :
        integratedProfile && !activeLive ? <p role="status">Consultando indicadores globales…</p> :
      <div className="grid gap-5 lg:grid-cols-2">
        <KpiCard
          title="Clínicas por estado"
          sourceLabel="Plataforma"
          envelope={kpis.clinicsByStatus}
          renderData={(data) => (
            <BiDonutChart
              ariaLabel="Distribución de clínicas por estado operativo"
              centerValue={data.total}
              centerLabel="Clínicas"
              segments={[
                { label: 'Activas', value: data.activa, color: '#0f766e' },
                { label: 'Pendientes', value: data.pendienteAdmin, color: '#d97706' },
                { label: 'Suspendidas', value: data.suspendida, color: '#dc2626' },
              ]}
            />
          )}
        />

        <KpiCard
          title="Ocupación de planes"
          sourceLabel="Plataforma y personal"
          envelope={kpis.planOccupancy}
          renderData={(data) => (
            <BiRadialGauge
              ariaLabel="Porcentaje de ocupación de planes"
              percent={data.occupancyPercent}
              color="#1e3a8a"
              centerLabel="Ocupación"
              details={[
                { label: 'Cuentas activas', value: data.activeAccounts },
                { label: 'Cupos contratados', value: data.totalQuota },
                {
                  label: 'Cupos disponibles',
                  value: Math.max(0, data.totalQuota - data.activeAccounts),
                },
              ]}
            />
          )}
        />

        <KpiCard
          title="Actividad de citas"
          sourceLabel="Agenda"
          envelope={kpis.appointmentActivity}
          renderData={(data) => (
            <BiVerticalBarChart
              ariaLabel="Actividad de citas por estado en plataforma"
              defaultColor="#1e3a8a"
              bars={[
                { label: 'Prog.', value: data.byStatus.PROGRAMADA, color: '#3b82f6' },
                { label: 'Conf.', value: data.byStatus.CONFIRMADA, color: '#1e3a8a' },
                { label: 'Curso', value: data.byStatus.EN_CURSO, color: '#0284c7' },
                { label: 'Compl.', value: data.byStatus.COMPLETADA, color: '#0f766e' },
                { label: 'Canc.', value: data.byStatus.CANCELADA, color: '#dc2626' },
                { label: 'Inasist.', value: data.byStatus.NO_ASISTIO, color: '#d97706' },
              ]}
            />
          )}
        />

        <KpiCard
          title="Consumo documental"
          sourceLabel="Documentos"
          envelope={kpis.documentConsumption}
          renderData={(data) => (
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-mono text-3xl font-bold text-ink tabular-nums">
                  {data.totalDocuments} PDF
                </p>
                <p className="font-mono text-xs font-semibold text-ink-muted">
                  {data.totalSizeKb} KB totales
                </p>
              </div>
              <BiHorizontalBarList
                defaultColor="#1e3a8a"
                items={[
                  {
                    label: 'Estudios PDF cargados en periodo',
                    value: data.totalDocuments,
                    formattedValue: `${data.totalDocuments} archivos`,
                    color: '#1e3a8a',
                  },
                  {
                    label: 'Tamaño promedio por estudio',
                    value: data.totalDocuments > 0 ? Math.round(data.totalSizeKb / data.totalDocuments) : 0,
                    formattedValue:
                      data.totalDocuments > 0
                        ? `${Math.round(data.totalSizeKb / data.totalDocuments)} KB`
                        : '0 KB',
                    color: '#0284c7',
                  },
                ]}
              />
            </div>
          )}
        />

        <KpiCard
          title="Tasa de asistencia y cancelación"
          sourceLabel="Agenda (derivado)"
          envelope={kpis.appointmentActivity}
          renderData={(data) => {
            const total = data.total
            const active =
              data.byStatus.PROGRAMADA + data.byStatus.CONFIRMADA + data.byStatus.EN_CURSO
            const pct = total > 0 ? `${((data.byStatus.COMPLETADA / total) * 100).toFixed(0)}%` : '0%'
            return (
              <BiDonutChart
                ariaLabel="Tasa de asistencia y cancelación de citas"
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
          title="Adopción del módulo de cobranza"
          sourceLabel="Plataforma"
          envelope={billingAdoptionEnvelope}
          renderData={(data) => (
            <BiDonutChart
              ariaLabel="Adopción del módulo de cobranza"
              centerValue={`${data.enabled}/${data.total}`}
              centerLabel="Habilitadas"
              segments={[
                { label: 'Habilitada', value: data.enabled, color: '#1e3a8a' },
                { label: 'Deshabilitada', value: data.disabled, color: '#64748b' },
                { label: 'Sin configurar', value: data.unconfigured, color: '#cbd5e1' },
              ]}
            />
          )}
        />

        <KpiCard
          title="Estado de aprovisionamiento"
          sourceLabel="Plataforma"
          envelope={provisioningEnvelope}
          renderData={(data) => (
            <BiVerticalBarChart
              ariaLabel="Estado de aprovisionamiento de clínicas"
              defaultColor="#1e3a8a"
              bars={[
                { label: 'Completa', value: data.completed, color: '#0f766e' },
                { label: 'Pendiente', value: data.pending, color: '#d97706' },
                { label: 'Con error', value: data.failed, color: '#dc2626' },
              ]}
            />
          )}
        />

        <KpiCard
          title="Acceso operativo de clínicas"
          sourceLabel="Plataforma"
          envelope={accessEnvelope}
          renderData={(data) => (
            <BiDonutChart
              ariaLabel="Acceso operativo de clínicas"
              centerValue={data.enabled}
              centerLabel="Habilitadas"
              segments={[
                { label: 'Acceso habilitado', value: data.enabled, color: '#1e3a8a' },
                { label: 'Acceso bloqueado', value: data.blocked, color: '#dc2626' },
              ]}
            />
          )}
        />
      </div>}
    </div>
  )
}
