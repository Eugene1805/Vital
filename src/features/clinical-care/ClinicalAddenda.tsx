import { useState, type FormEvent } from 'react'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { writeClinical } from '../../services/clinicalClient.ts'
import { useClinicalRead } from './clinicalRead.ts'

const control = 'rounded-md border border-divider px-3 py-2'
type Addendum = { id: string; reason: string; content: string; createdAtUtc: string }

export function ClinicalAddenda({ path, canAdd }: { path: string; canAdd: boolean }) {
  const [open, setOpen] = useState(false)
  return <div className="space-y-2">
    <button type="button" className={control} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? 'Ocultar adendas' : 'Ver adendas'}
    </button>
    {open && <AddendaPanel path={path} canAdd={canAdd} />}
  </div>
}

function AddendaPanel({ path, canAdd }: { path: string; canAdd: boolean }) {
  const resource = useClinicalRead<{ addenda: Addendum[] }>(path)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setBusy(true)
    setError('')
    try {
      await writeClinical(path + '/addenda', 'POST', { reason: values.get('reason'), content: values.get('content') })
      form.reset()
      resource.reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <section className="space-y-2" aria-label="Adendas">
    {resource.error && <div><p role="alert">{resource.error}</p>
      <button type="button" className={control} onClick={resource.reload}>Volver a consultar adendas</button></div>}
    {!resource.data && !resource.error && <p role="status">Consultando adendas…</p>}
    {resource.data && (resource.data.addenda.length ? <ul className="space-y-2">
      {resource.data.addenda.map(item => <li key={item.id} className={control}>
        <p>{formatDateTimeGmt6(item.createdAtUtc)} · {item.reason}</p>
        <p className="whitespace-pre-wrap">{item.content}</p>
      </li>)}
    </ul> : <p>Sin adendas.</p>)}
    {resource.data && canAdd && <form className={control + ' grid gap-2'} onSubmit={event => void save(event)}>
      <label>Motivo de la adenda <input className={control + ' block w-full'} name="reason" required maxLength={1000} /></label>
      <label>Contenido de la adenda <textarea className={control + ' block w-full'} name="content" required maxLength={8000} /></label>
      {error && <p role="alert">{error}</p>}
      <button className={control} disabled={busy}>Guardar adenda</button>
    </form>}
  </section>
}
