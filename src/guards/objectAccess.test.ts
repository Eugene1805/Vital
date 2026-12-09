import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PolicyDecision } from '../domain/types.ts'
import {
  INITIAL_ACCOUNTS,
  INITIAL_PATIENTS,
  INITIAL_RECORDS,
  INITIAL_TENANTS,
} from '../mocks/seedData.ts'
import {
  evaluateObjectAccess,
  searchPatientsRestricted,
} from './objectAccess.ts'

function expectDenied(decision: PolicyDecision, expectedCode: string): void {
  assert.equal(decision.allowed, false)
  if (!decision.allowed) {
    assert.equal(decision.code, expectedCode)
  }
}

describe('Control granular por objeto RF-08 / RF-09', () => {
  const adminNorte = INITIAL_ACCOUNTS.find((a) => a.id === 'acc-norte-admin')!
  const mendozaNorte = INITIAL_ACCOUNTS.find((a) => a.id === 'acc-norte-mendoza')!
  const salazarNorte = INITIAL_ACCOUNTS.find((a) => a.id === 'acc-norte-salazar')!
  const auxNorte = INITIAL_ACCOUNTS.find((a) => a.id === 'acc-norte-aux')!
  const tenantNorte = INITIAL_TENANTS.find((t) => t.id === 'tenant-norte')!

  const pat0101 = INITIAL_PATIENTS.find((p) => p.id === 'pat-norte-0101')!
  const rec0101 = INITIAL_RECORDS.find((r) => r.id === 'rec-norte-0101')!

  const pat0102 = INITIAL_PATIENTS.find((p) => p.id === 'pat-norte-0102')!
  const rec0102 = INITIAL_RECORDS.find((r) => r.id === 'rec-norte-0102')!

  const pat0103 = INITIAL_PATIENTS.find((p) => p.id === 'pat-norte-0103')!
  const rec0103 = INITIAL_RECORDS.find((r) => r.id === 'rec-norte-0103')!

  it('CU-01 A6 y CU-08: Especialista registrante sin vínculo no entra al Espacio Clínico; tratante vigente sí', () => {
    expectDenied(
      evaluateObjectAccess({
        actor: mendozaNorte,
        tenant: tenantNorte,
        patient: pat0103,
        record: rec0103,
        operation: 'CLINICAL_RECORD_READ',
      }),
      'NO_CLINICAL_LINK',
    )

    assert.equal(
      evaluateObjectAccess({
        actor: salazarNorte,
        tenant: tenantNorte,
        patient: pat0101,
        record: rec0101,
        operation: 'CLINICAL_RECORD_READ',
      }).allowed,
      true,
    )

    expectDenied(
      evaluateObjectAccess({
        actor: adminNorte,
        tenant: tenantNorte,
        patient: pat0101,
        record: rec0101,
        operation: 'CLINICAL_RECORD_READ',
      }),
      'FORBIDDEN_CLINICAL_ROLE',
    )
  })

  it('CU-08 y CU-09: diferencia asignación inicial, reasignación exclusiva AdminClinica y tratantes', () => {
    expectDenied(
      evaluateObjectAccess({
        actor: auxNorte,
        tenant: tenantNorte,
        patient: pat0101,
        record: rec0101,
        operation: 'RECORD_ASSIGN_INITIAL_PRIMARY',
      }),
      'ALREADY_HAS_PRIMARY',
    )

    assert.equal(
      evaluateObjectAccess({
        actor: auxNorte,
        tenant: tenantNorte,
        patient: pat0103,
        record: rec0103,
        operation: 'RECORD_ASSIGN_INITIAL_PRIMARY',
      }).allowed,
      true,
    )

    expectDenied(
      evaluateObjectAccess({
        actor: auxNorte,
        tenant: tenantNorte,
        patient: pat0101,
        record: rec0101,
        operation: 'RECORD_REASSIGN_PRIMARY',
      }),
      'FORBIDDEN_REASSIGN_PRIMARY',
    )

    expectDenied(
      evaluateObjectAccess({
        actor: auxNorte,
        tenant: tenantNorte,
        patient: pat0101,
        record: rec0101,
        operation: 'RECORD_MANAGE_TREATING',
      }),
      'FORBIDDEN_MANAGE_TREATING',
    )

    assert.equal(
      evaluateObjectAccess({
        actor: adminNorte,
        tenant: tenantNorte,
        patient: pat0101,
        record: rec0101,
        operation: 'RECORD_REASSIGN_PRIMARY',
      }).allowed,
      true,
    )
  })

  it('buscador restringido exige código exacto o >= 4 caracteres y expone solo 3 campos administrativos', () => {
    const tooShort = searchPatientsRestricted('Ca', auxNorte, INITIAL_PATIENTS)
    assert.equal(tooShort.valid, false)
    assert.equal(tooShort.results.length, 0)

    const exactCode = searchPatientsRestricted('PAT-0102', auxNorte, INITIAL_PATIENTS)
    assert.equal(exactCode.valid, true)
    assert.equal(exactCode.results.length, 1)
    assert.deepEqual(Object.keys(exactCode.results[0]).sort(), [
      'birthYear',
      'fullName',
      'patientCode',
      'patientId',
    ])
  })

  it('RF-09: auxiliar vinculado accede al ámbito ordinario y queda bloqueado fuera de sus especialistas vinculados', () => {
    assert.equal(
      evaluateObjectAccess({
        actor: auxNorte,
        tenant: tenantNorte,
        patient: pat0101,
        record: rec0101,
        operation: 'PATIENT_ADMIN_READ',
      }).allowed,
      true,
    )

    expectDenied(
      evaluateObjectAccess({
        actor: auxNorte,
        tenant: tenantNorte,
        patient: pat0102,
        record: rec0102,
        operation: 'PATIENT_ADMIN_READ',
      }),
      'OUT_OF_AUXILIARY_SCOPE',
    )

    expectDenied(
      evaluateObjectAccess({
        actor: auxNorte,
        tenant: tenantNorte,
        patient: pat0102,
        record: rec0102,
        operation: 'PATIENT_ADMIN_UPDATE',
      }),
      'FORBIDDEN_ADMIN_UPDATE',
    )

    expectDenied(
      evaluateObjectAccess({
        actor: auxNorte,
        tenant: tenantNorte,
        patient: pat0101,
        record: rec0101,
        operation: 'CLINICAL_RECORD_READ',
      }),
      'FORBIDDEN_CLINICAL_ROLE',
    )
  })
})
