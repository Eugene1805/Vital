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
