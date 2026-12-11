export type TenantStatus = 'PENDIENTE_ADMIN' | 'ACTIVA' | 'SUSPENDIDA'

export type PlanCode = 'BASICO' | 'CLINICA' | 'HOSPITAL'

export type OrgRole =
  | 'SUPER_ADMIN'
  | 'ADMIN_CLINICA'
  | 'ESPECIALISTA'
  | 'AUXILIAR'

export type AssignableClinicRole = Exclude<OrgRole, 'SUPER_ADMIN'>

export type RouteScope =
  | 'PLATFORM'
  | 'CLINIC_ADMIN'
  | 'CLINIC_ADMIN_OR_AUX'
  | 'CLINIC_PATIENT_REGISTER'
  | 'CLINIC_AUXILIAR'
  | 'CLINIC_CLINICAL'

export interface PatientAdminRecord {
  id: string
  tenantId: string
  patientCode: string
  fullName: string
  birthDateGmt6: string
  birthYear: number
  phone: string
  email?: string
  emergencyContact?: string
  registeredByAccountId: string
  registeredByName: string
  createdAtGmt6: string
  updatedAtGmt6: string
}

export type RecordAssignmentEventType =
  | 'INITIAL_PRIMARY'
  | 'REASSIGN_PRIMARY'
  | 'ADD_TREATING'
  | 'REMOVE_TREATING'

export interface RecordAssignmentEvent {
  id: string
  type: RecordAssignmentEventType
  previousSpecialistId: string | null
  nextSpecialistId: string | null
  actorName: string
  occurredAtGmt6: string
  note: string
}

export interface ClinicalNotePreview {
  id: string
  authorAccountId: string
  authorName: string
  specialty: string
  status: 'BORRADOR' | 'CERRADA'
  timestampGmt6: string
  summary: string
}

export interface ClinicalRecord {
  id: string
  tenantId: string
  patientId: string
  primarySpecialistId: string | null
  treatingSpecialistIds: string[]
  assignmentHistory: RecordAssignmentEvent[]
  criticalAllergies: string[]
  chronicConditions: string[]
  notesPreview: ClinicalNotePreview[]
}

export interface RestrictedPatientSearchHit {
  patientId: string
  patientCode: string
  fullName: string
  birthYear: number
}

export type AppointmentStatus =
  | 'PROGRAMADA'
  | 'CONFIRMADA'
  | 'EN_CURSO'
  | 'COMPLETADA'
  | 'CANCELADA'
  | 'NO_ASISTIO'

export interface Appointment {
  id: string
  tenantId: string
  patientId: string
  specialistId: string
  scheduledStartGmt6: string
  durationMinutes: number
  reason: string
  status: AppointmentStatus
  createdByName: string
  createdAtGmt6: string
  updatedAtGmt6: string
}

export type PreparationStatus = 'PENDIENTE_REVISION' | 'REVISADA'

export interface AppendOnlyAddendum {
  id: string
  authorAccountId: string
  authorName: string
  occurredAtGmt6: string
  reason: string
  detail: string
}

export interface PreliminaryVitals {
  weightKg: string
  heightCm: string
  temperatureC: string
  bloodPressure: string
  heartRateBpm: string
}

export interface PreliminaryPreparation {
  id: string
  tenantId: string
  recordId: string
  patientId: string
  encounterId: string | null
  status: PreparationStatus
  declaredAllergies: string
  declaredConditions: string
  vitals: PreliminaryVitals
  authorAccountId: string
  authorName: string
  recordedAtGmt6: string
  updatedAtGmt6: string
  reviewedByName: string | null
  reviewedAtGmt6: string | null
  addenda: AppendOnlyAddendum[]
}

export type EncounterStatus = 'EN_CURSO' | 'FINALIZADA'

export type ClinicalNoteStatus = 'BORRADOR' | 'CERRADA'

export interface ClinicalIndication {
  id: string
  kind: 'INDICACION_GENERAL' | 'SOLICITUD_ESTUDIO'
  text: string
  authorAccountId: string
  authorName: string
  createdAtGmt6: string
}

export interface ClinicalEncounter {
  id: string
  tenantId: string
  recordId: string
  patientId: string
  appointmentId: string | null
  specialistId: string
  specialistName: string
  specialty: string
  chiefComplaint: string
  startedAtGmt6: string
  endedAtGmt6: string | null
  encounterStatus: EncounterStatus
  noteStatus: ClinicalNoteStatus
  noteContent: string
  noteClosedAtGmt6: string | null
  noteUpdatedAtGmt6: string
  noteAddenda: AppendOnlyAddendum[]
  linkedPreparationIds: string[]
  indications: ClinicalIndication[]
}

export type HistoryProvenance =
  | 'DECLARADO_PACIENTE'
  | 'CAPTURADO_AUXILIAR'
  | 'REGISTRO_PROFESIONAL'

export type ClinicalHistoryCategory = 'ALERGIA' | 'ANTECEDENTE' | 'CONDICION'

export interface ClinicalHistoryEntry {
  id: string
  tenantId: string
  recordId: string
  category: ClinicalHistoryCategory
  description: string
  provenance: HistoryProvenance
  authorAccountId: string
  authorName: string
  recordedAtGmt6: string
  addenda: AppendOnlyAddendum[]
}

export interface ClinicalStudyDocument {
  id: string
  tenantId: string
  recordId: string
  patientId: string
  encounterId: string | null
  title: string
  fileName: string
  fileSizeKb: number
  mimeType: 'application/pdf'
  uploadedByAccountId: string
  uploadedByName: string
  uploadedByRole: OrgRole
  uploadedAtGmt6: string
  previewNote: string
}

export type PrescriptionStatus = 'BORRADOR' | 'EMITIDA' | 'ANULADA'

export interface PrescriptionItem {
  id: string
  medicationCatalogId?: string | null
  medication: string
  dose: string
  frequency: string
  duration: string
  notes?: string
}

export interface Prescription {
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
  status: PrescriptionStatus
  items: PrescriptionItem[]
  generalInstructions: string
  createdAtGmt6: string
  updatedAtGmt6: string
  issuedAtGmt6: string | null
  cancelledAtGmt6: string | null
  cancelledByName: string | null
  cancellationReason: string | null
  duplicatedFromPrescriptionId: string | null
}

export interface TenantStatusEvent {
  id: string
  fromStatus: TenantStatus | null
  toStatus: TenantStatus
  reason: string
  actorName: string
  occurredAtGmt6: string
}

export interface ClinicPlan {
  code: PlanCode
  name: string
  maxActiveAccounts: number
  validUntilGmt6: string
  simulatedRenewalEnabled: boolean
}

export type ProvisioningStatus = 'READY' | 'PENDING_ACTIVATION' | 'FAILED'

export interface TenantAccessState {
  tenantId: string
  state: TenantStatus
  mayAuthenticate: boolean
  evaluatedAtGmt6: string
}

export interface ClinicTenant {
  id: string
  slug: string
  name: string
  status: TenantStatus
  usesBilling: boolean
  plan: ClinicPlan
  provisioningRequestId: string
  provisioningStatus: ProvisioningStatus
  initialAdminName: string
  initialAdminEmail: string
  createdAtGmt6: string
  statusHistory: TenantStatusEvent[]
}

export interface ProfessionalAttribution {
  licenseCode: string
  title: string
  registeredAtGmt6: string
}

export interface StaffPermissions {
  canPrescribe: boolean
  canRegisterPatients: boolean
  canAssignInitialPrimary: boolean
  canUploadStudies: boolean
}

export interface RoleAuditEntry {
  id: string
  previousRole: OrgRole
  nextRole: OrgRole
  previousCanPrescribe: boolean
  nextCanPrescribe: boolean
  actorName: string
  occurredAtGmt6: string
  note: string
}

export interface StaffAccount {
  id: string
  tenantId: string | null
  fullName: string
  email: string
  demoPassword: string
  role: OrgRole
  active: boolean
  mustChangePassword?: boolean
  specialty?: string
  professionalAttribution: ProfessionalAttribution | null
  permissions: StaffPermissions
  linkedSpecialistIds: string[]
  createdAtGmt6: string
  roleAuditLog: RoleAuditEntry[]
}

export interface SessionState {
  accountId: string
  tenantId: string | null
  loggedInAtGmt6: string
}

export type PolicyDecision =
  | { allowed: true }
  | { allowed: false; code: string; message: string }

export type ChargeSheetStatus = 'ABIERTA' | 'REVISADA' | 'COBRADA'

export type ChargeConceptCategory = 'CONSULTA' | 'ESTUDIO' | 'INSUMO'

export interface BillableConcept {
  code: string
  label: string
  category: ChargeConceptCategory
  defaultPriceMxn: number
}

export interface ChargeLineItem {
  id: string
  conceptCode: string
  description: string
  category: ChargeConceptCategory
  quantity: number
  unitPriceMxn: number
}

export interface ChargeSheetAuditEvent {
  id: string
  actorName: string
  occurredAtGmt6: string
  action: string
  detail: string
}

export interface EncounterChargeSheet {
  id: string
  tenantId: string
  encounterId: string
  recordId: string
  patientId: string
  specialistId: string
  status: ChargeSheetStatus
  items: ChargeLineItem[]
  totalMxn: number
  reviewedByName: string | null
  reviewedAtGmt6: string | null
  createdAtGmt6: string
  updatedAtGmt6: string
  auditLog: ChargeSheetAuditEvent[]
}

export type PaymentMethod = 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA'

export interface PatientPayment {
  id: string
  folio: string
  tenantId: string
  chargeSheetId: string
  encounterId: string
  patientId: string
  specialistId: string
  amountMxn: number
  method: PaymentMethod
  paidAtGmt6: string
  collectedByAccountId: string
  collectedByName: string
  cutId: string | null
}

export type SpecialistCutStatus = 'PREPARADO' | 'OBSERVADO' | 'CONFIRMADO'

export interface SpecialistCutEvent {
  id: string
  status: SpecialistCutStatus
  actorName: string
  occurredAtGmt6: string
  note: string
}

export interface SpecialistCut {
  id: string
  folio: string
  tenantId: string
  specialistId: string
  specialistName: string
  periodStartGmt6: string
  periodEndGmt6: string
  status: SpecialistCutStatus
  paymentIds: string[]
  totalsByMethod: Record<PaymentMethod, number>
  totalMxn: number
  preparedByAccountId: string
  preparedByName: string
  preparedAtGmt6: string
  updatedAtGmt6: string
  confirmedByName: string | null
  confirmedAtGmt6: string | null
  lastObservationNote: string | null
  history: SpecialistCutEvent[]
}

export type KpiStatus = 'AVAILABLE' | 'UNAVAILABLE' | 'NOT_APPLICABLE'

export type PlatformKpiKey =
  | 'CLINICS_BY_STATUS'
  | 'PLAN_OCCUPANCY'
  | 'APPOINTMENT_ACTIVITY'
  | 'DOCUMENT_CONSUMPTION'

export type ClinicKpiKey =
  | 'AGENDA_ACTIVITY'
  | 'COMPLETED_CONSULTATIONS'
  | 'RECORDED_PAYMENTS'
  | 'CUTS_STATUS'
  | 'OPERATING_ROOM_USAGE'

export interface KpiEnvelope<TKey extends string, TData> {
  kpiKey: TKey
  status: KpiStatus
  data: TData | null
  evaluatedAtGmt6: string
  reason?: string
}

export interface ClinicsByStatusData {
  total: number
  pendienteAdmin: number
  activa: number
  suspendida: number
}

export interface PlanOccupancyData {
  activeAccounts: number
  totalQuota: number
  occupancyPercent: number
}

export interface AppointmentActivityData {
  total: number
  byStatus: Record<AppointmentStatus, number>
}

export interface DocumentConsumptionData {
  totalDocuments: number
  totalSizeKb: number
}

export interface CompletedConsultationsData {
  total: number
  bySpecialist: Array<{ specialistName: string; count: number }>
}

export interface RecordedPaymentsData {
  totalMxn: number
  paymentCount: number
  byMethod: Record<PaymentMethod, number>
}

export interface CutsStatusData {
  totalCuts: number
  preparadoCount: number
  observadoCount: number
  confirmadoCount: number
  confirmedAmountMxn: number
  observedAmountMxn: number
}

export type ScheduleDayOfWeek =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY'
  | 'SATURDAY'
  | 'SUNDAY'

export interface ScheduleTimeSlot {
  dayOfWeek: ScheduleDayOfWeek
  startTime: string
  endTime: string
}

export interface ClinicScheduleConfig {
  tenantId: string
  configured: boolean
  slots: ScheduleTimeSlot[]
  updatedByName: string | null
  updatedAtGmt6: string | null
}

export interface ConsultationRoom {
  id: string
  tenantId: string
  code: string
  name: string
  location: string | null
  active: boolean
  createdAtGmt6: string
  updatedAtGmt6: string
}

export interface ConsultationRoomAssignment {
  id: string
  tenantId: string
  consultationRoomId: string
  roomCode: string
  roomName: string
  specialistId: string
  specialistName: string
  startDateGmt6: string
  endDateGmt6: string
  dailyStartTime: string
  dailyEndTime: string
  daysOfWeek: ScheduleDayOfWeek[]
  notes: string | null
  active: boolean
  updatedAtGmt6: string
}

export interface OperatingRoom {
  id: string
  tenantId: string
  code: string
  name: string
  location: string | null
  equipmentNotes: string | null
  active: boolean
  createdAtGmt6: string
  updatedAtGmt6: string
}

export type OperatingRoomReservationStatus =
  | 'PENDIENTE_CONFIRMACION'
  | 'CONFIRMADA'
  | 'RECHAZADA'
  | 'CANCELADA'
  | 'COMPLETADA'

export interface OperatingRoomReservation {
  id: string
  tenantId: string
  operatingRoomId: string
  operatingRoomCode: string
  operatingRoomName: string
  specialistId: string
  specialistName: string
  requestedByAccountId: string
  requestedByName: string
  requestedByRole: OrgRole | string
  reservedStartGmt6: string
  reservedEndGmt6: string
  durationMinutes: number
  purpose: string
  status: OperatingRoomReservationStatus
  decidedByName: string | null
  decisionNote: string | null
  decidedAtGmt6: string | null
  updatedAtGmt6: string
}

export interface OperatingRoomStatusBreakdown {
  PENDIENTE_CONFIRMACION: number
  CONFIRMADA: number
  RECHAZADA: number
  CANCELADA: number
  COMPLETADA: number
}

export interface OperatingRoomUsageByRoom {
  operatingRoomId: string
  roomCode: string
  roomName: string
  active: boolean
  totalReservations: number
  confirmedCount: number
  completedCount: number
  pendingCount: number
  rejectedCount: number
  cancelledCount: number
  confirmedHours: number
  utilizationRatePct: number
}

export interface OperatingRoomUsageData {
  totalOperatingRooms: number
  activeOperatingRooms: number
  totalReservations: number
  byStatus: OperatingRoomStatusBreakdown
  confirmedHours: number
  pendingHours: number
  byRoom: OperatingRoomUsageByRoom[]
}

export interface SpecialistScheduleConfig {
  tenantId: string
  specialistId: string
  useClinicFallback: boolean
  ownSlots: ScheduleTimeSlot[]
  updatedByName: string | null
  updatedAtGmt6: string | null
}

export interface SpecialistScheduleException {
  id: string
  tenantId: string
  specialistId: string
  dateGmt6: string
  isUnavailable: boolean
  customStartTime: string | null
  customEndTime: string | null
  reason: string
  createdByName: string
  updatedAtGmt6: string
}

export type SchedulePolicyDecision =
  | { allowed: true }
  | {
      allowed: false
      code: string
      message: string
      conflictingCount?: number
      conflictingAppointmentIds?: string[]
      conflictingSlotsGmt6?: string[]
    }
