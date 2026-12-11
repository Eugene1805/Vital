import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { searchLocalMedications } from '../domain/medicationsCatalog.ts'
import {
  canResolvePrescriptionEncounterUuid,
  createPrescriptionClient,
  isPrescriptionUuid,
  mapPrescriptionDtoToDomain,
  parsePrescriptionProblemDetails,
  PrescriptionApiError,
  toPrescriptionEncounterUuid,
  toPrescriptionPatientUuid,
  toPrescriptionRecordUuid,
  type PrescriptionDto,
} from './prescriptionClient.ts'

function makeSampleDto(overrides: Partial<PrescriptionDto> = {}): PrescriptionDto {
  return {
    id: '90000000-0000-0000-0000-000000000101',
    folio: 'RX-2026-0001',
    tenantId: '10000000-0000-0000-0000-000000000001',
    recordId: '35000000-0000-0000-0000-000000000101',
    patientId: '30000000-0000-0000-0000-000000000101',
    encounterId: '40000000-0000-0000-0000-000000000101',
    authorAccountId: '20000000-0000-0000-0000-000000000003',
    authorName: 'Dra. Sofia Mendoza',
    authorSpecialty: 'Cardiologia',
    authorLicenseCode: 'CED-FICT-4012',
    authorTitle: 'Medico Especialista en Cardiologia',
    patientDisplayName: 'Lucia Navarro Campos',
    patientCode: 'PAT-0101',
    clinicDisplayName: 'Clinica Medica del Norte',
    status: 'EMITIDA',
    items: [
      {
        id: 'item-2',
        sortOrder: 2,
        medication: 'Atorvastatina 20 mg',
        dose: '1 tableta',
        frequency: 'Cada 24 horas (noche)',
        duration: '30 dias',
        notes: null,
      },
      {
        id: 'item-1',
        sortOrder: 1,
        medication: 'Losartan 50 mg tableta',
        dose: '1 tableta',
        frequency: 'Cada 24 horas (manana)',
        duration: '30 dias',
        notes: 'Control semanal',
      },
    ],
    generalInstructions: 'Mantener hidratacion adecuada.',
    createdAtGmt6: '2026-11-14T12:20:00-06:00',
    updatedAtGmt6: '2026-11-14T12:25:00-06:00',
    issuedAtGmt6: '2026-11-14T12:25:00-06:00',
    cancelledAtGmt6: null,
    cancelledByName: null,
    cancellationReason: null,
    duplicatedFromPrescriptionId: null,
    ...overrides,
  }
}

describe('prescriptionClient helpers y contrato HTTP', () => {
  it('normaliza UUIDs deterministicos BFF y mapea DTO de receta al dominio local', () => {
    assert.equal(
      toPrescriptionPatientUuid('pat-norte-0101'),
      '30000000-0000-0000-0000-000000000101',
    )
    assert.equal(
      toPrescriptionRecordUuid('rec-norte-0102'),
      '35000000-0000-0000-0000-000000000102',
    )
    assert.equal(
      toPrescriptionEncounterUuid('enc-0101-inprogress'),
      '40000000-0000-0000-0000-000000000105',
    )
    assert.equal(
      toPrescriptionEncounterUuid('enc-0201-1'),
      '40000000-0000-0000-0000-000000000201',
    )
    assert.equal(canResolvePrescriptionEncounterUuid('enc-0101-1'), true)
    assert.equal(canResolvePrescriptionEncounterUuid('enc-local-123'), false)
    assert.equal(isPrescriptionUuid('35000000-0000-0000-0000-000000000101'), true)

    const mapped = mapPrescriptionDtoToDomain(makeSampleDto())
    assert.equal(mapped.tenantId, 'tenant-norte')
    assert.equal(mapped.recordId, 'rec-norte-0101')
    assert.equal(mapped.patientId, 'pat-norte-0101')
    assert.equal(mapped.encounterId, 'enc-0101-1')
    assert.equal(mapped.authorAccountId, 'acc-norte-mendoza')
    assert.equal(mapped.status, 'EMITIDA')
    assert.equal(mapped.items[0].medication, 'Losartan 50 mg tableta')
    assert.equal(mapped.items[0].notes, 'Control semanal')
    assert.equal(mapped.items[1].notes, undefined)

    const unknownStatus = mapPrescriptionDtoToDomain(
      makeSampleDto({ status: 'UNKNOWN', cancelledAtGmt6: null }),
    )
    assert.equal(unknownStatus.status, 'BORRADOR')
  })

  it('parsea ProblemDetails RFC 7807 de saas-prescription', () => {
    const denied = parsePrescriptionProblemDetails(
      403,
      {
        title: 'PRESCRIPTION_PERMISSION_REQUIRED',
        code: 'PRESCRIPTION_PERMISSION_REQUIRED',
        detail: 'El especialista no cuenta con atribucion profesional y permiso vigente para emitir.',
      },
      'Error generico',
    )
    assert.equal(denied.status, 403)
    assert.equal(denied.code, 'PRESCRIPTION_PERMISSION_REQUIRED')
    assert.match(denied.message, /atribucion/i)

    const fallback = parsePrescriptionProblemDetails(409, 'raw-text', 'Conflicto')
    assert.equal(fallback.status, 409)
    assert.equal(fallback.code, 'HTTP_409')
    assert.equal(fallback.message, 'Conflicto')
  })

  it('ejecuta flujo completo de recetas, envia Idempotency-Key y refresca JWT en 401', async () => {
    const store = new Map<string, string>()
    store.set(
      'vital_identity_tokens_v1',
      JSON.stringify({ accessToken: 'tok-expired', refreshToken: 'ref-1' }),
    )

    const origWindow = globalThis.window
    const origFetch = globalThis.fetch
    let htmlCalls = 0
    const captured: {
      idempotencyKey: string | null
      createBody: Record<string, unknown> | null
    } = {
      idempotencyKey: null,
      createBody: null,
    }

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
      if (url === 'http://localhost:8081/v1/auth/refresh') {
        return new Response(
          JSON.stringify({
            accessToken: 'tok-fresh',
            refreshToken: 'ref-2',
            tokenType: 'Bearer',
            accessTokenExpiresAtGmt6: '2026-11-30T12:00:00-06:00',
            refreshTokenExpiresAtGmt6: '2026-12-01T12:00:00-06:00',
            account: {},
            tenant: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (
        url === 'http://localhost:8086/v1/medications?q=para&limit=10' &&
        init?.method === 'GET'
      ) {
        return new Response(
          JSON.stringify({
            total: 1,
            query: 'para',
            items: [
              {
                id: '95000000-0000-0000-0000-000000000001',
                code: 'MED-ANALG-001',
                genericName: 'Paracetamol',
                commercialName: 'Tempra / Tylenol',
                presentation: '500 mg tableta',
                displayName: 'Paracetamol 500 mg tableta',
                administrationRoute: 'Oral',
                suggestedDose: '1 tableta',
                suggestedFrequency: 'Cada 8 horas',
                suggestedDuration: '5 días',
                active: true,
                updatedAtGmt6: '2026-11-01T06:00:00-06:00',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (
        url ===
          'http://localhost:8086/v1/prescriptions?recordId=35000000-0000-0000-0000-000000000101&encounterId=40000000-0000-0000-0000-000000000101' &&
        init?.method === 'GET'
      ) {
        return new Response(
          JSON.stringify({ total: 1, items: [makeSampleDto()] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (url === 'http://localhost:8086/v1/prescriptions' && init?.method === 'POST') {
        captured.createBody = JSON.parse(String(init.body)) as Record<string, unknown>
        return new Response(
          JSON.stringify(makeSampleDto({ id: '90000000-0000-0000-0000-000000000222', status: 'BORRADOR' })),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (
        url === 'http://localhost:8086/v1/prescriptions/90000000-0000-0000-0000-000000000222' &&
        init?.method === 'PUT'
      ) {
        return new Response(
          JSON.stringify(makeSampleDto({ id: '90000000-0000-0000-0000-000000000222', status: 'BORRADOR' })),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (
        url === 'http://localhost:8086/v1/prescriptions/90000000-0000-0000-0000-000000000222/issue' &&
        init?.method === 'POST'
      ) {
        return new Response(
          JSON.stringify(makeSampleDto({ id: '90000000-0000-0000-0000-000000000222', status: 'EMITIDA' })),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (
        url === 'http://localhost:8086/v1/prescriptions/90000000-0000-0000-0000-000000000222/cancel' &&
        init?.method === 'POST'
      ) {
        return new Response(
          JSON.stringify(
            makeSampleDto({
              id: '90000000-0000-0000-0000-000000000222',
              status: 'ANULADA',
              cancellationReason: 'Motivo prueba',
            }),
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (
        url ===
          'http://localhost:8086/v1/prescriptions/90000000-0000-0000-0000-000000000222/cancel-and-duplicate' &&
        init?.method === 'POST'
      ) {
        captured.idempotencyKey = new Headers(init.headers).get('Idempotency-Key')
        return new Response(
          JSON.stringify({
            cancelledPrescription: makeSampleDto({
              id: '90000000-0000-0000-0000-000000000222',
              status: 'ANULADA',
              cancellationReason: 'Correccion',
            }),
            duplicatedDraft: makeSampleDto({
              id: '90000000-0000-0000-0000-000000000333',
              folio: 'RX-2026-0002',
              status: 'BORRADOR',
              duplicatedFromPrescriptionId: '90000000-0000-0000-0000-000000000222',
            }),
            idempotentReplay: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (
        url === 'http://localhost:8086/v1/prescriptions/90000000-0000-0000-0000-000000000222/html' &&
        init?.method === 'GET'
      ) {
        htmlCalls += 1
        const authHeader = new Headers(init.headers).get('Authorization')
        if (authHeader === 'Bearer tok-expired') {
          return new Response(
            JSON.stringify({ title: 'UNAUTHORIZED', detail: 'Token expirado.' }),
            { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
          )
        }
        return new Response('<!DOCTYPE html><html><body><h1>Receta</h1></body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })
      }

      throw new Error(`Unexpected fetch URL: ${url}`)
    }) as typeof fetch

    try {
      const client = createPrescriptionClient('http://localhost:8086/')

      const catalog = await client.searchMedications('para', 10)
      assert.equal(catalog.total, 1)
      assert.equal(catalog.items[0].code, 'MED-ANALG-001')

      const list = await client.listPrescriptions({
        recordId: 'rec-norte-0101',
        encounterId: 'enc-0101-1',
      })
      assert.equal(list.total, 1)

      const created = await client.createDraft({
        patientId: 'pat-norte-0101',
        recordId: 'rec-norte-0101',
        encounterId: 'enc-0101-1',
        items: [
          {
            medicationCatalogId: '95000000-0000-0000-0000-000000000027',
            medication: 'Metformina 850 mg',
            dose: '1 tableta',
            frequency: 'Cada 12 horas',
            duration: '30 dias',
          },
        ],
        generalInstructions: 'Con alimentos',
      })
      assert.equal(created.id, '90000000-0000-0000-0000-000000000222')
      assert.equal(captured.createBody?.patientId, '30000000-0000-0000-0000-000000000101')
      assert.equal(captured.createBody?.recordId, '35000000-0000-0000-0000-000000000101')
      assert.equal(captured.createBody?.encounterId, '40000000-0000-0000-0000-000000000101')
      assert.equal(
        (captured.createBody?.items as Array<Record<string, unknown>>)?.[0]?.medicationCatalogId,
        '95000000-0000-0000-0000-000000000027',
      )

      const updated = await client.updateDraft(created.id, {
        items: [
          {
            medication: 'Metformina 850 mg',
            dose: '1 tableta',
            frequency: 'Cada 12 horas',
            duration: '30 dias',
          },
        ],
        generalInstructions: 'Con desayuno y cena',
      })
      assert.equal(updated.status, 'BORRADOR')

      const issued = await client.issuePrescription(created.id, {
        items: [
          {
            medication: 'Metformina 850 mg',
            dose: '1 tableta',
            frequency: 'Cada 12 horas',
            duration: '30 dias',
          },
        ],
        generalInstructions: 'Con desayuno y cena',
      })
      assert.equal(issued.status, 'EMITIDA')

      const html = await client.renderPrescriptionHtml(created.id)
      assert.equal(htmlCalls, 2)
      assert.match(html, /<h1>Receta<\/h1>/)

      const cancelled = await client.cancelPrescription(created.id, 'Motivo prueba')
      assert.equal(cancelled.status, 'ANULADA')

      const duplicated = await client.cancelAndDuplicate(
        created.id,
        'Correccion',
        'idem-key-1',
      )
      assert.equal(captured.idempotencyKey, 'idem-key-1')
      assert.equal(duplicated.duplicatedDraft.status, 'BORRADOR')

      store.delete('vital_identity_tokens_v1')
      await assert.rejects(() => client.listPrescriptions(), PrescriptionApiError)
    } finally {
      globalThis.fetch = origFetch
      if (origWindow === undefined) {
        delete (globalThis as { window?: unknown }).window
      } else {
        Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow })
      }
    }
  })

  it('busca en el catalogo local global ignorando acentos y priorizando prefijos', () => {
    const losartan = searchLocalMedications('losartan', 5)
    assert.ok(losartan.length >= 2)
    assert.equal(losartan[0].genericName, 'Losartán')

    const acido = searchLocalMedications('acido acetil', 5)
    assert.equal(acido[0]?.code, 'MED-CARD-010')
  })
})
