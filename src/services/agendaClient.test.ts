import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { INITIAL_PATIENTS } from '../mocks/seedData.ts'
import {
  createAgendaClient,
  isSameSpecialistBff,
  parseAgendaProblemDetails,
  resolveActiveSpecialistsBff,
  resolvePatientDisplayBff,
  toAgendaPatientUuid,
} from './agendaClient.ts'

describe('agendaClient helpers y cruce BFF (D-AG-05)', () => {
  it('extrae metadatos de conflictos 409 SCHEDULE_CHANGE_CONFLICTS_WITH_APPOINTMENTS', () => {
    const problem = parseAgendaProblemDetails(
      409,
      {
        title: 'SCHEDULE_CHANGE_CONFLICTS_WITH_APPOINTMENTS',
        code: 'SCHEDULE_CHANGE_CONFLICTS_WITH_APPOINTMENTS',
        detail: 'No es posible aplicar el cambio de horario porque 2 cita(s) quedarían fuera de jornada.',
        conflictingCount: 2,
        conflictingAppointmentIds: ['apt-1', 'apt-2'],
        conflictingSlotsGmt6: ['2026-11-23 10:00-10:30 (-06:00)', '2026-11-23 16:00-16:30 (-06:00)'],
      },
      'Error genérico',
    )

    assert.equal(problem.status, 409)
    assert.equal(problem.code, 'SCHEDULE_CHANGE_CONFLICTS_WITH_APPOINTMENTS')
    assert.equal(problem.conflictingCount, 2)
    assert.deepEqual(problem.conflictingAppointmentIds, ['apt-1', 'apt-2'])
    assert.equal(problem.conflictingSlotsGmt6?.length, 2)
  })

  it('mapea IDs de pacientes demo a UUID y cruza nombres desde Patients estilo BFF', () => {
    assert.equal(
      toAgendaPatientUuid('pat-norte-0101'),
      '30000000-0000-0000-0000-000000000101',
    )

    const resolved = resolvePatientDisplayBff(
      '30000000-0000-0000-0000-000000000101',
      INITIAL_PATIENTS,
    )
    assert.equal(resolved.patientCode, 'PAT-0101')
    assert.equal(resolved.fullName, 'Elena Torres Morales')
    assert.equal(resolved.linkPatientId, 'pat-norte-0101')

    const fallbackDisplay = resolvePatientDisplayBff(
      '30000000-0000-0000-0000-000000000104',
      INITIAL_PATIENTS,
    )
    assert.equal(fallbackDisplay.patientCode, 'PAT-0104')

    const norteSpecs = resolveActiveSpecialistsBff('tenant-norte', null)
    assert.equal(norteSpecs.length, 2)
    assert.equal(norteSpecs[0].id, '20000000-0000-0000-0000-000000000003')
    assert.equal(
      isSameSpecialistBff('acc-norte-mendoza', '20000000-0000-0000-0000-000000000003'),
      true,
    )
  })

  it('envia rutas HTTP correctas para consultorios, turnos, quirofanos y reservas', async () => {
    const store = new Map<string, string>()
    store.set(
      'vital_identity_tokens_v1',
      JSON.stringify({ accessToken: 'tok-ok', refreshToken: 'ref-1' }),
    )
    const origWindow = globalThis.window
    const origFetch = globalThis.fetch
    const calls: Array<{ method: string; url: string; body?: unknown }> = []

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => store.set(key, val),
          removeItem: (key: string) => store.delete(key),
        },
      },
    })

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const method = init?.method ?? 'GET'
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined
      calls.push({ method, url, body })
      return new Response(
        JSON.stringify(
          url.endsWith('/v1/consultation-rooms') && method === 'GET'
            ? []
            : { id: 'res-1', status: 'CONFIRMADA' },
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as typeof fetch

    try {
      const client = createAgendaClient('http://localhost:8083')
      await client.listConsultationRooms()
      await client.createConsultationRoom({ code: 'CONS-101', name: 'Consultorio 1' })
      await client.createConsultationRoomAssignment({
        consultationRoomId: 'room-1',
        specialistId: 'spec-1',
        startDateGmt6: '2026-12-10',
        endDateGmt6: '2027-03-10',
        dailyStartTime: '07:00',
        dailyEndTime: '14:00',
        daysOfWeek: ['MONDAY', 'TUESDAY'],
      })
      await client.createOperatingRoom({ code: 'QUIR-01', name: 'Quirofano 1' })
      await client.createOperatingRoomReservation({
        operatingRoomId: 'or-1',
        reservedStartGmt6: '2026-12-12T09:00:00-06:00',
        durationMinutes: 90,
        purpose: 'Cateterismo',
      })
      await client.confirmOperatingRoomReservation('res-1', 'Sala lista')
      await client.rejectOperatingRoomReservation('res-1', 'Ocupada')
      await client.completeOperatingRoomReservation('res-1')
      await client.cancelOperatingRoomReservation('res-1', 'Reprogramada')

      assert.equal(calls.length, 9)
      assert.equal(calls[0].url, 'http://localhost:8083/v1/consultation-rooms')
      assert.equal(calls[1].method, 'POST')
      assert.equal(calls[2].url, 'http://localhost:8083/v1/consultation-room-assignments')
      assert.equal(calls[3].url, 'http://localhost:8083/v1/operating-rooms')
      assert.equal(calls[4].url, 'http://localhost:8083/v1/operating-room-reservations')
      assert.equal(
        calls[5].url,
        'http://localhost:8083/v1/operating-room-reservations/res-1/confirm',
      )
      assert.equal(
        calls[6].url,
        'http://localhost:8083/v1/operating-room-reservations/res-1/reject',
      )
      assert.equal(
        calls[7].url,
        'http://localhost:8083/v1/operating-room-reservations/res-1/complete',
      )
      assert.equal(
        calls[8].url,
        'http://localhost:8083/v1/operating-room-reservations/res-1/cancel',
      )
    } finally {
      globalThis.fetch = origFetch
      if (origWindow === undefined) {
        delete (globalThis as { window?: unknown }).window
      } else {
        Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow })
      }
    }
  })
})
