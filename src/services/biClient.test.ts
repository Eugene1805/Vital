import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  mapClinicDashboardDto,
  mapPlatformDashboardDto,
  parseBiProblemDetails,
} from './biClient.ts'

describe('biClient mappers y contrato saas-business-intelligence', () => {
  it('mapea dashboard global preservando AVAILABLE, 0 y UNAVAILABLE sin sustituir por cero', () => {
    const mapped = mapPlatformDashboardDto({
      evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
      period: {
        fromDateGmt6: '2026-11-01',
        toDateGmt6: '2026-11-30',
      },
      indicators: [
        {
          kpiKey: 'platform.tenants_by_operational_state',
          status: 'AVAILABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: {
            totalTenants: 4,
            byOperationalState: [
              { operationalState: 'ACTIVA', count: 2 },
              { operationalState: 'PENDIENTE_ADMIN', count: 1 },
              { operationalState: 'SUSPENDIDA', count: 1 },
            ],
          },
        },
        {
          kpiKey: 'bi.plan_occupancy',
          status: 'AVAILABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: {
            eligibleClinics: 2,
            enabledAccounts: 15,
            effectiveCapacity: 30,
            occupancyPercentage: 50,
            byPlan: [],
          },
        },
        {
          kpiKey: 'agenda.platform_appointments_activity',
          status: 'AVAILABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: {
            total: 0,
            byStatus: {
              programada: 0,
              confirmada: 0,
              enCurso: 0,
              completada: 0,
              cancelada: 0,
              noAsistio: 0,
            },
            byTenant: [],
          },
        },
        {
          kpiKey: 'documents.platform_consumption',
          status: 'UNAVAILABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: null,
          reason: 'Documents upstream timeout.',
        },
      ],
    })

    assert.equal(mapped.clinicsByStatus.status, 'AVAILABLE')
    assert.deepEqual(mapped.clinicsByStatus.data, {
      total: 4,
      activa: 2,
      pendienteAdmin: 1,
      suspendida: 1,
    })

    assert.equal(mapped.planOccupancy.status, 'AVAILABLE')
    assert.deepEqual(mapped.planOccupancy.data, {
      activeAccounts: 15,
      totalQuota: 30,
      occupancyPercent: 50,
    })

    assert.equal(mapped.appointmentActivity.status, 'AVAILABLE')
    assert.equal(mapped.appointmentActivity.data?.total, 0)

    assert.equal(mapped.documentConsumption.status, 'UNAVAILABLE')
    assert.equal(mapped.documentConsumption.data, null)
    assert.equal(mapped.documentConsumption.reason, 'Documents upstream timeout.')
  })

  it('mapea dashboard de clínica preservando NOT_APPLICABLE para Billing cuando UsesBilling=false', () => {
    const mapped = mapClinicDashboardDto({
      evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
      indicators: [
        {
          kpiKey: 'agenda.clinic_activity',
          status: 'AVAILABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: {
            total: 6,
            byStatus: {
              programada: 2,
              confirmada: 1,
              enCurso: 0,
              completada: 3,
              cancelada: 0,
              noAsistio: 0,
            },
          },
        },
        {
          kpiKey: 'clinical.completed_encounters',
          status: 'AVAILABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: {
            completedEncounters: 3,
            bySpecialist: [
              { specialistId: '20000000-0000-0000-0000-000000000003', completedEncounters: 3 },
            ],
          },
        },
        {
          kpiKey: 'billing.clinic_payments',
          status: 'NOT_APPLICABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: null,
          reason: 'Billing disabled for tenant.',
        },
        {
          kpiKey: 'billing.clinic_cuts',
          status: 'NOT_APPLICABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: null,
          reason: 'Billing disabled for tenant.',
        },
        {
          kpiKey: 'agenda.operating_rooms_usage',
          status: 'AVAILABLE',
          evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
          data: {
            totalOperatingRooms: 1,
            activeOperatingRooms: 1,
            totalReservations: 2,
            byStatus: {
              pendienteConfirmacion: 1,
              confirmada: 1,
              rechazada: 0,
              cancelada: 0,
              completada: 0,
            },
            confirmedHours: 2,
            pendingHours: 1.5,
            byRoom: [
              {
                operatingRoomId: 'or-1',
                roomCode: 'QUIR-01',
                roomName: 'Quirofano Central 1',
                active: true,
                totalReservations: 2,
                confirmedCount: 1,
                completedCount: 0,
                pendingCount: 1,
                rejectedCount: 0,
                cancelledCount: 0,
                confirmedHours: 2,
                utilizationRatePct: 10.5,
              },
            ],
          },
        },
      ],
    })

    assert.equal(mapped.agendaActivity.status, 'AVAILABLE')
    assert.equal(mapped.agendaActivity.data?.byStatus.COMPLETADA, 3)

    assert.equal(mapped.completedConsultations.status, 'AVAILABLE')
    assert.equal(mapped.completedConsultations.data?.total, 3)
    assert.equal(mapped.completedConsultations.data?.bySpecialist.length, 1)

    assert.equal(mapped.recordedPayments.status, 'NOT_APPLICABLE')
    assert.equal(mapped.recordedPayments.data, null)
    assert.equal(mapped.cutsStatus.status, 'NOT_APPLICABLE')
    assert.equal(mapped.cutsStatus.data, null)

    assert.equal(mapped.operatingRoomsUsage.status, 'AVAILABLE')
    assert.equal(mapped.operatingRoomsUsage.data?.confirmedHours, 2)
    assert.equal(mapped.operatingRoomsUsage.data?.byRoom[0]?.roomCode, 'QUIR-01')

    const fallbackMapped = mapClinicDashboardDto({
      evaluatedAtGmt6: '2026-12-03T00:10:00-06:00',
      indicators: [],
    })
    assert.equal(fallbackMapped.operatingRoomsUsage.status, 'UNAVAILABLE')
  })

  it('parsea ProblemDetails RFC 7807 de saas-business-intelligence', () => {
    const problem = parseBiProblemDetails(
      400,
      {
        code: 'INVALID_PERIOD_RANGE',
        detail: 'fromDateGmt6 cannot be after toDateGmt6.',
      },
      'Error en BI',
    )

    assert.equal(problem.status, 400)
    assert.equal(problem.code, 'INVALID_PERIOD_RANGE')
    assert.match(problem.message, /fromDateGmt6/)
  })
})
