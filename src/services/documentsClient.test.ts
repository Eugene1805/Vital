import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  createDocumentsClient,
  DocumentsApiError,
  mapStudyDocumentDtoToDomain,
  parseDocumentsProblemDetails,
  toDocumentsEncounterUuid,
  toDocumentsPatientUuid,
  toDocumentsRecordUuid,
} from './documentsClient.ts'

describe('documentsClient helpers y contrato HTTP', () => {
  it('normaliza UUIDs deterministicos BFF y mapea DTO de estudio al dominio local', () => {
    assert.equal(
      toDocumentsPatientUuid('pat-norte-0101'),
      '30000000-0000-0000-0000-000000000101',
    )
    assert.equal(
      toDocumentsRecordUuid('rec-norte-0102'),
      '35000000-0000-0000-0000-000000000102',
    )
    assert.equal(
      toDocumentsEncounterUuid('enc-0101-1'),
      '40000000-0000-0000-0000-000000000101',
    )

    const mapped = mapStudyDocumentDtoToDomain({
      id: '80000000-0000-0000-0000-000000000101',
      tenantId: '10000000-0000-0000-0000-000000000001',
      recordId: '35000000-0000-0000-0000-000000000101',
      patientId: '30000000-0000-0000-0000-000000000101',
      encounterId: '40000000-0000-0000-0000-000000000101',
      title: 'Electrocardiograma basal 12 derivaciones',
      fileName: 'ecg-pat-0101.pdf',
      contentType: 'application/pdf',
      fileSizeBytes: 512,
      fileSizeKb: 1,
      sha256Hex: 'abcd',
      previewNote: null,
      uploadedByAccountId: '20000000-0000-0000-0000-000000000005',
      uploadedByName: 'Enf. Clara Ramirez',
      uploadedByRole: 'AUXILIAR',
      uploadedAtGmt6: '2026-11-14T11:40:00-06:00',
    })

    assert.equal(mapped.tenantId, 'tenant-norte')
    assert.equal(mapped.recordId, 'rec-norte-0101')
    assert.equal(mapped.patientId, 'pat-norte-0101')
    assert.equal(mapped.encounterId, 'enc-0101-1')
    assert.equal(mapped.uploadedByAccountId, 'acc-norte-aux')
    assert.equal(mapped.mimeType, 'application/pdf')
    assert.equal(mapped.previewNote, '')
  })

  it('parsea ProblemDetails RFC 7807 de saas-documents', () => {
    const forbidden = parseDocumentsProblemDetails(
      403,
      {
        title: 'FORBIDDEN_DOCUMENT_READ',
        code: 'FORBIDDEN_DOCUMENT_READ',
        detail: 'El auxiliar no puede consultar ni descargar binarios de estudios PDF.',
      },
      'Error generico',
    )
    assert.equal(forbidden.status, 403)
    assert.equal(forbidden.code, 'FORBIDDEN_DOCUMENT_READ')
    assert.match(forbidden.message, /auxiliar/i)

    const fallback = parseDocumentsProblemDetails(415, 'raw-text', 'Formato invalido')
    assert.equal(fallback.status, 415)
    assert.equal(fallback.code, 'HTTP_415')
    assert.equal(fallback.message, 'Formato invalido')
  })

  it('envia multipart FormData sin sobreescribir Content-Type, descarga binarios con 401 refresh y consulta KPI global', async () => {
    const store = new Map<string, string>()
    store.set('vital_identity_tokens_v1', JSON.stringify({ accessToken: 'tok-expired', refreshToken: 'ref-1' }))

    const origWindow = globalThis.window
    const origFetch = globalThis.fetch
    let capturedUploadHeaders: Headers | null = null
    let capturedUploadBodyIsForm = false
    let contentCalls = 0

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
            accessTokenExpiresAtGmt6: '2026-11-25T12:00:00-06:00',
            refreshTokenExpiresAtGmt6: '2026-11-26T12:00:00-06:00',
            account: {},
            tenant: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (url === 'http://localhost:8085/v1/documents' && init?.method === 'POST') {
        capturedUploadHeaders = new Headers(init.headers)
        capturedUploadBodyIsForm = init.body instanceof FormData
        return new Response(
          JSON.stringify({
            id: '80000000-0000-0000-0000-000000000199',
            tenantId: '10000000-0000-0000-0000-000000000001',
            recordId: '35000000-0000-0000-0000-000000000101',
            patientId: '30000000-0000-0000-0000-000000000101',
            encounterId: null,
            title: 'Eco Doppler',
            fileName: 'eco.pdf',
            contentType: 'application/pdf',
            fileSizeBytes: 128,
            fileSizeKb: 1,
            sha256Hex: '1234',
            previewNote: 'Estudio ok',
            uploadedByAccountId: '20000000-0000-0000-0000-000000000003',
            uploadedByName: 'Dra. Sofia Mendoza',
            uploadedByRole: 'ESPECIALISTA',
            uploadedAtGmt6: '2026-11-25T11:00:00-06:00',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (url === 'http://localhost:8085/v1/documents/doc-1/content') {
        contentCalls += 1
        const authHeader = new Headers(init?.headers).get('Authorization')
        if (authHeader === 'Bearer tok-expired') {
          return new Response(
            JSON.stringify({ title: 'UNAUTHORIZED', detail: 'Token expirado.' }),
            { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
          )
        }
        return new Response(new Blob(['%PDF-1.4\n'], { type: 'application/pdf' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'inline; filename="eco.pdf"',
          },
        })
      }

      if (url === 'http://localhost:8085/v1/metrics/platform/consumption?fromDateGmt6=2026-11-01&toDateGmt6=2026-11-30') {
        return new Response(
          JSON.stringify({
            kpiKey: 'DOCUMENT_CONSUMPTION',
            status: 'AVAILABLE',
            data: { totalDocuments: 3, totalSizeKb: 640 },
            evaluatedAtGmt6: '2026-11-25T11:05:00-06:00',
            periodStartGmt6: '2026-11-01',
            periodEndGmt6: '2026-11-30',
            reason: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      throw new Error(`Unexpected fetch URL: ${url}`)
    }) as typeof fetch

    try {
      const client = createDocumentsClient('http://localhost:8085/')

      const uploaded = await client.uploadDocument({
        patientId: 'pat-norte-0101',
        recordId: 'rec-norte-0101',
        title: 'Eco Doppler',
        previewNote: 'Estudio ok',
        file: new Blob(['%PDF-1.4\n'], { type: 'application/pdf' }),
        fileName: 'eco.pdf',
      })
      assert.equal(uploaded.id, '80000000-0000-0000-0000-000000000199')
      assert.equal(capturedUploadBodyIsForm, true)
      assert.equal(capturedUploadHeaders!.has('Content-Type'), false)
      assert.equal(capturedUploadHeaders!.get('Authorization'), 'Bearer tok-expired')

      const downloaded = await client.downloadDocumentBlob('doc-1')
      assert.equal(contentCalls, 2)
      assert.equal(downloaded.contentType, 'application/pdf')
      assert.equal(downloaded.fileName, 'eco.pdf')
      assert.equal(await downloaded.blob.text(), '%PDF-1.4\n')

      const kpi = await client.getPlatformConsumptionMetrics('2026-11-01', '2026-11-30')
      assert.equal(kpi.kpiKey, 'DOCUMENT_CONSUMPTION')
      assert.equal(kpi.status, 'AVAILABLE')
      assert.deepEqual(kpi.data, { totalDocuments: 3, totalSizeKb: 640 })

      store.delete('vital_identity_tokens_v1')
      await assert.rejects(() => client.listDocuments(), DocumentsApiError)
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
