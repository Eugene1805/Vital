import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { DEV_TOOLS_ENABLED } from '../../config/devTools.ts'
import { formatDateTimeGmt6, nowGmt6Iso, todayGmt6Date } from '../../design-system/gmt6.ts'
import {
  AlertBanner,
  BTN_PRIMARY,
  BTN_SECONDARY,
  ConfirmDialog,
  INPUT_CLASS,
  TableActionMenu,
} from '../../design-system/FormPrimitives.tsx'
import { ModalDialog } from '../../design-system/ModalDialog.tsx'
import { StateView, type DataViewMode } from '../../design-system/StateView.tsx'
import { StatusBadge, type BadgeTone } from '../../design-system/StatusBadge.tsx'
import type { AppointmentStatus } from '../../domain/types.ts'
import {
  ALLOWED_APPOINTMENT_TRANSITIONS,
  canTransitionAppointmentStatus,
} from '../../guards/clinicalFlow.ts'
import { getActiveGrantForOperation, isInAuxiliaryOrdinaryScope } from '../../guards/objectAccess.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { integratedProfile } from '../../services/integratedProfile.ts'
import { getPatientIdentity, type PatientSearchItem } from '../../services/clinicalClient.ts'
import { PatientPicker } from '../patients-access/PatientPicker.tsx'
import { useLinkedSpecialists } from '../workspaces/useLinkedSpecialists.ts'
import {
  AgendaApiError,
  createAgendaClient,
  isSameSpecialistBff,
  resolveActiveSpecialistsBff,
  resolvePatientDisplayBff,
  resolveSpecialistDisplayBff,
  type AgendaAppointmentDetailDto,
  type AgendaAppointmentDto,
  type AgendaSpecialistAvailabilityDto,
} from '../../services/agendaClient.ts'

function aptStatusTone(status: AppointmentStatus): BadgeTone {
  switch (status) {
    case 'PROGRAMADA':
      return 'scheduled'
    case 'CONFIRMADA':
      return 'confirmed'
    case 'EN_CURSO':
      return 'info'
    case 'COMPLETADA':
      return 'positive'
    case 'NO_ASISTIO':
      return 'warning'
    case 'CANCELADA':
      return 'critical'
  }
}

const HISTORY_EVENT_LABELS: Record<string, string> = {
  CREATED: 'Cita programada',
  RESCHEDULED: 'Cita reprogramada',
  STATUS_CHANGED: 'Cambio de estado',
}

function formatHistoryNote(note: string | null | undefined): string {
  if (!note) return ''
  return note.replace(/\s*\(CU-\d+\)\.?/gi, '').trim()
}

const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  PROGRAMADA: 'Programada',
  CONFIRMADA: 'Confirmada',
  EN_CURSO: 'En curso',
  COMPLETADA: 'Completada',
  CANCELADA: 'Cancelada',
  NO_ASISTIO: 'Inasistencia',
}

const APPOINTMENT_ACTION_LABELS: Record<AppointmentStatus, string> = {
  PROGRAMADA: 'Programar',
  CONFIRMADA: 'Confirmar cita',
  EN_CURSO: 'Marcar en curso',
  COMPLETADA: 'Completar cita',
  CANCELADA: 'Cancelar cita',
  NO_ASISTIO: 'Marcar inasistencia',
}

function nextMondayGmt6(): string {
  const [y, m, d] = todayGmt6Date().split('-').map(Number)
  const utcMid = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  const day = utcMid.getUTCDay()
  const addDays = (8 - day) % 7 || 7
  utcMid.setUTCDate(utcMid.getUTCDate() + addDays)
  return utcMid.toISOString().slice(0, 10)
}

interface AgendaTableRow {
  id: string
  scheduledStartGmt6: string
  durationMinutes: number
  patientId: string
  patientName: string
  patientCode: string
  linkPatientId: string | null
  clinicalRecordId?: string
  pendingPrimaryAssignment: boolean
  specialistId: string
  specialistName: string
  reason: string
  status: AppointmentStatus
  allowedNextStatuses: AppointmentStatus[]
  sourceDto: AgendaAppointmentDto | null
}

const appointmentsPerPage = 10
type AgendaPatientIdentity = Awaited<ReturnType<typeof getPatientIdentity>>

function AvailabilityHelperBox({
  availability,
  loading,
  error,
  selectedTime,
  onSelectTime,
}: {
  availability: AgendaSpecialistAvailabilityDto | null
  loading: boolean
  error: string | null
  selectedTime: string
  onSelectTime: (hhmm: string) => void
}) {
  if (loading) {
    return (
      <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-ink-muted">
        Consultando disponibilidad del especialista...
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-md border border-red-200 bg-critical-bg p-3 text-xs text-critical-ink">
        {error}
      </div>
    )
  }

  if (!availability) return null

  const sourceLabel =
    availability.source === 'CLINIC_CLOSURE'
      ? 'Cierre general de clínica'
      : availability.source === 'EXCEPTION'
        ? 'Excepción puntual'
        : availability.source === 'SPECIALIST_SCHEDULE'
          ? 'Horario propio'
          : availability.source === 'CLINIC_FALLBACK'
            ? 'Horario de la clínica'
            : 'Sin horario configurado'

  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink">
          Disponibilidad del especialista ({sourceLabel})
        </span>
        {availability.workingBlocks.length > 0 ? (
          <span className="font-mono text-ink-muted">
            {availability.workingBlocks.map((b) => `${b.startTime}-${b.endTime}`).join(' · ')}
          </span>
        ) : null}
      </div>

      {availability.isUnavailable ? (
        <p className="font-medium text-critical-ink">
          {availability.reason ?? 'Sin jornada disponible para la fecha seleccionada.'}
        </p>
      ) : (
        <>
          {availability.busyBlocks.length > 0 ? (
            <p className="text-ink-muted">
              Bloques ocupados:{' '}
              <span className="font-mono">
                {availability.busyBlocks
                  .map(
                    (b) =>
                      `${b.scheduledStartGmt6.slice(11, 16)}-${b.scheduledEndGmt6.slice(11, 16)}`,
                  )
                  .join(', ')}
              </span>
            </p>
          ) : null}

          {availability.availableSlots.length > 0 ? (
            <div>
              <p className="mb-1.5 text-ink-muted">
                Espacios libres sugeridos (clic para autocompletar hora):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availability.availableSlots.slice(0, 12).map((slot) => {
                  const active = selectedTime === slot.startTime
                  return (
                    <button
                      key={slot.startTime}
                      type="button"
                      onClick={() => onSelectTime(slot.startTime)}
                      aria-pressed={active}
                      className={`rounded border px-2 py-1 font-mono text-xs font-semibold ${
                        active
                          ? 'border-clinical bg-clinical text-white'
                          : 'border-slate-300 bg-surface text-ink hover:bg-slate-100'
                      }`}
                    >
                      {slot.startTime}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : (
            <p className="font-medium text-amber-800">
              No hay espacios libres para esa duración dentro de la jornada.
            </p>
          )}
        </>
      )}
    </div>
  )
}

export function AppointmentsPage() {
  const {
    currentUser,
    currentTenant,
    authMode,
    agendaApiUrl,
    identityDirectory,
    refreshIdentityDirectory,
    patients,
    records,
    accounts,
    grants,
    appointments,
    createAppointment,
    rescheduleAppointment,
    transitionAppointmentStatus,
    getMockSpecialistAvailability,
  } = useMockStore()

  const [agendaClient] = useState(() => createAgendaClient(agendaApiUrl))
  const [specialistFilter, setSpecialistFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | AppointmentStatus>('ALL')
  const [appointmentPage, setAppointmentPage] = useState(1)
  const [patientIdentities, setPatientIdentities] = useState<{
    key: string
    entries: Record<string, AgendaPatientIdentity | null>
  }>()
  const patientCache = useRef<{ scope: string; entries: Map<string, AgendaPatientIdentity> } | null>(null)
  const [confirmTransition, setConfirmTransition] = useState<{
    apt: AgendaTableRow
    nextStatus: AppointmentStatus
  } | null>(null)
  const [viewMode, setViewMode] = useState<DataViewMode>('ready')
  const [banner, setBanner] = useState<{ tone: 'positive' | 'critical'; text: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [liveState, setLiveState] = useState<{
    key: string
    items: AgendaAppointmentDto[]
    error: string | null
  } | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [patientId, setPatientId] = useState('')
  const [selectedPatient, setSelectedPatient] = useState<PatientSearchItem | null>(null)
  const [specialistId, setSpecialistId] = useState('')
  const [scheduledDate, setScheduledDate] = useState('2026-11-20')
  const [scheduledTime, setScheduledTime] = useState('12:00')
  const [durationMinutes, setDurationMinutes] = useState('30')
  const [reason, setReason] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const [rescheduleTarget, setRescheduleTarget] = useState<AgendaTableRow | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState('2026-11-21')
  const [rescheduleTime, setRescheduleTime] = useState('10:00')
  const [rescheduleDuration, setRescheduleDuration] = useState('30')
  const [rescheduleNote, setRescheduleNote] = useState('')
  const [rescheduleError, setRescheduleError] = useState<string | null>(null)

  const [detailTarget, setDetailTarget] = useState<AgendaAppointmentDetailDto | null>(null)
  const [liveAvailState, setLiveAvailState] = useState<{
    key: string
    data: AgendaSpecialistAvailabilityDto | null
    error: string | null
  } | null>(null)

  const tableHeadingId = useId()
  const isLive = authMode === 'identity'
  const isIntegratedAuxiliary = integratedProfile && currentUser?.role === 'AUXILIAR'
  const auxiliaryLinks = useLinkedSpecialists(isIntegratedAuxiliary ? currentUser?.id : undefined, currentTenant?.id)
  const liveTenantKey = isLive && currentTenant ? `${currentTenant.id}:${currentUser?.id ?? ''}` : ''
  const liveItems = liveState?.key === liveTenantKey ? liveState.items : undefined
  const filteredAppointments = (liveItems ?? []).filter(apt =>
    (specialistFilter === 'ALL' || isSameSpecialistBff(apt.specialistId, specialistFilter)) &&
    (statusFilter === 'ALL' || apt.status === statusFilter),
  ).sort((a, b) => a.scheduledStartGmt6.localeCompare(b.scheduledStartGmt6))
  const totalPages = Math.max(1, Math.ceil(filteredAppointments.length / appointmentsPerPage))
  const visiblePage = Math.min(appointmentPage, totalPages)
  const visibleAppointments = integratedProfile
    ? filteredAppointments.slice((visiblePage - 1) * appointmentsPerPage, visiblePage * appointmentsPerPage)
    : filteredAppointments
  const patientsKey = [...new Set(visibleAppointments.map(apt => apt.patientId))].sort().join(',')
  const lookupKey = liveTenantKey + ':' + patientsKey
  const resolvedPatients = patientIdentities?.key === lookupKey
    ? patientIdentities.entries
    : undefined

  useEffect(() => {
    if (!integratedProfile) return
    if (patientCache.current?.scope !== liveTenantKey) {
      patientCache.current = { scope: liveTenantKey, entries: new Map() }
    }
    if (!patientsKey) return
    const cache = patientCache.current.entries
    const controller = new AbortController()
    const ids = patientsKey.split(',')
    const entries: Record<string, AgendaPatientIdentity | null> = {}
    async function load() {
      for (let index = 0; index < ids.length && !controller.signal.aborted; index += 4) {
        await Promise.all(ids.slice(index, index + 4).map(async id => {
          const cached = cache.get(id)
          const identity = cached ?? await getPatientIdentity(id, controller.signal).catch(() => null)
          if (identity && !controller.signal.aborted) cache.set(id, identity)
          entries[id] = identity
        }))
      }
      if (!controller.signal.aborted) {
        setPatientIdentities({ key: lookupKey, entries })
      }
    }
    void load()
    return () => controller.abort()
  }, [liveTenantKey, lookupKey, patientsKey])

  const reloadLiveAppointments = useCallback(async () => {
    if (!isLive || !currentTenant || !currentUser) return
    const scopeKey = `${currentTenant.id}:${currentUser.id}`
    try {
      const response = await agendaClient.listAppointments()
      setLiveState({ key: scopeKey, items: response.items, error: null })
    } catch (err) {
      const msg =
        err instanceof AgendaApiError
          ? err.problem.message
          : 'No fue posible consultar la agenda en este momento.'
      setLiveState({ key: scopeKey, items: [], error: msg })
    }
  }, [agendaClient, currentTenant, currentUser, isLive])

  useEffect(() => {
    if (isLive && currentUser?.role === 'ADMIN_CLINICA') {
      void refreshIdentityDirectory()
    }
  }, [currentUser?.role, isLive, refreshIdentityDirectory])

  useEffect(() => {
    if (!isLive || !currentTenant || !currentUser) return
    let cancelled = false
    const scopeKey = `${currentTenant.id}:${currentUser.id}`

    void agendaClient
      .listAppointments()
      .then((response) => {
        if (!cancelled) {
          setLiveState({ key: scopeKey, items: response.items, error: null })
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const msg =
          err instanceof AgendaApiError
            ? err.problem.message
            : 'No fue posible consultar la agenda en este momento.'
        setLiveState({ key: scopeKey, items: [], error: msg })
      })

    return () => {
      cancelled = true
    }
  }, [agendaClient, currentTenant, currentUser, isLive])

  const activeAvailSpecialistId = createOpen
    ? specialistId
    : rescheduleTarget
      ? rescheduleTarget.specialistId
      : ''
  const activeAvailDate = createOpen
    ? scheduledDate
    : rescheduleTarget
      ? rescheduleDate
      : ''
  const activeAvailDuration = Math.max(
    10,
    Number(createOpen ? durationMinutes : rescheduleDuration) || 30,
  )
  const availKey =
    isLive &&
    (createOpen || Boolean(rescheduleTarget)) &&
    activeAvailSpecialistId &&
    /^\d{4}-\d{2}-\d{2}$/.test(activeAvailDate)
      ? `${activeAvailSpecialistId}:${activeAvailDate}:${activeAvailDuration}`
      : ''

  useEffect(() => {
    if (!availKey) return
    let cancelled = false

    void agendaClient
      .getSpecialistAvailability(activeAvailSpecialistId, activeAvailDate, activeAvailDuration)
      .then((dto) => {
        if (!cancelled) {
          setLiveAvailState({ key: availKey, data: dto, error: null })
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const msg =
          err instanceof AgendaApiError
            ? err.problem.message
            : 'No fue posible consultar disponibilidad del especialista.'
        setLiveAvailState({ key: availKey, data: null, error: msg })
      })

    return () => {
      cancelled = true
    }
  }, [activeAvailDate, activeAvailDuration, activeAvailSpecialistId, agendaClient, availKey])

  if (!currentUser || !currentTenant) return null

  const nowIso = nowGmt6Iso()
  const integratedSpecialists = currentUser.role === 'ESPECIALISTA'
    ? [{ id: currentUser.id, fullName: currentUser.fullName, specialty: currentUser.specialty }]
    : currentUser.role === 'AUXILIAR'
    ? (auxiliaryLinks?.specialists ?? []).map(specialist => ({ ...specialist, specialty: undefined }))
    : (identityDirectory?.accounts ?? [])
        .filter(account => account.role === 'ESPECIALISTA' && account.active)
        .map(account => ({ id: account.id, fullName: account.fullName, specialty: account.specialty ?? undefined }))
  const activeSpecialists = integratedProfile
    ? integratedSpecialists
    : isLive
    ? resolveActiveSpecialistsBff(currentTenant.id, identityDirectory?.accounts ?? null)
    : accounts
        .filter((a) => a.tenantId === currentTenant.id && a.role === 'ESPECIALISTA' && a.active)
        .map((a) => ({ id: a.id, fullName: a.fullName, specialty: a.specialty }))

  const staffForBff = isLive
    ? (identityDirectory?.accounts ?? []).map((a) => ({
        id: a.id,
        fullName: a.fullName,
        specialty: a.specialty,
      }))
    : accounts.map((a) => ({ id: a.id, fullName: a.fullName, specialty: a.specialty }))

  const agendaAllowedPatients = (integratedProfile ? [] : patients).filter((patient) => {
    if (patient.tenantId !== currentTenant.id) return false
    if (currentUser.role === 'ADMIN_CLINICA') return true
    const record = records.find((r) => r.patientId === patient.id)
    if (!record) return false
    if (isInAuxiliaryOrdinaryScope(currentUser, record)) return true
    if (
      isLive &&
      record.primarySpecialistId &&
      currentUser.linkedSpecialistIds.some((linked) =>
        isSameSpecialistBff(linked, record.primarySpecialistId),
      )
    ) {
      return true
    }
    if (record.primarySpecialistId === null) return true
    return Boolean(
      getActiveGrantForOperation(currentUser, patient.id, 'MANAGE_APPOINTMENTS', grants, nowIso),
    )
  })

  const liveLoading = isLive && Boolean(liveTenantKey) && liveState?.key !== liveTenantKey
  const liveError = isLive && liveState?.key === liveTenantKey ? liveState.error : null

  const rows: AgendaTableRow[] = isLive
    ? visibleAppointments
        .map((apt) => {
          const identity = resolvedPatients?.[apt.patientId]
          const patientInfo = integratedProfile
            ? {
                fullName: identity?.fullName ?? (resolvedPatients ? 'Ficha no disponible' : 'Consultando paciente…'),
                patientCode: identity?.patientCode ?? '',
                linkPatientId: identity ? apt.patientId : null,
              }
            : resolvePatientDisplayBff(apt.patientId, patients)
          const record = !integratedProfile && patientInfo.linkPatientId
            ? records.find((r) => r.patientId === patientInfo.linkPatientId)
            : undefined
          const specialistInfo = integratedProfile
            ? staffForBff.find(item => item.id === apt.specialistId)
              ?? activeSpecialists.find(item => item.id === apt.specialistId)
              ?? { fullName: 'Especialista de la cita' }
            : resolveSpecialistDisplayBff(apt.specialistId, staffForBff)
          return {
            id: apt.id,
            scheduledStartGmt6: apt.scheduledStartGmt6,
            durationMinutes: apt.durationMinutes,
            patientId: apt.patientId,
            patientName: patientInfo.fullName,
            patientCode: patientInfo.patientCode,
            linkPatientId: patientInfo.linkPatientId,
            clinicalRecordId: identity?.clinicalRecordId,
            pendingPrimaryAssignment: Boolean(record && !record.primarySpecialistId),
            specialistId: apt.specialistId,
            specialistName: specialistInfo.fullName,
            reason: apt.reason,
            status: apt.status,
            allowedNextStatuses: apt.allowedNextStatuses,
            sourceDto: apt,
          }
        })
    : appointments
        .filter((apt) => {
          if (apt.tenantId !== currentTenant.id) return false
          if (specialistFilter !== 'ALL' && apt.specialistId !== specialistFilter) return false
          if (statusFilter !== 'ALL' && apt.status !== statusFilter) return false
          if (currentUser.role === 'ADMIN_CLINICA') return true
          const record = records.find((r) => r.patientId === apt.patientId)
          if (!record) return false
          return (
            isInAuxiliaryOrdinaryScope(currentUser, record) ||
            record.primarySpecialistId === null ||
            Boolean(
              getActiveGrantForOperation(
                currentUser,
                apt.patientId,
                'MANAGE_APPOINTMENTS',
                grants,
                nowIso,
              ),
            )
          )
        })
        .sort((a, b) => a.scheduledStartGmt6.localeCompare(b.scheduledStartGmt6))
        .map((apt) => {
          const patient = patients.find((p) => p.id === apt.patientId)
          const record = records.find((r) => r.patientId === apt.patientId)
          const specialist = accounts.find((a) => a.id === apt.specialistId)
          return {
            id: apt.id,
            scheduledStartGmt6: apt.scheduledStartGmt6,
            durationMinutes: apt.durationMinutes,
            patientId: apt.patientId,
            patientName: patient?.fullName ?? apt.patientId,
            patientCode: patient?.patientCode ?? apt.patientId.slice(0, 8),
            linkPatientId: patient?.id ?? null,
            pendingPrimaryAssignment: Boolean(record && !record.primarySpecialistId),
            specialistId: apt.specialistId,
            specialistName: specialist?.fullName ?? apt.specialistId,
            reason: apt.reason,
            status: apt.status,
            allowedNextStatuses: ALLOWED_APPOINTMENT_TRANSITIONS[apt.status],
            sourceDto: null,
          }
        })

  const modalAvailability: AgendaSpecialistAvailabilityDto | null = isLive
    ? availKey && liveAvailState?.key === availKey
      ? liveAvailState.data
      : null
    : activeAvailSpecialistId && /^\d{4}-\d{2}-\d{2}$/.test(activeAvailDate)
      ? getMockSpecialistAvailability(
          activeAvailSpecialistId,
          activeAvailDate,
          activeAvailDuration,
        )
      : null

  const modalAvailabilityLoading =
    isLive && Boolean(availKey) && liveAvailState?.key !== availKey
  const modalAvailabilityError =
    isLive && availKey && liveAvailState?.key === availKey ? liveAvailState.error : null

  const openCreateModal = () => {
    setPatientId(agendaAllowedPatients[0]?.id ?? '')
    setSelectedPatient(null)
    setSpecialistId(integratedProfile ? '' : activeSpecialists[0]?.id ?? '')
    setScheduledDate(isLive ? nextMondayGmt6() : '2026-11-20')
    setScheduledTime('12:00')
    setDurationMinutes('30')
    setReason('')
    setFormError(null)
    setCreateOpen(true)
  }

  const handleCreateSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormError(null)
    const scheduledStartGmt6 = `${scheduledDate}T${scheduledTime}:00-06:00`
    const duration = Number(durationMinutes) || 30

    if (isLive) {
      setSubmitting(true)
      try {
        await agendaClient.createAppointment({
          patientId,
          specialistId,
          scheduledStartGmt6,
          durationMinutes: duration,
          reason,
        })
        setLiveAvailState(null)
        await reloadLiveAppointments()
        setCreateOpen(false)
        setBanner({
          tone: 'positive',
          text: 'Cita registrada en estado PROGRAMADA. Una cita no equivale a una atención clínica.',
        })
      } catch (err) {
        setFormError(
          err instanceof AgendaApiError
            ? err.problem.message
            : 'No fue posible programar la cita.',
        )
      } finally {
        setSubmitting(false)
      }
      return
    }

    const decision = createAppointment({
      patientId,
      specialistId,
      scheduledStartGmt6,
      durationMinutes: duration,
      reason,
    })
    if (!decision.allowed) {
      setFormError(decision.message)
      return
    }
    setCreateOpen(false)
    setBanner({
      tone: 'positive',
      text: 'Cita registrada en estado PROGRAMADA. Una cita no equivale a una atención clínica.',
    })
  }

  const openReschedule = (apt: AgendaTableRow) => {
    setRescheduleTarget(apt)
    setRescheduleDate(apt.scheduledStartGmt6.slice(0, 10))
    setRescheduleTime(apt.scheduledStartGmt6.slice(11, 16))
    setRescheduleDuration(String(apt.durationMinutes))
    setRescheduleNote('')
    setRescheduleError(null)
  }

  const handleRescheduleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!rescheduleTarget) return
    setRescheduleError(null)
    const nextStart = `${rescheduleDate}T${rescheduleTime}:00-06:00`
    const duration = Number(rescheduleDuration) || 30

    if (isLive) {
      setSubmitting(true)
      try {
        await agendaClient.rescheduleAppointment(rescheduleTarget.id, {
          scheduledStartGmt6: nextStart,
          durationMinutes: duration,
          note: rescheduleNote.trim() || undefined,
        })
        setLiveAvailState(null)
        await reloadLiveAppointments()
        setRescheduleTarget(null)
        setBanner({ tone: 'positive', text: 'Horario de cita actualizado correctamente.' })
      } catch (err) {
        setRescheduleError(
          err instanceof AgendaApiError
            ? err.problem.message
            : 'No fue posible reprogramar la cita.',
        )
      } finally {
        setSubmitting(false)
      }
      return
    }

    const decision = rescheduleAppointment(rescheduleTarget.id, nextStart, duration)
    if (!decision.allowed) {
      setRescheduleError(decision.message)
      return
    }
    setRescheduleTarget(null)
    setBanner({ tone: 'positive', text: 'Horario de cita actualizado correctamente.' })
  }

  const handleTransition = async (
    apt: AgendaTableRow,
    nextStatus: AppointmentStatus,
    noteText?: string,
  ) => {
    const check = canTransitionAppointmentStatus(apt.status, nextStatus)
    if (!check.allowed) {
      setBanner({ tone: 'critical', text: check.message })
      return
    }

    if (isLive) {
      setSubmitting(true)
      try {
        await agendaClient.transitionAppointmentStatus(apt.id, {
          nextStatus,
          note: noteText?.trim() || undefined,
        })
        setConfirmTransition(null)
        await reloadLiveAppointments()
        setBanner({
          tone: 'positive',
          text: `Estado de cita actualizado a ${APPOINTMENT_STATUS_LABELS[nextStatus]}. La atención clínica sigue siendo independiente.`,
        })
      } catch (err) {
        setConfirmTransition(null)
        setBanner({
          tone: 'critical',
          text:
            err instanceof AgendaApiError
              ? err.problem.message
              : 'No fue posible actualizar el estado de la cita.',
        })
      } finally {
        setSubmitting(false)
      }
      return
    }

    const decision = transitionAppointmentStatus(apt.id, nextStatus)
    setConfirmTransition(null)
    if (!decision.allowed) {
      setBanner({ tone: 'critical', text: decision.message })
      return
    }
    setBanner({
      tone: 'positive',
      text: `Estado de cita actualizado a ${APPOINTMENT_STATUS_LABELS[nextStatus]}. La atención clínica sigue siendo independiente.`,
    })
  }

  const handleOpenDetail = async (aptId: string) => {
    try {
      const detail = await agendaClient.getAppointmentDetail(aptId)
      setDetailTarget(detail)
    } catch (err) {
      setBanner({
        tone: 'critical',
        text:
          err instanceof AgendaApiError
            ? err.problem.message
            : 'No fue posible consultar el historial de la cita.',
      })
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-divider pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-clinical">
            {currentUser.role === 'ESPECIALISTA'
              ? 'Consulta de citas propias'
              : currentUser.role === 'ADMIN_CLINICA'
                ? 'Consulta general de citas'
                : 'Gestión de citas'}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-ink sm:text-3xl">
            {currentUser.role === 'ESPECIALISTA' ? 'Mi agenda' : 'Agenda de la clínica'}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {currentUser.role === 'AUXILIAR'
              ? 'Programa, reprograma y actualiza citas de tus especialistas vinculados. El paciente debe tener responsable asignado.'
              : currentUser.role === 'ESPECIALISTA'
                ? 'Consulta tus próximas citas programadas e inicia la atención desde el expediente del paciente.'
                : 'Consulta las citas programadas de la clínica. Solo el personal auxiliar vinculado crea o modifica citas.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {currentUser.role === 'ADMIN_CLINICA' ? (
            <Link to="/admin/schedules" className={BTN_SECONDARY}>
              Horarios y cierres
            </Link>
          ) : null}
          {currentUser.role === 'ESPECIALISTA' ? (
            <Link to="/clinical/schedule" className={BTN_SECONDARY}>
              Mi disponibilidad
            </Link>
          ) : null}
          {currentUser.role === 'AUXILIAR' ? (
            <button type="button" onClick={openCreateModal} className={BTN_PRIMARY}>
              Nueva cita
            </button>
          ) : null}
        </div>
      </div>

      {banner ? (
        <AlertBanner
          tone={banner.tone}
          message={banner.text}
          onDismiss={() => setBanner(null)}
        />
      ) : null}

      <section className="rounded-lg border border-divider bg-surface p-4">
        <search>
          <form
            onSubmit={(e) => e.preventDefault()}
            className={DEV_TOOLS_ENABLED ? 'grid gap-3 md:grid-cols-3' : 'grid gap-3 md:grid-cols-2'}
          >
            {currentUser.role !== 'ESPECIALISTA' && activeSpecialists.length > 1 ? (
              <div>
                <label htmlFor="agenda-specialist-filter" className="block text-xs font-semibold text-ink">
                  Especialista
                </label>
                <select
                  id="agenda-specialist-filter"
                  value={specialistFilter}
                  onChange={(e) => { setSpecialistFilter(e.target.value); setAppointmentPage(1) }}
                  className={INPUT_CLASS}
                >
                  <option value="ALL">Todos los especialistas</option>
                  {activeSpecialists.map((spec) => (
                    <option key={spec.id} value={spec.id}>
                      {spec.fullName}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div>
              <label htmlFor="agenda-status-filter" className="block text-xs font-semibold text-ink">
                Estado de cita
              </label>
              <select
                id="agenda-status-filter"
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value as 'ALL' | AppointmentStatus); setAppointmentPage(1) }}
                className={INPUT_CLASS}
              >
                <option value="ALL">Todos los estados</option>
                <option value="PROGRAMADA">Programada</option>
                <option value="CONFIRMADA">Confirmada</option>
                <option value="EN_CURSO">En curso</option>
                <option value="COMPLETADA">Completada</option>
                <option value="CANCELADA">Cancelada</option>
                <option value="NO_ASISTIO">Inasistencia</option>
              </select>
            </div>

            {DEV_TOOLS_ENABLED ? (
              <div>
                <label htmlFor="agenda-view-mode" className="block text-xs font-semibold text-ink">
                  Estado de vista
                </label>
                <select
                  id="agenda-view-mode"
                  value={viewMode}
                  onChange={(e) => setViewMode(e.target.value as DataViewMode)}
                  className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="ready">Datos disponibles</option>
                  <option value="loading">Simular carga</option>
                  <option value="error">Simular error</option>
                </select>
              </div>
            ) : null}
          </form>
        </search>
      </section>

      {viewMode === 'loading' || liveLoading ? (
        <StateView
          mode="loading"
          title="Consultando agenda interna..."
          message="Cargando disponibilidad y citas programadas."
        />
      ) : viewMode === 'error' || liveError ? (
        <StateView
          mode="error"
          title="No fue posible cargar la agenda"
          message={liveError ?? 'No fue posible consultar la agenda en este momento.'}
          onRetry={() => {
            if (viewMode === 'error') setViewMode('ready')
            else void reloadLiveAppointments()
          }}
        />
      ) : rows.length === 0 ? (
        <StateView
          mode="empty"
          title="Sin citas registradas para este filtro"
          message="Programa una cita nueva o recuerda que las atenciones pueden ocurrir sin cita previa."
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={tableHeadingId}
          className="table-wrapper rounded-lg border border-divider bg-surface"
        >
          <table className="vital-table">
            <caption id={tableHeadingId} className="sr-only">
              Citas internas de la clínica
            </caption>
            <thead>
              <tr>
                <th scope="col">Horario</th>
                <th scope="col">Paciente y expediente</th>
                <th scope="col">Especialista y motivo</th>
                <th scope="col" className="text-center">Estado cita</th>
                <th scope="col" className="text-center">Gestión</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((apt) => {
                const canManageRow = currentUser.role === 'AUXILIAR'
                const canReprogram =
                  canManageRow &&
                  (apt.status === 'PROGRAMADA' ||
                    apt.status === 'CONFIRMADA' ||
                    apt.status === 'EN_CURSO')

                return (
                  <tr key={apt.id}>
                    <th scope="row" className="text-left">
                      <p className="font-mono text-xs font-semibold text-ink">
                        {formatDateTimeGmt6(apt.scheduledStartGmt6)}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-ink-muted">
                        Duración: {apt.durationMinutes} min
                      </p>
                    </th>
                    <td data-label="Paciente y expediente">
                      <p className="font-semibold text-ink">{apt.patientName}</p>
                      <p className="font-mono text-xs text-ink-muted">{apt.patientCode}</p>
                      {apt.pendingPrimaryAssignment ? (
                        <div className="mt-1">
                          <StatusBadge tone="warning" label="Pendiente de asignación" />
                        </div>
                      ) : null}
                    </td>
                    <td data-label="Especialista y motivo">
                      <p className="font-semibold text-ink">{apt.specialistName}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">{apt.reason}</p>
                    </td>
                    <td data-label="Estado cita" className="text-center">
                      <StatusBadge
                        tone={aptStatusTone(apt.status)}
                        label={APPOINTMENT_STATUS_LABELS[apt.status]}
                      />
                    </td>
                    <td data-label="Gestión">
                      {canManageRow ? (
                        (() => {
                          const primaryNext: AppointmentStatus | null =
                            apt.status === 'PROGRAMADA' && apt.allowedNextStatuses.includes('CONFIRMADA')
                              ? 'CONFIRMADA'
                              : apt.status === 'CONFIRMADA' && apt.allowedNextStatuses.includes('EN_CURSO')
                                ? 'EN_CURSO'
                                : apt.status === 'EN_CURSO' && apt.allowedNextStatuses.includes('COMPLETADA')
                                  ? 'COMPLETADA'
                                  : null
                          const otherNext = apt.allowedNextStatuses.filter((s) => s !== primaryNext)
                          const nonDestructiveNext = otherNext.filter((s) => s !== 'CANCELADA')
                          const canCancel = otherNext.includes('CANCELADA')

                          return (
                            <div className="flex flex-wrap items-center justify-center gap-2">
                              {primaryNext ? (
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => void handleTransition(apt, primaryNext)}
                                  className="inline-flex min-h-10 items-center rounded-md bg-clinical px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-clinical-hover disabled:opacity-60"
                                >
                                  {APPOINTMENT_ACTION_LABELS[primaryNext]}
                                </button>
                              ) : isLive ? (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenDetail(apt.id)}
                                  className={BTN_SECONDARY + ' !min-h-10 !px-3.5 !py-2 text-xs'}
                                >
                                  Ver historial
                                </button>
                              ) : null}

                              <TableActionMenu label="Acciones de cita">
                                {(close) => (
                                  <>
                                    {canReprogram ? (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        disabled={submitting}
                                        onClick={() => {
                                          close()
                                          openReschedule(apt)
                                        }}
                                        className="flex w-full items-center px-3.5 py-2.5 font-medium text-ink hover:bg-slate-50"
                                      >
                                        Reprogramar horario
                                      </button>
                                    ) : null}
                                    {nonDestructiveNext.map((next) => (
                                      <button
                                        key={next}
                                        type="button"
                                        role="menuitem"
                                        disabled={submitting}
                                        onClick={() => {
                                          close()
                                          if (next === 'NO_ASISTIO') {
                                            setConfirmTransition({ apt, nextStatus: next })
                                          } else {
                                            void handleTransition(apt, next)
                                          }
                                        }}
                                        className="flex w-full items-center px-3.5 py-2.5 font-medium text-ink hover:bg-slate-50"
                                      >
                                        {APPOINTMENT_ACTION_LABELS[next]}
                                      </button>
                                    ))}
                                    {isLive && primaryNext ? (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          close()
                                          void handleOpenDetail(apt.id)
                                        }}
                                        className="flex w-full items-center px-3.5 py-2.5 font-medium text-ink hover:bg-slate-50"
                                      >
                                        Ver historial
                                      </button>
                                    ) : null}
                                    {apt.linkPatientId ? (
                                      <Link
                                        to={`/admin/patients/${apt.linkPatientId}`}
                                        role="menuitem"
                                        onClick={close}
                                        className="flex w-full items-center px-3.5 py-2.5 font-semibold text-clinical hover:bg-teal-50/70"
                                      >
                                        Abrir ficha del paciente
                                      </Link>
                                    ) : null}
                                    {canCancel ? (
                                      <>
                                        <div className="my-1 border-t border-divider" />
                                        <button
                                          type="button"
                                          role="menuitem"
                                          disabled={submitting}
                                          onClick={() => {
                                            close()
                                            setConfirmTransition({ apt, nextStatus: 'CANCELADA' })
                                          }}
                                          className="flex w-full items-center px-3.5 py-2.5 font-semibold text-critical-ink hover:bg-critical-bg"
                                        >
                                          {APPOINTMENT_ACTION_LABELS.CANCELADA}
                                        </button>
                                      </>
                                    ) : null}
                                  </>
                                )}
                              </TableActionMenu>
                            </div>
                          )
                        })()
                      ) : (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {isLive ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenDetail(apt.id)}
                              className={BTN_SECONDARY + ' !min-h-10 !px-3 !py-1.5 text-xs'}
                            >
                              Historial
                            </button>
                          ) : null}
                          {apt.linkPatientId && currentUser.role !== 'ESPECIALISTA' ? (
                            <Link
                              to={`/admin/patients/${apt.linkPatientId}`}
                              className={BTN_SECONDARY + ' !min-h-10 !px-3 !py-1.5 text-xs text-clinical'}
                            >
                              Ficha
                            </Link>
                          ) : null}
                          {apt.clinicalRecordId && currentUser.role === 'ESPECIALISTA' ? (
                            <>
                              <Link
                                to={`/clinical/records/${apt.clinicalRecordId}`}
                                className={BTN_SECONDARY + ' !min-h-10 !px-3 !py-1.5 text-xs'}
                              >
                                Expediente
                              </Link>
                              {apt.status !== 'CANCELADA' && apt.status !== 'NO_ASISTIO' ? (
                                <Link
                                  to={`/clinical/records/${apt.clinicalRecordId}/encounters/new?appointment=${apt.id}`}
                                  className="inline-flex min-h-10 items-center rounded-md bg-clinical px-3 py-1.5 text-xs font-semibold text-white hover:bg-clinical-hover"
                                >
                                  Iniciar atención
                                </Link>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {integratedProfile && totalPages > 1 ? (
        <nav className="flex items-center justify-between gap-4 text-xs text-ink-muted" aria-label="Páginas de citas">
          <span>
            Página {visiblePage} de {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={visiblePage === 1}
              onClick={() => setAppointmentPage(visiblePage - 1)}
              className={BTN_SECONDARY}
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={visiblePage === totalPages}
              onClick={() => setAppointmentPage(visiblePage + 1)}
              className={BTN_SECONDARY}
            >
              Siguiente
            </button>
          </div>
        </nav>
      ) : null}

      <ConfirmDialog
        key={confirmTransition ? `${confirmTransition.apt.id}-${confirmTransition.nextStatus}` : 'closed'}
        open={Boolean(confirmTransition)}
        title={
          confirmTransition?.nextStatus === 'CANCELADA'
            ? 'Confirmar cancelación de cita'
            : 'Confirmar inasistencia del paciente'
        }
        description={
          confirmTransition?.nextStatus === 'CANCELADA'
            ? 'La cita quedará cancelada y el horario volverá a quedar disponible.'
            : 'La cita se registrará como inasistencia en el historial.'
        }
        summary={
          confirmTransition ? (
            <dl className="space-y-1 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Paciente</dt>
                <dd className="font-semibold">{confirmTransition.apt.patientName}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Fecha y hora</dt>
                <dd className="font-mono font-semibold">
                  {formatDateTimeGmt6(confirmTransition.apt.scheduledStartGmt6)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Especialista</dt>
                <dd className="font-semibold">{confirmTransition.apt.specialistName}</dd>
              </div>
            </dl>
          ) : null
        }
        noteLabel="Motivo o nota (opcional)"
        notePlaceholder="Ej. Paciente avisó con anticipación o no se presentó a la consulta"
        confirmLabel={
          confirmTransition ? APPOINTMENT_ACTION_LABELS[confirmTransition.nextStatus] : 'Confirmar'
        }
        tone={confirmTransition?.nextStatus === 'CANCELADA' ? 'danger' : 'primary'}
        busy={submitting}
        onCancel={() => setConfirmTransition(null)}
        onConfirm={(note) => {
          if (confirmTransition) {
            return handleTransition(confirmTransition.apt, confirmTransition.nextStatus, note)
          }
        }}
      />

      {/* Modal Nueva cita */}
      <ModalDialog
        open={createOpen}
        title="Programar cita interna"
        description="Valida jornada laboral, fecha futura y conflictos con citas activas del especialista."
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4 text-sm">
          {integratedProfile ? <PatientPicker selected={selectedPatient} onSelect={patient => {
            setSelectedPatient(patient)
            setPatientId(patient.patientId)
          }} /> : <div>
            <label htmlFor="apt-patient" className="block font-semibold text-ink">
              Paciente en ámbito autorizado
            </label>
            <select
              id="apt-patient"
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="mt-1 w-full rounded-md border px-3 py-2"
            >
              {agendaAllowedPatients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.patientCode} ({p.fullName})
                </option>
              ))}
            </select>
          </div>}

          <div>
            <label htmlFor="apt-specialist" className="block font-semibold text-ink">
              Especialista
            </label>
            {isIntegratedAuxiliary && (auxiliaryLinks?.error
              ? <p role="alert">{auxiliaryLinks.error}</p>
              : !auxiliaryLinks ? <p role="status">Consultando especialistas vinculados…</p>
              : !auxiliaryLinks.specialists?.length ? <p>Sin especialistas vinculados activos.</p> : null)}
            <select
              id="apt-specialist"
              value={specialistId}
              onChange={(e) => setSpecialistId(e.target.value)}
              required
              className="mt-1 w-full rounded-md border px-3 py-2"
            >
              {integratedProfile && <option value="">Selecciona un especialista</option>}
              {activeSpecialists.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.specialty ?? 'General'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="apt-date" className="block font-semibold text-ink">
                Fecha
              </label>
              <input
                id="apt-date"
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                required
                className="mt-1 w-full rounded-md border px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label htmlFor="apt-time" className="block font-semibold text-ink">
                Hora
              </label>
              <input
                id="apt-time"
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                required
                className="mt-1 w-full rounded-md border px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label htmlFor="apt-duration" className="block font-semibold text-ink">
                Duración (min)
              </label>
              <input
                id="apt-duration"
                type="text"
                inputMode="numeric"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="mt-1 w-full rounded-md border px-3 py-2 font-mono"
              />
            </div>
          </div>

          <AvailabilityHelperBox
            availability={modalAvailability}
            loading={modalAvailabilityLoading}
            error={modalAvailabilityError}
            selectedTime={scheduledTime}
            onSelectTime={setScheduledTime}
          />

          <div>
            <label htmlFor="apt-reason" className="block font-semibold text-ink">
              Motivo administrativo <span aria-hidden="true">*</span>
            </label>
            <input
              id="apt-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              className="mt-1 w-full rounded-md border px-3 py-2"
              placeholder="Consulta de seguimiento"
            />
          </div>

          {formError ? (
            <p role="alert" className="rounded-md border border-red-300 bg-critical-bg px-3 py-2 text-critical-ink">
              {formError}
            </p>
          ) : null}

          <div className="flex justify-end gap-3 border-t border-divider pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-4 py-2 font-semibold text-ink"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || (integratedProfile && (!patientId || !specialistId))}
              className="inline-flex min-h-11 items-center rounded-md bg-clinical px-4 py-2 font-semibold text-white hover:bg-clinical-hover disabled:opacity-60"
            >
              Programar cita
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal Reprogramar */}
      <ModalDialog
        open={Boolean(rescheduleTarget)}
        title="Reprogramar cita"
        description={rescheduleTarget?.reason}
        onClose={() => setRescheduleTarget(null)}
      >
        {rescheduleTarget ? (
          <form onSubmit={(e) => void handleRescheduleSubmit(e)} className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="resched-date" className="block font-semibold text-ink">
                  Nueva fecha
                </label>
                <input
                  id="resched-date"
                  type="date"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-md border px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label htmlFor="resched-time" className="block font-semibold text-ink">
                  Nueva hora
                </label>
                <input
                  id="resched-time"
                  type="time"
                  value={rescheduleTime}
                  onChange={(e) => setRescheduleTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-md border px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label htmlFor="resched-duration" className="block font-semibold text-ink">
                  Duración (min)
                </label>
                <input
                  id="resched-duration"
                  type="text"
                  inputMode="numeric"
                  value={rescheduleDuration}
                  onChange={(e) => setRescheduleDuration(e.target.value)}
                  className="mt-1 w-full rounded-md border px-3 py-2 font-mono"
                />
              </div>
            </div>

            <AvailabilityHelperBox
              availability={modalAvailability}
              loading={modalAvailabilityLoading}
              error={modalAvailabilityError}
              selectedTime={rescheduleTime}
              onSelectTime={setRescheduleTime}
            />

            {isLive ? (
              <div>
                <label htmlFor="resched-note" className="block font-semibold text-ink">
                  Motivo de reprogramación (opcional)
                </label>
                <input
                  id="resched-note"
                  type="text"
                  value={rescheduleNote}
                  onChange={(e) => setRescheduleNote(e.target.value)}
                  placeholder="Ej. Ajuste solicitado por el paciente"
                  className="mt-1 w-full rounded-md border px-3 py-2"
                />
              </div>
            ) : null}

            {rescheduleError ? (
              <p role="alert" className="rounded-md border border-red-300 bg-critical-bg px-3 py-2 text-critical-ink">
                {rescheduleError}
              </p>
            ) : null}
            <div className="flex justify-end gap-3 border-t border-divider pt-4">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-4 py-2 font-semibold text-ink"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-11 items-center rounded-md bg-clinical px-4 py-2 font-semibold text-white hover:bg-clinical-hover disabled:opacity-60"
              >
                Confirmar cambio
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      {/* Modal Historial de cita (API real) */}
      <ModalDialog
        open={Boolean(detailTarget)}
        title="Historial administrativo de cita"
        description={detailTarget?.reason}
        onClose={() => setDetailTarget(null)}
      >
        {detailTarget ? (
          <div className="space-y-4 text-sm">
            <div className="space-y-2 rounded-md border border-divider bg-slate-50 p-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">Estado actual:</span>
                <StatusBadge
                  tone={aptStatusTone(detailTarget.status)}
                  label={APPOINTMENT_STATUS_LABELS[detailTarget.status]}
                />
              </div>
              <p>
                <span className="font-semibold text-ink">Horario programado:</span>{' '}
                {formatDateTimeGmt6(detailTarget.scheduledStartGmt6)} ({detailTarget.durationMinutes} min)
              </p>
              <p>
                <span className="font-semibold text-ink">Registrada por:</span>{' '}
                {detailTarget.createdByName}
              </p>
            </div>

            <ul className="space-y-2.5">
              {detailTarget.history.map((entry) => {
                const toStatus = entry.toStatus as AppointmentStatus
                const fromStatus = entry.fromStatus as AppointmentStatus | null
                const cleanNote = formatHistoryNote(entry.note)
                return (
                  <li key={entry.id} className="rounded-md border border-divider bg-surface p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {entry.eventType === 'CREATED' ? (
                          <StatusBadge
                            tone={aptStatusTone(toStatus)}
                            label={APPOINTMENT_STATUS_LABELS[toStatus] ?? entry.toStatus}
                          />
                        ) : (
                          <>
                            <span className="font-semibold text-ink">
                              {HISTORY_EVENT_LABELS[entry.eventType] ?? entry.eventType}:
                            </span>
                            {fromStatus ? (
                              <>
                                <StatusBadge
                                  tone={aptStatusTone(fromStatus)}
                                  label={APPOINTMENT_STATUS_LABELS[fromStatus] ?? fromStatus}
                                />
                                <span aria-hidden="true" className="text-ink-muted">→</span>
                              </>
                            ) : null}
                            <StatusBadge
                              tone={aptStatusTone(toStatus)}
                              label={APPOINTMENT_STATUS_LABELS[toStatus] ?? entry.toStatus}
                            />
                          </>
                        )}
                      </div>
                      <span className="font-mono text-ink-muted">
                        {formatDateTimeGmt6(entry.occurredAtGmt6)}
                      </span>
                    </div>
                    <p className="mt-2 text-ink-muted">Actor: {entry.actorName}</p>
                    {cleanNote ? <p className="mt-1 text-ink">Nota: {cleanNote}</p> : null}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  )
}
