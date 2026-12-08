import { useState, type FormEvent } from 'react'
import {
  AlertBanner,
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_SECONDARY,
  FormField,
  INPUT_CLASS,
} from '../../design-system/FormPrimitives.tsx'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { writeClinical } from '../../services/clinicalClient.ts'
import { useClinicalRead } from './clinicalRead.ts'

type Addendum = { id: string; reason: string; content: string; createdAtUtc: string }

export function ClinicalAddenda({ path, canAdd }: { path: string; canAdd: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={BTN_SECONDARY}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? 'Ocultar adendas' : 'Ver adendas'}
      </button>
      {open ? <AddendaPanel path={path} canAdd={canAdd} /> : null}
    </div>
  )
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
      await writeClinical(path + '/addenda', 'POST', {
        reason: values.get('reason'),
        content: values.get('content'),
      })
      form.reset()
      resource.reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="space-y-3 rounded-md border border-divider bg-slate-50/70 p-4"
      aria-label="Adendas"
    >
      {resource.error ? (
        <AlertBanner
          tone="critical"
          message={resource.error}
          actions={
            <button type="button" className={BTN_GHOST} onClick={resource.reload}>
              Reintentar
            </button>
          }
        />
      ) : null}
      {!resource.data && !resource.error ? (
        <p role="status" className="text-sm text-ink-muted">
          Consultando adendas…
        </p>
      ) : null}
      {resource.data ? (
        resource.data.addenda.length ? (
          <ul className="space-y-2">
            {resource.data.addenda.map((item) => (
              <li
                key={item.id}
                className="rounded-md border border-divider bg-surface p-3 text-sm"
              >
                <p className="text-xs font-semibold text-ink-muted">
                  {formatDateTimeGmt6(item.createdAtUtc)} · {item.reason}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-ink">{item.content}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">Sin adendas registradas.</p>
        )
      ) : null}
      {resource.data && canAdd ? (
        <form className="space-y-3 border-t border-divider pt-3" onSubmit={(event) => void save(event)}>
          <FormField id={`${path}-reason`} label="Motivo de la adenda" required>
            <input
              id={`${path}-reason`}
              className={INPUT_CLASS}
              name="reason"
              required
              maxLength={1000}
            />
          </FormField>
          <FormField id={`${path}-content`} label="Contenido de la adenda" required>
            <textarea
              id={`${path}-content`}
              className={INPUT_CLASS}
              name="content"
              rows={2}
              required
              maxLength={8000}
            />
          </FormField>
          {error ? <AlertBanner tone="critical" message={error} /> : null}
          <button type="submit" className={BTN_PRIMARY} disabled={busy}>
            {busy ? 'Guardando...' : 'Guardar adenda'}
          </button>
        </form>
      ) : null}
    </section>
  )
}
