import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  AlertBanner,
  BTN_PRIMARY,
  BTN_SECONDARY,
  FormField,
  INPUT_CLASS,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { ModalDialog } from '../../design-system/ModalDialog.tsx'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { StateView } from '../../design-system/StateView.tsx'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { createDocumentsClient, type StudyDocumentDto } from '../../services/documentsClient.ts'

const client = createDocumentsClient('')
const maxPdfBytes = 10 * 1024 * 1024

export function IntegratedStudies({ patientId, recordId }: { patientId: string; recordId: string }) {
  const { currentUser } = useMockStore()
  const [showUpload, setShowUpload] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [modalError, setModalError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [revision, refresh] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const key = [currentUser?.id, patientId, recordId, revision].join(':')
  const [list, setList] = useState<{ key: string; items?: StudyDocumentDto[]; error?: string }>()
  const visibleList = list?.key === key ? list : undefined
  const canUpload = currentUser?.role === 'ESPECIALISTA' && currentUser.permissions.canUploadStudies

  useEffect(() => {
    let active = true
    client
      .listDocuments({ recordId })
      .then((result) => {
        if (active) setList({ key, items: result.items })
      })
      .catch((failure: Error) => {
        if (active) setList({ key, error: failure.message })
      })
    return () => {
      active = false
    }
  }, [key, recordId])

  function openUploadModal() {
    setSelectedFile(null)
    setTitle('')
    setModalError('')
    setShowUpload(true)
  }

  function closeUploadModal() {
    if (busy) return
    setShowUpload(false)
    setSelectedFile(null)
    setTitle('')
    setModalError('')
  }

  function handleFileChange(file: File | null) {
    setModalError('')
    if (!file) {
      setSelectedFile(null)
      return
    }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    if (!isPdf || !file.size || file.size > maxPdfBytes) {
      setSelectedFile(null)
      setModalError('Selecciona un archivo PDF válido de hasta 10 MiB.')
      return
    }
    setSelectedFile(file)
    if (!title.trim()) {
      setTitle(file.name.replace(/\.pdf$/i, ''))
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFile) {
      setModalError('Selecciona un archivo PDF válido de hasta 10 MiB.')
      return
    }
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setModalError('Ingresa el título del estudio.')
      return
    }
    setBusy(true)
    setModalError('')
    setFeedback('')
    try {
      await client.uploadDocument({
        patientId,
        recordId,
        file: selectedFile,
        title: trimmedTitle,
      })
      setShowUpload(false)
      setSelectedFile(null)
      setTitle('')
      setFeedback(`Estudio «${trimmedTitle}» cargado correctamente.`)
      refresh((value) => value + 1)
    } catch (failure) {
      setModalError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function download(item: StudyDocumentDto) {
    setBusy(true)
    setError('')
    try {
      const { blob, contentType, fileName } = await client.downloadDocumentBlob(item.id)
      if (contentType.split(';')[0].trim().toLowerCase() !== 'application/pdf') {
        throw new Error('El archivo descargado no tiene un formato PDF válido.')
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName ?? item.fileName
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <SectionCard
      title="Estudios PDF"
      description="Documentos clínicos en formato PDF (máximo 10 MiB por archivo)."
      actions={
        canUpload ? (
          <button type="button" className={BTN_PRIMARY} onClick={openUploadModal}>
            Subir estudio PDF
          </button>
        ) : undefined
      }
    >
      <div id="estudios-pdf" className="space-y-4">
        {feedback ? (
          <AlertBanner tone="positive" message={feedback} onDismiss={() => setFeedback('')} />
        ) : null}
        {error ? <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} /> : null}

        {!visibleList ? (
          <StateView
            mode="loading"
            title="Consultando estudios..."
            message="Obteniendo documentos PDF asociados al expediente."
          />
        ) : null}

        {visibleList?.error ? (
          <StateView
            mode="error"
            title="No fue posible consultar los estudios"
            message={visibleList.error}
            onRetry={() => refresh((value) => value + 1)}
          />
        ) : null}

        {visibleList?.items ? (
          visibleList.items.length > 0 ? (
            <ul className="space-y-3">
              {visibleList.items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-divider bg-slate-50/70 p-3.5"
                >
                  <div>
                    <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {item.fileName} · {item.uploadedByName} · {formatDateTimeGmt6(item.uploadedAtGmt6)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={BTN_SECONDARY}
                    disabled={busy}
                    onClick={() => void download(item)}
                    aria-label={`Descargar ${item.title}`}
                  >
                    Descargar PDF
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">Sin estudios registrados en este expediente.</p>
          )
        ) : null}
      </div>

      {canUpload ? (
        <ModalDialog
          open={showUpload}
          title="Subir estudio clínico (PDF)"
          description="Selecciona un archivo PDF de hasta 10 MiB y confirma el título para guardarlo."
          onClose={closeUploadModal}
        >
          <form className="space-y-4" onSubmit={(event) => void upload(event)}>
            <FormField id="study-title-input" label="Título del estudio" required>
              <input
                id="study-title-input"
                className={INPUT_CLASS}
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="Ej. Biometría hemática"
              />
            </FormField>

            <input
              ref={fileInputRef}
              id="study-file-input"
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            />

            {selectedFile ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-divider bg-slate-50 p-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{selectedFile.name}</p>
                  <p className="text-xs text-ink-muted">
                    {(selectedFile.size / 1024).toFixed(1)} KB · Listo para guardar
                  </p>
                </div>
                <button
                  type="button"
                  className={BTN_SECONDARY}
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Cambiar archivo
                </button>
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center">
                <p className="text-sm text-ink-muted">Ningún archivo seleccionado (PDF, máx. 10 MiB).</p>
              </div>
            )}

            {modalError ? <AlertBanner tone="critical" message={modalError} /> : null}

            <div className="flex flex-wrap justify-end gap-3 border-t border-divider pt-4">
              <button
                type="button"
                className={BTN_SECONDARY}
                disabled={busy}
                onClick={closeUploadModal}
              >
                Cancelar
              </button>
              {!selectedFile ? (
                <button
                  type="button"
                  className={BTN_PRIMARY}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Seleccionar archivo PDF
                </button>
              ) : (
                <button type="submit" className={BTN_PRIMARY} disabled={busy}>
                  {busy ? 'Guardando...' : 'Guardar estudio'}
                </button>
              )}
            </div>
          </form>
        </ModalDialog>
      ) : null}
    </SectionCard>
  )
}
