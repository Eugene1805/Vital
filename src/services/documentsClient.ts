import { integratedProfile } from './integratedProfile.ts'
import type {
  ClinicalStudyDocument,
  DocumentConsumptionData,
  KpiEnvelope,
  OrgRole,
  PlatformKpiKey,
} from '../domain/types.ts'
import {
  clearIdentityTokens,
  createIdentityClient,
  getIdentityApiUrl,
  loadIdentityTokens,
} from './identityClient.ts'

export interface DocumentsProblemError {
  status: number
  code: string
  message: string
}

export class DocumentsApiError extends Error {
  readonly problem: DocumentsProblemError

  constructor(problem: DocumentsProblemError) {
    super(problem.message)
    this.name = 'DocumentsApiError'
    this.problem = problem
  }
}

export interface DocumentAuditEventDto {
  id: string
  eventType: string
  actorAccountId: string
  actorName: string
  actorRole: OrgRole | string
  occurredAtGmt6: string
}

export interface StudyDocumentDto {
  id: string
  tenantId: string
  recordId: string
  patientId: string
  encounterId: string | null
  title: string
  fileName: string
  contentType: string
  fileSizeBytes: number
  fileSizeKb: number
  sha256Hex: string
  previewNote: string | null
  uploadedByAccountId: string
  uploadedByName: string
  uploadedByRole: OrgRole | string
  uploadedAtGmt6: string
  auditLog?: DocumentAuditEventDto[] | null
}

export interface StudyDocumentListResponse {
  total: number
  items: StudyDocumentDto[]
}

export interface DocumentsConsumptionEnvelopeDto {
  kpiKey: string
  status: 'AVAILABLE' | 'UNAVAILABLE' | 'NOT_APPLICABLE'
  data: {
    totalDocuments: number
    totalSizeKb: number
  } | null
  evaluatedAtGmt6: string
  periodStartGmt6?: string | null
  periodEndGmt6?: string | null
  reason?: string | null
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

export function getDocumentsApiUrl(): string {
  const meta = import.meta as { env?: Record<string, string | undefined> }
  if (integratedProfile) return ""
  const configured = meta.env?.VITE_DOCUMENTS_API_URL
  return (configured && configured.trim()) || 'http://localhost:8085'
}

function normalizeIdWithMap(rawId: string, map: Record<string, string>): string {
  const trimmed = rawId.trim()
  const mapped = map[trimmed.toLowerCase()] ?? map[trimmed]
  if (mapped) return mapped
  if (UUID_REGEX.test(trimmed)) return trimmed.toLowerCase()
  return trimmed
}

export function toDocumentsPatientUuid(patientId: string): string {
  return normalizeIdWithMap(patientId, MOCK_PATIENT_TO_UUID)
}

export function toDocumentsRecordUuid(recordId: string): string {
  return normalizeIdWithMap(recordId, MOCK_RECORD_TO_UUID)
}

export function toDocumentsEncounterUuid(encounterId: string): string {
  return normalizeIdWithMap(encounterId, MOCK_ENCOUNTER_TO_UUID)
}

function normalizeUploadedRole(role: string): OrgRole {
  if (
    role === 'SUPER_ADMIN' ||
    role === 'ADMIN_CLINICA' ||
    role === 'ESPECIALISTA' ||
    role === 'AUXILIAR'
  ) {
    return role
  }
  return 'AUXILIAR'
}

export function mapStudyDocumentDtoToDomain(dto: StudyDocumentDto): ClinicalStudyDocument {
  const tenantNormalized = dto.tenantId.toLowerCase()
  const recordNormalized = dto.recordId.toLowerCase()
  const patientNormalized = dto.patientId.toLowerCase()
  const encounterNormalized = dto.encounterId?.toLowerCase() ?? null
  const uploaderNormalized = dto.uploadedByAccountId.toLowerCase()

  return {
    id: dto.id,
    tenantId: UUID_TO_MOCK_TENANT[tenantNormalized] ?? dto.tenantId,
    recordId: UUID_TO_MOCK_RECORD[recordNormalized] ?? dto.recordId,
    patientId: UUID_TO_MOCK_PATIENT[patientNormalized] ?? dto.patientId,
    encounterId: encounterNormalized
      ? (UUID_TO_MOCK_ENCOUNTER[encounterNormalized] ?? dto.encounterId)
      : null,
    title: dto.title,
    fileName: dto.fileName,
    fileSizeKb: dto.fileSizeKb,
    mimeType: 'application/pdf',
    uploadedByAccountId: ACCOUNT_UUID_TO_MOCK[uploaderNormalized] ?? dto.uploadedByAccountId,
    uploadedByName: dto.uploadedByName,
    uploadedByRole: normalizeUploadedRole(dto.uploadedByRole),
    uploadedAtGmt6: dto.uploadedAtGmt6,
    previewNote: dto.previewNote ?? '',
  }
}

export function parseDocumentsProblemDetails(
  status: number,
  payload: unknown,
  fallbackMessage: string,
): DocumentsProblemError {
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

function extractFileNameFromDisposition(headerValue: string | null): string | null {
  if (!headerValue) return null
  const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(headerValue)
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1].trim().replace(/^"|"$/g, ''))
    } catch {
      return utfMatch[1].trim().replace(/^"|"$/g, '')
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(headerValue)
  return plainMatch?.[1]?.trim() || null
}

export function createDocumentsClient(baseUrl: string) {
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
      throw new DocumentsApiError(
        parseDocumentsProblemDetails(
          response.status,
          payload,
          `No fue posible completar la operación documental (${response.status}).`,
        ),
      )
    }

    return response
  }

  async function requestWithAutoRefresh<T>(path: string, init: RequestInit): Promise<T> {
    const tokens = loadIdentityTokens()
    if (!tokens) {
      throw new DocumentsApiError({
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Tu sesión no está activa. Inicia sesión nuevamente.',
      })
    }

    let response: Response
    try {
      response = await rawRequest(path, init, tokens.accessToken)
    } catch (err) {
      if (err instanceof DocumentsApiError && err.problem.status === 401) {
        try {
          const identityClient = createIdentityClient(getIdentityApiUrl())
          const refreshed = await identityClient.refresh(tokens.refreshToken)
          response = await rawRequest(path, init, refreshed.accessToken)
        } catch {
          clearIdentityTokens()
          throw err
        }
      } else {
        throw err
      }
    }

    if (response.status === 204) {
      return undefined as T
    }

    return (await response.json()) as T
  }

  async function requestBlobWithAutoRefresh(
    path: string,
  ): Promise<{ blob: Blob; contentType: string; fileName: string | null }> {
    const tokens = loadIdentityTokens()
    if (!tokens) {
      throw new DocumentsApiError({
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Tu sesión no está activa para descargar el estudio PDF.',
      })
    }

    let response: Response
    try {
      response = await rawRequest(path, { method: 'GET' }, tokens.accessToken)
    } catch (err) {
      if (err instanceof DocumentsApiError && err.problem.status === 401) {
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

    return {
      blob: await response.blob(),
      contentType: response.headers.get('Content-Type') ?? 'application/pdf',
      fileName: extractFileNameFromDisposition(response.headers.get('Content-Disposition')),
    }
  }

  return {
    listDocuments(params?: {
      recordId?: string
      patientId?: string
      encounterId?: string
    }): Promise<StudyDocumentListResponse> {
      const search = new URLSearchParams()
      if (params?.recordId) search.set('recordId', toDocumentsRecordUuid(params.recordId))
      if (params?.patientId) search.set('patientId', toDocumentsPatientUuid(params.patientId))
      if (params?.encounterId) search.set('encounterId', toDocumentsEncounterUuid(params.encounterId))
      const qs = search.toString()
      return requestWithAutoRefresh<StudyDocumentListResponse>(
        qs ? `/v1/documents?${qs}` : '/v1/documents',
        { method: 'GET' },
      )
    },

    getDocumentById(documentId: string): Promise<StudyDocumentDto> {
      return requestWithAutoRefresh<StudyDocumentDto>(`/v1/documents/${documentId}`, {
        method: 'GET',
      })
    },

    uploadDocument(input: {
      patientId: string
      recordId?: string
      encounterId?: string | null
      title: string
      previewNote?: string
      file: File | Blob
      fileName?: string
    }): Promise<StudyDocumentDto> {
      const formData = new FormData()
      formData.append('patientId', toDocumentsPatientUuid(input.patientId))
      if (input.recordId) {
        formData.append('recordId', toDocumentsRecordUuid(input.recordId))
      }
      if (input.encounterId) {
        formData.append('encounterId', toDocumentsEncounterUuid(input.encounterId))
      }
      formData.append('title', input.title)
      if (input.previewNote && input.previewNote.trim()) {
        formData.append('previewNote', input.previewNote.trim())
      }

      const fallbackName =
        input.fileName ??
        (typeof File !== 'undefined' && input.file instanceof File
          ? input.file.name
          : 'estudio.pdf')
      formData.append('file', input.file, fallbackName)

      return requestWithAutoRefresh<StudyDocumentDto>('/v1/documents', {
        method: 'POST',
        body: formData,
      })
    },

    downloadDocumentBlob(
      documentId: string,
    ): Promise<{ blob: Blob; contentType: string; fileName: string | null }> {
      return requestBlobWithAutoRefresh(`/v1/documents/${documentId}/content`)
    },

    async getPlatformConsumptionMetrics(
      fromDateGmt6?: string,
      toDateGmt6?: string,
    ): Promise<KpiEnvelope<PlatformKpiKey, DocumentConsumptionData>> {
      const search = new URLSearchParams()
      if (fromDateGmt6) search.set('fromDateGmt6', fromDateGmt6)
      if (toDateGmt6) search.set('toDateGmt6', toDateGmt6)
      const qs = search.toString()
      const dto = await requestWithAutoRefresh<DocumentsConsumptionEnvelopeDto>(
        qs ? `/v1/metrics/platform/consumption?${qs}` : '/v1/metrics/platform/consumption',
        { method: 'GET' },
      )

      return {
        kpiKey: 'DOCUMENT_CONSUMPTION',
        status: dto.status,
        data: dto.data
          ? {
              totalDocuments: dto.data.totalDocuments,
              totalSizeKb: dto.data.totalSizeKb,
            }
          : null,
        evaluatedAtGmt6: dto.evaluatedAtGmt6,
        reason: dto.reason ?? undefined,
      }
    },
  }
}
