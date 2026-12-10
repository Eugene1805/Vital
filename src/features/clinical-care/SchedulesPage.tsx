import { useEffect, useState, type FormEvent } from 'react'
import { formatDateGmt6, formatDateTimeGmt6, todayGmt6Date } from '../../design-system/gmt6.ts'
import {
  AlertBanner,
  BTN_DANGER,
  BTN_PRIMARY,
  INPUT_CLASS,
  PageHeader,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { ClockIcon } from '../../design-system/Icons.tsx'
import { StatusBadge } from '../../design-system/StatusBadge.tsx'
import type {
  Appointment,
  PatientAdminRecord,
  ScheduleDayOfWeek,
  ScheduleTimeSlot,
  SpecialistScheduleException,
} from '../../domain/types.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import { listVisiblePatients } from '../../services/clinicalClient.ts'
import {
  AgendaApiError,
  createAgendaClient,
  resolveActiveSpecialistsBff,
  resolvePatientDisplayBff,
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_ORDER,
  type AgendaAppointmentDto,
  type AgendaClinicClosureDto,
} from '../../services/agendaClient.ts'

function extractConflictDetails(
  message: string,
  slots?: string[],
): string {
  const baseMessage = message.replace(/\s*Bloques en conflicto:.*$/i, '').trim()
  if (!slots || slots.length === 0) return baseMessage
  const maxVisible = 4
  const preview = slots.slice(0, maxVisible).join(' · ')
  const extra = slots.length > maxVisible ? ` (+${slots.length - maxVisible} más)` : ''
  return `${baseMessage} Horarios afectados: ${preview}${extra}.`
}

function WeeklySlotsEditor({
  slots,
  onChange,
  idPrefix,
  disabled = false,
}: {
  slots: ScheduleTimeSlot[]
  onChange: (next: ScheduleTimeSlot[]) => void
  idPrefix: string
  disabled?: boolean
}) {
  const [newDay, setNewDay] = useState<ScheduleDayOfWeek>('MONDAY')
  const [newStart, setNewStart] = useState('09:00')
  const [newEnd, setNewEnd] = useState('14:00')
  const [localError, setLocalError] = useState<string | null>(null)

  const handleAdd = () => {
    setLocalError(null)
    if (!newStart || !newEnd || newEnd <= newStart) {
      setLocalError('La hora de fin debe ser posterior a la hora de inicio (HH:mm).')
      return
    }
    const overlap = slots.some(
      (s) => s.dayOfWeek === newDay && newStart < s.endTime && newEnd > s.startTime,
    )
    if (overlap) {
      setLocalError(`El bloque se traslapa con otro ya agregado en ${SCHEDULE_DAY_LABELS[newDay]}.`)
      return
    }

    const updated = [...slots, { dayOfWeek: newDay, startTime: newStart, endTime: newEnd }].sort(
      (a, b) =>
        SCHEDULE_DAY_ORDER.indexOf(a.dayOfWeek) - SCHEDULE_DAY_ORDER.indexOf(b.dayOfWeek) ||
        a.startTime.localeCompare(b.startTime),
    )
    onChange(updated)
  }

  return (
    <div className="space-y-3">
      {!disabled ? (
        <div className="grid gap-2 rounded-md border border-divider bg-slate-50 p-3 sm:grid-cols-4">
          <div>
            <label htmlFor={`${idPrefix}-day`} className="block text-xs font-semibold text-ink">
              Día
            </label>
            <select
              id={`${idPrefix}-day`}
              value={newDay}
              onChange={(e) => setNewDay(e.target.value as ScheduleDayOfWeek)}
              className="mt-1 w-full rounded-md border bg-surface px-2.5 py-2 text-sm"
            >
              {SCHEDULE_DAY_ORDER.map((day) => (
                <option key={day} value={day}>
                  {SCHEDULE_DAY_LABELS[day]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-start`} className="block text-xs font-semibold text-ink">
              Inicio
            </label>
            <input
              id={`${idPrefix}-start`}
              type="time"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="mt-1 w-full rounded-md border bg-surface px-2.5 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-end`} className="block text-xs font-semibold text-ink">
              Fin
            </label>
            <input
              id={`${idPrefix}-end`}
              type="time"
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
              className="mt-1 w-full rounded-md border bg-surface px-2.5 py-2 font-mono text-sm"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-slate-300 bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
            >
              Agregar bloque
            </button>
          </div>
        </div>
      ) : null}

      {localError ? (
        <p role="alert" className="rounded-md border border-red-300 bg-critical-bg px-3 py-2 text-xs text-critical-ink">
          {localError}
        </p>
      ) : null}

      {slots.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 px-3 py-3 text-xs text-ink-muted">
          Sin bloques semanales configurados.
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {slots.map((slot, idx) => (
            <li
              key={`${slot.dayOfWeek}-${slot.startTime}-${slot.endTime}-${idx}`}
              className="flex items-center justify-between gap-2 rounded-md border border-divider bg-surface px-3 py-2 text-xs"
            >
              <div>
                <p className="font-semibold text-ink">{SCHEDULE_DAY_LABELS[slot.dayOfWeek]}</p>
                <p className="font-mono text-ink-muted">
                  {slot.startTime} - {slot.endTime}
                </p>
              </div>
              {!disabled ? (
                <button
                  type="button"
                  onClick={() => onChange(slots.filter((_, i) => i !== idx))}
                  className="min-h-9 rounded border border-red-200 px-2 py-1 text-xs font-semibold text-critical-ink hover:bg-critical-bg"
                >
                  Quitar
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function SchedulesPage() {
  const {
    currentUser,
    currentTenant,
    accounts,
    patients,
    appointments,
    clinicSchedules,
    specialistSchedules,
    scheduleExceptions,
    authMode,
    agendaApiUrl,
    identityAccountId,
    identityDirectory,
    refreshIdentityDirectory,
    updateClinicSchedule,
    updateSpecialistSchedule,
    upsertSpecialistException,
    deleteSpecialistException,
  } = useMockStore()

  const [agendaClient] = useState(() => createAgendaClient(agendaApiUrl))
  const [banner, setBanner] = useState<{ tone: 'positive' | 'critical'; text: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [liveSnapshot, setLiveSnapshot] = useState<{
    loadedKey: string
    clinicSlots: ScheduleTimeSlot[]
    clinicUpdatedInfo: string | null
    clinicClosures: AgendaClinicClosureDto[]
    useClinicFallback: boolean
    ownSlots: ScheduleTimeSlot[]
    effectiveWeeklySlots: ScheduleTimeSlot[]
    exceptions: SpecialistScheduleException[]
    ownAppointments: AgendaAppointmentDto[]
    visiblePatients: PatientAdminRecord[]
  } | null>(null)
  const [liveLoadErrorKey, setLiveLoadErrorKey] = useState<string | null>(null)

  const [clinicDraftOverride, setClinicDraftOverride] = useState<{
    key: string
    slots: ScheduleTimeSlot[]
  } | null>(null)
  const [fallbackDraftOverride, setFallbackDraftOverride] = useState<{
    key: string
    value: boolean
  } | null>(null)
  const [specSlotsDraftOverride, setSpecSlotsDraftOverride] = useState<{
    key: string
    slots: ScheduleTimeSlot[]
  } | null>(null)

  const isSpecialistSelf = currentUser?.role === 'ESPECIALISTA'

  const activeSpecialists =
    authMode === 'identity'
      ? resolveActiveSpecialistsBff(
          currentTenant?.id ?? null,
          identityDirectory?.accounts ?? null,
        )
      : accounts
          .filter(
            (a) =>
              a.tenantId === currentTenant?.id && a.role === 'ESPECIALISTA' && a.active,
          )
          .map((a) => ({ id: a.id, fullName: a.fullName, specialty: a.specialty }))

  const [selectedSpecialistId, setSelectedSpecialistId] = useState('')
  const targetSpecialistId = isSpecialistSelf
    ? authMode === 'identity'
      ? (identityAccountId ?? currentUser?.id ?? '')
      : (currentUser?.id ?? '')
    : selectedSpecialistId || activeSpecialists[0]?.id || ''

  const [exDate, setExDate] = useState(() => todayGmt6Date())
  const [exIsUnavailable, setExIsUnavailable] = useState(true)
  const [exStartTime, setExStartTime] = useState('09:00')
  const [exEndTime, setExEndTime] = useState('13:00')
  const [exReason, setExReason] = useState('')
  const [closureDate, setClosureDate] = useState(() => todayGmt6Date())
  const [closureReason, setClosureReason] = useState('')

  const liveScopeKey =
    authMode === 'identity' && currentTenant && targetSpecialistId
      ? `${currentTenant.id}:${targetSpecialistId}:${isSpecialistSelf ? 'self' : 'admin'}`
      : ''

  const clinicDraftKey = `${authMode}:${currentTenant?.id ?? 'none'}`
  const specDraftKey = `${clinicDraftKey}:${targetSpecialistId || 'none'}`

  const loadLiveSchedules = async () => {
    if (authMode !== 'identity' || !currentTenant || !targetSpecialistId) return
    const requestKey = `${currentTenant.id}:${targetSpecialistId}:${isSpecialistSelf ? 'self' : 'admin'}`
    try {
      const [clinicData, closuresData, specData, ownApts, patientsPage] = await Promise.all([
        agendaClient.getClinicSchedule(),
        agendaClient.listClinicClosures(),
        agendaClient.getSpecialistSchedule(targetSpecialistId),
        isSpecialistSelf ? agendaClient.listAppointments() : Promise.resolve(null),
        isSpecialistSelf
          ? listVisiblePatients({ pageSize: 100 }).catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] }),
      ])
      const visiblePatients: PatientAdminRecord[] = patientsPage.items.map((p) => ({
        id: p.patientId.toLowerCase(),
        tenantId: currentTenant.id,
        patientCode: p.patientCode,
        fullName: p.fullName,
        birthYear: p.birthYear,
        birthDateGmt6: '',
        phone: '',
        primarySpecialistId: null,
        treatingSpecialistIds: [],
        registeredByAccountId: '',
        registeredByName: '',
        createdAtGmt6: '',
        updatedAtGmt6: '',
      }))
      setLiveSnapshot({
        loadedKey: requestKey,
        clinicSlots: clinicData.slots,
        clinicUpdatedInfo:
          clinicData.updatedByName && clinicData.updatedAtGmt6
            ? `${clinicData.updatedByName} (${formatDateTimeGmt6(clinicData.updatedAtGmt6)})`
            : null,
        clinicClosures: closuresData,
        useClinicFallback: specData.useClinicFallback,
        ownSlots: specData.ownSlots,
        effectiveWeeklySlots: specData.effectiveWeeklySlots,
        exceptions: specData.upcomingExceptions.map((e) => ({
          ...e,
          tenantId: currentTenant.id,
        })),
        ownAppointments: ownApts?.items ?? [],
        visiblePatients,
      })
      setLiveLoadErrorKey(null)
    } catch (err) {
      const msg =
        err instanceof AgendaApiError
          ? err.problem.message
          : 'No fue posible consultar los horarios en este momento.'
      setLiveLoadErrorKey(requestKey)
      setBanner({ tone: 'critical', text: msg })
    }
  }

  useEffect(() => {
    if (authMode === 'identity' && currentUser?.role === 'ADMIN_CLINICA') {
      void refreshIdentityDirectory()
    }
  }, [authMode, currentUser?.role, refreshIdentityDirectory])

  useEffect(() => {
    if (authMode !== 'identity' || !currentTenant || !targetSpecialistId) return
    let cancelled = false
    const requestKey = `${currentTenant.id}:${targetSpecialistId}:${isSpecialistSelf ? 'self' : 'admin'}`

    void Promise.all([
      agendaClient.getClinicSchedule(),
      agendaClient.listClinicClosures(),
      agendaClient.getSpecialistSchedule(targetSpecialistId),
      isSpecialistSelf ? agendaClient.listAppointments() : Promise.resolve(null),
      isSpecialistSelf
        ? listVisiblePatients({ pageSize: 100 }).catch(() => ({ items: [] }))
        : Promise.resolve({ items: [] }),
    ])
      .then(([clinicData, closuresData, specData, ownApts, patientsPage]) => {
        if (cancelled) return
        const visiblePatients: PatientAdminRecord[] = patientsPage.items.map((p) => ({
          id: p.patientId.toLowerCase(),
          tenantId: currentTenant.id,
          patientCode: p.patientCode,
          fullName: p.fullName,
          birthYear: p.birthYear,
          birthDateGmt6: '',
          phone: '',
          primarySpecialistId: null,
          treatingSpecialistIds: [],
          registeredByAccountId: '',
          registeredByName: '',
          createdAtGmt6: '',
          updatedAtGmt6: '',
        }))
        setLiveSnapshot({
          loadedKey: requestKey,
          clinicSlots: clinicData.slots,
          clinicUpdatedInfo:
            clinicData.updatedByName && clinicData.updatedAtGmt6
              ? `${clinicData.updatedByName} (${formatDateTimeGmt6(clinicData.updatedAtGmt6)})`
              : null,
          clinicClosures: closuresData,
          useClinicFallback: specData.useClinicFallback,
          ownSlots: specData.ownSlots,
          effectiveWeeklySlots: specData.effectiveWeeklySlots,
          exceptions: specData.upcomingExceptions.map((e) => ({
            ...e,
            tenantId: currentTenant.id,
          })),
          ownAppointments: ownApts?.items ?? [],
          visiblePatients,
        })
        setLiveLoadErrorKey(null)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const msg =
          err instanceof AgendaApiError
            ? err.problem.message
            : 'No fue posible consultar los horarios en este momento.'
        setLiveLoadErrorKey(requestKey)
        setBanner({ tone: 'critical', text: msg })
      })

    return () => {
      cancelled = true
    }
  }, [agendaClient, authMode, currentTenant, isSpecialistSelf, targetSpecialistId])

  if (!currentUser || !currentTenant) return null

  const loading =
    authMode === 'identity' &&
    Boolean(liveScopeKey) &&
    liveSnapshot?.loadedKey !== liveScopeKey &&
    liveLoadErrorKey !== liveScopeKey

  const mockClinic = clinicSchedules.find((c) => c.tenantId === currentTenant.id)
  const mockSpec = specialistSchedules.find(
    (s) => s.tenantId === currentTenant.id && s.specialistId === targetSpecialistId,
  )

  const activeLive =
    authMode === 'identity' && liveSnapshot?.loadedKey === liveScopeKey ? liveSnapshot : null

  const baseClinicSlots =
    authMode === 'identity' ? (activeLive?.clinicSlots ?? []) : (mockClinic?.slots ?? [])
  const clinicSlotsDraft =
    clinicDraftOverride?.key === clinicDraftKey ? clinicDraftOverride.slots : baseClinicSlots
  const setClinicSlotsDraft = (next: ScheduleTimeSlot[]) =>
    setClinicDraftOverride({ key: clinicDraftKey, slots: next })

  const clinicUpdatedInfo =
    authMode === 'identity'
      ? (activeLive?.clinicUpdatedInfo ?? null)
      : mockClinic?.updatedByName && mockClinic.updatedAtGmt6
        ? `${mockClinic.updatedByName} (${formatDateTimeGmt6(mockClinic.updatedAtGmt6)})`
        : null

  const baseFallback =
    authMode === 'identity'
      ? (activeLive?.useClinicFallback ?? true)
      : (mockSpec?.useClinicFallback ?? true)
  const useClinicFallback =
    fallbackDraftOverride?.key === specDraftKey ? fallbackDraftOverride.value : baseFallback
  const setUseClinicFallback = (next: boolean) =>
    setFallbackDraftOverride({ key: specDraftKey, value: next })

  const baseSpecSlots =
    authMode === 'identity' ? (activeLive?.ownSlots ?? []) : (mockSpec?.ownSlots ?? [])
  const specSlotsDraft =
    specSlotsDraftOverride?.key === specDraftKey ? specSlotsDraftOverride.slots : baseSpecSlots
  const setSpecSlotsDraft = (next: ScheduleTimeSlot[]) =>
    setSpecSlotsDraftOverride({ key: specDraftKey, slots: next })

  const specEffectivePreview =
    authMode === 'identity'
      ? (activeLive?.effectiveWeeklySlots ?? [])
      : useClinicFallback
        ? clinicSlotsDraft
        : specSlotsDraft

  const specExceptions =
    authMode === 'identity'
      ? (activeLive?.exceptions ?? [])
      : scheduleExceptions
          .filter((e) => e.tenantId === currentTenant.id && e.specialistId === targetSpecialistId)
          .sort((a, b) => a.dateGmt6.localeCompare(b.dateGmt6))

  const liveOwnAppointments = activeLive?.ownAppointments ?? []

  const handleSaveClinicSchedule = async () => {
    setBanner(null)
    if (authMode === 'identity') {
      setSubmitting(true)
      try {
        await agendaClient.updateClinicSchedule(clinicSlotsDraft)
        setClinicDraftOverride(null)
        await loadLiveSchedules()
        setBanner({
          tone: 'positive',
          text: 'Horario general de la clínica guardado correctamente.',
        })
      } catch (err) {
        const msg =
          err instanceof AgendaApiError
            ? extractConflictDetails(err.problem.message, err.problem.conflictingSlotsGmt6)
            : 'Error al guardar el horario general de la clínica.'
        setBanner({ tone: 'critical', text: msg })
      } finally {
        setSubmitting(false)
      }
      return
    }

    const decision = updateClinicSchedule(clinicSlotsDraft)
    if (decision.allowed) {
      setClinicDraftOverride(null)
    }
    setBanner(
      decision.allowed
        ? { tone: 'positive', text: 'Horario general de la clínica actualizado correctamente.' }
        : {
            tone: 'critical',
            text: extractConflictDetails(decision.message, decision.conflictingSlotsGmt6),
          },
    )
  }

  const handleSaveSpecialistSchedule = async () => {
    if (!targetSpecialistId) return
    setBanner(null)
    if (authMode === 'identity') {
      setSubmitting(true)
      try {
        await agendaClient.updateSpecialistSchedule(targetSpecialistId, {
          useClinicFallback,
          slots: useClinicFallback ? [] : specSlotsDraft,
        })
        setFallbackDraftOverride(null)
        setSpecSlotsDraftOverride(null)
        await loadLiveSchedules()
        setBanner({
          tone: 'positive',
          text: useClinicFallback
            ? 'El especialista ahora hereda el horario general de la clínica.'
            : 'Horario propio del especialista guardado correctamente.',
        })
      } catch (err) {
        const msg =
          err instanceof AgendaApiError
            ? extractConflictDetails(err.problem.message, err.problem.conflictingSlotsGmt6)
            : 'Error al guardar el horario del especialista.'
        setBanner({ tone: 'critical', text: msg })
      } finally {
        setSubmitting(false)
      }
      return
    }

    const decision = updateSpecialistSchedule(
      targetSpecialistId,
      useClinicFallback,
      useClinicFallback ? [] : specSlotsDraft,
    )
    if (decision.allowed) {
      setFallbackDraftOverride(null)
      setSpecSlotsDraftOverride(null)
    }
    setBanner(
      decision.allowed
        ? { tone: 'positive', text: 'Horario del especialista actualizado correctamente.' }
        : {
            tone: 'critical',
            text: extractConflictDetails(decision.message, decision.conflictingSlotsGmt6),
          },
    )
  }

  const handleSaveException = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!targetSpecialistId) return
    setBanner(null)

    if (authMode === 'identity') {
      setSubmitting(true)
      try {
        await agendaClient.upsertSpecialistException(targetSpecialistId, {
          dateGmt6: exDate,
          isUnavailable: exIsUnavailable,
          customStartTime: exIsUnavailable ? null : exStartTime,
          customEndTime: exIsUnavailable ? null : exEndTime,
          reason: exReason,
        })
        setExReason('')
        await loadLiveSchedules()
        setBanner({
          tone: 'positive',
          text: 'Excepción de fecha registrada correctamente.',
        })
      } catch (err) {
        const msg =
          err instanceof AgendaApiError
            ? extractConflictDetails(err.problem.message, err.problem.conflictingSlotsGmt6)
            : 'Error al registrar la excepción.'
        setBanner({ tone: 'critical', text: msg })
      } finally {
        setSubmitting(false)
      }
      return
    }

    const decision = upsertSpecialistException({
      specialistId: targetSpecialistId,
      dateGmt6: exDate,
      isUnavailable: exIsUnavailable,
      customStartTime: exIsUnavailable ? null : exStartTime,
      customEndTime: exIsUnavailable ? null : exEndTime,
      reason: exReason,
    })
    if (decision.allowed) {
      setExReason('')
      setBanner({ tone: 'positive', text: 'Excepción de fecha guardada correctamente.' })
    } else {
      setBanner({
        tone: 'critical',
        text: extractConflictDetails(decision.message, decision.conflictingSlotsGmt6),
      })
    }
  }

  const handleDeleteException = async (exceptionId: string) => {
    if (!targetSpecialistId) return
    setBanner(null)
    if (authMode === 'identity') {
      setSubmitting(true)
      try {
        await agendaClient.deleteSpecialistException(targetSpecialistId, exceptionId)
        await loadLiveSchedules()
        setBanner({ tone: 'positive', text: 'Excepción eliminada correctamente.' })
      } catch (err) {
        const msg =
          err instanceof AgendaApiError
            ? extractConflictDetails(err.problem.message, err.problem.conflictingSlotsGmt6)
            : 'No fue posible eliminar la excepción.'
        setBanner({ tone: 'critical', text: msg })
      } finally {
        setSubmitting(false)
      }
      return
    }

    const decision = deleteSpecialistException(targetSpecialistId, exceptionId)
    setBanner(
      decision.allowed
        ? { tone: 'positive', text: 'Excepción eliminada.' }
        : {
            tone: 'critical',
            text: extractConflictDetails(decision.message, decision.conflictingSlotsGmt6),
          },
    )
  }

  const handleCreateClosure = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBanner(null)
    if (!closureReason.trim()) {
      setBanner({ tone: 'critical', text: 'Indica el motivo del cierre general de la clínica.' })
      return
    }
    if (authMode !== 'identity') {
      setBanner({
        tone: 'critical',
        text: 'Los cierres generales de clínica están disponibles en el entorno integrado.',
      })
      return
    }

    setSubmitting(true)
    try {
      await agendaClient.createClinicClosure({
        dateGmt6: closureDate,
        reason: closureReason.trim(),
      })
      setClosureReason('')
      await loadLiveSchedules()
      setBanner({
        tone: 'positive',
        text: `Cierre general registrado para el ${formatDateGmt6(closureDate)}.`,
      })
    } catch (err) {
      const msg =
        err instanceof AgendaApiError
          ? extractConflictDetails(err.problem.message, err.problem.conflictingSlotsGmt6)
          : 'No fue posible registrar el cierre general de la clínica.'
      setBanner({ tone: 'critical', text: msg })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteClosure = async (closureId: string) => {
    setBanner(null)
    if (authMode !== 'identity') return
    setSubmitting(true)
    try {
      await agendaClient.deleteClinicClosure(closureId)
      await loadLiveSchedules()
      setBanner({ tone: 'positive', text: 'Cierre general retirado correctamente.' })
    } catch (err) {
      const msg =
        err instanceof AgendaApiError
          ? err.problem.message
          : 'No fue posible retirar el cierre general.'
      setBanner({ tone: 'critical', text: msg })
    } finally {
      setSubmitting(false)
    }
  }

  const clinicClosures =
    authMode === 'identity' ? (liveSnapshot?.clinicClosures ?? []) : []

  const ownMockAppointments: Appointment[] = !isSpecialistSelf
    ? []
    : appointments
        .filter((a) => a.tenantId === currentTenant.id && a.specialistId === currentUser.id)
        .sort((a, b) => a.scheduledStartGmt6.localeCompare(b.scheduledStartGmt6))

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={
          isSpecialistSelf
            ? [{ label: 'Espacio clínico' }, { label: 'Disponibilidad' }]
            : [{ label: 'Administración' }, { label: 'Horarios' }]
        }
        icon={<ClockIcon className="h-5 w-5" />}
        title={
          isSpecialistSelf
            ? 'Mi disponibilidad'
            : 'Horarios y cierres de la clínica'
        }
        description={
          isSpecialistSelf
            ? 'Configura tus turnos semanales y tus días no laborables. Los cambios que afecten citas futuras activas quedan bloqueados.'
            : 'Define el horario general de la clínica, registra días de cierre general y consulta la disponibilidad de cada especialista.'
        }
      />

      {banner ? (
        <AlertBanner
          tone={banner.tone}
          message={banner.text}
          onDismiss={() => setBanner(null)}
        />
      ) : null}

      {loading ? (
        <p className="text-sm text-ink-muted">Cargando horarios...</p>
      ) : null}

      {/* Horario base de la clínica */}
      <SectionCard
        title={`Horario de la clínica ${isSpecialistSelf ? '(solo consulta)' : ''}`}
        description={`Aplica a los especialistas que no tienen un horario propio configurado.${clinicUpdatedInfo ? ` Último cambio: ${clinicUpdatedInfo}.` : ''}`}
        actions={
          !isSpecialistSelf ? (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSaveClinicSchedule}
              className={BTN_PRIMARY}
            >
              Guardar horario de la clínica
            </button>
          ) : undefined
        }
      >
        <WeeklySlotsEditor
          slots={clinicSlotsDraft}
          onChange={setClinicSlotsDraft}
          idPrefix="clinic-sched"
          disabled={isSpecialistSelf}
        />
      </SectionCard>

      {/* Días de cierre general de la clínica */}
      <SectionCard
        title={`Días de cierre de la clínica ${isSpecialistSelf ? '(solo consulta)' : ''}`}
        description="Cada cierre aplica a toda la clínica durante el día completo (GMT-6). No se puede cerrar un día que ya tenga citas activas programadas."
      >
        <div className="space-y-4">

        {!isSpecialistSelf ? (
          <form
            onSubmit={handleCreateClosure}
            className="grid gap-3 rounded-md border border-divider bg-slate-50 p-4 sm:grid-cols-[12rem_1fr_auto]"
          >
            <div>
              <label htmlFor="closure-date" className="block text-xs font-semibold text-ink">
                Fecha de cierre <span className="text-critical-ink" aria-hidden="true">*</span>
              </label>
              <input
                id="closure-date"
                type="date"
                value={closureDate}
                onChange={(e) => setClosureDate(e.target.value)}
                required
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="closure-reason" className="block text-xs font-semibold text-ink">
                Motivo del cierre <span className="text-critical-ink" aria-hidden="true">*</span>
              </label>
              <input
                id="closure-reason"
                type="text"
                value={closureReason}
                onChange={(e) => setClosureReason(e.target.value)}
                required
                placeholder="Ej. Día festivo oficial o mantenimiento general"
                className={INPUT_CLASS}
              />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={submitting} className={BTN_PRIMARY}>
                Registrar cierre
              </button>
            </div>
          </form>
        ) : null}

        {clinicClosures.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Sin días de cierre general programados próximamente.
          </p>
        ) : (
          <ul className="space-y-2">
            {clinicClosures.map((closure) => (
              <li
                key={closure.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-divider bg-surface px-3 py-2.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-ink">{formatDateGmt6(closure.dateGmt6)}</p>
                  <p className="text-xs text-ink-muted">
                    {closure.reason} · registrado por {closure.updatedByName}
                  </p>
                </div>
                {!isSpecialistSelf ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleDeleteClosure(closure.id)}
                    className={BTN_DANGER}
                  >
                    Retirar cierre
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        </div>
      </SectionCard>

      {/* Horario por especialista */}
      <SectionCard
        title={
          isSpecialistSelf
            ? 'Mi horario semanal'
            : 'Disponibilidad por especialista (solo consulta)'
        }
        description={
          isSpecialistSelf
            ? 'Define tus días y horarios de atención, o conserva el horario general de la clínica.'
            : 'Consulta el horario configurado por cada especialista. Solo cada especialista edita su propia disponibilidad.'
        }
        actions={
          !isSpecialistSelf ? (
            <div className="min-w-64">
              <label htmlFor="schedule-spec-select" className="block text-xs font-semibold text-ink">
                Especialista seleccionado
              </label>
              <select
                id="schedule-spec-select"
                value={targetSpecialistId}
                onChange={(e) => setSelectedSpecialistId(e.target.value)}
                className={INPUT_CLASS}
              >
                {activeSpecialists.map((spec) => (
                  <option key={spec.id} value={spec.id}>
                    {spec.fullName} ({spec.specialty ?? 'General'})
                  </option>
                ))}
              </select>
            </div>
          ) : undefined
        }
      >
        <div className="space-y-4">

        <label className="flex items-center gap-2.5 text-sm font-medium text-ink">
          <input
            type="checkbox"
            checked={useClinicFallback}
            disabled={!isSpecialistSelf}
            onChange={(e) => setUseClinicFallback(e.target.checked)}
            className="h-4 w-4 rounded border-slate-400"
          />
          <span>Usar el horario general de la clínica</span>
        </label>

        {useClinicFallback ? (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-ink-muted">
            <p className="font-semibold text-ink">Horario semanal efectivo actual (heredado de clínica):</p>
            <p className="mt-1 font-mono">
              {specEffectivePreview.length === 0
                ? 'Sin bloques configurados en la clínica.'
                : specEffectivePreview
                    .map((s) => `${SCHEDULE_DAY_LABELS[s.dayOfWeek]} ${s.startTime}-${s.endTime}`)
                    .join(' · ')}
            </p>
          </div>
        ) : (
          <WeeklySlotsEditor
            slots={specSlotsDraft}
            onChange={setSpecSlotsDraft}
            idPrefix="spec-sched"
            disabled={!isSpecialistSelf}
          />
        )}

        {isSpecialistSelf ? (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={submitting || !targetSpecialistId}
              onClick={handleSaveSpecialistSchedule}
              className={BTN_PRIMARY}
            >
              Guardar mi horario
            </button>
          </div>
        ) : null}
        </div>
      </SectionCard>

      {/* Excepciones por fecha */}
      <SectionCard
        title={
          isSpecialistSelf
            ? 'Mis días no laborables y jornadas especiales'
            : 'Excepciones del especialista (solo consulta)'
        }
        description={
          isSpecialistSelf
            ? 'Registra días en los que no atenderás o un horario distinto para una fecha específica. Si hay citas activas, primero deberán reprogramarse.'
            : 'Excepciones próximas registradas por el especialista seleccionado.'
        }
      >
        <div className="space-y-4">

        {isSpecialistSelf ? (
          <form onSubmit={handleSaveException} className="grid gap-3 rounded-md border border-divider bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="ex-date" className="block text-xs font-semibold text-ink">
              Fecha
            </label>
            <input
              id="ex-date"
              type="date"
              value={exDate}
              onChange={(e) => setExDate(e.target.value)}
              required
              className="mt-1 w-full rounded-md border bg-surface px-3 py-2 font-mono text-sm"
            />
          </div>

          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                checked={exIsUnavailable}
                onChange={(e) => setExIsUnavailable(e.target.checked)}
                className="h-4 w-4 rounded border-slate-400"
              />
              <span>Día inhábil (no labora)</span>
            </label>
          </div>

          {!exIsUnavailable ? (
            <>
              <div>
                <label htmlFor="ex-start" className="block text-xs font-semibold text-ink">
                  Inicio especial (HH:mm)
                </label>
                <input
                  id="ex-start"
                  type="time"
                  value={exStartTime}
                  onChange={(e) => setExStartTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-md border bg-surface px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label htmlFor="ex-end" className="block text-xs font-semibold text-ink">
                  Fin especial (HH:mm)
                </label>
                <input
                  id="ex-end"
                  type="time"
                  value={exEndTime}
                  onChange={(e) => setExEndTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-md border bg-surface px-3 py-2 font-mono text-sm"
                />
              </div>
            </>
          ) : null}

          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="ex-reason" className="block text-xs font-semibold text-ink">
              Motivo de la excepción <span aria-hidden="true">*</span>
            </label>
            <input
              id="ex-reason"
              type="text"
              value={exReason}
              onChange={(e) => setExReason(e.target.value)}
              required
              placeholder="Ej. Congreso médico o guardia dominical extraordinaria"
              className="mt-1 w-full rounded-md border bg-surface px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting || !targetSpecialistId}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-clinical px-4 py-2 text-sm font-semibold text-white hover:bg-clinical-hover disabled:opacity-60"
            >
              Guardar excepción
            </button>
          </div>
        </form>
        ) : null}

        {specExceptions.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Sin excepciones próximas registradas para este especialista.
          </p>
        ) : (
          <ul className="space-y-2">
            {specExceptions.map((ex) => (
              <li
                key={ex.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-divider bg-surface px-3 py-2.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-ink">
                    {formatDateGmt6(ex.dateGmt6)}:{' '}
                    {ex.isUnavailable
                      ? 'Día inhábil completo'
                      : `Jornada especial ${ex.customStartTime} - ${ex.customEndTime}`}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {ex.reason} (registrado por {ex.createdByName})
                  </p>
                </div>
                {isSpecialistSelf ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDeleteException(ex.id)}
                    className="min-h-11 rounded-md border border-red-200 px-3 py-1.5 text-xs font-semibold text-critical-ink hover:bg-critical-bg"
                  >
                    Eliminar excepción
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        </div>
      </SectionCard>

      {/* Próximas citas en solo lectura para Especialista */}
      {isSpecialistSelf ? (
        <SectionCard
          title="Mis citas programadas (solo consulta)"
          description="Solo el personal auxiliar vinculado puede programar, reprogramar o actualizar citas."
        >

          {authMode === 'identity' ? (
            liveOwnAppointments.length === 0 ? (
              <p className="text-xs text-ink-muted">Sin citas programadas por el momento.</p>
            ) : (
              <ul className="space-y-2">
                {liveOwnAppointments.map((apt) => {
                  const patientInfo = resolvePatientDisplayBff(
                    apt.patientId,
                    activeLive?.visiblePatients ?? patients,
                  )
                  return (
                    <li
                      key={apt.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="font-mono text-xs font-semibold text-ink">
                          {formatDateTimeGmt6(apt.scheduledStartGmt6)} ({apt.durationMinutes} min)
                        </p>
                        <p className="font-semibold text-ink">
                          {patientInfo.fullName} ({patientInfo.patientCode})
                        </p>
                        <p className="text-xs text-ink-muted">{apt.reason}</p>
                      </div>
                      <StatusBadge tone="info" label={apt.status} />
                    </li>
                  )
                })}
              </ul>
            )
          ) : ownMockAppointments.length === 0 ? (
            <p className="text-xs text-ink-muted">Sin citas registradas.</p>
          ) : (
            <ul className="space-y-2">
              {ownMockAppointments.map((apt) => {
                const patient = patients.find((p) => p.id === apt.patientId)
                return (
                  <li
                    key={apt.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-divider bg-slate-50 px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-mono text-xs font-semibold text-ink">
                        {formatDateTimeGmt6(apt.scheduledStartGmt6)} ({apt.durationMinutes} min)
                      </p>
                      <p className="font-semibold text-ink">
                        {patient?.fullName ?? apt.patientId} ({patient?.patientCode})
                      </p>
                      <p className="text-xs text-ink-muted">{apt.reason}</p>
                    </div>
                    <StatusBadge tone="info" label={apt.status} />
                  </li>
                )
              })}
            </ul>
          )}
        </SectionCard>
      ) : null}
    </div>
  )
}
