import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { writeClinical, type PatientSearchItem } from '../../services/clinicalClient.ts'
import { PatientPicker } from '../patients-access/PatientPicker.tsx'
import { IntegratedStudies } from './IntegratedStudies.tsx'
import { IntegratedPrescriptions } from './IntegratedPrescriptions.tsx'
import { IntegratedHistory, IntegratedTimeline } from './IntegratedHistory.tsx'
import { useClinicalRead, type ClinicalPage as Page } from './clinicalRead.ts'
import { ClinicalAddenda } from './ClinicalAddenda.tsx'

type RecordHeader = { patientFullName: string; patientCode: string; patientId: string }
type Encounter = {
  id: string; clinicalRecordId: string; specialistAccountId: string; reason: string; status: 1 | 2
  startedAtUtc: string; concurrencyStamp: string
}
const noteFields = [
  ['subjective', 'Subjetivo'], ['objective', 'Objetivo'], ['assessment', 'Valoración'], ['plan', 'Plan'],
] as const
type Note = {
  id: string; encounterId: string; authorAccountId: string; status: 1 | 2; concurrencyStamp: string
  createdAtUtc: string
} & Record<(typeof noteFields)[number][0], string | null>
const control = 'rounded-md border border-divider px-3 py-2'
const measurementFields = [
  ['weightKg', 'Peso (kg)', 'any'], ['heightCm', 'Estatura (cm)', 'any'],
  ['temperatureCelsius', 'Temperatura (°C)', 'any'], ['systolicBloodPressureMmHg', 'Sistólica (mmHg)', '1'],
  ['diastolicBloodPressureMmHg', 'Diastólica (mmHg)', '1'], ['heartRateBpm', 'Pulso (latidos/min)', '1'],
  ['respiratoryRateRpm', 'Respiración (resp/min)', '1'], ['oxygenSaturationPercent', 'Saturación (%)', 'any'],
  ['capillaryGlucoseMgDl', 'Glucosa capilar (mg/dL)', 'any'],
] as const
type Preparation = {
  id: string; status: 1 | 2; createdAtUtc: string; createdByAccountId: string
  preliminaryNotes: string | null; concurrencyStamp: string; encounterId: string | null
  measurements: Record<(typeof measurementFields)[number][0], number | null>
}

function ReadState({ error, retry }: { error?: string; retry: () => void }) {
  if (!error) return <p role="status">Consultando Clinical…</p>
  return <div><p role="alert">{error}</p><button className={control} onClick={retry}>Volver a consultar</button></div>
}

function Pager({ page, change }: { page: Page<unknown>; change: (page: number) => void }) {
  if (page.totalCount <= page.pageSize) return null
  return <nav className="flex gap-3" aria-label="Paginación">
    <button className={control} disabled={page.page <= 1} onClick={() => change(page.page - 1)}>Anterior</button>
    <button className={control} disabled={page.page * page.pageSize >= page.totalCount}
      onClick={() => change(page.page + 1)}>Siguiente</button>
  </nav>
}

export function IntegratedClinicalRecords() {
  const [patient, setPatient] = useState<PatientSearchItem | null>(null)
  return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">Mis expedientes</h1>
    <PatientPicker selected={patient} onSelect={setPatient} />
    {patient && <Link className={control} to={'/clinical/records/' + patient.clinicalRecordId}>Abrir expediente</Link>}
  </section>
}

export function IntegratedRecordEncounters() {
  const { id } = useParams()
  const base = '/clinical/records/' + id
  const [page, setPage] = useState(1)
  const header = useClinicalRead<RecordHeader>('clinical-records/' + id)
  const encounters = useClinicalRead<Page<Encounter>>('clinical-records/' + id + '/encounters?page=' + page)
  if (!header.data) return <ReadState error={header.error} retry={header.reload} />
  return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">Expediente de {header.data.patientFullName}</h1>
    <p>{header.data.patientCode}</p>
    <Link className={control} to={base + '/encounters/new'}>Iniciar atención sin cita</Link>
    <IntegratedHistory key={id} recordId={id!} />
    <IntegratedTimeline key={id} recordId={id!} />
    <Preparations editable recordId={id!} />
    <h2 className="text-lg font-semibold">Atenciones</h2>
    {!encounters.data ? <ReadState error={encounters.error} retry={encounters.reload} /> :
      encounters.data.items.length ? <>
        <ul className="space-y-2">{encounters.data.items.map(item => <li key={item.id}>
          <Link to={base + '/encounters/' + item.id}>{item.reason}</Link>
          <p>{formatDateTimeGmt6(item.startedAtUtc)} · {item.status === 1 ? 'En curso' : 'Finalizada'}</p>
        </li>)}</ul>
        <Pager page={encounters.data} change={setPage} />
      </> : <p>Sin atenciones registradas.</p>}
    <IntegratedStudies key={id} patientId={header.data.patientId} recordId={id!} />
    <IntegratedPrescriptions patientId={header.data.patientId} recordId={id!} />
  </section>
}

export function IntegratedStartEncounter() {
  const { id } = useParams()
  const header = useClinicalRead<RecordHeader>('clinical-records/' + id)
  const [params] = useSearchParams()
  const appointmentId = params.get('appointment')
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [preparation, setPreparation] = useState<Preparation | null>(null)
  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reason = new FormData(event.currentTarget).get('reason')
    setBusy(true)
    setError('')
    try {
      const { encounter } = await writeClinical<{ encounter: Encounter }>(
        'clinical-records/' + id + '/encounters', 'POST', {
          reason, appointmentId,
          preparationIdToReview: preparation?.id,
          expectedPreparationConcurrencyStamp: preparation?.concurrencyStamp,
        })
      navigate('/clinical/records/' + id + '/encounters/' + encounter.id, { replace: true })
    } catch (failure) {
      setError((failure as Error).message)
      setBusy(false)
    }
  }
  if (!header.data) return <ReadState error={header.error} retry={header.reload} />
  return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">Iniciar atención</h1>
    <p>{header.data.patientFullName} · {header.data.patientCode}</p>
    <p>{appointmentId ? 'Atención vinculada a la cita seleccionada.' : 'Atención sin cita previa.'}</p>
    <Preparations recordId={id!} selected={preparation} onSelect={setPreparation} />
    <form className="grid gap-3 max-w-xl" onSubmit={event => void start(event)}>
      <label>Motivo de atención <textarea className={control + ' block w-full'} name="reason" required maxLength={1000} /></label>
      {error && <p role="alert">{error}</p>}
      <button className={control} disabled={busy}>Iniciar atención</button>
    </form>
  </section>
}

export function IntegratedEncounter() {
  const { id, encounterId } = useParams()
  const { currentUser } = useMockStore()
  const encounterPath = 'encounters/' + encounterId
  const encounter = useClinicalRead<Encounter>(encounterPath)
  const notes = useClinicalRead<Note[]>(encounterPath + '/notes')
  const header = useClinicalRead<RecordHeader>('clinical-records/' + id)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showDraft, setShowDraft] = useState(false)
  const current = encounter.data
  const ownEncounter = current?.specialistAccountId === currentUser?.id
  async function finalize(currentEncounter: Encounter) {
    setBusy(true)
    setError('')
    try {
      await writeClinical(encounterPath + '/finalize', 'POST', { expectedConcurrencyStamp: currentEncounter.concurrencyStamp })
      encounter.reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (!current) return <ReadState error={encounter.error} retry={encounter.reload} />
  if (id !== current.clinicalRecordId) return <p role="alert">La atención indicada no corresponde a este expediente.</p>
  return <section className="space-y-4">
    <Link to={'/clinical/records/' + id}>Volver al expediente</Link>
    <h1 className="text-2xl font-semibold">{current.reason}</h1>
    <p>Atención {current.status === 1 ? 'en curso' : 'finalizada'}</p>
    {ownEncounter && <label className="block max-w-md">Referencia de atención para cargos
      <input className={control + ' block w-full font-mono'} readOnly value={current.id}
        onFocus={event => event.currentTarget.select()} />
    </label>}
    {error && <p role="alert">{error}</p>}
    {ownEncounter && current.status === 1 && <button className={control} disabled={busy}
      onClick={() => void finalize(current)}>Finalizar atención</button>}
    <h2 className="text-xl font-semibold">Notas de evolución</h2>
    {!notes.data ? <ReadState error={notes.error} retry={notes.reload} /> : <>
      {notes.data.length === 0 && !showDraft && <p>Sin notas visibles.</p>}
      {notes.data.map(note => <NotePanel key={note.id + note.concurrencyStamp} note={note}
        own={note.authorAccountId === currentUser?.id} encounterPath={encounterPath} reload={notes.reload} />)}
      {ownEncounter && (showDraft
        ? <NotePanel own encounterPath={encounterPath} reload={() => { setShowDraft(false); notes.reload() }} />
        : <button className={control} onClick={() => setShowDraft(true)}>Nueva nota</button>)}
    </>}
    <EncounterIndications path={encounterPath + '/indications'} canAdd={ownEncounter} />
    {header.data ? <IntegratedPrescriptions key={current.id}
      patientId={header.data.patientId} recordId={current.clinicalRecordId} encounterId={current.id} /> :
      <ReadState error={header.error} retry={header.reload} />}
  </section>
}

export function IntegratedTriage() {
  const { id } = useParams()
  const patient = useClinicalRead<{ fullName: string; patientCode: string; clinicalRecordId: string }>('patients/' + id)
  if (!patient.data) return <ReadState error={patient.error} retry={patient.reload} />
  return <section className="space-y-4">
    <Link to={'/admin/patients/' + id}>Volver a la ficha</Link>
    <h1 className="text-2xl font-semibold">Preparación de {patient.data.fullName}</h1>
    <p>{patient.data.patientCode}</p>
    <IntegratedHistory key={patient.data.clinicalRecordId} recordId={patient.data.clinicalRecordId} />
    <Preparations editable recordId={patient.data.clinicalRecordId} />
  </section>
}

function Preparations({ recordId, editable, selected, onSelect }: {
  recordId: string; editable?: boolean; selected?: Preparation | null; onSelect?: (value: Preparation | null) => void
}) {
  const [page, setPage] = useState(1)
  const { currentUser } = useMockStore()
  const [editing, setEditing] = useState<Preparation | 'new' | null>(null)
  const path = 'clinical-records/' + recordId + '/preparations'
  const preparations = useClinicalRead<Page<Preparation>>(path + '?page=' + page)
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold">Preparaciones preliminares</h2>
    {!preparations.data ? <ReadState error={preparations.error} retry={preparations.reload} /> :
      preparations.data.items.length ? <>
        <ul className="space-y-3">{preparations.data.items.map(item => <li key={item.id} className={control}>
          <p>{item.status === 1 ? 'Pendiente de revisión' : 'Revisada'} · {formatDateTimeGmt6(item.createdAtUtc)}</p>
          {item.preliminaryNotes && <p className="whitespace-pre-wrap">{item.preliminaryNotes}</p>}
          <dl>{measurementFields.map(([key, label]) => item.measurements[key] != null &&
            <div key={key} className="flex gap-2"><dt>{label}</dt><dd>{item.measurements[key]}</dd></div>)}</dl>
          {item.status === 1 && editable &&
            <button className={control} onClick={() => setEditing(item)}>Editar preparación</button>}
          {item.status === 1 && onSelect && <button className={control} aria-pressed={selected?.id === item.id}
            onClick={() => onSelect(selected?.id === item.id ? null : item)}>
            {selected?.id === item.id ? 'Quitar revisión seleccionada' : 'Revisar al iniciar atención'}
          </button>}
          {item.status === 2 && <ClinicalAddenda path={'preparations/' + item.id} canAdd={currentUser?.role === 'ESPECIALISTA'} />}
        </li>)}</ul>
        <Pager page={preparations.data} change={setPage} />
      </> : <p>Sin preparaciones.</p>}
    {editable && <button className={control} onClick={() => setEditing('new')}>Nueva preparación</button>}
    {editing && <PreparationForm key={editing === 'new' ? 'new' : editing.id} path={path}
      preparation={editing === 'new' ? undefined : editing}
      onSaved={() => { setEditing(null); preparations.reload() }} onCancel={() => setEditing(null)} />}
  </section>
}

function PreparationForm({ path, preparation, onSaved, onCancel }: {
  path: string; preparation?: Preparation; onSaved: () => void; onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const measurements = Object.fromEntries(measurementFields.map(([name]) => {
      const val = form.get(name)
      return [name, val ? Number(val) : null]
    }))
    setBusy(true)
    setError('')
    try {
      await writeClinical(preparation ? 'preparations/' + preparation.id : path, preparation ? 'PUT' : 'POST',
        { preliminaryNotes: form.get('preliminaryNotes'), measurements, expectedConcurrencyStamp: preparation?.concurrencyStamp })
      onSaved()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <form className={control + ' space-y-3'} onSubmit={event => void submit(event)}>
    <label>Antecedentes declarados <textarea name="preliminaryNotes" className={control + ' block w-full'}
      defaultValue={preparation?.preliminaryNotes ?? ''} maxLength={4000} /></label>
    <div className="grid gap-3 sm:grid-cols-2">{measurementFields.map(([name, label, step]) => <label key={name}>{label}
      <input name={name} type="number" step={step} defaultValue={preparation?.measurements[name] ?? ''}
        className={control + ' block w-full'} />
    </label>)}</div>
    {error && <p role="alert">{error}</p>}
    <button className={control} disabled={busy}>Guardar preparación</button>
    <button className={control} type="button" onClick={onCancel}>Cancelar</button>
  </form>
}

const indicationLabels = ['Recomendaciones', 'Cuidados', 'Seguimiento', 'Solicitud de estudios']
function EncounterIndications({ path, canAdd }: { path: string; canAdd: boolean }) {
  const indications = useClinicalRead<Array<{ id: string; category: number; description: string; createdAtUtc: string }>>(path)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setBusy(true)
    setError('')
    try {
      await writeClinical(path, 'POST', { category: Number(values.get('category')), description: values.get('description') })
      form.reset()
      indications.reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <section className="space-y-3">
    <h2 className="text-xl font-semibold">Indicaciones</h2>
    {!indications.data ? <ReadState error={indications.error} retry={indications.reload} /> :
      indications.data.length ? <ul>{indications.data.map(item => <li key={item.id} className={control}>
        <p>{indicationLabels[item.category - 1]} · {formatDateTimeGmt6(item.createdAtUtc)}</p>
        <p className="whitespace-pre-wrap">{item.description}</p>
      </li>)}</ul> : <p>Sin indicaciones.</p>}
    {canAdd && <form className={control + ' space-y-3'} onSubmit={event => void submit(event)}>
      <label>Categoría <select name="category" className={control}>
        {indicationLabels.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
      </select></label>
      <label className="block">Descripción de la indicación <textarea className={control + ' block w-full'}
        name="description" maxLength={4000} required /></label>
      {error && <p role="alert">{error}</p>}
      <button className={control} disabled={busy}>Registrar indicación</button>
    </form>}
  </section>
}

function NotePanel({ note, own, encounterPath, reload }: {
  note?: Note; own: boolean; encounterPath: string; reload: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (note && (note.status === 2 || !own)) return <article className={control + ' space-y-2'}>
    <h3 className="font-semibold">Nota cerrada · {formatDateTimeGmt6(note.createdAtUtc)}</h3>
    {noteFields.map(([name, label]) => note[name] && <div key={name}><p>{label}</p><p className="whitespace-pre-wrap">{note[name]}</p></div>)}
    {note.status === 2 && <ClinicalAddenda path={'clinical-notes/' + note.id} canAdd={own} />}
  </article>

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const fields = Object.fromEntries(noteFields.map(([name]) => [name, String(data.get(name) ?? '').trim() || null]))
    const notePath = 'clinical-notes/' + note?.id
    const expectedConcurrencyStamp = note?.concurrencyStamp
    const closing = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'close'
    setBusy(true)
    setError('')
    try {
      if (note && closing) {
        const changed = noteFields.some(([name]) => fields[name] !== note[name])
        if (changed) {
          setError('Guarda los cambios del borrador antes de cerrar la nota.')
          return
        }
        await writeClinical(notePath + '/close', 'POST', { expectedConcurrencyStamp })
      } else {
        await writeClinical(note ? notePath : encounterPath + '/notes', note ? 'PUT' : 'POST',
          { ...fields, expectedConcurrencyStamp })
      }
      reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <form className={control + ' grid gap-3 max-w-2xl'} onSubmit={event => void submit(event)}>
    <h3 className="font-semibold">{note ? 'Nota en borrador' : 'Nueva nota'}</h3>
    {noteFields.map(([name, label]) => <label key={name}>{label}
      <textarea className={control + ' block w-full'} name={name} defaultValue={note?.[name] ?? ''} maxLength={8000} />
    </label>)}
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-2">
      <button className={control} disabled={busy}>Guardar borrador</button>
      {note && <button className={control} disabled={busy} value="close">Cerrar nota</button>}
    </div>
  </form>
}

export function IntegratedOpenNotes() {
  const [page, setPage] = useState(1)
  const notes = useClinicalRead<Page<Note>>('clinical-notes/open?page=' + page)
  return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">Notas abiertas</h1>
    {!notes.data ? <ReadState error={notes.error} retry={notes.reload} /> : notes.data.items.length ? <>
      <ul className="space-y-2">{notes.data.items.map(note => <li key={note.id}>
        <OpenNoteLink note={note} />
      </li>)}</ul>
      <Pager page={notes.data} change={setPage} />
    </> : <p>Sin notas abiertas.</p>}
  </section>
}

function OpenNoteLink({ note }: { note: Note }) {
  const encounter = useClinicalRead<Encounter>('encounters/' + note.encounterId)
  if (!encounter.data) return <ReadState error={encounter.error} retry={encounter.reload} />
  return <Link to={'/clinical/records/' + encounter.data.clinicalRecordId + '/encounters/' + note.encounterId}>
    {encounter.data.reason} · {formatDateTimeGmt6(note.createdAtUtc)}
  </Link>
}
