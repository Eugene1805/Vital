import { createIdentityClient } from './identityClient.ts'

export interface PatientSearchItem {
  patientId: string
  clinicalRecordId: string
  patientCode: string
  fullName: string
  birthYear: number
}

interface PatientSearchPage {
  items: PatientSearchItem[]
  totalCount: number
  page: number
  pageSize: number
}

const api = createIdentityClient('')

export function searchPatients(searchTerm: string, page = 1, signal?: AbortSignal) {
  return api.requestWithAutoRefresh<PatientSearchPage>('/v1/patients/search', {
    method: 'POST',
    body: JSON.stringify({ searchTerm, page, pageSize: 20 }),
    signal,
  })
}

export function listVisiblePatients(
  params: { q?: string; page?: number; pageSize?: number; specialistId?: string } = {},
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams()
  if (params.q?.trim()) qs.set('q', params.q.trim())
  if (params.specialistId) qs.set('specialistId', params.specialistId)
  qs.set('page', String(params.page ?? 1))
  qs.set('pageSize', String(params.pageSize ?? 10))
  return api.requestWithAutoRefresh<PatientSearchPage>(`/v1/patients?${qs.toString()}`, { signal })
}

export interface BillableEncounterItem {
  encounterId: string
  patientId: string
  patientCode: string
  patientFullName: string
  specialistAccountId: string
  startedAtUtc: string
  finalizedAtUtc?: string | null
}

export interface BillableEncounterPage {
  items: BillableEncounterItem[]
  totalCount: number
  page: number
  pageSize: number
}

export function listBillableEncounters(
  params: { page?: number; pageSize?: number } = {},
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams()
  qs.set('page', String(params.page ?? 1))
  qs.set('pageSize', String(params.pageSize ?? 50))
  return api.requestWithAutoRefresh<BillableEncounterPage>(`/v1/encounters/billable?${qs.toString()}`, { signal })
}

export async function getPatientIdentity(patientId: string, signal?: AbortSignal) {
  const patient = await api.requestWithAutoRefresh<Omit<PatientSearchItem, 'birthYear'>>(
    '/v1/patients/' + encodeURIComponent(patientId), { signal },
  )
  if (patient.patientId !== patientId || !patient.fullName || !patient.patientCode || !patient.clinicalRecordId) {
    throw new Error('La ficha del paciente no coincide con la cita.')
  }
  return { fullName: patient.fullName, patientCode: patient.patientCode, clinicalRecordId: patient.clinicalRecordId }
}

export function readClinical<T>(path: string, signal?: AbortSignal) {
  return api.requestWithAutoRefresh<T>('/v1/' + path, { signal })
}

export function writeClinical<T>(path: string, method: 'POST' | 'PUT', data: object) {
  return api.requestWithAutoRefresh<T>('/v1/' + path, { method, body: JSON.stringify(data) })
}
