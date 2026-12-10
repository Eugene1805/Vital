import { useCallback, useEffect, useState, type ComponentProps, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  AlertBanner,
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_SOFT,
  ConfirmDialog,
  FormField,
  HeaderStatCard,
  INPUT_CLASS,
  KeyValueGrid,
  PageHeader,
  PaginationBar,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import {
  FileTextIcon,
  FolderIcon,
  PlusIcon,
  SearchIcon,
  UserIcon,
  UsersIcon,
} from '../../design-system/Icons.tsx'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { StateView } from '../../design-system/StateView.tsx'
import { StatusBadge } from '../../design-system/StatusBadge.tsx'
import { useMockStore } from '../../mocks/useMockStore.ts'
import {
  listVisiblePatients,
  writeClinical,
  type PatientSearchItem,
} from '../../services/clinicalClient.ts'
import { IntegratedPatientForm } from '../patients-access/IntegratedPatients.tsx'
import { ClinicalAddenda } from './ClinicalAddenda.tsx'
import { IntegratedHistory, IntegratedTimeline } from './IntegratedHistory.tsx'
import {
  IntegratedPrescriptions,
  type PrescriptionCountSummary,
} from './IntegratedPrescriptions.tsx'
import { IntegratedStudies } from './IntegratedStudies.tsx'
import { useClinicalRead, type ClinicalPage as Page } from './clinicalRead.ts'

type RecordHeader = { patientFullName: string; patientCode: string; patientId: string }
type PatientFormPatient = NonNullable<ComponentProps<typeof IntegratedPatientForm>['patient']>
type Encounter = {
  id: string
  clinicalRecordId: string
  specialistAccountId: string
  reason: string
  status: 1 | 2
  startedAtUtc: string
  concurrencyStamp: string
}
const noteFields = [
  ['subjective', 'Subjetivo'],
  ['objective', 'Objetivo'],
  ['assessment', 'Valoración'],
  ['plan', 'Plan'],
] as const
type Note = {
  id: string
  encounterId: string
  authorAccountId: string
  status: 1 | 2
  concurrencyStamp: string
  createdAtUtc: string
} & Record<(typeof noteFields)[number][0], string | null>

const measurementFields = [
  ['weightKg', 'Peso (kg)', 'any'],
  ['heightCm', 'Estatura (cm)', 'any'],
  ['temperatureCelsius', 'Temperatura (°C)', 'any'],
  ['systolicBloodPressureMmHg', 'Sistólica (mmHg)', '1'],
  ['diastolicBloodPressureMmHg', 'Diastólica (mmHg)', '1'],
  ['heartRateBpm', 'Pulso (latidos/min)', '1'],
  ['respiratoryRateRpm', 'Respiración (resp/min)', '1'],
  ['oxygenSaturationPercent', 'Saturación (%)', 'any'],
  ['capillaryGlucoseMgDl', 'Glucosa capilar (mg/dL)', 'any'],
] as const

type Preparation = {
  id: string
  status: 1 | 2
  createdAtUtc: string
  createdByAccountId: string
  preliminaryNotes: string | null
  concurrencyStamp: string
  encounterId: string | null
  measurements: Record<(typeof measurementFields)[number][0], number | null>
}

function ReadState({ error, retry }: { error?: string; retry: () => void }) {
  if (!error) {
    return (
      <StateView
        mode="loading"
        title="Consultando información clínica..."
        message="Obteniendo los datos del expediente autorizado."
      />
    )
  }
  return (
    <StateView
      mode="error"
      title="No fue posible consultar la información clínica"
      message={error}
      onRetry={retry}
    />
  )
}

function Pager({ page, change }: { page: Page<unknown>; change: (page: number) => void }) {
  if (page.totalCount <= page.pageSize) return null
  const totalPages = Math.max(1, Math.ceil(page.totalCount / page.pageSize))
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 pt-2" aria-label="Paginación">
      <p className="text-xs text-ink-muted">
        Página {page.page} de {totalPages} · {page.totalCount} registros
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={BTN_SECONDARY}
          disabled={page.page <= 1}
          onClick={() => change(page.page - 1)}
        >
          Anterior
        </button>
        <button
          type="button"
          className={BTN_SECONDARY}
          disabled={page.page * page.pageSize >= page.totalCount}
          onClick={() => change(page.page + 1)}
        >
          Siguiente
        </button>
      </div>
    </nav>
  )
}

export function IntegratedClinicalRecords() {
  const [searchInput, setSearchInput] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const requestKey = [debouncedQuery, page, revision].join(':')
  const [state, setState] = useState<{
    key: string
    items: PatientSearchItem[]
    totalCount: number
    page: number
    pageSize: number
    error?: string
  }>()
  const activeResult = state?.key === requestKey ? state : undefined
  const isLoading = !activeResult

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    listVisiblePatients({ q: debouncedQuery, page, pageSize: 10 }, controller.signal)
      .then((res) => {
        setState({
          key: requestKey,
          items: res.items,
          totalCount: res.totalCount,
          page: res.page,
          pageSize: res.pageSize,
        })
      })
      .catch((failure: Error) => {
        if (controller.signal.aborted) return
        setState({
          key: requestKey,
          items: [],
          totalCount: 0,
          page,
          pageSize: 10,
          error: failure.message,
        })
      })
    return () => controller.abort()
  }, [debouncedQuery, page, requestKey])

  const openNotesCount = useClinicalRead<Page<Note>>('clinical-notes/open?page=1&pageSize=1')
  const currentYear = new Date().getFullYear()

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Espacio clínico' }, { label: 'Expedientes' }]}
        icon={<FolderIcon className="h-5 w-5" />}
        title="Mis expedientes"
        description="Consulta directamente a tus pacientes vinculados o filtra por nombre o código."
        stats={
          <>
            <HeaderStatCard
              icon={<UsersIcon className="h-5 w-5" />}
              label="Pacientes vinculados"
              value={activeResult ? activeResult.totalCount : '—'}
              tone="teal"
            />
            <HeaderStatCard
              icon={<FileTextIcon className="h-5 w-5" />}
              label="Notas abiertas"
              value={openNotesCount.data ? openNotesCount.data.totalCount : '—'}
              tone="amber"
            />
          </>
        }
      />

      <SectionCard
        title="Pacientes vinculados"
        description="Mostrando hasta 10 expedientes por página dentro de tu ámbito autorizado."
      >
        <div className="space-y-4">
          <FormField
            id="clinical-records-search"
            label="Filtrar por nombre o código"
            hint="Escribe para filtrar en vivo por nombre, apellidos o código de paciente (ej. PAC-000001)."
          >
            <div className="flex flex-wrap gap-2">
              <div className="relative max-w-md flex-1">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="clinical-records-search"
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Buscar por nombre o código..."
                  className={`${INPUT_CLASS} mt-0 pl-9`}
                />
              </div>
              {searchInput ? (
                <button
                  type="button"
                  className={BTN_SECONDARY}
                  onClick={() => setSearchInput('')}
                >
                  Limpiar
                </button>
              ) : null}
            </div>
          </FormField>

          {activeResult?.error ? (
            <StateView
              mode="error"
              title="No fue posible consultar tus expedientes"
              message={activeResult.error}
              onRetry={() => setRevision((r) => r + 1)}
            />
          ) : isLoading ? (
            <StateView
              mode="loading"
              title="Cargando expedientes..."
              message="Obteniendo los pacientes vinculados a tu práctica."
            />
          ) : activeResult.items.length === 0 ? (
            <StateView
              mode="empty"
              title={debouncedQuery ? 'Sin coincidencias' : 'Sin pacientes vinculados'}
              message={
                debouncedQuery
                  ? `No se encontraron expedientes vinculados para «${debouncedQuery}».`
                  : 'Aún no tienes pacientes asignados como responsable o tratante.'
              }
            />
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-lg border border-divider">
                <table className="vital-table">
                  <thead>
                    <tr>
                      <th scope="col">Código</th>
                      <th scope="col">Paciente</th>
                      <th scope="col">Edad</th>
                      <th scope="col" className="text-right">
                        Acción
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeResult.items.map((item) => {
                      const approxAge = Math.max(0, currentYear - item.birthYear)
                      return (
                        <tr key={item.clinicalRecordId}>
                          <td className="font-mono font-semibold text-clinical">
                            {item.patientCode}
                          </td>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-divider bg-slate-100 text-ink-muted">
                                <UserIcon className="h-4 w-4" />
                              </span>
                              <span className="font-semibold text-ink">{item.fullName}</span>
                            </div>
                          </td>
                          <td className="text-ink-muted">
                            {approxAge} años ({item.birthYear})
                          </td>
                          <td className="text-right">
                            <Link
                              className={BTN_PRIMARY}
                              to={`/clinical/records/${item.clinicalRecordId}`}
                            >
                              <FolderIcon className="h-4 w-4" />
                              <span>Abrir expediente</span>
                            </Link>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={activeResult.page}
                pageSize={activeResult.pageSize}
                totalCount={activeResult.totalCount}
                noun="expedientes"
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  )
}

type RecordTab = 'resumen' | 'atenciones' | 'estudios' | 'recetas' | 'historial' | 'paciente'

const RECORD_TABS: Array<{ id: RecordTab; label: string }> = [
  { id: 'resumen', label: 'Resumen e historia' },
  { id: 'atenciones', label: 'Atenciones' },
  { id: 'estudios', label: 'Estudios PDF' },
  { id: 'recetas', label: 'Recetas' },
  { id: 'historial', label: 'Historial cronológico' },
  { id: 'paciente', label: 'Datos del paciente' },
]

export function IntegratedRecordEncounters() {
  const { id } = useParams()
  const base = `/clinical/records/${id}`
  const [tab, setTab] = useState<RecordTab>('resumen')
  const [page, setPage] = useState(1)
  const header = useClinicalRead<RecordHeader>(`clinical-records/${id}`)
  const encounters = useClinicalRead<Page<Encounter>>(
    `clinical-records/${id}/encounters?page=${page}`,
  )

  if (!header.data) return <ReadState error={header.error} retry={header.reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Expediente clínico · ${header.data.patientCode}`}
        title={header.data.patientFullName}
        description="Consulta la historia clínica, atenciones, estudios PDF, recetas y ficha administrativa del paciente."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link className={BTN_SECONDARY} to="/clinical/records">
              ← Volver a Mis expedientes
            </Link>
            <Link className={BTN_PRIMARY} to={`${base}/encounters/new`}>
              Iniciar atención sin cita
            </Link>
          </div>
        }
      />

      <div className="vital-tablist" role="tablist" aria-label="Secciones del expediente">
        {RECORD_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className="vital-tab"
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'resumen' ? (
        <div className="space-y-6">
          <IntegratedHistory key={id} recordId={id!} />
          <Preparations editable recordId={id!} />
        </div>
      ) : null}

      {tab === 'atenciones' ? (
        <SectionCard
          title="Atenciones"
          description="Consulta atenciones en curso o finalizadas dentro de este expediente."
          actions={
            <Link className={BTN_PRIMARY} to={`${base}/encounters/new`}>
              Iniciar atención sin cita
            </Link>
          }
        >
          {!encounters.data ? (
            <ReadState error={encounters.error} retry={encounters.reload} />
          ) : encounters.data.items.length ? (
            <div className="space-y-3">
              <ul className="space-y-2">
                {encounters.data.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-divider bg-slate-50/70 p-3.5"
                  >
                    <div>
                      <Link
                        to={`${base}/encounters/${item.id}`}
                        className="text-sm font-bold text-clinical underline hover:text-clinical-hover"
                      >
                        {item.reason}
                      </Link>
                      <p className="mt-0.5 font-mono text-xs text-ink-muted">
                        {formatDateTimeGmt6(item.startedAtUtc)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        tone={item.status === 1 ? 'info' : 'positive'}
                        label={item.status === 1 ? 'En curso' : 'Finalizada'}
                      />
                      <Link to={`${base}/encounters/${item.id}`} className={BTN_SECONDARY}>
                        Abrir atención
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
              <Pager page={encounters.data} change={setPage} />
            </div>
          ) : (
            <p className="text-sm text-ink-muted">Sin atenciones registradas.</p>
          )}
        </SectionCard>
      ) : null}

      {tab === 'estudios' ? (
        <IntegratedStudies key={id} patientId={header.data.patientId} recordId={id!} />
      ) : null}

      {tab === 'recetas' ? (
        <IntegratedPrescriptions patientId={header.data.patientId} recordId={id!} />
      ) : null}

      {tab === 'historial' ? (
        <IntegratedTimeline
          key={id}
          recordId={id!}
          onSelectTab={(target) => setTab(target)}
        />
      ) : null}

      {tab === 'paciente' ? (
        <PatientAdminTab patientId={header.data.patientId} />
      ) : null}
    </div>
  )
}

function PatientAdminTab({ patientId }: { patientId: string }) {
  const patient = useClinicalRead<PatientFormPatient>(`patients/${patientId}`)
  const [updatedPatient, setUpdatedPatient] = useState<PatientFormPatient | null>(null)
  const current = updatedPatient ?? patient.data
  if (!current) return <ReadState error={patient.error} retry={patient.reload} />
  return (
    <IntegratedPatientForm
      key={current.patientId}
      patient={current}
      cancelTo={null}
      hideHeader
      onUpdate={(updated) => setUpdatedPatient(updated)}
    />
  )
}

export function IntegratedStartEncounter() {
  const { id } = useParams()
  const header = useClinicalRead<RecordHeader>(`clinical-records/${id}`)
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
        `clinical-records/${id}/encounters`,
        'POST',
        {
          reason,
          appointmentId,
          preparationIdToReview: preparation?.id,
          expectedPreparationConcurrencyStamp: preparation?.concurrencyStamp,
        },
      )
      navigate(`/clinical/records/${id}/encounters/${encounter.id}`, { replace: true })
    } catch (failure) {
      setError((failure as Error).message)
      setBusy(false)
    }
  }

  if (!header.data) return <ReadState error={header.error} retry={header.reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Nuevo encuentro clínico · ${header.data.patientCode}`}
        title="Iniciar atención"
        description={`${header.data.patientFullName} · ${appointmentId ? 'Atención vinculada a la cita seleccionada.' : 'Atención sin cita previa.'}`}
        actions={
          <Link to={`/clinical/records/${id}`} className={BTN_SECONDARY}>
            ← Volver al expediente
          </Link>
        }
      />

      <Preparations recordId={id!} selected={preparation} onSelect={setPreparation} />

      <SectionCard title="Motivo de la consulta">
        <form className="grid max-w-xl gap-4" onSubmit={(event) => void start(event)}>
          <FormField
            id="encounter-reason-input"
            label="Motivo de atención"
            required
            hint="Describe brevemente el motivo principal de la consulta."
          >
            <textarea
              id="encounter-reason-input"
              className={INPUT_CLASS}
              name="reason"
              rows={3}
              required
              maxLength={1000}
            />
          </FormField>
          {error ? <AlertBanner tone="critical" message={error} /> : null}
          <div>
            <button type="submit" className={BTN_PRIMARY} disabled={busy}>
              {busy ? 'Iniciando...' : 'Iniciar atención'}
            </button>
          </div>
        </form>
      </SectionCard>
    </div>
  )
}

export function IntegratedEncounter() {
  const { id, encounterId } = useParams()
  const { currentUser } = useMockStore()
  const encounterPath = `encounters/${encounterId}`
  const encounter = useClinicalRead<Encounter>(encounterPath)
  const notes = useClinicalRead<Note[]>(`${encounterPath}/notes`)
  const header = useClinicalRead<RecordHeader>(`clinical-records/${id}`)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmFinalize, setConfirmFinalize] = useState(false)
  const [showDraft, setShowDraft] = useState(false)
  const [indicationsCount, setIndicationsCount] = useState(0)
  const [rxSummary, setRxSummary] = useState<PrescriptionCountSummary>({
    total: 0,
    issued: 0,
    drafts: 0,
  })
  const handleRxCountChange = useCallback((summary: PrescriptionCountSummary) => {
    setRxSummary(summary)
  }, [])

  const current = encounter.data
  const ownEncounter = current?.specialistAccountId === currentUser?.id
  const isFinalized = current?.status === 2
  const canEdit = Boolean(ownEncounter && !isFinalized)

  async function finalize(currentEncounter: Encounter) {
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      await writeClinical(`${encounterPath}/finalize`, 'POST', {
        expectedConcurrencyStamp: currentEncounter.concurrencyStamp,
      })
      setConfirmFinalize(false)
      setFeedback('La atención fue finalizada correctamente.')
      encounter.reload()
    } catch (failure) {
      setError(formatPreparationError(failure))
    } finally {
      setBusy(false)
    }
  }

  if (!current) return <ReadState error={encounter.error} retry={encounter.reload} />
  if (id !== current.clinicalRecordId) {
    return (
      <AlertBanner
        tone="critical"
        message="La atención indicada no corresponde a este expediente."
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Atención médica"
        title={current.reason}
        description={
          header.data
            ? `${header.data.patientFullName} · ${header.data.patientCode}`
            : undefined
        }
        meta={
          <StatusBadge
            tone={isFinalized ? 'positive' : 'info'}
            label={isFinalized ? 'Finalizada' : 'En curso'}
          />
        }
        actions={
          <Link to={`/clinical/records/${id}`} className={BTN_SECONDARY}>
            ← Volver al expediente
          </Link>
        }
      />

      {feedback ? (
        <AlertBanner tone="positive" message={feedback} onDismiss={() => setFeedback('')} />
      ) : null}
      {error ? (
        <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} />
      ) : null}

      {isFinalized ? (
        <AlertBanner
          tone="info"
          title="Atención finalizada · Solo lectura"
          message="Esta atención fue cerrada y ya no admite nuevas notas, indicaciones ni recetas."
        />
      ) : null}

      <SectionCard
        title="Notas de evolución"
        description={
          isFinalized
            ? 'Las notas cerradas son inmutables y solo admiten adendas.'
            : 'Puedes guardar borradores mientras atiendes. Al cerrar una nota, su contenido queda inmutable y solo admite adendas.'
        }
        actions={
          canEdit && !showDraft ? (
            <button
              type="button"
              className={`${BTN_SOFT} sm:min-w-[11rem]`}
              onClick={() => setShowDraft(true)}
            >
              <PlusIcon className="h-4 w-4" />
              <span>Nueva nota</span>
            </button>
          ) : undefined
        }
      >
        {!notes.data ? (
          <ReadState error={notes.error} retry={notes.reload} />
        ) : (
          <div className="space-y-4">
            {notes.data.length === 0 && !showDraft ? (
              <p className="text-sm text-ink-muted">Sin notas visibles.</p>
            ) : null}
            {notes.data.map((note) => (
              <NotePanel
                key={note.id + note.concurrencyStamp}
                note={note}
                own={note.authorAccountId === currentUser?.id}
                readOnly={isFinalized}
                encounterPath={encounterPath}
                reload={notes.reload}
              />
            ))}
            {canEdit && showDraft ? (
              <NotePanel
                own
                readOnly={false}
                encounterPath={encounterPath}
                onCancel={() => setShowDraft(false)}
                reload={() => {
                  setShowDraft(false)
                  notes.reload()
                }}
              />
            ) : null}
          </div>
        )}
      </SectionCard>

      <EncounterIndications
        path={`${encounterPath}/indications`}
        canAdd={canEdit}
        onCountChange={setIndicationsCount}
      />

      {header.data ? (
        <IntegratedPrescriptions
          key={current.id}
          patientId={header.data.patientId}
          recordId={current.clinicalRecordId}
          encounterId={current.id}
          readOnly={isFinalized}
          onCountChange={handleRxCountChange}
        />
      ) : (
        <ReadState error={header.error} retry={header.reload} />
      )}

      {canEdit ? (
        <div className="flex flex-col-reverse items-start justify-between gap-3 border-t border-divider pt-4 sm:flex-row sm:items-center">
          <p className="text-xs text-ink-muted">
            Al finalizar, podrás revisar el resumen completo de la consulta antes de confirmar.
          </p>
          <button
            type="button"
            className={`${BTN_PRIMARY} w-full sm:w-auto sm:min-w-[11.5rem]`}
            disabled={busy}
            onClick={() => {
              setError('')
              setFeedback('')
              setConfirmFinalize(true)
            }}
          >
            Finalizar atención
          </button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmFinalize}
        title="¿Finalizar atención médica?"
        description="Revisa el resumen antes de confirmar. Al finalizar, la atención quedará completada y en modo de solo lectura."
        summary={
          <div className="space-y-3 text-sm">
            <div>
              <p className="font-semibold text-ink">{current.reason}</p>
              {header.data ? (
                <p className="text-xs text-ink-muted">
                  {header.data.patientFullName} ({header.data.patientCode})
                </p>
              ) : null}
            </div>
            <KeyValueGrid
              items={[
                {
                  label: 'Notas cerradas',
                  value: String((notes.data ?? []).filter((n) => n.status === 2).length),
                },
                {
                  label: 'Notas en borrador',
                  value: String((notes.data ?? []).filter((n) => n.status === 1).length),
                },
                {
                  label: 'Indicaciones',
                  value: String(indicationsCount),
                },
                {
                  label: 'Recetas',
                  value: `${rxSummary.issued} emitida(s), ${rxSummary.drafts} borrador(es)`,
                },
              ]}
            />
          </div>
        }
        confirmLabel="Confirmar finalización"
        tone="primary"
        busy={busy}
        onCancel={() => setConfirmFinalize(false)}
        onConfirm={() => finalize(current)}
      />
    </div>
  )
}

export function IntegratedTriage() {
  const { id } = useParams()
  const patient = useClinicalRead<{ fullName: string; patientCode: string; clinicalRecordId: string }>(
    `patients/${id}`,
  )
  if (!patient.data) return <ReadState error={patient.error} retry={patient.reload} />
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Preparación preliminar · ${patient.data.patientCode}`}
        title={`Preparación de ${patient.data.fullName}`}
        description="Registra signos vitales y antecedentes declarados para que el especialista los revise al iniciar la atención."
        actions={
          <Link to={`/admin/patients/${id}`} className={BTN_SECONDARY}>
            Volver a la ficha
          </Link>
        }
      />
      <IntegratedHistory key={patient.data.clinicalRecordId} recordId={patient.data.clinicalRecordId} />
      <Preparations editable recordId={patient.data.clinicalRecordId} />
    </div>
  )
}

function Preparations({
  recordId,
  editable,
  selected,
  onSelect,
}: {
  recordId: string
  editable?: boolean
  selected?: Preparation | null
  onSelect?: (value: Preparation | null) => void
}) {
  const [page, setPage] = useState(1)
  const { currentUser } = useMockStore()
  const [editing, setEditing] = useState<Preparation | 'new' | null>(null)
  const path = 'clinical-records/' + recordId + '/preparations'
  const preparations = useClinicalRead<Page<Preparation>>(path + '?page=' + page)

  return (
    <SectionCard
      title="Preparaciones preliminares"
      description="Signos vitales y observaciones previas a la consulta médica."
      actions={
        editable && !editing ? (
          <button type="button" className={BTN_SECONDARY} onClick={() => setEditing('new')}>
            Nueva preparación
          </button>
        ) : undefined
      }
    >
      {!preparations.data ? (
        <ReadState error={preparations.error} retry={preparations.reload} />
      ) : preparations.data.items.length ? (
        <div className="space-y-4">
          <ul className="space-y-4">
            {preparations.data.items.map((item) => {
              const vitals = measurementFields
                .filter(([key]) => item.measurements[key] != null)
                .map(([key, label]) => ({
                  label,
                  value: String(item.measurements[key]),
                }))
              return (
                <li
                  key={item.id}
                  className="space-y-3 rounded-md border border-divider bg-slate-50/70 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        tone={item.status === 1 ? 'warning' : 'positive'}
                        label={item.status === 1 ? 'Pendiente de revisión' : 'Revisada'}
                      />
                      <span className="font-mono text-xs text-ink-muted">
                        {formatDateTimeGmt6(item.createdAtUtc)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {item.status === 1 && editable ? (
                        <button
                          type="button"
                          className={BTN_GHOST}
                          onClick={() => setEditing(item)}
                        >
                          Editar preparación
                        </button>
                      ) : null}
                      {item.status === 1 && onSelect ? (
                        <button
                          type="button"
                          className={selected?.id === item.id ? BTN_PRIMARY : BTN_SECONDARY}
                          aria-pressed={selected?.id === item.id}
                          onClick={() => onSelect(selected?.id === item.id ? null : item)}
                        >
                          {selected?.id === item.id
                            ? 'Quitar revisión seleccionada'
                            : 'Revisar al iniciar atención'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {item.preliminaryNotes ? (
                    <p className="whitespace-pre-wrap text-sm text-ink">{item.preliminaryNotes}</p>
                  ) : null}
                  {vitals.length > 0 ? <KeyValueGrid items={vitals} columns={3} /> : null}
                  {item.status === 2 ? (
                    <ClinicalAddenda
                      path={'preparations/' + item.id}
                      canAdd={currentUser?.role === 'ESPECIALISTA'}
                    />
                  ) : null}
                </li>
              )
            })}
          </ul>
          <Pager page={preparations.data} change={setPage} />
        </div>
      ) : (
        <p className="text-sm text-ink-muted">Sin preparaciones registradas.</p>
      )}

      {editing ? (
        <PreparationForm
          key={editing === 'new' ? 'new' : editing.id}
          path={path}
          preparation={editing === 'new' ? undefined : editing}
          onSaved={() => {
            setEditing(null)
            preparations.reload()
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}
    </SectionCard>
  )
}

function formatPreparationError(failure: unknown): string {
  const raw = failure instanceof Error ? failure.message : String(failure ?? '')
  const rangeMatch = raw.match(/([A-Za-z0-9_]+)\s+must\s+be\s+between\s+([0-9.,]+)\s+and\s+([0-9.,]+)/i)
  if (rangeMatch) {
    const fieldLabels: Record<string, string> = {
      weightkg: 'El peso (kg)',
      heightcm: 'La estatura (cm)',
      temperaturecelsius: 'La temperatura (°C)',
      systolicbloodpressuremmhg: 'La presión sistólica (mmHg)',
      diastolicbloodpressuremmhg: 'La presión diastólica (mmHg)',
      heartratebpm: 'El pulso (latidos/min)',
      respiratoryraterpm: 'La frecuencia respiratoria (resp/min)',
      oxygensaturationpercent: 'La saturación (%)',
      capillaryglucosemgdl: 'La glucosa capilar (mg/dL)',
    }
    const label = fieldLabels[rangeMatch[1].toLowerCase()] ?? 'El valor capturado'
    return `${label} debe estar entre ${rangeMatch[2]} y ${rangeMatch[3]}.`
  }

  const lower = raw.toLowerCase()
  if (
    lower.includes('validation') ||
    lower.includes('at least one') ||
    lower.includes('preliminary') ||
    lower.includes('measurement')
  ) {
    return 'Verifica los datos de la preparación preliminar: captura al menos un signo vital o antecedente con valores válidos.'
  }
  if (lower.includes('concurrency') || lower.includes('conflict')) {
    return 'La preparación fue modificada recientemente. Recarga la vista e inténtalo de nuevo.'
  }
  if (lower.includes('forbidden') || lower.includes('scope')) {
    return 'No tienes autorización para registrar o modificar esta preparación preliminar.'
  }
  return raw || 'No fue posible guardar la preparación preliminar.'
}

function PreparationForm({
  path,
  preparation,
  onSaved,
  onCancel,
}: {
  path: string
  preparation?: Preparation
  onSaved: () => void
  onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const measurements = Object.fromEntries(
      measurementFields.map(([name]) => {
        const val = form.get(name)
        return [name, val ? Number(val) : null]
      }),
    )
    setBusy(true)
    setError('')
    try {
      await writeClinical(
        preparation ? 'preparations/' + preparation.id : path,
        preparation ? 'PUT' : 'POST',
        {
          preliminaryNotes: form.get('preliminaryNotes'),
          measurements,
          expectedConcurrencyStamp: preparation?.concurrencyStamp,
        },
      )
      onSaved()
    } catch (failure) {
      setError(formatPreparationError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="mt-4 space-y-4 rounded-md border border-divider bg-slate-50/70 p-4"
      onSubmit={(event) => void submit(event)}
    >
      <FormField id="prep-notes" label="Antecedentes declarados">
        <textarea
          id="prep-notes"
          name="preliminaryNotes"
          className={INPUT_CLASS}
          rows={3}
          defaultValue={preparation?.preliminaryNotes ?? ''}
          maxLength={4000}
        />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {measurementFields.map(([name, label, step]) => (
          <FormField key={name} id={`prep-${name}`} label={label}>
            <input
              id={`prep-${name}`}
              name={name}
              type="number"
              step={step}
              defaultValue={preparation?.measurements[name] ?? ''}
              className={INPUT_CLASS}
            />
          </FormField>
        ))}
      </div>
      {error ? <AlertBanner tone="critical" message={error} /> : null}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className={BTN_SECONDARY} onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
        <button type="submit" className={BTN_PRIMARY} disabled={busy}>
          {busy ? 'Guardando...' : 'Guardar preparación'}
        </button>
      </div>
    </form>
  )
}

const indicationLabels = ['Recomendaciones', 'Cuidados', 'Seguimiento', 'Solicitud de estudios']

function EncounterIndications({
  path,
  canAdd,
  onCountChange,
}: {
  path: string
  canAdd: boolean
  onCountChange?: (count: number) => void
}) {
  const indications = useClinicalRead<
    Array<{ id: string; category: number; description: string; createdAtUtc: string }>
  >(path)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  useEffect(() => {
    if (indications.data) {
      onCountChange?.(indications.data.length)
    }
  }, [indications.data, onCountChange])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      await writeClinical(path, 'POST', {
        category: Number(values.get('category')),
        description: values.get('description'),
      })
      form.reset()
      setCreating(false)
      setFeedback('Indicación registrada correctamente.')
      indications.reload()
    } catch (failure) {
      setError(formatPreparationError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SectionCard
      title="Indicaciones"
      description="Indicaciones médicas emitidas durante la atención."
      actions={
        canAdd && !creating ? (
          <button
            type="button"
            className={`${BTN_SOFT} sm:min-w-[11rem]`}
            onClick={() => {
              setCreating(true)
              setError('')
              setFeedback('')
            }}
          >
            <PlusIcon className="h-4 w-4" />
            <span>Nueva indicación</span>
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {feedback ? (
          <AlertBanner tone="positive" message={feedback} onDismiss={() => setFeedback('')} />
        ) : null}
        {!indications.data ? (
          <ReadState error={indications.error} retry={indications.reload} />
        ) : indications.data.length ? (
          <ul className="space-y-2">
            {indications.data.map((item) => (
              <li
                key={item.id}
                className="rounded-md border border-divider bg-slate-50/70 p-3.5 text-sm"
              >
                <p className="text-xs font-semibold text-ink-muted">
                  {indicationLabels[item.category - 1]} · {formatDateTimeGmt6(item.createdAtUtc)}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-ink">{item.description}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">Sin indicaciones registradas.</p>
        )}

        {canAdd && creating ? (
          <form
            className="space-y-4 rounded-md border border-divider bg-slate-50/70 p-4"
            onSubmit={(event) => void submit(event)}
          >
            <FormField id="indication-category" label="Categoría">
              <select id="indication-category" name="category" className={INPUT_CLASS}>
                {indicationLabels.map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="indication-description" label="Descripción de la indicación" required>
              <textarea
                id="indication-description"
                className={INPUT_CLASS}
                name="description"
                rows={3}
                maxLength={4000}
                required
              />
            </FormField>
            {error ? <AlertBanner tone="critical" message={error} /> : null}
            <div className="flex flex-wrap gap-3">
              <button type="submit" className={BTN_PRIMARY} disabled={busy}>
                {busy ? 'Guardando...' : 'Guardar indicación'}
              </button>
              <button
                type="button"
                className={BTN_GHOST}
                disabled={busy}
                onClick={() => {
                  setCreating(false)
                  setError('')
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </SectionCard>
  )
}

function NotePanel({
  note,
  own,
  readOnly,
  encounterPath,
  onCancel,
  reload,
}: {
  note?: Note
  own: boolean
  readOnly: boolean
  encounterPath: string
  onCancel?: () => void
  reload: () => void
}) {
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(!note)
  const [confirmClose, setConfirmClose] = useState(false)

  if (note && (note.status === 2 || !own || readOnly || !editing)) {
    const filledFields = noteFields
      .filter(([name]) => Boolean(note[name]))
      .map(([name, label]) => ({
        label,
        value: <span className="whitespace-pre-wrap">{note[name]}</span>,
      }))
    return (
      <article className="space-y-3 rounded-md border border-divider bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">
            {note.status === 2 ? 'Nota cerrada' : 'Nota en borrador'} ·{' '}
            {formatDateTimeGmt6(note.createdAtUtc)}
          </h3>
          <StatusBadge
            tone={note.status === 2 ? 'positive' : 'warning'}
            label={note.status === 2 ? 'Cerrada' : 'Borrador'}
          />
        </div>
        {filledFields.length > 0 ? <KeyValueGrid items={filledFields} /> : null}
        {feedback ? (
          <AlertBanner tone="positive" message={feedback} onDismiss={() => setFeedback('')} />
        ) : null}
        {error ? (
          <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} />
        ) : null}
        {note.status === 2 ? (
          <ClinicalAddenda path={'clinical-notes/' + note.id} canAdd={own} />
        ) : own && !readOnly ? (
          <div className="flex flex-wrap gap-3 border-t border-divider pt-3">
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => {
                setError('')
                setFeedback('')
                setEditing(true)
              }}
            >
              Editar borrador
            </button>
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={busy}
              onClick={() => {
                setError('')
                setConfirmClose(true)
              }}
            >
              Cerrar nota
            </button>
          </div>
        ) : null}
        {note.status === 1 && own && !readOnly ? (
          <ConfirmDialog
            open={confirmClose}
            title="¿Cerrar nota de evolución?"
            description="Al cerrar la nota, su contenido quedará inmutable y solo podrá complementarse con adendas."
            confirmLabel="Confirmar cierre de nota"
            tone="primary"
            busy={busy}
            onCancel={() => setConfirmClose(false)}
            onConfirm={closeNote}
          />
        ) : null}
      </article>
    )
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const fields = Object.fromEntries(
      noteFields.map(([name]) => [name, String(data.get(name) ?? '').trim() || null]),
    )
    const notePath = 'clinical-notes/' + note?.id
    const expectedConcurrencyStamp = note?.concurrencyStamp
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      await writeClinical(note ? notePath : encounterPath + '/notes', note ? 'PUT' : 'POST', {
        ...fields,
        expectedConcurrencyStamp,
      })
      setEditing(false)
      setFeedback('Borrador guardado correctamente.')
      reload()
    } catch (failure) {
      setError(formatPreparationError(failure))
    } finally {
      setBusy(false)
    }
  }

  async function closeNote() {
    if (!note) return
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      await writeClinical(`clinical-notes/${note.id}/close`, 'POST', {
        expectedConcurrencyStamp: note.concurrencyStamp,
      })
      setConfirmClose(false)
      reload()
    } catch (failure) {
      setError(formatPreparationError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="space-y-4 rounded-md border border-divider bg-slate-50/70 p-4"
      onSubmit={(event) => void saveDraft(event)}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-ink">{note ? 'Editar nota en borrador' : 'Nueva nota'}</h3>
        <StatusBadge tone="warning" label="Borrador" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {noteFields.map(([name, label]) => (
          <FormField key={name} id={`note-${note?.id ?? 'new'}-${name}`} label={label}>
            <textarea
              id={`note-${note?.id ?? 'new'}-${name}`}
              className={INPUT_CLASS}
              name={name}
              rows={3}
              defaultValue={note?.[name] ?? ''}
              maxLength={8000}
            />
          </FormField>
        ))}
      </div>

      {feedback ? (
        <AlertBanner tone="positive" message={feedback} onDismiss={() => setFeedback('')} />
      ) : null}
      {error ? (
        <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} />
      ) : null}

      <div className="flex flex-wrap gap-3">
        <button type="submit" className={BTN_PRIMARY} disabled={busy}>
          {busy ? 'Guardando...' : 'Guardar borrador'}
        </button>
        {note || onCancel ? (
          <button
            type="button"
            className={BTN_GHOST}
            disabled={busy}
            onClick={() => {
              if (note) setEditing(false)
              onCancel?.()
            }}
          >
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  )
}

export function IntegratedOpenNotes() {
  const [page, setPage] = useState(1)
  const notes = useClinicalRead<Page<Note>>(`clinical-notes/open?page=${page}`)
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Seguimiento de borradores"
        title="Notas abiertas"
        description="Notas de evolución aún en borrador. Ábrelas para completarlas y cerrarlas de forma definitiva."
      />
      {!notes.data ? (
        <ReadState error={notes.error} retry={notes.reload} />
      ) : notes.data.items.length ? (
        <SectionCard>
          <div className="space-y-4">
            <ul className="space-y-2">
              {notes.data.items.map((note) => (
                <li
                  key={note.id}
                  className="rounded-md border border-divider bg-slate-50 px-4 py-3"
                >
                  <OpenNoteLink note={note} />
                </li>
              ))}
            </ul>
            <Pager page={notes.data} change={setPage} />
          </div>
        </SectionCard>
      ) : (
        <StateView
          mode="empty"
          title="Sin notas abiertas"
          message="Todas tus notas de evolución están cerradas."
        />
      )}
    </div>
  )
}

function OpenNoteLink({ note }: { note: Note }) {
  const encounter = useClinicalRead<Encounter>(`encounters/${note.encounterId}`)
  if (!encounter.data) return <ReadState error={encounter.error} retry={encounter.reload} />
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm font-bold text-ink">{encounter.data.reason}</p>
        <p className="font-mono text-xs text-ink-muted">{formatDateTimeGmt6(note.createdAtUtc)}</p>
      </div>
      <Link
        className={BTN_SECONDARY}
        to={`/clinical/records/${encounter.data.clinicalRecordId}/encounters/${note.encounterId}`}
      >
        Abrir atención
      </Link>
    </div>
  )
}
