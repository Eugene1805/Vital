import type {
  ClinicalRecord,
  ClinicTenant,
  PatientAdminRecord,
  PolicyDecision,
  RestrictedPatientSearchHit,
  StaffAccount,
} from '../domain/types.ts'

export type ObjectOperation =
  | 'PATIENT_CREATE'
  | 'PATIENT_ADMIN_READ'
  | 'PATIENT_ADMIN_UPDATE'
  | 'RECORD_ASSIGN_INITIAL_PRIMARY'
  | 'RECORD_REASSIGN_PRIMARY'
  | 'RECORD_MANAGE_TREATING'
  | 'CLINICAL_RECORD_READ'

export interface EvaluateObjectAccessInput {
  actor: StaffAccount | null
  tenant: ClinicTenant | null
  patient?: PatientAdminRecord | null
  record?: ClinicalRecord | null
  operation: ObjectOperation
}

function allow(): PolicyDecision {
  return { allowed: true }
}

function deny(code: string, message: string): PolicyDecision {
  return { allowed: false, code, message }
}

/** Un paciente pertenece al ámbito ordinario del auxiliar solo si alguno de sus especialistas vinculados es principal o tratante vigente. */
export function isInAuxiliaryOrdinaryScope(
  auxiliary: StaffAccount,
  record: ClinicalRecord,
): boolean {
  if (auxiliary.role !== 'AUXILIAR' || !auxiliary.active) return false
  if (auxiliary.tenantId !== record.tenantId) return false
  if (
    record.primarySpecialistId &&
    auxiliary.linkedSpecialistIds.includes(record.primarySpecialistId)
  ) {
    return true
  }
  return record.treatingSpecialistIds.some((id) =>
    auxiliary.linkedSpecialistIds.includes(id),
  )
}

export function hasClinicalLink(actor: StaffAccount, record: ClinicalRecord): boolean {
  if (actor.role !== 'ESPECIALISTA' || !actor.active) return false
  if (actor.tenantId !== record.tenantId) return false
  return (
    record.primarySpecialistId === actor.id ||
    record.treatingSpecialistIds.includes(actor.id)
  )
}

/** Evaluador puro de reglas de autorización por objeto y ámbito vinculado (RF-08 / RF-09). */
export function evaluateObjectAccess({
  actor,
  tenant,
  patient,
  record,
  operation,
}: EvaluateObjectAccessInput): PolicyDecision {
  if (!actor || !actor.active) {
    return deny('ACTOR_INACTIVE', 'Cuenta inactiva o sin sesión válida.')
  }
  if (actor.role === 'SUPER_ADMIN') {
    return deny(
      'FORBIDDEN_PLATFORM_TENANT_DATA',
      'El Administrador de Plataforma no accede a pacientes ni expedientes clínicos.',
    )
  }
  if (!tenant || tenant.status !== 'ACTIVA' || actor.tenantId !== tenant.id) {
    return deny('TENANT_CONTEXT_INVALID', 'Contexto de clínica inválido o inactivo.')
  }

  if (operation === 'PATIENT_CREATE') {
    if (actor.role === 'ADMIN_CLINICA' || actor.permissions.canRegisterPatients) {
      return allow()
    }
    return deny(
      'FORBIDDEN_PATIENT_CREATE',
      'Tu cuenta no tiene autorización para registrar pacientes en esta clínica.',
    )
  }

  if (!patient || !record || patient.tenantId !== tenant.id || record.tenantId !== tenant.id) {
    return deny('RESOURCE_NOT_ACCESSIBLE', 'El paciente o expediente no existe dentro de esta clínica.')
  }

  if (operation === 'CLINICAL_RECORD_READ') {
    if (actor.role !== 'ESPECIALISTA') {
      return deny(
        'FORBIDDEN_CLINICAL_ROLE',
        'El Espacio Clínico del Expediente es exclusivo para especialistas autorizados.',
      )
    }
    if (!hasClinicalLink(actor, record)) {
      return deny(
        'NO_CLINICAL_LINK',
        'No tienes vínculo clínico vigente (responsable principal o tratante) sobre este expediente. Haber registrado al paciente no otorga acceso clínico.',
      )
    }
    return allow()
  }

  if (operation === 'RECORD_REASSIGN_PRIMARY') {
    if (actor.role !== 'ADMIN_CLINICA') {
      return deny(
        'FORBIDDEN_REASSIGN_PRIMARY',
        'Exclusivamente el Administrador de Clínica puede reasignar al responsable principal vigente.',
      )
    }
    if (!record.primarySpecialistId) {
      return deny(
        'NO_PRIMARY_YET',
        'El expediente está pendiente de asignación; primero debes asignarle un responsable principal.',
      )
    }
    return allow()
  }

  if (operation === 'RECORD_MANAGE_TREATING') {
    if (actor.role !== 'ADMIN_CLINICA') {
      return deny(
        'FORBIDDEN_MANAGE_TREATING',
        'Solo el Administrador de Clínica puede vincular o desvincular especialistas tratantes adicionales.',
      )
    }
    return allow()
  }

  if (operation === 'RECORD_ASSIGN_INITIAL_PRIMARY') {
    if (record.primarySpecialistId !== null) {
      return deny(
        'ALREADY_HAS_PRIMARY',
        'El expediente ya cuenta con responsable principal vigente; cualquier cambio debe realizarlo el Administrador de Clínica.',
      )
    }
    if (
      actor.role === 'ADMIN_CLINICA' ||
      (actor.role === 'AUXILIAR' && actor.permissions.canAssignInitialPrimary)
    ) {
      return allow()
    }
    return deny(
      'FORBIDDEN_INITIAL_ASSIGN',
      'No cuentas con habilitación administrativa para establecer al responsable principal inicial.',
    )
  }

  if (operation === 'PATIENT_ADMIN_READ') {
    if (actor.role === 'ADMIN_CLINICA') return allow()
    if (actor.role === 'ESPECIALISTA') {
      return hasClinicalLink(actor, record)
        ? allow()
        : deny(
            'OUT_OF_CLINICAL_SCOPE',
            'Solo puedes consultar expedientes donde seas responsable principal o tratante vigente.',
          )
    }
    if (isInAuxiliaryOrdinaryScope(actor, record)) return allow()
    if (record.primarySpecialistId === null && actor.permissions.canAssignInitialPrimary) {
      return allow()
    }

    return deny(
      'OUT_OF_AUXILIARY_SCOPE',
      'Este paciente está fuera de tu ámbito vinculado vigente.',
    )
  }

  if (operation === 'PATIENT_ADMIN_UPDATE') {
    if (actor.role === 'ADMIN_CLINICA') return allow()
    if (actor.role === 'AUXILIAR') {
      if (isInAuxiliaryOrdinaryScope(actor, record)) return allow()
      return deny(
        'FORBIDDEN_ADMIN_UPDATE',
        'Necesitas ámbito ordinario vinculado para actualizar la ficha administrativa de este paciente.',
      )
    }
    return deny(
      'FORBIDDEN_ADMIN_UPDATE',
      'Los especialistas no editan la ficha administrativa desde este flujo.',
    )
  }

  return deny('UNSUPPORTED_OPERATION', 'Operación no reconocida.')
}

export interface RestrictedSearchResult {
  valid: boolean
  reason?: 'MIN_CHARS' | 'UNAUTHORIZED'
  results: RestrictedPatientSearchHit[]
}

/** PC-03: Buscador fuera de ámbito exige código exacto o >= 4 caracteres y expone solo 3 campos mínimos. */
export function searchPatientsRestricted(
  query: string,
  actor: StaffAccount | null,
  patients: PatientAdminRecord[],
): RestrictedSearchResult {
  if (!actor || !actor.active || !actor.tenantId || actor.role === 'SUPER_ADMIN') {
    return { valid: false, reason: 'UNAUTHORIZED', results: [] }
  }

  const trimmed = query.trim()
  if (!trimmed) {
    return { valid: false, reason: 'MIN_CHARS', results: [] }
  }

  const normalized = trimmed.toLowerCase()
  const tenantPatients = patients.filter((p) => p.tenantId === actor.tenantId)
  const exactCodeMatch = tenantPatients.find(
    (p) => p.patientCode.toLowerCase() === normalized,
  )

  if (exactCodeMatch) {
    return {
      valid: true,
      results: [
        {
          patientId: exactCodeMatch.id,
          patientCode: exactCodeMatch.patientCode,
          fullName: exactCodeMatch.fullName,
          birthYear: exactCodeMatch.birthYear,
        },
      ],
    }
  }

  if (trimmed.length < 4) {
    return { valid: false, reason: 'MIN_CHARS', results: [] }
  }

  const matches = tenantPatients
    .filter(
      (p) =>
        p.fullName.toLowerCase().includes(normalized) ||
        p.patientCode.toLowerCase().includes(normalized),
    )
    .slice(0, 8)
    .map((p) => ({
      patientId: p.id,
      patientCode: p.patientCode,
      fullName: p.fullName,
      birthYear: p.birthYear,
    }))

  return { valid: true, results: matches }
}
