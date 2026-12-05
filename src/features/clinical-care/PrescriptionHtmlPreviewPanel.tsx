import { useEffect, useRef, useState } from 'react'
import {
  PrescriptionApiError,
  createPrescriptionClient,
} from '../../services/prescriptionClient.ts'

interface PrescriptionHtmlPreviewPanelProps {
  prescriptionClient: ReturnType<typeof createPrescriptionClient>
  prescriptionId: string
  folio: string
  isLive: boolean
}

export function PrescriptionHtmlPreviewPanel({
  prescriptionClient,
  prescriptionId,
  folio,
  isLive,
}: PrescriptionHtmlPreviewPanelProps) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [loadedUrl, setLoadedUrl] = useState<string>()
  const [state, setState] = useState<{
    rxId: string
    html: string | null
    blobUrl: string | null
    error: string | null
  } | null>(null)

  const targetId = isLive ? prescriptionId : ''

  useEffect(() => {
    if (!targetId) return
    let cancelled = false
    let objectUrlToRevoke: string | null = null

    void prescriptionClient
      .renderPrescriptionHtml(targetId)
      .then((html) => {
        const createdUrl = URL.createObjectURL(
          new Blob([html], { type: 'text/html;charset=utf-8' }),
        )
        if (cancelled) {
          URL.revokeObjectURL(createdUrl)
          return
        }
        objectUrlToRevoke = createdUrl
        setState({
          rxId: targetId,
          html,
          blobUrl: createdUrl,
          error: null,
        })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setState({
          rxId: targetId,
          html: null,
          blobUrl: null,
          error:
            err instanceof PrescriptionApiError
              ? err.problem.message
              : 'No fue posible descargar la plantilla HTML desde saas-prescription.',
        })
      })

    return () => {
      cancelled = true
      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke)
      }
    }
  }, [prescriptionClient, targetId])

  if (!isLive) {
    return null
  }

  const loading = Boolean(targetId) && state?.rxId !== targetId
  const activeState = state?.rxId === targetId ? state : null

  return (
    <div className="space-y-2 border-t border-divider pt-3 print:hidden">
      <p className="text-xs font-semibold text-ink">
        Plantilla HTML oficial generada por saas-prescription
      </p>
      {loading ? (
        <p className="rounded-md border border-divider bg-slate-50 p-3 text-xs text-ink-muted">
          Generando plantilla HTML oficial desde saas-prescription...
        </p>
      ) : activeState?.error ? (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-critical-bg p-3 text-xs text-critical-ink"
        >
          {activeState.error}
        </p>
      ) : activeState?.html && activeState.blobUrl ? (
        <div className="space-y-2">
          <iframe
            ref={frame}
            srcDoc={activeState.html}
            sandbox="allow-same-origin allow-modals"
            onLoad={() => setLoadedUrl(activeState.blobUrl ?? undefined)}
            width={720}
            height={360}
            title={`Plantilla oficial de receta ${folio}`}
            className="h-80 w-full rounded-md border border-divider bg-white"
          />
          <div className="flex justify-end gap-2">
            <button type="button" disabled={loadedUrl !== activeState.blobUrl}
              onClick={() => frame.current?.contentWindow?.print()}
              className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold">
              Imprimir receta
            </button>
            <a
              href={activeState.blobUrl}
              download={`${folio}.html`}
              className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
            >
              Descargar HTML oficial
            </a>
          </div>
        </div>
      ) : null}
    </div>
  )
}
