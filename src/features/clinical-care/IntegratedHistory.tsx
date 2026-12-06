import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { writeClinical } from '../../services/clinicalClient.ts'
import { createDocumentsClient } from '../../services/documentsClient.ts'
import { createPrescriptionClient } from '../../services/prescriptionClient.ts'
import { useClinicalRead, type ClinicalPage } from './clinicalRead.ts'

const control = 'rounded-md border border-divider px-3 py-2'
const sources = ['Declarado por paciente o representante', 'Registrado por profesional']
const bloodTypes = ['A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−']
const categories = ['Personal patológico', 'Personal no patológico', 'Quirúrgico', 'Familiar', 'Medicación habitual']
const severities = ['Leve', 'Moderada', 'Grave']
type EntryBase = { id: string; source: number; recordedAtUtc: string; isCurrent: boolean; correctionReason: string | null }
type Entry = EntryBase & ({ kind: 'allergies'; allergen: string; reaction: string | null; severity: number | null } |
  { kind: 'medical-entries'; category: number; description: string })
type Header = { bloodType: number | null; bloodTypeSource: number | null; allergyStatus: number; concurrencyStamp: string | null }
type History = {
  specialistView?: Header & { allergies: Omit<Extract<Entry, { kind: 'allergies' }>, 'kind'>[];
    medicalHistoryEntries: Omit<Extract<Entry, { kind: 'medical-entries' }>, 'kind'>[] }
  auxiliarView?: Header & { declaredAllergies: Omit<Extract<Entry, { kind: 'allergies' }>, 'kind'>[];
    declaredMedicalHistoryEntries: Omit<Extract<Entry, { kind: 'medical-entries' }>, 'kind'>[] }
}
type Editor = { kind: Entry['kind'] | 'blood-type'; entry?: Entry }

export function IntegratedHistory({ recordId }: { recordId: string }) {
  const path = 'clinical-records/' + recordId + '/history'
  const history = useClinicalRead<History>(path)
  const [editor, setEditor] = useState<Editor>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const specialist = history.data?.specialistView
  const auxiliary = history.data?.auxiliarView
  const header = specialist ?? auxiliary
  const entries: Entry[] = [
    ...(specialist?.allergies ?? auxiliary?.declaredAllergies ?? []).map(item => ({ ...item, kind: 'allergies' as const })),
    ...(specialist?.medicalHistoryEntries ?? auxiliary?.declaredMedicalHistoryEntries ?? []).map(item => ({ ...item, kind: 'medical-entries' as const })),
  ]

  async function declareNoKnownAllergies() {
    setBusy(true)
    setError('')
    try {
      await writeClinical(path + '/no-known-allergies', 'PUT', { expectedConcurrencyStamp: header?.concurrencyStamp })
      history.reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <section id="historia-clinica" className="space-y-3 rounded-lg border border-divider p-4">
    <h2 className="text-xl font-semibold">Historia clínica</h2>
    {!header && (history.error ? <div><p role="alert">{history.error}</p>
      <button className={control} onClick={history.reload}>Volver a consultar historia</button></div> :
      <p role="status">Consultando historia clínica…</p>)}
    {header && <>
      <p>Grupo sanguíneo: {header.bloodType ? bloodTypes[header.bloodType - 1] : 'Desconocido'}
        {header.bloodTypeSource ? ' · ' + sources[header.bloodTypeSource - 1] : ''}</p>
      <p>Alergias: {['Sin información', 'Sin alergias conocidas', 'Alergias registradas'][header.allergyStatus]}</p>
      {entries.length > 0 && <ul className="grid gap-2">{entries.map(entry => <li key={entry.id} className={control + ' space-y-1'}>
        <p className="font-semibold">{entry.kind === 'allergies' ? 'Alergia: ' + entry.allergen : categories[entry.category - 1]}</p>
        <p className="whitespace-pre-wrap">{entry.kind === 'allergies' ? entry.reaction : entry.description}</p>
        {entry.kind === 'allergies' && entry.severity && <p>{severities[entry.severity - 1]}</p>}
        <p>{sources[entry.source - 1]} · {formatDateTimeGmt6(entry.recordedAtUtc)} · {entry.isCurrent ? 'Vigente' : 'Sustituido'}</p>
        {entry.correctionReason && <p>Motivo de corrección: {entry.correctionReason}</p>}
        {entry.isCurrent && <button className={control} onClick={() => setEditor({ kind: entry.kind, entry })}>
          {entry.kind === 'allergies' ? 'Corregir alergia' : 'Corregir antecedente'}
        </button>}
      </li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        <button className={control} onClick={() => setEditor({ kind: 'blood-type' })}>Registrar grupo sanguíneo</button>
        <button className={control} onClick={() => setEditor({ kind: 'allergies' })}>Registrar alergia</button>
        <button className={control} onClick={() => setEditor({ kind: 'medical-entries' })}>Registrar antecedente</button>
        {header.allergyStatus === 0 && <button className={control} disabled={busy}
          onClick={() => void declareNoKnownAllergies()}>Declarar sin alergias conocidas</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {editor && <HistoryEditor key={editor.entry?.id ?? editor.kind} path={path} editor={editor} header={header}
        specialist={Boolean(specialist)} onCancel={() => setEditor(undefined)}
        onSaved={() => { setEditor(undefined); history.reload() }} />}
    </>}
  </section>
}

function HistoryEditor({ path, editor, header, specialist, onSaved, onCancel }: {
  path: string; editor: Editor; header: Header; specialist: boolean; onSaved: () => void; onCancel: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { kind, entry } = editor
  const allergy = entry?.kind === 'allergies' ? entry : undefined
  const antecedent = entry?.kind === 'medical-entries' ? entry : undefined
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const value = (name: string) => String(fields.get(name) ?? '').trim()
    const source = Number(value('source'))
    const stamp = header.concurrencyStamp
    const correctionReason = entry ? value('reason') : undefined
    setError('')
    setBusy(true)
    try {
      const resource = path + '/' + kind + (entry ? '/' + entry.id + '/corrections' : '')
      if (kind === 'blood-type') {
        await writeClinical(resource, 'PUT', {
          bloodType: Number(value('bloodType')) || null, source, changeReason: value('reason') || null,
          expectedConcurrencyStamp: stamp,
        })
      } else if (kind === 'allergies') {
        await writeClinical(resource, 'POST', {
          allergen: value('allergen'), reaction: value('reaction') || null, severity: Number(value('severity')) || null,
          source, correctionReason, expectedHistoryConcurrencyStamp: entry ? undefined : stamp,
        })
      } else {
        await writeClinical(resource, 'POST', {
          category: Number(value('category')), description: value('description'), source, correctionReason,
        })
      }
      onSaved()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <form className={control + ' grid gap-3'} aria-label="Registro de historia clínica" onSubmit={event => void save(event)}>
    {kind === 'blood-type' && <label>Grupo sanguíneo <select name="bloodType" defaultValue={header.bloodType ?? 0}>
      <option value="0">Desconocido</option>
      {bloodTypes.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
    </select></label>}
    {kind === 'allergies' && <>
      <label>Alérgeno <input className={control} name="allergen" required maxLength={200} defaultValue={allergy?.allergen} /></label>
      <label>Reacción <textarea className={control} name="reaction" maxLength={1000} defaultValue={allergy?.reaction ?? ''} /></label>
      <label>Gravedad <select name="severity" defaultValue={allergy?.severity ?? 0}>
        <option value="0">Sin especificar</option>
        {severities.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
      </select></label>
    </>}
    {kind === 'medical-entries' && <>
      <label>Categoría del antecedente <select name="category" defaultValue={antecedent?.category ?? 1}>
        {categories.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
      </select></label>
      <label>Descripción del antecedente <textarea className={control} name="description" required
        maxLength={4000} defaultValue={antecedent?.description} /></label>
    </>}
    <label>Procedencia <select name="source" defaultValue={entry?.source ?? (kind === 'blood-type' ? header.bloodTypeSource ?? 1 : 1)}>
      <option value="1">{sources[0]}</option>
      {specialist && <option value="2">{sources[1]}</option>}
    </select></label>
    {(entry || kind === 'blood-type') && <label>Motivo del cambio
      <textarea className={control} name="reason" required={Boolean(entry)} maxLength={1000} />
    </label>}
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-3">
      <button className={control} disabled={busy}>{entry ? 'Guardar corrección' : 'Guardar registro'}</button>
      <button className={control} type="button" onClick={onCancel} disabled={busy}>Cancelar</button>
    </div>
  </form>
}

const eventLabels: Record<string, string> = {
  ENCOUNTER_STARTED: 'Atención iniciada', ENCOUNTER_FINALIZED: 'Atención finalizada',
  CLINICAL_NOTE_CLOSED: 'Nota cerrada', CLINICAL_NOTE_ADDENDUM_RECORDED: 'Adenda de nota',
  PREPARATION_REVIEWED: 'Preparación revisada', PREPARATION_ADDENDUM_RECORDED: 'Adenda de preparación',
  ALLERGY_RECORDED: 'Alergia registrada', ALLERGY_CORRECTED: 'Alergia corregida',
  MEDICAL_HISTORY_RECORDED: 'Antecedente registrado', MEDICAL_HISTORY_CORRECTED: 'Antecedente corregido',
  BLOOD_TYPE_CHANGED: 'Grupo sanguíneo actualizado', INDICATION_RECORDED: 'Indicación registrada',
}
type TimelineEvent = { eventId: string; eventType: string; occurredAtUtc: string; encounterId: string | null }
type RelatedEvent = { id: string; date: string; description: string; author: string; href: string }
const documents = createDocumentsClient('')
const prescriptions = createPrescriptionClient('')

function useRelatedEvents(recordId: string) {
  const [state, setState] = useState<{ recordId: string; items: RelatedEvent[]; unavailable: string[] }>()
  useEffect(() => {
    let active = true
    async function load() {
      const [studies, recipes] = await Promise.allSettled([
        documents.listDocuments({ recordId }), prescriptions.listPrescriptions({ recordId }),
      ])
      if (!active) return
      const items: RelatedEvent[] = []
      const unavailable: string[] = []
      if (studies.status === 'fulfilled') {
        for (const item of studies.value.items) items.push({
          id: 'document:' + item.id, date: item.uploadedAtGmt6, description: 'Estudio cargado · ' + item.title,
          author: item.uploadedByName, href: '#estudios-pdf',
        })
      } else unavailable.push('Estudios')
      if (recipes.status === 'fulfilled') {
        for (const item of recipes.value.items) {
          if (item.issuedAtGmt6) items.push({
            id: 'issued:' + item.id, date: item.issuedAtGmt6, description: 'Receta emitida · ' + item.folio,
            author: item.authorName, href: '#recetas',
          })
          if (item.cancelledAtGmt6) items.push({
            id: 'cancelled:' + item.id, date: item.cancelledAtGmt6, description: 'Receta anulada · ' + item.folio,
            author: item.cancelledByName ?? item.authorName, href: '#recetas',
          })
        }
      } else unavailable.push('Recetas')
      setState({ recordId, items, unavailable })
    }
    void load()
    return () => { active = false }
  }, [recordId])
  return state?.recordId === recordId ? state : undefined
}

export function IntegratedTimeline({ recordId }: { recordId: string }) {
  const [page, setPage] = useState(1)
  const [upperBoundaries, setUpperBoundaries] = useState<Record<number, number>>({})
  const timeline = useClinicalRead<ClinicalPage<TimelineEvent>>('clinical-records/' + recordId + '/timeline?page=' + page)
  const related = useRelatedEvents(recordId)
  const base = '/clinical/records/' + recordId + '/encounters/'
  const clinical = timeline.data?.items ?? []
  const hasNext = Boolean(timeline.data && page * timeline.data.pageSize < timeline.data.totalCount)
  const last = clinical.at(-1)
  const lower = hasNext && last ? Date.parse(last.occurredAtUtc) : -Infinity
  const upper = upperBoundaries[page] ?? Infinity
  const entries: RelatedEvent[] = [
    ...clinical.map(event => ({
      id: event.eventType + ':' + event.eventId, date: event.occurredAtUtc,
      description: eventLabels[event.eventType] ?? event.eventType,
      author: '', href: event.encounterId ? base + event.encounterId : '',
    })),
    ...(related?.items ?? []).filter(event => {
      const time = Date.parse(event.date)
      return time >= lower && time < upper
    }),
  ].sort((first, second) => Date.parse(second.date) - Date.parse(first.date))
  return <section className="space-y-3 rounded-lg border border-divider p-4" aria-label="Historial cronológico">
    <h2 className="text-xl font-semibold">Historial cronológico</h2>
    {!timeline.data && (timeline.error ? <div><p role="alert">{timeline.error}</p>
      <button className={control} onClick={timeline.reload}>Volver a consultar historial</button></div> :
      <p role="status">Consultando historial…</p>)}
    {related?.unavailable.length ? <p role="status">Fuentes no disponibles: {related.unavailable.join(', ')}.</p> : null}
    {timeline.data && (entries.length ? <ol className="space-y-2">{entries.map(event =>
      <li key={event.id}>
        <time dateTime={event.date}>{formatDateTimeGmt6(event.date)}</time>
        {' · '}{event.description}{event.author ? ' · ' + event.author : ''}
        {event.href.startsWith('#') ? <a className="ml-3 underline" href={event.href}>Ver recursos</a> :
          event.href && <Link className="ml-3 underline" to={event.href}>Abrir atención</Link>}
      </li>)}</ol> : <p>Sin eventos clínicos registrados.</p>)}
    {timeline.data && timeline.data.totalCount > timeline.data.pageSize && <nav aria-label="Páginas del historial" className="flex gap-2">
      <button className={control} disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <button className={control} disabled={!hasNext || !last} onClick={() => {
        setUpperBoundaries(current => ({ ...current, [page + 1]: lower }))
        setPage(page + 1)
      }}>Siguiente</button>
    </nav>}
  </section>
}
