import { useEffect, useState, type FormEvent } from 'react'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { createDocumentsClient, type StudyDocumentDto } from '../../services/documentsClient.ts'

const client = createDocumentsClient('')
const button = 'rounded-md border border-divider px-3 py-2'
const maxPdfBytes = 10 * 1024 * 1024

export function IntegratedStudies({ patientId, recordId }: { patientId: string; recordId: string }) {
  const { currentUser } = useMockStore()
  const [showUpload, setShowUpload] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  const key = [currentUser?.id, patientId, recordId, revision].join(':')
  const [list, setList] = useState<{ key: string; items?: StudyDocumentDto[]; error?: string }>()
  const visibleList = list?.key === key ? list : undefined
  const canUpload = currentUser?.role === 'ESPECIALISTA' && currentUser.permissions.canUploadStudies

  useEffect(() => {
    let active = true
    client.listDocuments({ recordId }).then(result => {
      if (active) setList({ key, items: result.items })
    }).catch((failure: Error) => {
      if (active) setList({ key, error: failure.message })
    })
    return () => { active = false }
  }, [key, recordId])

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const file = values.get('file')
    if (!(file instanceof File) || file.type !== 'application/pdf' || !file.size || file.size > maxPdfBytes) {
      setError('Selecciona un PDF de hasta 10 MiB.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await client.uploadDocument({ patientId, recordId, file, title: String(values.get('title') ?? '').trim() })
      setShowUpload(false)
      refresh(value => value + 1)
    } catch (failure) {
      setError((failure as Error).message)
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
        throw new Error('Documents devolvió un archivo de formato inesperado.')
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

  return <section id="estudios-pdf" className="space-y-3">
    <h2 className="text-xl font-semibold">Estudios PDF</h2>
    {error && <p role="alert">{error}</p>}
    {!visibleList && <p role="status">Consultando estudios…</p>}
    {visibleList?.error && <div>
      <p role="alert">{visibleList.error}</p>
      <button className={button} onClick={() => refresh(value => value + 1)}>Volver a consultar estudios</button>
    </div>}
    {visibleList?.items && (visibleList.items.length ? <ul className="space-y-3">
      {visibleList.items.map(item => <li key={item.id} className={button + ' space-y-2'}>
        <h3 className="font-semibold">{item.title}</h3>
        <p>{item.fileName} · {item.uploadedByName} · {formatDateTimeGmt6(item.uploadedAtGmt6)}</p>
        <button className={button} disabled={busy} onClick={() => void download(item)} aria-label={'Descargar ' + item.title}>
          Descargar PDF
        </button>
      </li>)}
    </ul> : <p>Sin estudios registrados.</p>)}
    {canUpload && (showUpload ? <form className="grid gap-3 max-w-xl" onSubmit={event => void upload(event)}>
      <label>Título del estudio <input className={button + ' block w-full'} name="title" required /></label>
      <label>Archivo PDF <input className="block" name="file" type="file" accept="application/pdf,.pdf" required /></label>
      <p>Tamaño máximo: 10 MiB.</p>
      <button className={button} disabled={busy}>Guardar estudio</button>
      <button className={button} disabled={busy} type="button" onClick={() => { setShowUpload(false); setError('') }}>Cancelar</button>
    </form> : <button className={button} onClick={() => setShowUpload(true)}>Cargar estudio</button>)}
  </section>
}
