import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import {
  AlertBanner,
  BTN_PRIMARY,
  BTN_SECONDARY,
  FormField,
  HeaderStatCard,
  INPUT_CLASS,
  PageHeader,
  PaginationBar,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { PlusIcon, SearchIcon, UserIcon, UsersIcon } from '../../design-system/Icons.tsx'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { StateView } from '../../design-system/StateView.tsx'
import { StatusBadge } from '../../design-system/StatusBadge.tsx'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { listVisiblePatients, writeClinical, type PatientSearchItem as Item } from '../../services/clinicalClient.ts'
import { createIdentityClient, type IdentityStaffMemberDto } from '../../services/identityClient.ts'
import { useClinicalRead } from '../clinical-care/clinicalRead.ts'
import { IntegratedStudies } from '../clinical-care/IntegratedStudies.tsx'
import { useLinkedSpecialists } from '../workspaces/useLinkedSpecialists.ts'

const api = createIdentityClient('')
const path = '/v1/patients'

const SEX_OPTIONS = ['Masculino', 'Femenino', 'Intersexual', 'No especificado'] as const
const MARITAL_OPTIONS = [
  'Soltería',
  'Matrimonio',
  'Unión libre',
  'Separación',
  'Divorcio',
  'Viudez',
  'Otro',
  'No especificado',
] as const

type Values = Record<string, string | number | null>
type Patient = Item & {
  givenNames?: string | null
  firstSurname?: string | null
  secondSurname?: string | null
  birthDate?: string | null
  curp?: string | null
  gender?: string | null
  occupation?: string | null
  phone?: string | null
  email?: string | null
  concurrencyStamp: string
  sex?: number | null
  maritalStatus?: number | null
  address?: Values | null
  emergencyContact?: Values | null
}
type DuplicateResult = { matches: Item[]; hasPossibleDuplicates: boolean; isInconclusive: boolean }

interface PatientFormState {
  givenNames: string
  firstSurname: string
  secondSurname: string
  birthDate: string
  curp: string
  sex: string
  gender: string
  maritalStatus: string
  occupation: string
  phone: string
  email: string
  addressStreet: string
  addressExteriorNumber: string
  addressInteriorNumber: string
  addressNeighborhood: string
  addressMunicipality: string
  addressState: string
  addressPostalCode: string
  addressCountry: string
  emergencyName: string
  emergencyRelationship: string
  emergencyPhone: string
}

function createInitialFormState(patient?: Patient): PatientFormState {
  return {
    givenNames: patient?.givenNames ?? '',
    firstSurname: patient?.firstSurname ?? '',
    secondSurname: patient?.secondSurname ?? '',
    birthDate: patient?.birthDate ?? '',
    curp: patient?.curp ?? '',
    sex: patient?.sex != null ? String(patient.sex) : '',
    gender: patient?.gender ?? '',
    maritalStatus: patient?.maritalStatus != null ? String(patient.maritalStatus) : '',
    occupation: patient?.occupation ?? '',
    phone: patient?.phone ?? '',
    email: patient?.email ?? '',
    addressStreet: String(patient?.address?.street ?? ''),
    addressExteriorNumber: String(patient?.address?.exteriorNumber ?? ''),
    addressInteriorNumber: String(patient?.address?.interiorNumber ?? ''),
    addressNeighborhood: String(patient?.address?.neighborhood ?? ''),
    addressMunicipality: String(patient?.address?.municipality ?? ''),
    addressState: String(patient?.address?.state ?? ''),
    addressPostalCode: String(patient?.address?.postalCode ?? ''),
    addressCountry: String(patient?.address?.country ?? ''),
    emergencyName: String(patient?.emergencyContact?.name ?? ''),
    emergencyRelationship: String(patient?.emergencyContact?.relationship ?? ''),
    emergencyPhone: String(patient?.emergencyContact?.phone ?? ''),
  }
}

function nullableTrim(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function buildGroup(record: Record<string, string>): Record<string, string | null> | null {
  const normalized = Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, nullableTrim(value)]),
  )
  return Object.values(normalized).some(Boolean) ? normalized : null
}

function json(method: string, payload: object, signal?: AbortSignal): RequestInit {
  return { method, body: JSON.stringify(payload), signal }
}

export function IntegratedPatientsPage() {
  const [searchInput, setSearchInput] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [specialistFilter, setSpecialistFilter] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const { currentUser, currentTenant } = useMockStore()

  const linkedSpecialists = useLinkedSpecialists(
    currentUser?.role === 'AUXILIAR' ? currentUser.id : undefined,
    currentTenant?.id,
  )
  const [adminSpecialists, setAdminSpecialists] = useState<Array<{ id: string; fullName: string }>>([])
  useEffect(() => {
    if (currentUser?.role !== 'ADMIN_CLINICA') return
    let active = true
    api
      .listStaff()
      .then((directory) => {
        if (!active) return
        setAdminSpecialists(
          directory.accounts
            .filter((a) => a.role === 'ESPECIALISTA' && a.active)
            .map((a) => ({ id: a.id, fullName: a.fullName })),
        )
      })
      .catch(() => {
        if (active) setAdminSpecialists([])
      })
    return () => {
      active = false
    }
  }, [currentUser?.role])
  const specialists =
    currentUser?.role === 'ADMIN_CLINICA' ? adminSpecialists : (linkedSpecialists?.specialists ?? [])

  const requestKey = [debouncedQuery, specialistFilter, page, revision].join(':')
  const [state, setState] = useState<{
    key: string
    items: Item[]
    totalCount: number
    page: number
    pageSize: number
    error?: string
  }>()
  const activeResult = state?.key === requestKey ? state : undefined
  const loading = !activeResult

  const canRegister =
    currentUser?.role === 'ADMIN_CLINICA' || Boolean(currentUser?.permissions.canRegisterPatients)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    listVisiblePatients(
      { q: debouncedQuery, specialistId: specialistFilter || undefined, page, pageSize: 10 },
      controller.signal,
    )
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
  }, [debouncedQuery, specialistFilter, page, requestKey])

  const currentYear = new Date().getFullYear()

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Clínica' }, { label: 'Pacientes' }]}
        icon={<UsersIcon className="h-5 w-5" />}
        title="Pacientes"
        description="Consulta directamente los pacientes dentro de tu ámbito autorizado o filtra en vivo por nombre, código o especialista."
        stats={
          <>
            <HeaderStatCard
              icon={<UsersIcon className="h-5 w-5" />}
              label="Pacientes en ámbito"
              value={activeResult ? activeResult.totalCount : '—'}
              tone="teal"
            />
            {currentUser?.role === 'AUXILIAR' ? (
              <HeaderStatCard
                icon={<UserIcon className="h-5 w-5" />}
                label="Especialistas asignados"
                value={linkedSpecialists?.specialists ? linkedSpecialists.specialists.length : '—'}
                tone="blue"
              />
            ) : null}
          </>
        }
      />

      <SectionCard
        title="Listado de pacientes"
        description="Mostrando hasta 10 pacientes por página dentro de tu ámbito vigente."
        actions={
          canRegister ? (
            <Link to="/admin/patients/new" className={BTN_PRIMARY}>
              <PlusIcon className="h-4 w-4" />
              <span>Registrar paciente</span>
            </Link>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
            <FormField
              id="patients-search-input"
              label="Filtrar por nombre o código"
              hint="Escribe para filtrar en vivo por nombre, apellidos o código de paciente (ej. PAC-000001)."
            >
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1">
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="patients-search-input"
                    type="search"
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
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

            {specialists.length > 0 ? (
              <FormField id="patients-specialist-filter" label="Especialista vinculado">
                <select
                  id="patients-specialist-filter"
                  value={specialistFilter}
                  onChange={(event) => {
                    setSpecialistFilter(event.target.value)
                    setPage(1)
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">Todos los especialistas</option>
                  {specialists.map((spec) => (
                    <option key={spec.id} value={spec.id}>
                      {spec.fullName}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : null}
          </div>

          {activeResult?.error ? (
            <StateView
              mode="error"
              title="No fue posible consultar los pacientes"
              message={activeResult.error}
              onRetry={() => setRevision((r) => r + 1)}
            />
          ) : loading ? (
            <StateView
              mode="loading"
              title="Cargando pacientes..."
              message="Consultando pacientes dentro de tu ámbito autorizado."
            />
          ) : activeResult.items.length === 0 ? (
            <StateView
              mode="empty"
              title={debouncedQuery ? 'Sin coincidencias' : 'Sin pacientes en tu ámbito'}
              message={
                debouncedQuery
                  ? `No se encontraron pacientes para «${debouncedQuery}».`
                  : 'Aún no hay pacientes registrados o vinculados a tu ámbito.'
              }
              action={
                canRegister ? (
                  <Link to="/admin/patients/new" className={BTN_PRIMARY}>
                    Registrar paciente
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-4">
              <div className="table-wrapper rounded-lg border border-divider bg-surface">
                <table className="vital-table">
                  <caption className="sr-only">Listado de pacientes autorizados</caption>
                  <thead>
                    <tr>
                      <th scope="col">Código</th>
                      <th scope="col">Paciente</th>
                      <th scope="col">Edad</th>
                      <th scope="col" className="text-right">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeResult.items.map((item) => {
                      const approxAge = Math.max(0, currentYear - item.birthYear)
                      return (
                        <tr key={item.patientId}>
                          <th scope="row" className="text-left font-mono text-xs font-semibold text-clinical">
                            {item.patientCode}
                          </th>
                          <td data-label="Paciente">
                            <div className="flex items-center gap-2.5">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-divider bg-slate-100 text-ink-muted">
                                <UserIcon className="h-4 w-4" />
                              </span>
                              <span className="font-semibold text-ink">{item.fullName}</span>
                            </div>
                          </td>
                          <td data-label="Edad" className="text-xs text-ink-muted">
                            {approxAge} años ({item.birthYear})
                          </td>
                          <td data-label="Acciones">
                            <div className="flex flex-wrap justify-end gap-2">
                              {currentUser?.role === 'AUXILIAR' ? (
                                <Link
                                  to={`/admin/patients/${item.patientId}/triage`}
                                  className={BTN_SECONDARY}
                                >
                                  Preparación
                                </Link>
                              ) : null}
                              <Link to={`/admin/patients/${item.patientId}`} className={BTN_PRIMARY}>
                                Abrir ficha
                              </Link>
                            </div>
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
                noun="pacientes"
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  )
}

export function IntegratedPatientDetailPage() {
  const { id } = useParams()
  const { currentUser } = useMockStore()
  const [patient, setPatient] = useState<Patient>()
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [auxTab, setAuxTab] = useState<'ficha' | 'estudios'>('ficha')

  useEffect(() => {
    const controller = new AbortController()
    api
      .requestWithAutoRefresh<Patient>(`${path}/${id}`, { signal: controller.signal })
      .then(setPatient)
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message)
      })
    return () => controller.abort()
  }, [id, reloadKey])

  if (error) {
    return (
      <StateView
        mode="error"
        title="No fue posible cargar la ficha del paciente"
        message={error}
        onRetry={() => {
          setError('')
          setReloadKey((value) => value + 1)
        }}
      />
    )
  }

  if (!patient || patient.patientId !== id) {
    return (
      <StateView
        mode="loading"
        title="Cargando ficha administrativa..."
        message="Obteniendo los datos vigentes del paciente."
      />
    )
  }

  if (currentUser?.role === 'AUXILIAR') {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow={`Ficha administrativa · ${patient.patientCode}`}
          title={patient.fullName}
          description="Consulta o actualiza los datos administrativos del paciente, prepara signos vitales o descarga estudios PDF."
          actions={
            <div className="flex flex-wrap gap-2">
              <Link to="/admin/patients" className={BTN_SECONDARY}>
                ← Volver a Pacientes
              </Link>
              <Link to={`/admin/patients/${id}/triage`} className={BTN_PRIMARY}>
                Preparación preliminar
              </Link>
            </div>
          }
        />

        <div className="vital-tablist" role="tablist" aria-label="Secciones de la ficha del paciente">
          <button
            type="button"
            role="tab"
            aria-selected={auxTab === 'ficha'}
            className="vital-tab"
            onClick={() => setAuxTab('ficha')}
          >
            Ficha administrativa
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={auxTab === 'estudios'}
            className="vital-tab"
            onClick={() => setAuxTab('estudios')}
          >
            Estudios PDF
          </button>
        </div>

        {auxTab === 'ficha' ? (
          <IntegratedPatientForm
            patient={patient}
            onUpdate={setPatient}
            cancelTo={null}
            hideHeader
          />
        ) : (
          <IntegratedStudies
            key={patient.clinicalRecordId}
            patientId={patient.patientId}
            recordId={patient.clinicalRecordId}
          />
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <IntegratedPatientForm patient={patient} onUpdate={setPatient} />

      {currentUser?.role === 'ADMIN_CLINICA' ? (
        <PrimaryAssignment key={patient.clinicalRecordId} recordId={patient.clinicalRecordId} />
      ) : null}
    </div>
  )
}

type Assignment = {
  id: string
  specialistAccountId: string
  isActive: boolean
  assignedAtUtc: string
  endedAtUtc: string | null
}

function PrimaryAssignment({ recordId }: { recordId: string }) {
  const recordPath = `/v1/clinical-records/${recordId}`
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
          recordPath,
          { signal: controller.signal },
        )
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
      const result = await api.requestWithAutoRefresh<Assignment>(
        `${recordPath}/primary-assignment`,
        json(primary ? 'PUT' : 'POST', {
          specialistAccountId,
          ...(primary ? { expectedActiveAssignmentId: primary.id } : {}),
        }),
      )
      setPrimary(result)
    } catch (failure) {
      setError((failure as Error).message)
      refresh((value) => value + 1)
    } finally {
      setBusy(false)
    }
  }

  const currentSpecialistName = primary
    ? specialists.find((account) => account.id === primary.specialistAccountId)?.fullName ??
      'Especialista con asignación vigente'
    : null

  return (
    <SectionCard
      title="Responsable principal del expediente"
      description="El paciente requiere un especialista responsable asignado para poder programar citas."
      actions={
        primary !== undefined ? (
          <button
            type="button"
            className={BTN_SECONDARY}
            aria-expanded={displayHistory}
            onClick={() => setDisplayHistory((value) => !value)}
          >
            {displayHistory ? 'Ocultar asignaciones' : 'Ver historial y tratantes'}
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {error ? <AlertBanner tone="critical" message={error} /> : null}

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-ink">Estado actual:</span>
          {primary === undefined ? (
            <span className="text-ink-muted">Consultando asignación...</span>
          ) : primary === null ? (
            <StatusBadge tone="warning" label="Pendiente de asignación" />
          ) : (
            <>
              <StatusBadge tone="positive" label="Asignado" />
              <span className="font-semibold text-ink">{currentSpecialistName}</span>
            </>
          )}
        </div>

        {primary !== undefined ? (
          <form
            key={primary?.id ?? 'none'}
            onSubmit={(event) => void assign(event)}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <FormField
                id="primary-assignment-specialist"
                label={primary ? 'Nuevo responsable principal' : 'Especialista responsable'}
                required
              >
                <select
                  id="primary-assignment-specialist"
                  name="specialist"
                  defaultValue=""
                  required
                  className={INPUT_CLASS}
                >
                  <option value="">Selecciona un especialista</option>
                  {specialists
                    .filter(
                      (account) =>
                        account.active &&
                        account.role === 'ESPECIALISTA' &&
                        account.id !== primary?.specialistAccountId,
                    )
                    .map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.fullName}
                      </option>
                    ))}
                </select>
              </FormField>
            </div>
            <button type="submit" disabled={busy} className={BTN_PRIMARY}>
              {primary ? 'Reasignar responsable' : 'Asignar responsable'}
            </button>
          </form>
        ) : null}

        {displayHistory ? (
          <AssignmentHistory
            key={primary?.id ?? 'unassigned'}
            recordId={recordId}
            specialists={specialists}
            primaryId={primary?.specialistAccountId}
          />
        ) : null}
      </div>
    </SectionCard>
  )
}

function AssignmentHistory({
  recordId,
  specialists,
  primaryId,
}: {
  recordId: string
  specialists: IdentityStaffMemberDto[]
  primaryId?: string
}) {
  const basePath = `clinical-records/${recordId}/`
  const primary = useClinicalRead<{ assignments: Assignment[] }>(`${basePath}assignment-history`)
  const treating = useClinicalRead<{ assignments: Assignment[] }>(`${basePath}treating-specialists`)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function change(assignment?: Assignment, target?: FormDataEntryValue | null) {
    setBusy(true)
    setError('')
    try {
      await writeClinical(
        `${basePath}treating-specialists${assignment ? `/${assignment.id}/end` : ''}`,
        'POST',
        assignment ? {} : { specialistAccountId: target },
      )
      treating.reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function renderAssignmentSummary(assignment: Assignment) {
    const name =
      specialists.find((account) => account.id === assignment.specialistAccountId)?.fullName ??
      'Especialista histórico'
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-ink">{name}</span>
        <span className="font-mono text-xs text-ink-muted">
          {formatDateTimeGmt6(assignment.assignedAtUtc)}
        </span>
        <StatusBadge
          tone={assignment.isActive ? 'positive' : 'neutral'}
          label={
            assignment.isActive
              ? 'Vigente'
              : `Finalizada${assignment.endedAtUtc ? ` el ${formatDateTimeGmt6(assignment.endedAtUtc)}` : ''}`
          }
        />
      </div>
    )
  }

  const eligible = specialists.filter(
    (account) =>
      account.active &&
      account.role === 'ESPECIALISTA' &&
      account.id !== primaryId &&
      !treating.data?.assignments.some(
        (assignment) => assignment.isActive && assignment.specialistAccountId === account.id,
      ),
  )

  return (
    <div className="space-y-4 border-t border-divider pt-4">
      <div>
        <h3 className="text-sm font-bold text-ink">Historial de responsables principales</h3>
        {primary.error ? (
          <AlertBanner tone="critical" message={primary.error} />
        ) : primary.data ? (
          primary.data.assignments.length ? (
            <ul className="mt-2 space-y-2">
              {primary.data.assignments.map((assignment) => (
                <li
                  key={assignment.id}
                  className="rounded-md border border-divider bg-slate-50 px-3 py-2"
                >
                  {renderAssignmentSummary(assignment)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-ink-muted">Sin asignaciones registradas.</p>
          )
        ) : (
          <p role="status" className="mt-1 text-xs text-ink-muted">
            Consultando responsables...
          </p>
        )}
      </div>

      <div>
        <h3 className="text-sm font-bold text-ink">Tratantes adicionales</h3>
        {treating.error ? (
          <AlertBanner tone="critical" message={treating.error} />
        ) : treating.data ? (
          treating.data.assignments.length ? (
            <ul className="mt-2 space-y-2">
              {treating.data.assignments.map((assignment) => (
                <li
                  key={assignment.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3 py-2"
                >
                  {renderAssignmentSummary(assignment)}
                  {assignment.isActive ? (
                    <button
                      type="button"
                      className={BTN_SECONDARY}
                      disabled={busy}
                      onClick={() => void change(assignment)}
                    >
                      Finalizar vínculo
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-ink-muted">Sin tratantes adicionales.</p>
          )
        ) : (
          <p role="status" className="mt-1 text-xs text-ink-muted">
            Consultando tratantes...
          </p>
        )}
      </div>

      {error ? <AlertBanner tone="critical" message={error} /> : null}

      {treating.data && eligible.length > 0 ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void change(undefined, new FormData(event.currentTarget).get('specialist'))
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <FormField id="treating-specialist-select" label="Agregar tratante adicional" required>
              <select
                id="treating-specialist-select"
                name="specialist"
                required
                defaultValue=""
                className={INPUT_CLASS}
              >
                <option value="">Selecciona un especialista</option>
                {eligible.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.fullName}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <button type="submit" className={BTN_SECONDARY} disabled={busy}>
            Vincular tratante
          </button>
        </form>
      ) : null}
    </div>
  )
}

function AuxiliaryInitialAssignment({
  recordId,
  onAssigned,
}: {
  recordId: string
  onAssigned: () => void
}) {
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
      await writeClinical(`clinical-records/${recordId}/primary-assignment`, 'POST', {
        specialistAccountId,
      })
      onAssigned()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!links) {
    return (
      <p role="status" className="text-sm text-ink-muted">
        Consultando especialistas vinculados...
      </p>
    )
  }
  if (links.error) return <AlertBanner tone="critical" message={links.error} />
  if (!links.specialists?.length) {
    return (
      <AlertBanner
        tone="warning"
        message="No tienes especialistas vinculados activos para asignar un responsable inicial."
      />
    )
  }

  return (
    <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => void assign(event)}>
      <div className="flex-1">
        <FormField
          id="aux-initial-specialist"
          label="Especialista responsable inicial"
          required
          hint="El paciente requiere un responsable asignado antes de programar su primera cita."
        >
          <select id="aux-initial-specialist" name="specialist" required defaultValue="" className={INPUT_CLASS}>
            <option value="">Selecciona un especialista</option>
            {links.specialists.map((item) => (
              <option value={item.id} key={item.id}>
                {item.fullName}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <button type="submit" className={BTN_PRIMARY} disabled={busy}>
        {busy ? 'Asignando...' : 'Asignar responsable inicial'}
      </button>
      {error ? <AlertBanner tone="critical" message={error} /> : null}
    </form>
  )
}

export function IntegratedPatientForm({
  patient,
  onUpdate,
  cancelTo = '/admin/patients',
  hideHeader = false,
}: {
  patient?: Patient
  onUpdate?: (patient: Patient) => void
  cancelTo?: string | null
  hideHeader?: boolean
}) {
  const { currentUser, currentTenant } = useMockStore()
  const linkedSpecialists = useLinkedSpecialists(
    !patient && currentUser?.role === 'AUXILIAR' ? currentUser.id : undefined,
    currentTenant?.id,
  )
  const [adminSpecialists, setAdminSpecialists] = useState<Array<{ id: string; fullName: string }>>([])
  useEffect(() => {
    if (patient || currentUser?.role !== 'ADMIN_CLINICA') return
    let active = true
    api
      .listStaff()
      .then((directory) => {
        if (!active) return
        setAdminSpecialists(
          directory.accounts
            .filter((a) => a.role === 'ESPECIALISTA' && a.active)
            .map((a) => ({ id: a.id, fullName: a.fullName })),
        )
      })
      .catch(() => {
        if (active) setAdminSpecialists([])
      })
    return () => {
      active = false
    }
  }, [patient, currentUser?.role])
  const specialists =
    currentUser?.role === 'ADMIN_CLINICA' ? adminSpecialists : (linkedSpecialists?.specialists ?? [])
  const [form, setForm] = useState<PatientFormState>(() => createInitialFormState(patient))
  const [selectedSpecialistId, setSelectedSpecialistId] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{ givenNames?: string; birthDate?: string }>({})
  const [auxiliaryAssigned, markAuxiliaryAssigned] = useState(false)
  const [stored, setStored] = useState<Item>()
  const [confirmation, setConfirmation] = useState<{ input: string; result: DuplicateResult }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const givenNamesRef = useRef<HTMLInputElement>(null)
  const birthDateRef = useRef<HTMLInputElement>(null)
  const duplicateAlertRef = useRef<HTMLDivElement>(null)

  const updateField = <K extends keyof PatientFormState>(key: K, value: PatientFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setConfirmation(undefined)
    if (key === 'givenNames' && fieldErrors.givenNames) {
      setFieldErrors((prev) => ({ ...prev, givenNames: undefined }))
    }
    if (key === 'birthDate' && fieldErrors.birthDate) {
      setFieldErrors((prev) => ({ ...prev, birthDate: undefined }))
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSaved(false)

    const nextFieldErrors: { givenNames?: string; birthDate?: string } = {}
    if (!form.givenNames.trim()) {
      nextFieldErrors.givenNames = 'Ingresa el nombre o los nombres del paciente.'
    }
    if (!form.birthDate.trim()) {
      nextFieldErrors.birthDate = 'Selecciona la fecha de nacimiento del paciente.'
    }

    if (nextFieldErrors.givenNames || nextFieldErrors.birthDate) {
      setFieldErrors(nextFieldErrors)
      if (nextFieldErrors.givenNames) {
        givenNamesRef.current?.focus()
      } else {
        birthDateRef.current?.focus()
      }
      return
    }

    setFieldErrors({})

    const input = {
      givenNames: nullableTrim(form.givenNames),
      firstSurname: nullableTrim(form.firstSurname),
      secondSurname: nullableTrim(form.secondSurname),
      birthDate: nullableTrim(form.birthDate),
      curp: nullableTrim(form.curp),
      gender: nullableTrim(form.gender),
      occupation: nullableTrim(form.occupation),
      phone: nullableTrim(form.phone),
      email: nullableTrim(form.email),
      sex: form.sex ? Number(form.sex) : null,
      maritalStatus: form.maritalStatus ? Number(form.maritalStatus) : null,
      address: buildGroup({
        street: form.addressStreet,
        exteriorNumber: form.addressExteriorNumber,
        interiorNumber: form.addressInteriorNumber,
        neighborhood: form.addressNeighborhood,
        municipality: form.addressMunicipality,
        state: form.addressState,
        postalCode: form.addressPostalCode,
        country: form.addressCountry,
      }),
      emergencyContact: buildGroup({
        name: form.emergencyName,
        relationship: form.emergencyRelationship,
        phone: form.emergencyPhone,
      }),
    }

    setBusy(true)
    try {
      if (patient) {
        const updated = await api.requestWithAutoRefresh<Patient>(
          `${path}/${patient.patientId}`,
          json('PUT', {
            ...input,
            expectedConcurrencyStamp: patient.concurrencyStamp,
          }),
        )
        onUpdate?.(updated)
        setForm(createInitialFormState(updated))
        setSaved(true)
        return
      }

      const serialized = JSON.stringify(input)
      if (confirmation?.input !== serialized) {
        const checked = await api.requestWithAutoRefresh<DuplicateResult>(
          `${path}/duplicate-check`,
          json('POST', {
            givenNames: input.givenNames,
            firstSurname: input.firstSurname,
            secondSurname: input.secondSurname,
            birthDate: input.birthDate,
          }),
        )
        if (checked.hasPossibleDuplicates || checked.isInconclusive) {
          setConfirmation({ input: serialized, result: checked })
          window.setTimeout(() => duplicateAlertRef.current?.focus(), 0)
          return
        }
      }

      const created = await api.requestWithAutoRefresh<Item>(path, json('POST', input))
      if (selectedSpecialistId) {
        try {
          await writeClinical(
            `clinical-records/${created.clinicalRecordId}/primary-assignment`,
            'POST',
            { specialistAccountId: selectedSpecialistId },
          )
          markAuxiliaryAssigned(true)
        } catch (assignErr) {
          setError(
            `Paciente registrado (${created.patientCode}), pero no se pudo asignar al especialista: ${(assignErr as Error).message}`,
          )
        }
      }
      setStored(created)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (stored) {
    const canOpenAdminDetail = currentUser?.role === 'ADMIN_CLINICA' || auxiliaryAssigned
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Alta de paciente completada"
          title="Paciente registrado"
          description="El registro administrativo y el expediente clínico fueron creados correctamente."
          actions={
            <Link to="/admin/patients" className={BTN_SECONDARY}>
              Volver a pacientes
            </Link>
          }
        />

        <SectionCard title="Resumen del registro">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Código de paciente
              </p>
              <p className="font-mono text-2xl font-bold text-clinical">{stored.patientCode}</p>
              <p className="text-base font-semibold text-ink">{stored.fullName}</p>
            </div>
            <StatusBadge
              tone={auxiliaryAssigned ? 'positive' : 'warning'}
              label={
                auxiliaryAssigned ? 'Responsable principal asignado' : 'Pendiente de asignación'
              }
            />
          </div>

          <div className="mt-5 flex flex-wrap gap-3 border-t border-divider pt-4">
            {canOpenAdminDetail ? (
              <Link to={`/admin/patients/${stored.patientId}`} className={BTN_PRIMARY}>
                Abrir ficha administrativa
              </Link>
            ) : null}
            {currentUser?.role === 'ESPECIALISTA' ? (
              <Link to={`/clinical/records/${stored.clinicalRecordId}`} className={BTN_PRIMARY}>
                Abrir expediente clínico
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setStored(undefined)
                setForm(createInitialFormState())
                setSelectedSpecialistId('')
                setConfirmation(undefined)
                markAuxiliaryAssigned(false)
                setError('')
                setSaved(false)
              }}
              className={BTN_SECONDARY}
            >
              Registrar otro paciente
            </button>
          </div>
        </SectionCard>

        {!auxiliaryAssigned &&
        currentUser?.role === 'AUXILIAR' &&
        currentUser.permissions.canAssignInitialPrimary ? (
          <SectionCard
            title="Asignación de responsable principal"
            description="Paso opcional inmediato: asigna un especialista vinculado para habilitar la programación de citas."
          >
            <AuxiliaryInitialAssignment
              recordId={stored.clinicalRecordId}
              onAssigned={() => markAuxiliaryAssigned(true)}
            />
          </SectionCard>
        ) : null}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {!hideHeader ? (
        <PageHeader
          eyebrow={patient ? 'Ficha administrativa' : 'Nuevo registro'}
          title={patient ? 'Ficha administrativa del paciente' : 'Registrar paciente y expediente'}
          description={
            patient
              ? `Código ${patient.patientCode} · ${patient.fullName}`
              : 'Captura los datos administrativos del paciente. Al guardar se creará su expediente clínico.'
          }
          actions={
            <Link to="/admin/patients" className={BTN_SECONDARY}>
              Volver a pacientes
            </Link>
          }
        />
      ) : null}

      {error ? <AlertBanner tone="critical" title="No se pudo guardar" message={error} /> : null}
      {saved ? (
        <AlertBanner tone="positive" message="Ficha administrativa guardada correctamente." />
      ) : null}

      {confirmation ? (
        <div
          ref={duplicateAlertRef}
          tabIndex={-1}
          role="alert"
          className="space-y-3 rounded-lg border border-amber-300 bg-warning-bg p-5 text-warning-ink focus:outline-none"
        >
          <div>
            <h2 className="text-base font-bold">
              {confirmation.result.isInconclusive
                ? 'No fue posible completar la verificación automática de duplicados'
                : 'Se encontraron pacientes con datos similares'}
            </h2>
            <p className="mt-1 text-sm">
              {confirmation.result.isInconclusive
                ? 'Verifica manualmente si el paciente ya existe antes de confirmar un nuevo expediente.'
                : 'Revisa las coincidencias encontradas para evitar duplicar expedientes, o confirma si se trata de una persona distinta.'}
            </p>
          </div>

          {confirmation.result.matches.length > 0 ? (
            <ul className="space-y-2">
              {confirmation.result.matches.map((match) => (
                <li
                  key={match.patientId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-surface px-3 py-2 text-sm text-ink"
                >
                  <div>
                    <span className="font-mono text-xs font-semibold text-clinical">
                      {match.patientCode}
                    </span>{' '}
                    <span className="font-semibold">{match.fullName}</span>{' '}
                    <span className="text-xs text-ink-muted">({match.birthYear})</span>
                  </div>
                  <Link
                    to={`/admin/patients/${match.patientId}`}
                    className="text-xs font-semibold text-clinical underline hover:text-clinical-hover"
                  >
                    Revisar ficha existente
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setConfirmation(undefined)
                givenNamesRef.current?.focus()
              }}
              className={BTN_SECONDARY}
            >
              Revisar y editar datos
            </button>
          </div>
        </div>
      ) : null}

      <p className="text-xs text-ink-muted">
        Los campos marcados con <span className="font-bold text-critical-ink">*</span> son
        obligatorios para registrar al paciente (Nombres y Fecha de nacimiento).
      </p>

      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-6">
        <SectionCard
          title="Datos personales"
          description="Información básica de identificación del paciente."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="patient-given-names"
              label="Nombres"
              required
              error={fieldErrors.givenNames}
            >
              <input
                ref={givenNamesRef}
                id="patient-given-names"
                name="givenNames"
                type="text"
                required
                aria-invalid={Boolean(fieldErrors.givenNames)}
                value={form.givenNames}
                onChange={(e) => updateField('givenNames', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-first-surname" label="Primer apellido">
              <input
                id="patient-first-surname"
                name="firstSurname"
                type="text"
                value={form.firstSurname}
                onChange={(e) => updateField('firstSurname', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-second-surname" label="Segundo apellido">
              <input
                id="patient-second-surname"
                name="secondSurname"
                type="text"
                value={form.secondSurname}
                onChange={(e) => updateField('secondSurname', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField
              id="patient-birth-date"
              label="Fecha de nacimiento"
              required
              error={fieldErrors.birthDate}
            >
              <input
                ref={birthDateRef}
                id="patient-birth-date"
                name="birthDate"
                type="date"
                required
                aria-invalid={Boolean(fieldErrors.birthDate)}
                value={form.birthDate}
                onChange={(e) => updateField('birthDate', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-curp" label="CURP" hint="Opcional · 18 caracteres.">
              <input
                id="patient-curp"
                name="curp"
                type="text"
                value={form.curp}
                onChange={(e) => updateField('curp', e.target.value)}
                className={`${INPUT_CLASS} font-mono uppercase`}
              />
            </FormField>

            <FormField id="patient-sex" label="Sexo">
              <select
                id="patient-sex"
                name="sex"
                value={form.sex}
                onChange={(e) => updateField('sex', e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Sin indicar</option>
                {SEX_OPTIONS.map((label, i) => (
                  <option key={label} value={i + 1}>
                    {label}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField id="patient-gender" label="Género">
              <input
                id="patient-gender"
                name="gender"
                type="text"
                value={form.gender}
                onChange={(e) => updateField('gender', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-marital-status" label="Estado civil">
              <select
                id="patient-marital-status"
                name="maritalStatus"
                value={form.maritalStatus}
                onChange={(e) => updateField('maritalStatus', e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Sin indicar</option>
                {MARITAL_OPTIONS.map((label, i) => (
                  <option key={label} value={i + 1}>
                    {label}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField id="patient-occupation" label="Ocupación">
              <input
                id="patient-occupation"
                name="occupation"
                type="text"
                value={form.occupation}
                onChange={(e) => updateField('occupation', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>
          </div>
        </SectionCard>

        <SectionCard title="Contacto" description="Medios de comunicación administrativa con el paciente.">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="patient-phone" label="Teléfono">
              <input
                id="patient-phone"
                name="phone"
                type="tel"
                value={form.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-email" label="Correo electrónico">
              <input
                id="patient-email"
                name="email"
                type="email"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>
          </div>
        </SectionCard>

        <SectionCard title="Domicilio" description="Dirección actual de residencia (opcional).">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="patient-address-street" label="Calle">
              <input
                id="patient-address-street"
                name="address.street"
                type="text"
                value={form.addressStreet}
                onChange={(e) => updateField('addressStreet', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <div className="grid gap-4 grid-cols-2">
              <FormField id="patient-address-ext" label="Número exterior">
                <input
                  id="patient-address-ext"
                  name="address.exteriorNumber"
                  type="text"
                  value={form.addressExteriorNumber}
                  onChange={(e) => updateField('addressExteriorNumber', e.target.value)}
                  className={INPUT_CLASS}
                />
              </FormField>

              <FormField id="patient-address-int" label="Número interior">
                <input
                  id="patient-address-int"
                  name="address.interiorNumber"
                  type="text"
                  value={form.addressInteriorNumber}
                  onChange={(e) => updateField('addressInteriorNumber', e.target.value)}
                  className={INPUT_CLASS}
                />
              </FormField>
            </div>

            <FormField id="patient-address-neighborhood" label="Colonia">
              <input
                id="patient-address-neighborhood"
                name="address.neighborhood"
                type="text"
                value={form.addressNeighborhood}
                onChange={(e) => updateField('addressNeighborhood', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-address-municipality" label="Municipio o alcaldía">
              <input
                id="patient-address-municipality"
                name="address.municipality"
                type="text"
                value={form.addressMunicipality}
                onChange={(e) => updateField('addressMunicipality', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-address-state" label="Estado">
              <input
                id="patient-address-state"
                name="address.state"
                type="text"
                value={form.addressState}
                onChange={(e) => updateField('addressState', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-address-postal" label="Código postal">
              <input
                id="patient-address-postal"
                name="address.postalCode"
                type="text"
                value={form.addressPostalCode}
                onChange={(e) => updateField('addressPostalCode', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-address-country" label="País">
              <input
                id="patient-address-country"
                name="address.country"
                type="text"
                value={form.addressCountry}
                onChange={(e) => updateField('addressCountry', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>
          </div>
        </SectionCard>

        <SectionCard
          title="Contacto de emergencia"
          description="Persona de referencia en caso de urgencia administrativa o clínica."
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField id="patient-emergency-name" label="Nombre">
              <input
                id="patient-emergency-name"
                name="emergency.name"
                type="text"
                value={form.emergencyName}
                onChange={(e) => updateField('emergencyName', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-emergency-relationship" label="Parentesco">
              <input
                id="patient-emergency-relationship"
                name="emergency.relationship"
                type="text"
                value={form.emergencyRelationship}
                onChange={(e) => updateField('emergencyRelationship', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField id="patient-emergency-phone" label="Teléfono">
              <input
                id="patient-emergency-phone"
                name="emergency.phone"
                type="tel"
                value={form.emergencyPhone}
                onChange={(e) => updateField('emergencyPhone', e.target.value)}
                className={INPUT_CLASS}
              />
            </FormField>
          </div>
        </SectionCard>

        {!patient && specialists.length > 0 ? (
          <SectionCard
            title="Especialista responsable (opcional)"
            description="Si seleccionas un especialista ahora, el expediente quedará vinculado de inmediato."
          >
            <FormField id="patient-initial-specialist" label="Especialista principal">
              <select
                id="patient-initial-specialist"
                value={selectedSpecialistId}
                onChange={(e) => setSelectedSpecialistId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Asignar después</option>
                {specialists.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </FormField>
          </SectionCard>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {cancelTo ? (
            <Link to={cancelTo} className={BTN_SECONDARY}>
              Cancelar
            </Link>
          ) : null}
          <button type="submit" disabled={busy} className={BTN_PRIMARY}>
            {busy
              ? 'Guardando...'
              : patient
                ? 'Guardar ficha'
                : confirmation
                  ? 'Confirmar y registrar de todos modos'
                  : 'Registrar paciente'}
          </button>
        </div>
      </form>
    </div>
  )
}
