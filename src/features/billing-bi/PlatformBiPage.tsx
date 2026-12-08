import { useEffect, useState } from 'react'
import { DEV_TOOLS_ENABLED } from '../../config/devTools.ts'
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

  return (
    <div className="space-y-6">
      <div className="border-b border-divider pb-5">
        <p className="text-xs font-medium text-clinical">Resumen ejecutivo</p>
        <h1 className="mt-1 text-2xl font-bold text-ink sm:text-3xl">
          Indicadores de la plataforma
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Cifras consolidadas de clínicas, ocupación de planes, agenda y documentos sin datos clínicos individuales.
        </p>
      </div>

      <section className="space-y-4 rounded-lg border border-divider bg-surface p-4 text-sm">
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
              className="mt-1 rounded-md border px-3 py-2 font-mono text-sm"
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
              className="mt-1 rounded-md border px-3 py-2 font-mono text-sm"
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
                className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
              >
                Noviembre 2026
              </button>
              <button
                type="button"
                onClick={() => {
                  setPeriodStart('2025-01-01')
                  setPeriodEnd('2025-01-31')
                }}
                className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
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
      </section>

      {integratedProfile && !validPeriod ? <p role="alert">Selecciona un periodo válido en GMT-6.</p> :
        integratedProfile && !activeLive ? <p role="status">Consultando indicadores globales…</p> :
      <div className="grid gap-4 md:grid-cols-2">
        <KpiCard
          title="Clínicas por estado"
          sourceLabel="Plataforma"
          envelope={kpis.clinicsByStatus}
          renderData={(data) => (
            <div className="space-y-2 text-sm">
              <p className="font-mono text-3xl font-bold text-ink tabular-nums">{data.total}</p>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs text-ink-muted">
                <p>ACTIVA: {data.activa}</p>
                <p>PENDIENTE: {data.pendienteAdmin}</p>
                <p>SUSPENDIDA: {data.suspendida}</p>
              </div>
            </div>
          )}
        />

        <KpiCard
          title="Ocupación de planes"
          sourceLabel="Plataforma y personal"
          envelope={kpis.planOccupancy}
          renderData={(data) => (
            <div className="space-y-2 text-sm">
              <p className="font-mono text-3xl font-bold text-ink tabular-nums">
                {data.occupancyPercent}%
              </p>
              <p className="font-mono text-xs text-ink-muted">
                {data.activeAccounts} cuentas activas / {data.totalQuota} cupos globales
              </p>
            </div>
          )}
        />

        <KpiCard
          title="Actividad de citas"
          sourceLabel="Agenda"
          envelope={kpis.appointmentActivity}
          renderData={(data) => (
            <div className="space-y-2 text-sm">
              <p className="font-mono text-3xl font-bold text-ink tabular-nums">{data.total}</p>
              <p className="font-mono text-xs text-ink-muted">
                PROGRAMADA: {data.byStatus.PROGRAMADA} · CONFIRMADA: {data.byStatus.CONFIRMADA} · COMPLETADA: {data.byStatus.COMPLETADA} · CANCELADA: {data.byStatus.CANCELADA}
              </p>
            </div>
          )}
        />

        <KpiCard
          title="Consumo documental"
          sourceLabel="Documentos"
          envelope={kpis.documentConsumption}
          renderData={(data) => (
            <div className="space-y-2 text-sm">
              <p className="font-mono text-3xl font-bold text-ink tabular-nums">
                {data.totalDocuments} PDF
              </p>
              <p className="font-mono text-xs text-ink-muted">
                Volumen agregado en periodo: {data.totalSizeKb} KB
              </p>
            </div>
          )}
        />
      </div>}
    </div>
  )
}
