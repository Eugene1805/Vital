import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { createIdentityClient, type IdentityStaffMemberDto } from '../../services/identityClient.ts'
import { searchPatients, type PatientSearchItem as Item } from '../../services/clinicalClient.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { IntegratedStudies } from '../clinical-care/IntegratedStudies.tsx'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { useLinkedSpecialists } from '../workspaces/useLinkedSpecialists.ts'
import { useClinicalRead } from '../clinical-care/clinicalRead.ts'
import { writeClinical } from '../../services/clinicalClient.ts'

const api = createIdentityClient('')
const path = '/v1/patients'
const identityFields = [
  ['givenNames', 'Nombres'], ['firstSurname', 'Primer apellido'], ['secondSurname', 'Segundo apellido'],
  ['birthDate', 'Fecha de nacimiento', 'date'], ['curp', 'CURP'], ['gender', 'Género'],
  ['occupation', 'Ocupación'], ['phone', 'Teléfono', 'tel'], ['email', 'Correo', 'email'],
] as const
const addressFields = [
  ['street', 'Calle'], ['exteriorNumber', 'Número exterior'], ['interiorNumber', 'Número interior'],
  ['neighborhood', 'Colonia'], ['municipality', 'Municipio'], ['state', 'Estado'], ['postalCode', 'Código postal'],
  ['country', 'País'],
] as const
const emergencyFields = [['name', 'Nombre'], ['relationship', 'Parentesco'], ['phone', 'Teléfono']] as const
type Values = Record<string, string | number | null>
type Patient = Item & Partial<Record<(typeof identityFields)[number][0], string | null>> & {
  concurrencyStamp: string; sex?: number | null; maritalStatus?: number | null
  address?: Values | null; emergencyContact?: Values | null
}
type DuplicateResult = { matches: Item[]; hasPossibleDuplicates: boolean; isInconclusive: boolean }

function json(method: string, payload: object, signal?: AbortSignal): RequestInit {
  return { method, body: JSON.stringify(payload), signal }
}
function fields(data: FormData, names: readonly (readonly [string, ...string[]])[], prefix = '') {
  return Object.fromEntries(names.map(([key]) => [key, String(data.get(prefix + key) ?? '').trim() || null]))
}
function group(data: FormData, names: readonly (readonly [string, string])[], prefix: string) {
  const result = fields(data, names, prefix)
  return Object.values(result).some(Boolean) ? result : null
}

export function IntegratedPatientsPage() {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<Awaited<ReturnType<typeof searchPatients>>>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { currentUser } = useMockStore()

  async function search(term: string, page: number) {
    setLoading(true)
    setError('')
    setResult(undefined)
    try {
      setResult(await searchPatients(term, page))
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setLoading(false)
    }
  }
  return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">Pacientes</h1>
    {(currentUser?.role === 'ADMIN_CLINICA' || currentUser?.permissions.canRegisterPatients) &&
      <Link to="/admin/patients/new">Registrar paciente</Link>}
    <form onSubmit={event => { event.preventDefault(); void search(query.trim(), 1) }}>
      <label>Nombre o código <input required value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button disabled={loading}>Buscar</button>
    </form>
    {loading && <p role="status">Buscando…</p>}
    {error && <p role="alert">{error}</p>}
    {result && (result.items.length === 0 ? <p>Sin coincidencias.</p> : <>
      <ul>{result.items.map(item => <li key={item.patientId}>
        <Link to={'/admin/patients/' + item.patientId}>{item.patientCode} · {item.fullName} · {item.birthYear}</Link>
      </li>)}</ul>
      <button disabled={result.page <= 1 || loading} onClick={() => void search(query.trim(), result.page - 1)}>Anterior</button>
      <button disabled={result.page * result.pageSize >= result.totalCount || loading}
        onClick={() => void search(query.trim(), result.page + 1)}>Siguiente</button>
    </>)}
  </section>
}

export function IntegratedPatientDetailPage() {
  const { id } = useParams()
  const { currentUser } = useMockStore()
  const [patient, setPatient] = useState<Patient>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api.requestWithAutoRefresh<Patient>(path + '/' + id, { signal: controller.signal }).then(setPatient)
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [id])
  if (error) return <p role="alert">{error}</p>
  if (!patient || patient.patientId !== id) return <p role="status">Cargando ficha administrativa…</p>
  return <div className="space-y-6">
    <IntegratedPatientForm patient={patient} onUpdate={setPatient} />
    {currentUser?.role === 'AUXILIAR' && <>
      <Link to={`/admin/patients/${id}/triage`}>Preparación preliminar</Link>
      <IntegratedStudies key={patient.clinicalRecordId} patientId={patient.patientId} recordId={patient.clinicalRecordId} />
    </>}
    {currentUser?.role === 'ADMIN_CLINICA' &&
      <PrimaryAssignment key={patient.clinicalRecordId} recordId={patient.clinicalRecordId} />}
  </div>
}

type Assignment = { id: string; specialistAccountId: string; isActive: boolean; assignedAtUtc: string; endedAtUtc: string | null }
function PrimaryAssignment({ recordId }: { recordId: string }) {
  const recordPath = '/v1/clinical-records/' + recordId
  const [primary, setPrimary] = useState<Assignment | null>()
  const [specialists, setSpecialists] = useState<IdentityStaffMemberDto[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, refresh] = useState(0)
  const [displayHistory, setDisplayHistory] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const record = await api.requestWithAutoRefresh<{ activePrimaryAssignment: Assignment | null }>(
          recordPath, { signal: controller.signal })
        const directory = await api.listStaff()
        if (controller.signal.aborted) return
        setPrimary(record.activePrimaryAssignment)
        setSpecialists(directory.accounts)
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message)
      }
    }
    void load()
    return () => controller.abort()
  }, [recordPath, revision])

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const specialistAccountId = new FormData(event.currentTarget).get('specialist')
    setBusy(true)
    setError('')
    try {
      const result = await api.requestWithAutoRefresh<Assignment>(recordPath + '/primary-assignment', json(
        primary ? 'PUT' : 'POST', {
          specialistAccountId, ...(primary ? { expectedActiveAssignmentId: primary.id } : {}),
        }))
      setPrimary(result)
    } catch (failure) {
      setError((failure as Error).message)
      refresh(value => value + 1)
    } finally {
      setBusy(false)
    }
  }
  return <section className="space-y-2">
    <h2 className="text-xl font-semibold">Responsable principal</h2>
    {error && <p role="alert">{error}</p>}
    {primary === null && <p>Pendiente de asignación.</p>}
    {primary && <p>{specialists.find(account => account.id === primary.specialistAccountId)?.fullName ??
      'Especialista con asignación vigente'}</p>}
    {primary !== undefined && <form key={primary?.id} onSubmit={event => void assign(event)}>
      <label>Especialista <select name="specialist" defaultValue="" required>
        <option value="">Selecciona un especialista</option>
        {specialists.filter(account => account.active && account.role === 'ESPECIALISTA' && account.id !== primary?.specialistAccountId)
          .map(account => <option key={account.id} value={account.id}>{account.fullName}</option>)}
      </select></label>
      <button disabled={busy}>{primary ? 'Reasignar responsable' : 'Asignar responsable'}</button>
    </form>}
    {primary !== undefined && <button type="button" className="rounded-md border px-3 py-2"
      aria-expanded={displayHistory} onClick={() => setDisplayHistory(value => !value)}>
      {displayHistory ? 'Ocultar asignaciones' : 'Ver asignaciones'}
    </button>}
    {displayHistory && <AssignmentHistory key={primary?.id ?? 'unassigned'} recordId={recordId}
      specialists={specialists} primaryId={primary?.specialistAccountId} />}
  </section>
}

function AssignmentHistory({ recordId, specialists, primaryId }: {
  recordId: string; specialists: IdentityStaffMemberDto[]; primaryId?: string
}) {
  const path = 'clinical-records/' + recordId + '/'
  const primary = useClinicalRead<{ assignments: Assignment[] }>(path + 'assignment-history')
  const treating = useClinicalRead<{ assignments: Assignment[] }>(path + 'treating-specialists')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const control = 'rounded-md border px-3 py-2'
  async function change(assignment?: Assignment, target?: FormDataEntryValue | null) {
    setBusy(true)
    setError('')
    try {
      await writeClinical(path + 'treating-specialists' + (assignment ? '/' + assignment.id + '/end' : ''),
        'POST', assignment ? {} : { specialistAccountId: target })
      treating.reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function row(assignment: Assignment) {
    const name = specialists.find(account => account.id === assignment.specialistAccountId)?.fullName ?? 'Especialista histórico'
    return <>{name} · {formatDateTimeGmt6(assignment.assignedAtUtc)} · {
      assignment.isActive ? 'Vigente' : 'Finalizada' + (assignment.endedAtUtc ? ' el ' + formatDateTimeGmt6(assignment.endedAtUtc) : '')
    }</>
  }
  const eligible = specialists.filter(account => account.active && account.role === 'ESPECIALISTA' && account.id !== primaryId &&
    !treating.data?.assignments.some(assignment => assignment.isActive && assignment.specialistAccountId === account.id))
  return <div className="space-y-3">
    <h3 className="font-semibold">Historial de responsables</h3>
    {primary.error ? <p role="alert">{primary.error}</p> : primary.data ? <ul>
      {primary.data.assignments.map(assignment => <li key={assignment.id}>{row(assignment)}</li>)}
      {!primary.data.assignments.length && <li>Sin asignaciones registradas.</li>}
    </ul> : <p role="status">Consultando responsables…</p>}
    <h3 className="font-semibold">Tratantes adicionales</h3>
    {treating.error ? <p role="alert">{treating.error}</p> : treating.data ? <ul className="space-y-2">
      {treating.data.assignments.map(assignment => <li key={assignment.id}>
        {row(assignment)}
        {assignment.isActive && <button type="button" className={control + ' ml-2'} disabled={busy}
          onClick={() => void change(assignment)}>Finalizar vínculo</button>}
      </li>)}
      {!treating.data.assignments.length && <li>Sin tratantes adicionales.</li>}
    </ul> : <p role="status">Consultando tratantes…</p>}
    {error && <p role="alert">{error}</p>}
    {treating.data && eligible.length > 0 && <form onSubmit={event => {
      event.preventDefault()
      void change(undefined, new FormData(event.currentTarget).get('specialist'))
    }}>
      <label>Tratante adicional <select name="specialist" required defaultValue="">
        <option value="">Selecciona un especialista</option>
        {eligible.map(account => <option key={account.id} value={account.id}>{account.fullName}</option>)}
      </select></label>{' '}
      <button className={control} disabled={busy}>Vincular tratante</button>
    </form>}
  </div>
}

function AuxiliaryInitialAssignment({ recordId, onAssigned }: { recordId: string; onAssigned: () => void }) {
  const { currentUser, currentTenant } = useMockStore()
  const links = useLinkedSpecialists(currentUser?.id, currentTenant?.id)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const specialistAccountId = new FormData(event.currentTarget).get('specialist')
    setBusy(true)
    setError('')
    try {
      await writeClinical('clinical-records/' + recordId + '/primary-assignment', 'POST', { specialistAccountId })
      onAssigned()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (!links) return <p role="status">Consultando especialistas vinculados…</p>
  if (links.error) return <p role="alert">{links.error}</p>
  if (!links.specialists?.length) return <p>Sin especialistas vinculados activos.</p>
  return <form className="space-y-2" onSubmit={event => void assign(event)}>
    <label>Responsable inicial <select name="specialist" required defaultValue="">
      <option value="">Selecciona un especialista</option>
      {links.specialists.map(item => <option value={item.id} key={item.id}>{item.fullName}</option>)}
    </select></label>
    <button className="rounded-md border px-3 py-2" disabled={busy}>Asignar responsable inicial</button>
    {error && <p role="alert">{error}</p>}
  </form>
}

export function IntegratedPatientForm({ patient, onUpdate }: {
  patient?: Patient; onUpdate?: (patient: Patient) => void
}) {
  const { currentUser } = useMockStore()
  const [auxiliaryAssigned, markAuxiliaryAssigned] = useState(false)
  const [stored, setStored] = useState<Item>()
  const [confirmation, setConfirmation] = useState<{ input: string; result: DuplicateResult }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const demographics = fields(data, identityFields)
    const input = {
      ...demographics, sex: Number(data.get('sex')) || null, maritalStatus: Number(data.get('maritalStatus')) || null,
      address: group(data, addressFields, 'address.'), emergencyContact: group(data, emergencyFields, 'emergency.'),
    }
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      if (patient) {
        const updated = await api.requestWithAutoRefresh<Patient>(path + '/' + patient.patientId, json('PUT', {
          ...input, expectedConcurrencyStamp: patient.concurrencyStamp,
        }))
        onUpdate?.(updated)
        setSaved(true)
        return
      }
      if (confirmation?.input !== JSON.stringify(input)) {
        const checked = await api.requestWithAutoRefresh<DuplicateResult>(path + '/duplicate-check', json('POST', {
          givenNames: demographics.givenNames, firstSurname: demographics.firstSurname,
          secondSurname: demographics.secondSurname, birthDate: demographics.birthDate,
        }))
        if (checked.hasPossibleDuplicates || checked.isInconclusive) {
          setConfirmation({ input: JSON.stringify(input), result: checked })
          return
        }
      }
      setStored(await api.requestWithAutoRefresh<Item>(path, json('POST', input)))
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (stored) return <section role="status" className="space-y-3">
    <h1 className="text-2xl font-semibold">Paciente registrado</h1>
    <p>{stored.patientCode} · {stored.fullName}</p>
    <p>{auxiliaryAssigned ? 'Responsable inicial asignado.' : 'Expediente creado, pendiente de asignación.'}</p>
    {!auxiliaryAssigned && currentUser?.role === 'AUXILIAR' && currentUser.permissions.canAssignInitialPrimary &&
      <AuxiliaryInitialAssignment recordId={stored.clinicalRecordId} onAssigned={() => markAuxiliaryAssigned(true)} />}
    {(currentUser?.role === 'ADMIN_CLINICA' || auxiliaryAssigned) &&
      <Link to={'/admin/patients/' + stored.patientId}>Abrir ficha administrativa</Link>}
  </section>

  return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">{patient ? 'Ficha administrativa' : 'Registrar paciente y expediente'}</h1>
    {patient && <p>{patient.patientCode} · {patient.fullName}</p>}
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">Ficha guardada.</p>}
    {confirmation && <div role="status">
      <p>{confirmation.result.isInconclusive ? 'La verificación de duplicados fue inconclusa.' : 'Clinical encontró posibles coincidencias.'}</p>
      <ul>{confirmation.result.matches.map(match => <li key={match.patientId}>{match.patientCode} · {match.fullName}</li>)}</ul>
    </div>}
    <form className="grid gap-2" key={patient?.concurrencyStamp}
      onSubmit={event => void submit(event)} onChange={() => setConfirmation(undefined)}>
      {identityFields.map(([key, label, type]) => <label key={key}>{label}{' '}
        <input name={key} type={type ?? 'text'} required={key === 'givenNames' || key === 'birthDate'} defaultValue={patient?.[key] ?? ''} />
      </label>)}
      <label>Sexo <select name="sex" defaultValue={patient?.sex ?? ''}>
        <option value="">Sin indicar</option>{['Masculino', 'Femenino', 'Intersexual', 'No especificado'].map((label, i) =>
          <option key={label} value={i + 1}>{label}</option>)}
      </select></label>
      <label>Estado civil <select name="maritalStatus" defaultValue={patient?.maritalStatus ?? ''}>
        <option value="">Sin indicar</option>{['Soltería', 'Matrimonio', 'Unión libre', 'Separación', 'Divorcio', 'Viudez', 'Otro', 'No especificado'].map((label, i) =>
          <option key={label} value={i + 1}>{label}</option>)}
      </select></label>
      <fieldset><legend>Domicilio</legend>{addressFields.map(([key, label]) => <label key={key}>{label}{' '}
        <input name={'address.' + key} defaultValue={patient?.address?.[key] ?? ''} />
      </label>)}</fieldset>
      <fieldset><legend>Contacto de emergencia</legend>{emergencyFields.map(([key, label]) => <label key={key}>{label}{' '}
        <input name={'emergency.' + key} defaultValue={patient?.emergencyContact?.[key] ?? ''} />
      </label>)}</fieldset>
      <button disabled={busy}>{patient ? 'Guardar ficha' : confirmation ? 'Confirmar registro' : 'Registrar paciente'}</button>
    </form>
  </section>
}
