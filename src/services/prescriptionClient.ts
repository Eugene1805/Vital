import { integratedProfile } from './integratedProfile.ts'
import type {
  Prescription,
  PrescriptionItem,
  PrescriptionStatus,
} from '../domain/types.ts'
import {
  clearIdentityTokens,
  createIdentityClient,
  getIdentityApiUrl,
  loadIdentityTokens,
} from './identityClient.ts'

export interface PrescriptionProblemError {
  status: number
  code: string
  message: string
}

export class PrescriptionApiError extends Error {
  readonly problem: PrescriptionProblemError

  constructor(problem: PrescriptionProblemError) {
    super(problem.message)
    this.name = 'PrescriptionApiError'
    this.problem = problem
  }
}

export interface MedicationCatalogItemDto {
  id: string
  code: string
  genericName: string
  commercialName: string | null
  presentation: string
  displayName: string
  administrationRoute: string
  suggestedDose: string
  suggestedFrequency: string
  suggestedDuration: string
  active: boolean
  updatedAtGmt6?: string
}

export interface MedicationCatalogSearchResponse {
  total: number
  query: string
  items: MedicationCatalogItemDto[]
}

export interface PrescriptionItemInputDto {
  medicationCatalogId?: string | null
  medication: string
  dose: string
  frequency: string
  duration: string
  notes?: string | null
}

export interface PrescriptionItemDto {
  id: string
  medicationCatalogId?: string | null
  sortOrder: number
  medication: string
  dose: string
  frequency: string
  duration: string
  notes?: string | null
}

export interface PrescriptionAuditEventDto {
  id: string
  eventType: string
  actorAccountId: string
  actorName: string
  actorRole: string
  occurredAtGmt6: string
  detail?: string | null
}

export interface PrescriptionDto {
  id: string
  folio: string
  tenantId: string
  recordId: string
  patientId: string
  encounterId: string
  authorAccountId: string
  authorName: string
  authorSpecialty: string
  authorLicenseCode: string | null
  authorTitle: string | null
  patientDisplayName: string
  patientCode: string | null
  clinicDisplayName: string
  status: PrescriptionStatus | string
  items: PrescriptionItemDto[]
  generalInstructions: string
  createdAtGmt6: string
  updatedAtGmt6: string
  issuedAtGmt6: string | null
  cancelledAtGmt6: string | null
  cancelledByName: string | null
  cancellationReason: string | null
  duplicatedFromPrescriptionId: string | null
  auditLog?: PrescriptionAuditEventDto[] | null
}

export interface PrescriptionListResponse {
  total: number
  items: PrescriptionDto[]
}

export interface CancelAndDuplicatePrescriptionResponse {
  cancelledPrescription: PrescriptionDto
  duplicatedDraft: PrescriptionDto
  idempotentReplay: boolean
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MOCK_TENANT_TO_UUID: Record<string, string> = {
  'tenant-norte': '10000000-0000-0000-0000-000000000001',
  'tenant-valle': '10000000-0000-0000-0000-000000000002',
  'tenant-aurora': '10000000-0000-0000-0000-000000000003',
  'tenant-sur': '10000000-0000-0000-0000-000000000004',
}

const UUID_TO_MOCK_TENANT: Record<string, string> = Object.fromEntries(
  Object.entries(MOCK_TENANT_TO_UUID).map(([mockId, uuid]) => [uuid, mockId]),
)

const MOCK_PATIENT_TO_UUID: Record<string, string> = {
  'pat-norte-0101': '30000000-0000-0000-0000-000000000101',
  'pat-norte-0102': '30000000-0000-0000-0000-000000000102',
  'pat-norte-0103': '30000000-0000-0000-0000-000000000103',
  'pat-norte-0104': '30000000-0000-0000-0000-000000000104',
  'pat-valle-0201': '30000000-0000-0000-0000-000000000201',
}

const UUID_TO_MOCK_PATIENT: Record<string, string> = Object.fromEntries(
  Object.entries(MOCK_PATIENT_TO_UUID).map(([mockId, uuid]) => [uuid, mockId]),
)

const MOCK_RECORD_TO_UUID: Record<string, string> = {
  'rec-norte-0101': '35000000-0000-0000-0000-000000000101',
  'rec-norte-0102': '35000000-0000-0000-0000-000000000102',
  'rec-norte-0103': '35000000-0000-0000-0000-000000000103',
  'rec-norte-0104': '35000000-0000-0000-0000-000000000104',
  'rec-valle-0201': '35000000-0000-0000-0000-000000000201',
}

const UUID_TO_MOCK_RECORD: Record<string, string> = Object.fromEntries(
  Object.entries(MOCK_RECORD_TO_UUID).map(([mockId, uuid]) => [uuid, mockId]),
)

const MOCK_ENCOUNTER_TO_UUID: Record<string, string> = {
  'enc-0101-1': '40000000-0000-0000-0000-000000000101',
  'enc-0101-2': '40000000-0000-0000-0000-000000000102',
  'enc-0102-1': '40000000-0000-0000-0000-000000000103',
  'enc-0104-1': '40000000-0000-0000-0000-000000000104',
  'enc-0101-inprogress': '40000000-0000-0000-0000-000000000105',
  'enc-0201-1': '40000000-0000-0000-0000-000000000201',
}

const UUID_TO_MOCK_ENCOUNTER: Record<string, string> = Object.fromEntries(
  Object.entries(MOCK_ENCOUNTER_TO_UUID).map(([mockId, uuid]) => [uuid, mockId]),
)

const ACCOUNT_UUID_TO_MOCK: Record<string, string> = {
  '20000000-0000-0000-0000-000000000001': 'acc-superadmin',
  '20000000-0000-0000-0000-000000000002': 'acc-norte-admin',
  '20000000-0000-0000-0000-000000000003': 'acc-norte-mendoza',
  '20000000-0000-0000-0000-000000000004': 'acc-norte-salazar',
  '20000000-0000-0000-0000-000000000005': 'acc-norte-aux',
  '20000000-0000-0000-0000-000000000007': 'acc-valle-admin',
  '20000000-0000-0000-0000-000000000008': 'acc-valle-mendoza',
}

export function getPrescriptionApiUrl(): string {
  const meta = import.meta as { env?: Record<string, string | undefined> }
  if (integratedProfile) return ""
  const configured = meta.env?.VITE_PRESCRIPTION_API_URL
  return (configured && configured.trim()) || 'http://localhost:8086'
}

export function isPrescriptionUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim())
}

function normalizeIdWithMap(rawId: string, map: Record<string, string>): string {
  const trimmed = rawId.trim()
  const mapped = map[trimmed.toLowerCase()] ?? map[trimmed]
  if (mapped) return mapped
  if (UUID_REGEX.test(trimmed)) return trimmed.toLowerCase()
  return trimmed
}

export function toPrescriptionPatientUuid(patientId: string): string {
  return normalizeIdWithMap(patientId, MOCK_PATIENT_TO_UUID)
}

export function toPrescriptionRecordUuid(recordId: string): string {
  return normalizeIdWithMap(recordId, MOCK_RECORD_TO_UUID)
}

export function toPrescriptionEncounterUuid(encounterId: string): string {
  return normalizeIdWithMap(encounterId, MOCK_ENCOUNTER_TO_UUID)
}

export function canResolvePrescriptionEncounterUuid(encounterId: string): boolean {
  return isPrescriptionUuid(toPrescriptionEncounterUuid(encounterId))
}

function normalizeStatus(status: string): PrescriptionStatus {
  if (status === 'EMITIDA' || status === 'ANULADA') {
    return status
  }
  return 'BORRADOR'
}

function mapItemDtoToDomain(item: PrescriptionItemDto): PrescriptionItem {
  return {
    id: item.id,
    medicationCatalogId: item.medicationCatalogId ?? null,
    medication: item.medication,
    dose: item.dose,
    frequency: item.frequency,
    duration: item.duration,
    notes: item.notes ?? undefined,
  }
}

export function mapPrescriptionDtoToDomain(dto: PrescriptionDto): Prescription {
  const tenantNormalized = dto.tenantId.toLowerCase()
  const recordNormalized = dto.recordId.toLowerCase()
  const patientNormalized = dto.patientId.toLowerCase()
  const encounterNormalized = dto.encounterId.toLowerCase()
  const authorNormalized = dto.authorAccountId.toLowerCase()

  return {
    id: dto.id,
    folio: dto.folio,
    tenantId: UUID_TO_MOCK_TENANT[tenantNormalized] ?? dto.tenantId,
    recordId: UUID_TO_MOCK_RECORD[recordNormalized] ?? dto.recordId,
    patientId: UUID_TO_MOCK_PATIENT[patientNormalized] ?? dto.patientId,
    encounterId: UUID_TO_MOCK_ENCOUNTER[encounterNormalized] ?? dto.encounterId,
    authorAccountId: ACCOUNT_UUID_TO_MOCK[authorNormalized] ?? dto.authorAccountId,
    authorName: dto.authorName,
    authorSpecialty: dto.authorSpecialty,
    authorLicenseCode: dto.authorLicenseCode,
    status: normalizeStatus(dto.status),
    items: [...dto.items].sort((a, b) => a.sortOrder - b.sortOrder).map(mapItemDtoToDomain),
    generalInstructions: dto.generalInstructions ?? '',
    createdAtGmt6: dto.createdAtGmt6,
    updatedAtGmt6: dto.updatedAtGmt6,
    issuedAtGmt6: dto.issuedAtGmt6,
    cancelledAtGmt6: dto.cancelledAtGmt6,
    cancelledByName: dto.cancelledByName,
    cancellationReason: dto.cancellationReason,
    duplicatedFromPrescriptionId: dto.duplicatedFromPrescriptionId,
  }
}

export function parsePrescriptionProblemDetails(
  status: number,
  payload: unknown,
  fallbackMessage: string,
): PrescriptionProblemError {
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

async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

export function createPrescriptionClient(baseUrl: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, '')

  async function rawRequest(
    path: string,
    init: RequestInit,
    accessToken: string,
  ): Promise<Response> {
    const headers = new Headers(init.headers)
    if (
      init.body !== undefined &&
      typeof init.body === 'string' &&
      !headers.has('Content-Type')
    ) {
      headers.set('Content-Type', 'application/json')
    }
    headers.set('Authorization', `Bearer ${accessToken}`)

    const response = await fetch(`${normalizedBase}${path}`, {
      ...init,
      headers,
    })

    if (!response.ok) {
      const payload = await readJsonSafe(response)
      throw new PrescriptionApiError(
        parsePrescriptionProblemDetails(
          response.status,
          payload,
          `No fue posible completar la solicitud de receta (${response.status}).`,
        ),
      )
    }

    return response
  }

  async function executeWithAutoRefresh(
    path: string,
    init: RequestInit,
    unauthenticatedMessage: string,
  ): Promise<Response> {
    const tokens = loadIdentityTokens()
    if (!tokens) {
      throw new PrescriptionApiError({
        status: 401,
        code: 'UNAUTHENTICATED',
        message: unauthenticatedMessage,
      })
    }

    try {
      return await rawRequest(path, init, tokens.accessToken)
    } catch (err) {
      if (err instanceof PrescriptionApiError && err.problem.status === 401) {
        try {
          const identityClient = createIdentityClient(getIdentityApiUrl())
          const refreshed = await identityClient.refresh(tokens.refreshToken)
          return await rawRequest(path, init, refreshed.accessToken)
        } catch {
          clearIdentityTokens()
          throw err
        }
      }
      throw err
    }
  }

  async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
    const response = await executeWithAutoRefresh(
      path,
      init,
      'Tu sesión no está activa. Inicia sesión nuevamente.',
    )

    if (response.status === 204) {
      return undefined as T
    }

    return (await response.json()) as T
  }

  return {
    searchMedications(query: string, limit = 15): Promise<MedicationCatalogSearchResponse> {
      const search = new URLSearchParams()
      if (query.trim()) search.set('q', query.trim())
      search.set('limit', String(limit))
      return requestJson<MedicationCatalogSearchResponse>(`/v1/medications?${search.toString()}`, {
        method: 'GET',
      })
    },

    listPrescriptions(params?: {
      recordId?: string
      patientId?: string
      encounterId?: string
      status?: PrescriptionStatus
    }): Promise<PrescriptionListResponse> {
      const search = new URLSearchParams()
      if (params?.recordId) search.set('recordId', toPrescriptionRecordUuid(params.recordId))
      if (params?.patientId) search.set('patientId', toPrescriptionPatientUuid(params.patientId))
      if (params?.encounterId) {
        search.set('encounterId', toPrescriptionEncounterUuid(params.encounterId))
      }
      if (params?.status) search.set('status', params.status)
      const qs = search.toString()
      return requestJson<PrescriptionListResponse>(
        qs ? `/v1/prescriptions?${qs}` : '/v1/prescriptions',
        { method: 'GET' },
      )
    },

    getPrescriptionById(prescriptionId: string): Promise<PrescriptionDto> {
      return requestJson<PrescriptionDto>(`/v1/prescriptions/${prescriptionId}`, {
        method: 'GET',
      })
    },

    async renderPrescriptionHtml(prescriptionId: string): Promise<string> {
      const response = await executeWithAutoRefresh(
        `/v1/prescriptions/${prescriptionId}/html`,
        { method: 'GET' },
        'Tu sesión no está activa para obtener la vista previa de la receta.',
      )
      return response.text()
    },

    createDraft(input: {
      patientId: string
      recordId: string
      encounterId: string
      items: PrescriptionItemInputDto[]
      generalInstructions?: string
    }): Promise<PrescriptionDto> {
      return requestJson<PrescriptionDto>('/v1/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patientId: toPrescriptionPatientUuid(input.patientId),
          recordId: toPrescriptionRecordUuid(input.recordId),
          encounterId: toPrescriptionEncounterUuid(input.encounterId),
          items: input.items,
          generalInstructions: input.generalInstructions ?? '',
        }),
      })
    },

    updateDraft(
      prescriptionId: string,
      input: {
        items: PrescriptionItemInputDto[]
        generalInstructions?: string
      },
    ): Promise<PrescriptionDto> {
      return requestJson<PrescriptionDto>(`/v1/prescriptions/${prescriptionId}`, {
        method: 'PUT',
        body: JSON.stringify({
          items: input.items,
          generalInstructions: input.generalInstructions ?? '',
        }),
      })
    },

    issuePrescription(
      prescriptionId: string,
      input?: {
        items?: PrescriptionItemInputDto[]
        generalInstructions?: string
      },
    ): Promise<PrescriptionDto> {
      const hasBody =
        input !== undefined &&
        (input.items !== undefined || input.generalInstructions !== undefined)

      return requestJson<PrescriptionDto>(
        `/v1/prescriptions/${prescriptionId}/issue`,
        hasBody
          ? {
              method: 'POST',
              body: JSON.stringify({
                items: input.items ?? null,
                generalInstructions: input.generalInstructions ?? null,
              }),
            }
          : { method: 'POST' },
      )
    },

    cancelPrescription(prescriptionId: string, reason: string): Promise<PrescriptionDto> {
      return requestJson<PrescriptionDto>(`/v1/prescriptions/${prescriptionId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      })
    },

    cancelAndDuplicate(
      prescriptionId: string,
      reason: string,
      idempotencyKey?: string,
    ): Promise<CancelAndDuplicatePrescriptionResponse> {
      const headers: Record<string, string> = {}
      if (idempotencyKey && idempotencyKey.trim()) {
        headers['Idempotency-Key'] = idempotencyKey.trim()
      }

      return requestJson<CancelAndDuplicatePrescriptionResponse>(
        `/v1/prescriptions/${prescriptionId}/cancel-and-duplicate`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            reason,
            idempotencyKey: idempotencyKey?.trim() || null,
          }),
        },
      )
    },
  }
}
