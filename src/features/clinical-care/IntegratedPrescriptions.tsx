import { useEffect, useState, type FormEvent } from 'react'
import { useMockStore } from '../../mocks/useMockStore.ts'
import {
  createPrescriptionClient,
  type PrescriptionDto,
  type PrescriptionItemInputDto,
} from '../../services/prescriptionClient.ts'
import { PrescriptionHtmlPreviewPanel } from './PrescriptionHtmlPreviewPanel.tsx'

const client = createPrescriptionClient('')
const control = 'rounded-md border border-divider px-3 py-2'
const itemFields = [
  ['medication', 'Medicamento', 200], ['dose', 'Dosis', 120],
  ['frequency', 'Frecuencia', 120], ['duration', 'Duración', 120], ['notes', 'Observaciones', 500],
] as const
type Context = { patientId: string; recordId: string; encounterId?: string }

export function IntegratedPrescriptions({ patientId, recordId, encounterId }: Context) {
  const { currentUser } = useMockStore()
  const [revision, reload] = useState(0)
  const [selectedId, setSelectedId] = useState<string>()
  const [creating, setCreating] = useState(false)
  const key = [currentUser?.id, patientId, recordId, encounterId, revision].join(':')
  const [result, setResult] = useState<{ key: string; items?: PrescriptionDto[]; error?: string }>()
  const current = result?.key === key ? result : undefined
  const selected = current?.items?.find(item => item.id === selectedId)
  const canPrescribe = currentUser?.role === 'ESPECIALISTA' && currentUser.permissions.canPrescribe &&
    Boolean(currentUser.professionalAttribution)

  useEffect(() => {
    let active = true
    client.listPrescriptions({ recordId, encounterId }).then(response => {
      if (active) setResult({ key, items: response.items })
    }).catch((failure: Error) => {
      if (active) setResult({ key, error: failure.message })
    })
    return () => { active = false }
  }, [key, recordId, encounterId])

  function saved(item: PrescriptionDto) {
    setSelectedId(item.id)
    setCreating(false)
    reload(value => value + 1)
  }

  const ownsSelected = selected?.authorAccountId === currentUser?.id
  return <section id="recetas" className="space-y-3">
    <h2 className="text-xl font-semibold">Recetas</h2>
    {!current && <p role="status">Consultando recetas…</p>}
    {current?.error && <div>
      <p role="alert">{current.error}</p>
      <button className={control} onClick={() => reload(value => value + 1)}>Volver a consultar recetas</button>
    </div>}
    {current?.items && (current.items.length ? <ul className="space-y-2">
      {current.items.map(item => <li key={item.id}>
        <button className={control} type="button" onClick={() => { setSelectedId(item.id); setCreating(false) }}
          aria-pressed={selected?.id === item.id}>{item.folio} · {item.status}</button>
      </li>)}
    </ul> : <p>Sin recetas registradas.</p>)}
    {current?.items && !creating && encounterId && canPrescribe &&
      <button className={control} onClick={() => { setCreating(true); setSelectedId(undefined) }}>Nueva receta</button>}
    {creating && encounterId && canPrescribe && <DraftEditor
      context={{ patientId, recordId, encounterId }} onSaved={saved} onCancel={() => setCreating(false)} />}
    {selected && <article className={control + ' space-y-3'}>
      <h3 className="font-semibold">Receta {selected.folio}</h3>
      <p>{selected.status} · {selected.authorName}</p>
      {selected.cancellationReason && <p>Motivo de anulación: {selected.cancellationReason}</p>}
      {selected.status === 'BORRADOR' && ownsSelected && canPrescribe
        ? <DraftEditor key={selected.id + selected.updatedAtGmt6} draft={selected}
          context={selected} onSaved={saved} />
        : <>
          <ul>{selected.items.map(item => <li key={item.id}>
            <p>{item.medication} · {item.dose} · {item.frequency} · {item.duration}</p>
            {item.notes && <p>{item.notes}</p>}
          </li>)}</ul>
          <p>{selected.generalInstructions}</p>
        </>}
      {selected.status !== 'BORRADOR' && <PrescriptionHtmlPreviewPanel
        key={selected.id + selected.status} prescriptionClient={client}
        prescriptionId={selected.id} folio={selected.folio} isLive />}
      {selected.status === 'EMITIDA' && canPrescribe && ownsSelected &&
        <CancelPrescription key={selected.id} item={selected} onSaved={saved} />}
    </article>}
  </section>
}

function DraftEditor({ context, draft, onSaved, onCancel }: {
  context: Required<Context>; draft?: PrescriptionDto; onSaved: (item: PrescriptionDto) => void; onCancel?: () => void
}) {
  const [medications, setMedications] = useState(() =>
    (draft?.items ?? [{ medication: '', dose: '', frequency: '', duration: '', notes: '' }])
      .map(item => ({ ...item, formKey: crypto.randomUUID() })))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const issue = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'issue'
    const items = medications.map(({ formKey }): PrescriptionItemInputDto => {
      const field = (name: string) => String(values.get(formKey + ':' + name) ?? '').trim()
      return { medication: field('medication'), dose: field('dose'), frequency: field('frequency'),
        duration: field('duration'), notes: field('notes') }
    })
    const generalInstructions = String(values.get('generalInstructions') ?? '').trim()
    setBusy(true)
    setError('')
    try {
      const input = { items, generalInstructions }
      const saved = draft
        ? await (issue ? client.issuePrescription(draft.id, input) : client.updateDraft(draft.id, input))
        : await client.createDraft({ ...context, ...input })
      onSaved(saved)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <form className="grid gap-3" onSubmit={event => void submit(event)}>
    {medications.map((item, index) => <fieldset key={item.formKey} className={control + ' grid gap-2 sm:grid-cols-2'}>
      <legend>Medicamento {index + 1}</legend>
      {itemFields.map(([field, label, limit]) => <label key={field}>{label}
        <input className={control + ' block w-full'} name={item.formKey + ':' + field}
          defaultValue={item[field] ?? ''} required={field !== 'notes'} maxLength={limit} />
      </label>)}
      {medications.length > 1 && <button type="button" className={control} disabled={busy}
        onClick={() => setMedications(items => items.filter(candidate => candidate.formKey !== item.formKey))}>
        Quitar medicamento {index + 1}
      </button>}
    </fieldset>)}
    <button type="button" className={control} disabled={busy}
      onClick={() => setMedications(items => [...items, {
        formKey: crypto.randomUUID(), medication: '', dose: '', frequency: '', duration: '', notes: '',
      }])}>Añadir medicamento</button>
    <label>Indicaciones generales
      <textarea className={control + ' block w-full'} name="generalInstructions" maxLength={2000}
        defaultValue={draft?.generalInstructions ?? ''} />
    </label>
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button className={control} disabled={busy}>Guardar receta en borrador</button>
      {draft && <button className={control} disabled={busy} value="issue">Emitir receta</button>}
      {onCancel && <button className={control} disabled={busy} type="button" onClick={onCancel}>Cancelar</button>}
    </div>
  </form>
}

function CancelPrescription({ item, onSaved }: {
  item: PrescriptionDto; onSaved: (item: PrescriptionDto) => void
}) {
  const [reason, setReason] = useState('')
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function cancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const duplicate = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'duplicate'
    setBusy(true)
    setError('')
    try {
      const saved = duplicate
        ? (await client.cancelAndDuplicate(item.id, reason.trim(), requestKey)).duplicatedDraft
        : await client.cancelPrescription(item.id, reason.trim())
      onSaved(saved)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <form className="space-y-2" onSubmit={event => void cancel(event)}>
    <label>Motivo de anulación
      <input className={control + ' block w-full'} value={reason} required maxLength={500} disabled={busy}
        onChange={event => { setReason(event.target.value); setRequestKey(crypto.randomUUID()) }} />
    </label>
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button className={control} disabled={busy || !reason.trim()}>Anular receta</button>
      <button className={control} disabled={busy || !reason.trim()} value="duplicate">Anular y duplicar</button>
    </div>
  </form>
}
