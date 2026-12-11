import { integratedProfile } from './integratedProfile.ts'
import type {
  AppointmentActivityData,
  ClinicKpiKey,
  ClinicsByStatusData,
  CompletedConsultationsData,
  CutsStatusData,
  DocumentConsumptionData,
  KpiEnvelope,
  KpiStatus,
  OperatingRoomUsageData,
  PlanOccupancyData,
  PlatformKpiKey,
  RecordedPaymentsData,
} from '../domain/types.ts'
import {
  clearIdentityTokens,
  createIdentityClient,
  getIdentityApiUrl,
  loadIdentityTokens,
} from './identityClient.ts'

export interface BiProblemError {
  status: number
  code: string
  message: string
}

export class BiApiError extends Error {
  readonly problem: BiProblemError

  constructor(problem: BiProblemError) {
    super(problem.message)
    this.name = 'BiApiError'
    this.problem = problem
  }
}

export interface BiApiKpiEnvelopeDto<TData = unknown> {
  kpiKey: string
  status: KpiStatus
  data: TData | null
  evaluatedAtGmt6: string
  reason?: string | null
}

export interface BiApiDashboardResponseDto {
  evaluatedAtGmt6: string
  period?: {
    fromDateGmt6: string
    toDateGmt6: string
  } | null
  indicators: BiApiKpiEnvelopeDto[]
}

export interface BiPlatformDashboardResult {
  clinicsByStatus: KpiEnvelope<PlatformKpiKey, ClinicsByStatusData>
  planOccupancy: KpiEnvelope<PlatformKpiKey, PlanOccupancyData>
  appointmentActivity: KpiEnvelope<PlatformKpiKey, AppointmentActivityData>
  documentConsumption: KpiEnvelope<PlatformKpiKey, DocumentConsumptionData>
}

export interface BiClinicDashboardResult {
  agendaActivity: KpiEnvelope<ClinicKpiKey, AppointmentActivityData>
  completedConsultations: KpiEnvelope<ClinicKpiKey, CompletedConsultationsData>
  recordedPayments: KpiEnvelope<ClinicKpiKey, RecordedPaymentsData>
  cutsStatus: KpiEnvelope<ClinicKpiKey, CutsStatusData>
  operatingRoomsUsage: KpiEnvelope<ClinicKpiKey, OperatingRoomUsageData>
}

interface RawAppointmentStatusBreakdown {
  programada?: number
  confirmada?: number
  enCurso?: number
  completada?: number
  cancelada?: number
  noAsistio?: number
}

export function getBiApiUrl(): string {
  const meta = import.meta as { env?: Record<string, string | undefined> }
  if (integratedProfile) return ""
  const configured = meta.env?.VITE_BI_API_URL
  return (configured && configured.trim()) || 'http://localhost:8087'
}

export function parseBiProblemDetails(
  status: number,
  payload: unknown,
  fallbackMessage: string,
): BiProblemError {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    const code =
      typeof record.code === 'string' && record.code
        ? record.code
        : typeof record.title === 'string' && record.title
          ? record.title
          : `HTTP_${status}`
    const message =
      typeof record.detail === 'string' && record.detail
        ? record.detail
        : typeof record.message === 'string' && record.message
          ? record.message
          : fallbackMessage
    return { status, code, message }
  }

  return {
    status,
    code: `HTTP_${status}`,
    message: fallbackMessage,
  }
}

function mapAppointmentBreakdown(raw?: RawAppointmentStatusBreakdown | null): AppointmentActivityData['byStatus'] {
  return {
    PROGRAMADA: raw?.programada ?? 0,
    CONFIRMADA: raw?.confirmada ?? 0,
    EN_CURSO: raw?.enCurso ?? 0,
    COMPLETADA: raw?.completada ?? 0,
    CANCELADA: raw?.cancelada ?? 0,
    NO_ASISTIO: raw?.noAsistio ?? 0,
  }
}

function findEnvelope<TKey extends string, TData>(
  indicators: BiApiKpiEnvelopeDto[],
  backendKey: string,
  targetKey: TKey,
  evaluatedAtGmt6: string,
  mapData: (raw: Record<string, unknown>) => TData,
): KpiEnvelope<TKey, TData> {
  const match = indicators.find((item) => item.kpiKey === backendKey)
  if (!match) {
    return {
      kpiKey: targetKey,
      status: 'UNAVAILABLE',
      data: null,
      evaluatedAtGmt6,
      reason: 'El indicador solicitado no se encuentra disponible en este momento.',
    }
  }

  if (match.status === 'AVAILABLE' && match.data && typeof match.data === 'object') {
    return {
      kpiKey: targetKey,
      status: 'AVAILABLE',
      data: mapData(match.data as Record<string, unknown>),
      evaluatedAtGmt6: match.evaluatedAtGmt6 || evaluatedAtGmt6,
      ...(match.reason ? { reason: match.reason } : {}),
    }
  }

  return {
    kpiKey: targetKey,
    status: match.status === 'NOT_APPLICABLE' ? 'NOT_APPLICABLE' : 'UNAVAILABLE',
    data: null,
    evaluatedAtGmt6: match.evaluatedAtGmt6 || evaluatedAtGmt6,
    reason:
      match.reason ??
      (match.status === 'NOT_APPLICABLE'
        ? 'Indicador no aplicable para la clínica.'
        : 'Indicador temporalmente no disponible.'),
  }
}

export function mapPlatformDashboardDto(dto: BiApiDashboardResponseDto): BiPlatformDashboardResult {
  const indicators = Array.isArray(dto.indicators) ? dto.indicators : []

  const clinicsByStatus = findEnvelope<PlatformKpiKey, ClinicsByStatusData>(
    indicators,
    'platform.tenants_by_operational_state',
    'CLINICS_BY_STATUS',
    dto.evaluatedAtGmt6,
    (raw) => {
      const states = Array.isArray(raw.byOperationalState)
        ? (raw.byOperationalState as Array<{ operationalState?: string; count?: number }>)
        : []
      const countFor = (code: string) =>
        states.find((s) => s.operationalState === code)?.count ?? 0
      return {
        total: Number(raw.totalTenants ?? 0),
        pendienteAdmin: Number(countFor('PENDIENTE_ADMIN')),
        activa: Number(countFor('ACTIVA')),
        suspendida: Number(countFor('SUSPENDIDA')),
      }
    },
  )

  const planOccupancy = findEnvelope<PlatformKpiKey, PlanOccupancyData>(
    indicators,
    'bi.plan_occupancy',
    'PLAN_OCCUPANCY',
    dto.evaluatedAtGmt6,
    (raw) => ({
      activeAccounts: Number(raw.enabledAccounts ?? 0),
      totalQuota: Number(raw.effectiveCapacity ?? 0),
      occupancyPercent: Number(raw.occupancyPercentage ?? 0),
    }),
  )

  const appointmentActivity = findEnvelope<PlatformKpiKey, AppointmentActivityData>(
    indicators,
    'agenda.platform_appointments_activity',
    'APPOINTMENT_ACTIVITY',
    dto.evaluatedAtGmt6,
    (raw) => ({
      total: Number(raw.total ?? 0),
      byStatus: mapAppointmentBreakdown(raw.byStatus as RawAppointmentStatusBreakdown | undefined),
    }),
  )

  const documentConsumption = findEnvelope<PlatformKpiKey, DocumentConsumptionData>(
    indicators,
    'documents.platform_consumption',
    'DOCUMENT_CONSUMPTION',
    dto.evaluatedAtGmt6,
    (raw) => ({
      totalDocuments: Number(raw.totalDocuments ?? 0),
      totalSizeKb: Number(raw.totalSizeKb ?? 0),
    }),
  )

  return {
    clinicsByStatus,
    planOccupancy,
    appointmentActivity,
    documentConsumption,
  }
}

export function mapClinicDashboardDto(dto: BiApiDashboardResponseDto): BiClinicDashboardResult {
  const indicators = Array.isArray(dto.indicators) ? dto.indicators : []

  const agendaActivity = findEnvelope<ClinicKpiKey, AppointmentActivityData>(
    indicators,
    'agenda.clinic_activity',
    'AGENDA_ACTIVITY',
    dto.evaluatedAtGmt6,
    (raw) => ({
      total: Number(raw.total ?? 0),
      byStatus: mapAppointmentBreakdown(raw.byStatus as RawAppointmentStatusBreakdown | undefined),
    }),
  )

  const completedConsultations = findEnvelope<ClinicKpiKey, CompletedConsultationsData>(
    indicators,
    'clinical.completed_encounters',
    'COMPLETED_CONSULTATIONS',
    dto.evaluatedAtGmt6,
    (raw) => {
      const specialists = Array.isArray(raw.bySpecialist)
        ? (raw.bySpecialist as Array<{ specialistId?: string; completedEncounters?: number }>)
        : []
      return {
        total: Number(raw.completedEncounters ?? 0),
        bySpecialist: specialists.map((s) => ({
          specialistName: String(s.specialistId ?? ''),
          count: Number(s.completedEncounters ?? 0),
        })),
      }
    },
  )

  const recordedPayments = findEnvelope<ClinicKpiKey, RecordedPaymentsData>(
    indicators,
    'billing.clinic_payments',
    'RECORDED_PAYMENTS',
    dto.evaluatedAtGmt6,
    (raw) => {
      const byMethod = (raw.byMethod ?? {}) as {
        efectivo?: number
        tarjeta?: number
        transferencia?: number
      }
      return {
        totalMxn: Number(raw.totalMxn ?? 0),
        paymentCount: Number(raw.paymentCount ?? 0),
        byMethod: {
          EFECTIVO: Number(byMethod.efectivo ?? 0),
          TARJETA: Number(byMethod.tarjeta ?? 0),
          TRANSFERENCIA: Number(byMethod.transferencia ?? 0),
        },
      }
    },
  )

  const cutsStatus = findEnvelope<ClinicKpiKey, CutsStatusData>(
    indicators,
    'billing.clinic_cuts',
    'CUTS_STATUS',
    dto.evaluatedAtGmt6,
    (raw) => ({
      totalCuts: Number(raw.totalCuts ?? 0),
      preparadoCount: Number(raw.preparadoCount ?? 0),
      observadoCount: Number(raw.observadoCount ?? 0),
      confirmadoCount: Number(raw.confirmadoCount ?? 0),
      confirmedAmountMxn: Number(raw.confirmedAmountMxn ?? 0),
      observedAmountMxn: Number(raw.observedAmountMxn ?? 0),
    }),
  )

  const operatingRoomsUsage = findEnvelope<ClinicKpiKey, OperatingRoomUsageData>(
    indicators,
    'agenda.operating_rooms_usage',
    'OPERATING_ROOM_USAGE',
    dto.evaluatedAtGmt6,
    (raw) => {
      const statusObj = (raw.byStatus ?? {}) as Record<string, unknown>
      const rawRooms = Array.isArray(raw.byRoom)
        ? (raw.byRoom as Array<Record<string, unknown>>)
        : []
      return {
        totalOperatingRooms: Number(raw.totalOperatingRooms ?? 0),
        activeOperatingRooms: Number(raw.activeOperatingRooms ?? 0),
        totalReservations: Number(raw.totalReservations ?? 0),
        byStatus: {
          PENDIENTE_CONFIRMACION: Number(
            statusObj.pendienteConfirmacion ?? statusObj.PENDIENTE_CONFIRMACION ?? 0,
          ),
          CONFIRMADA: Number(statusObj.confirmada ?? statusObj.CONFIRMADA ?? 0),
          RECHAZADA: Number(statusObj.rechazada ?? statusObj.RECHAZADA ?? 0),
          CANCELADA: Number(statusObj.cancelada ?? statusObj.CANCELADA ?? 0),
          COMPLETADA: Number(statusObj.completada ?? statusObj.COMPLETADA ?? 0),
        },
        confirmedHours: Number(raw.confirmedHours ?? 0),
        pendingHours: Number(raw.pendingHours ?? 0),
        byRoom: rawRooms.map((item) => ({
          operatingRoomId: String(item.operatingRoomId ?? ''),
          roomCode: String(item.roomCode ?? ''),
          roomName: String(item.roomName ?? ''),
          active: Boolean(item.active),
          totalReservations: Number(item.totalReservations ?? 0),
          confirmedCount: Number(item.confirmedCount ?? 0),
          completedCount: Number(item.completedCount ?? 0),
          pendingCount: Number(item.pendingCount ?? 0),
          rejectedCount: Number(item.rejectedCount ?? 0),
          cancelledCount: Number(item.cancelledCount ?? 0),
          confirmedHours: Number(item.confirmedHours ?? 0),
          utilizationRatePct: Number(item.utilizationRatePct ?? 0),
        })),
      }
    },
  )

  return {
    agendaActivity,
    completedConsultations,
    recordedPayments,
    cutsStatus,
    operatingRoomsUsage,
  }
}

function buildPeriodQuery(fromDateGmt6?: string, toDateGmt6?: string): string {
  const params = new URLSearchParams()
  if (fromDateGmt6) params.set('fromDateGmt6', fromDateGmt6)
  if (toDateGmt6) params.set('toDateGmt6', toDateGmt6)
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

export function createBiClient(baseUrl: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, '')

  async function rawRequest(
    path: string,
    init: RequestInit,
    accessToken: string,
  ): Promise<Response> {
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${accessToken}`)

    const response = await fetch(`${normalizedBase}${path}`, {
      ...init,
      headers,
    })

    if (!response.ok) {
      const payload = await readJsonSafe(response)
      throw new BiApiError(
        parseBiProblemDetails(
          response.status,
          payload,
          `No fue posible consultar los indicadores (${response.status}).`,
        ),
      )
    }

    return response
  }

  async function requestWithAutoRefresh<T>(path: string): Promise<T> {
    const tokens = loadIdentityTokens()
    if (!tokens) {
      throw new BiApiError({
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Tu sesión no está activa. Inicia sesión nuevamente.',
      })
    }

    let response: Response
    try {
      response = await rawRequest(path, { method: 'GET' }, tokens.accessToken)
    } catch (err) {
      if (err instanceof BiApiError && err.problem.status === 401) {
        try {
          const identityClient = createIdentityClient(getIdentityApiUrl())
          const refreshed = await identityClient.refresh(tokens.refreshToken)
          response = await rawRequest(path, { method: 'GET' }, refreshed.accessToken)
        } catch {
          clearIdentityTokens()
          throw err
        }
      } else {
        throw err
      }
    }

    return (await response.json()) as T
  }

  return {
    async getPlatformDashboard(
      fromDateGmt6?: string,
      toDateGmt6?: string,
    ): Promise<BiPlatformDashboardResult> {
      const dto = await requestWithAutoRefresh<BiApiDashboardResponseDto>(
        `/v1/bi/platform/dashboard${buildPeriodQuery(fromDateGmt6, toDateGmt6)}`,
      )
      return mapPlatformDashboardDto(dto)
    },

    async getClinicDashboard(
      fromDateGmt6?: string,
      toDateGmt6?: string,
    ): Promise<BiClinicDashboardResult> {
      const dto = await requestWithAutoRefresh<BiApiDashboardResponseDto>(
        `/v1/bi/clinic/dashboard${buildPeriodQuery(fromDateGmt6, toDateGmt6)}`,
      )
      return mapClinicDashboardDto(dto)
    },
  }
}
