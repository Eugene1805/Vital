import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertBanner,
  BTN_DANGER,
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_SOFT,
  FormField,
  HeaderStatCard,
  INPUT_CLASS,
  PageHeader,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { formatDateTimeGmt6, todayGmt6Date } from '../../design-system/gmt6.ts'
import { ClinicIcon, ClockIcon, PlusIcon } from '../../design-system/Icons.tsx'
import { StatusBadge, type BadgeTone } from '../../design-system/StatusBadge.tsx'
import type {
  ConsultationRoom,
  ConsultationRoomAssignment,
  OperatingRoom,
  OperatingRoomReservation,
  OperatingRoomReservationStatus,
  ScheduleDayOfWeek,
} from '../../domain/types.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import {
  AgendaApiError,
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_ORDER,
  createAgendaClient,
  isSameSpecialistBff,
  resolveActiveSpecialistsBff,
} from '../../services/agendaClient.ts'

const STATUS_BADGE_MAP: Record<
  OperatingRoomReservationStatus,
  { tone: BadgeTone; label: string }
> = {
  PENDIENTE_CONFIRMACION: { tone: 'warning', label: 'Pendiente de confirmación' },
  CONFIRMADA: { tone: 'positive', label: 'Confirmada' },
  RECHAZADA: { tone: 'critical', label: 'Rechazada' },
  CANCELADA: { tone: 'neutral', label: 'Cancelada' },
  COMPLETADA: { tone: 'info', label: 'Completada' },
}

const WEEKDAYS_DEFAULT: ScheduleDayOfWeek[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
]

export function FacilityResourcesPage() {
  const {
    currentUser,
    currentTenant,
    authMode,
    agendaApiUrl,
    accounts,
    identityDirectory,
    refreshIdentityDirectory,
    consultationRooms: mockRooms,
    consultationRoomAssignments: mockAssignments,
    operatingRooms: mockOrs,
    operatingRoomReservations: mockOrReservations,
    createConsultationRoom,
    toggleConsultationRoomActive,
    createConsultationRoomAssignment,
    removeConsultationRoomAssignment,
    createOperatingRoom,
    toggleOperatingRoomActive,
    requestOperatingRoomReservation,
    decideOperatingRoomReservation,
  } = useMockStore()

  const isLive = authMode === 'identity'
  const agendaClient = useMemo(() => createAgendaClient(agendaApiUrl), [agendaApiUrl])

  const [activeTab, setActiveTab] = useState<'consultorios' | 'quirofanos'>('consultorios')
  const [banner, setBanner] = useState<{ tone: 'positive' | 'critical'; text: string } | null>(null)
  const [liveRevision, setLiveRevision] = useState(0)
  const [liveData, setLiveData] = useState<{
    key: string
    rooms: ConsultationRoom[]
    assignments: ConsultationRoomAssignment[]
    operatingRooms: OperatingRoom[]
    reservations: OperatingRoomReservation[]
  }>({
    key: '',
    rooms: [],
    assignments: [],
    operatingRooms: [],
    reservations: [],
  })

  // Formularios de consultorios
  const [roomCode, setRoomCode] = useState('')
  const [roomName, setRoomName] = useState('')
  const [roomLocation, setRoomLocation] = useState('')

  const [assignRoomId, setAssignRoomId] = useState('')
  const [assignSpecialistId, setAssignSpecialistId] = useState('')
  const [assignStartDate, setAssignStartDate] = useState(() => todayGmt6Date())
  const [assignEndDate, setAssignEndDate] = useState(() => {
    const year = Number(todayGmt6Date().slice(0, 4)) + 1
    return `${year}${todayGmt6Date().slice(4)}`
  })
  const [assignStartTime, setAssignStartTime] = useState('07:00')
  const [assignEndTime, setAssignEndTime] = useState('14:00')
  const [assignDays, setAssignDays] = useState<ScheduleDayOfWeek[]>(WEEKDAYS_DEFAULT)
  const [assignNotes, setAssignNotes] = useState('')

  // Formularios de quirófanos y reservas
  const [orCode, setOrCode] = useState('')
  const [orName, setOrName] = useState('')
  const [orLocation, setOrLocation] = useState('')
  const [orEquipment, setOrEquipment] = useState('')

  const [resOrId, setResOrId] = useState('')
  const [resSpecialistId, setResSpecialistId] = useState('')
  const [resDate, setResDate] = useState(() => todayGmt6Date())
  const [resTime, setResTime] = useState('09:00')
  const [resDuration, setResDuration] = useState('90')
  const [resPurpose, setResPurpose] = useState('')
  const [resStatusFilter, setResStatusFilter] = useState<'ALL' | OperatingRoomReservationStatus>('ALL')
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const liveKey = isLive && currentTenant ? `${currentTenant.id}:${liveRevision}` : ''
  const loadingLive = Boolean(liveKey) && liveData.key !== liveKey

  const reloadLiveFacilities = () => {
    setLiveRevision((rev) => rev + 1)
  }

  useEffect(() => {
    if (!liveKey) return
    let cancelled = false
    void refreshIdentityDirectory()
    Promise.all([
      agendaClient.listConsultationRooms(true),
      agendaClient.listConsultationRoomAssignments(),
      agendaClient.listOperatingRooms(true),
      agendaClient.listOperatingRoomReservations(),
    ])
      .then(([rooms, assignments, operatingRooms, reservations]) => {
        if (!cancelled) {
          setLiveData({ key: liveKey, rooms, assignments, operatingRooms, reservations })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLiveData((prev) => ({ ...prev, key: liveKey }))
          setBanner({
            tone: 'critical',
            text:
              err instanceof AgendaApiError
                ? err.problem.message
                : 'No fue posible consultar los consultorios y quirófanos de la clínica.',
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [agendaClient, liveKey, refreshIdentityDirectory])

  const rooms = useMemo(
    () =>
      isLive
        ? liveData.rooms
        : mockRooms.filter((r) => r.tenantId === currentTenant?.id),
    [currentTenant?.id, isLive, liveData.rooms, mockRooms],
  )

  const assignments = useMemo(
    () =>
      isLive
        ? liveData.assignments
        : mockAssignments.filter((a) => a.tenantId === currentTenant?.id && a.active),
    [currentTenant?.id, isLive, liveData.assignments, mockAssignments],
  )

  const operatingRooms = useMemo(
    () =>
      isLive
        ? liveData.operatingRooms
        : mockOrs.filter((r) => r.tenantId === currentTenant?.id),
    [currentTenant?.id, isLive, liveData.operatingRooms, mockOrs],
  )

  const reservations = useMemo(
    () =>
      isLive
        ? liveData.reservations
        : mockOrReservations.filter((r) => r.tenantId === currentTenant?.id),
    [currentTenant?.id, isLive, liveData.reservations, mockOrReservations],
  )

  const specialistOptions = useMemo(() => {
    if (isLive) {
      return resolveActiveSpecialistsBff(currentTenant?.id ?? null, identityDirectory?.accounts ?? null)
    }
    return accounts
      .filter(
        (a) =>
          a.tenantId === currentTenant?.id && a.role === 'ESPECIALISTA' && a.active,
      )
      .map((a) => ({ id: a.id, fullName: a.fullName, specialty: a.specialty }))
  }, [accounts, currentTenant?.id, identityDirectory?.accounts, isLive])

  const auxiliarySpecialistOptions = useMemo(() => {
    if (!currentUser || currentUser.role !== 'AUXILIAR') return specialistOptions
    const linked = currentUser.linkedSpecialistIds ?? []
    if (linked.length === 0) return specialistOptions
    const filtered = specialistOptions.filter((s) =>
      linked.some((lid) => isSameSpecialistBff(lid, s.id)),
    )
    return filtered.length > 0 ? filtered : specialistOptions
  }, [currentUser, specialistOptions])

  if (!currentUser || !currentTenant) return null

  const isAdmin = currentUser.role === 'ADMIN_CLINICA'
  const canRequestOr = currentUser.role === 'ESPECIALISTA' || currentUser.role === 'AUXILIAR'
  const activeRoomsList = rooms.filter((r) => r.active)
  const activeOrList = operatingRooms.filter((r) => r.active)
  const pendingOrCount = reservations.filter((r) => r.status === 'PENDIENTE_CONFIRMACION').length

  const effectiveAssignRoomId = assignRoomId || activeRoomsList[0]?.id || ''
  const effectiveAssignSpecId = assignSpecialistId || specialistOptions[0]?.id || ''
  const effectiveResOrId = resOrId || activeOrList[0]?.id || ''
  const effectiveResSpecId = resSpecialistId || auxiliarySpecialistOptions[0]?.id || ''

  const handleToggleDay = (day: ScheduleDayOfWeek) => {
    setAssignDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    )
  }

  const handleCreateConsultationRoom = async (event: FormEvent) => {
    event.preventDefault()
    setBanner(null)
    if (isLive) {
      setBusy(true)
      try {
        await agendaClient.createConsultationRoom({
          code: roomCode,
          name: roomName,
          location: roomLocation || null,
        })
        setRoomCode('')
        setRoomName('')
        setRoomLocation('')
        setBanner({ tone: 'positive', text: 'Consultorio registrado correctamente.' })
        reloadLiveFacilities()
      } catch (err) {
        setBanner({
          tone: 'critical',
          text: err instanceof AgendaApiError ? err.problem.message : 'No fue posible crear el consultorio.',
        })
      } finally {
        setBusy(false)
      }
      return
    }

    const res = createConsultationRoom({ code: roomCode, name: roomName, location: roomLocation })
    if (!res.allowed) {
      setBanner({ tone: 'critical', text: res.message })
      return
    }
    setRoomCode('')
    setRoomName('')
    setRoomLocation('')
    setBanner({ tone: 'positive', text: 'Consultorio registrado correctamente.' })
  }

  const handleToggleRoomStatus = async (room: ConsultationRoom) => {
    setBanner(null)
    if (isLive) {
      setBusy(true)
      try {
        await agendaClient.setConsultationRoomStatus(room.id, !room.active)
        setBanner({
          tone: 'positive',
          text: `Consultorio ${room.code} ${!room.active ? 'activado' : 'desactivado'}.`,
        })
        reloadLiveFacilities()
      } catch (err) {
        setBanner({
          tone: 'critical',
          text: err instanceof AgendaApiError ? err.problem.message : 'No fue posible actualizar el consultorio.',
        })
      } finally {
        setBusy(false)
      }
      return
    }

    const res = toggleConsultationRoomActive(room.id)
    setBanner(
      res.allowed
        ? { tone: 'positive', text: `Consultorio ${room.code} actualizado.` }
        : { tone: 'critical', text: res.message },
    )
  }

  const handleCreateAssignment = async (event: FormEvent) => {
    event.preventDefault()
    setBanner(null)
    if (!effectiveAssignRoomId || !effectiveAssignSpecId) {
      setBanner({ tone: 'critical', text: 'Selecciona un consultorio y un especialista activos.' })
      return
    }

    if (isLive) {
      setBusy(true)
      try {
        const spec = specialistOptions.find((s) => s.id === effectiveAssignSpecId)
        await agendaClient.createConsultationRoomAssignment({
          consultationRoomId: effectiveAssignRoomId,
          specialistId: effectiveAssignSpecId,
          specialistName: spec?.fullName ?? null,
          startDateGmt6: assignStartDate,
          endDateGmt6: assignEndDate,
          dailyStartTime: assignStartTime,
          dailyEndTime: assignEndTime,
          daysOfWeek: assignDays,
          notes: assignNotes || null,
        })
        setAssignNotes('')
        setBanner({ tone: 'positive', text: 'Turno y periodo asignados al consultorio correctamente.' })
        reloadLiveFacilities()
      } catch (err) {
        setBanner({
          tone: 'critical',
          text: err instanceof AgendaApiError ? err.problem.message : 'No fue posible asignar el turno al consultorio.',
        })
      } finally {
        setBusy(false)
      }
      return
    }

    const res = createConsultationRoomAssignment({
      consultationRoomId: effectiveAssignRoomId,
      specialistId: effectiveAssignSpecId,
      startDateGmt6: assignStartDate,
      endDateGmt6: assignEndDate,
      dailyStartTime: assignStartTime,
      dailyEndTime: assignEndTime,
      daysOfWeek: assignDays,
      notes: assignNotes,
    })
    if (!res.allowed) {
      setBanner({ tone: 'critical', text: res.message })
      return
    }
    setAssignNotes('')
    setBanner({ tone: 'positive', text: 'Turno y periodo asignados al consultorio correctamente.' })
  }

  const handleDeleteAssignment = async (assignmentId: string) => {
    setBanner(null)
    if (isLive) {
      setBusy(true)
      try {
        await agendaClient.deleteConsultationRoomAssignment(assignmentId)
        setBanner({ tone: 'positive', text: 'Asignación de consultorio retirada.' })
        reloadLiveFacilities()
      } catch (err) {
        setBanner({
          tone: 'critical',
          text: err instanceof AgendaApiError ? err.problem.message : 'No fue posible retirar la asignación.',
        })
      } finally {
        setBusy(false)
      }
      return
    }

    const res = removeConsultationRoomAssignment(assignmentId)
    setBanner(
      res.allowed
        ? { tone: 'positive', text: 'Asignación de consultorio retirada.' }
        : { tone: 'critical', text: res.message },
    )
  }

  const handleCreateOperatingRoom = async (event: FormEvent) => {
    event.preventDefault()
    setBanner(null)
    if (isLive) {
      setBusy(true)
      try {
        await agendaClient.createOperatingRoom({
          code: orCode,
          name: orName,
          location: orLocation || null,
          equipmentNotes: orEquipment || null,
        })
        setOrCode('')
        setOrName('')
        setOrLocation('')
        setOrEquipment('')
        setBanner({ tone: 'positive', text: 'Quirófano registrado correctamente.' })
        reloadLiveFacilities()
      } catch (err) {
        setBanner({
          tone: 'critical',
          text: err instanceof AgendaApiError ? err.problem.message : 'No fue posible registrar el quirófano.',
        })
      } finally {
        setBusy(false)
      }
      return
    }

    const res = createOperatingRoom({
      code: orCode,
      name: orName,
      location: orLocation,
      equipmentNotes: orEquipment,
    })
    if (!res.allowed) {
      setBanner({ tone: 'critical', text: res.message })
      return
    }
    setOrCode('')
    setOrName('')
    setOrLocation('')
    setOrEquipment('')
    setBanner({ tone: 'positive', text: 'Quirófano registrado correctamente.' })
  }

  const handleToggleOrStatus = async (room: OperatingRoom) => {
    setBanner(null)
    if (isLive) {
      setBusy(true)
      try {
        await agendaClient.setOperatingRoomStatus(room.id, !room.active)
        setBanner({
          tone: 'positive',
          text: `Quirófano ${room.code} ${!room.active ? 'activado' : 'desactivado'}.`,
        })
        reloadLiveFacilities()
      } catch (err) {
        setBanner({
          tone: 'critical',
          text: err instanceof AgendaApiError ? err.problem.message : 'No fue posible actualizar el quirófano.',
        })
      } finally {
        setBusy(false)
      }
      return
    }

    const res = toggleOperatingRoomActive(room.id)
    setBanner(
      res.allowed
        ? { tone: 'positive', text: `Quirófano ${room.code} actualizado.` }
        : { tone: 'critical', text: res.message },
    )
  }

  const handleRequestOrReservation = async (event: FormEvent) => {
    event.preventDefault()
    setBanner(null)
    if (!effectiveResOrId) {
      setBanner({ tone: 'critical', text: 'Selecciona un quirófano activo.' })
      return
    }

    const normalizedTime = resTime.length === 5 ? `${resTime}:00` : resTime
    const reservedStartGmt6 = `${resDate}T${normalizedTime}-06:00`
    const durationMinutes = Number(resDuration)

    if (isLive) {
      setBusy(true)
      try {
        const spec = auxiliarySpecialistOptions.find((s) => s.id === effectiveResSpecId)
        await agendaClient.createOperatingRoomReservation({
          operatingRoomId: effectiveResOrId,
          specialistId: currentUser.role === 'AUXILIAR' ? effectiveResSpecId : null,
          specialistName:
            currentUser.role === 'AUXILIAR' ? (spec?.fullName ?? null) : currentUser.fullName,
          reservedStartGmt6,
          durationMinutes,
          purpose: resPurpose,
        })
        setResPurpose('')
        setBanner({
          tone: 'positive',
          text: 'Solicitud de reserva enviada. Queda pendiente de confirmación administrativa.',
        })
        reloadLiveFacilities()
      } catch (err) {
        setBanner({
          tone: 'critical',
          text: err instanceof AgendaApiError ? err.problem.message : 'No fue posible solicitar la reserva.',
        })
      } finally {
        setBusy(false)
      }
      return
    }

    const res = requestOperatingRoomReservation({
      operatingRoomId: effectiveResOrId,
      specialistId: currentUser.role === 'AUXILIAR' ? effectiveResSpecId : undefined,
      reservedStartGmt6,
      durationMinutes,
      purpose: resPurpose,
    })
    if (!res.allowed) {
      setBanner({ tone: 'critical', text: res.message })
      return
    }
    setResPurpose('')
    setBanner({
      tone: 'positive',
      text: 'Solicitud de reserva enviada. Queda pendiente de confirmación administrativa.',
    })
  }

  const handleDecision = async (
    reservationId: string,
    action: 'CONFIRM' | 'REJECT' | 'COMPLETE' | 'CANCEL',
  ) => {
    setBanner(null)
    const note = decisionNotes[reservationId]?.trim() || undefined
    if (isLive) {
      setBusy(true)
      try {
        if (action === 'CONFIRM') {
          await agendaClient.confirmOperatingRoomReservation(reservationId, note)
        } else if (action === 'REJECT') {
          await agendaClient.rejectOperatingRoomReservation(reservationId, note)
        } else if (action === 'COMPLETE') {
          await agendaClient.completeOperatingRoomReservation(reservationId, note)
        } else {
          await agendaClient.cancelOperatingRoomReservation(reservationId, note)
        }
        setBanner({ tone: 'positive', text: 'Estado de la reserva actualizado correctamente.' })
        reloadLiveFacilities()
      } catch (err) {
        setBanner({
          tone: 'critical',
          text: err instanceof AgendaApiError ? err.problem.message : 'No fue posible actualizar la reserva.',
        })
      } finally {
        setBusy(false)
      }
      return
    }

    const res = decideOperatingRoomReservation(reservationId, action, note)
    setBanner(
      res.allowed
        ? { tone: 'positive', text: 'Estado de la reserva actualizado correctamente.' }
        : { tone: 'critical', text: res.message },
    )
  }

  const filteredReservations = reservations.filter(
    (r) => resStatusFilter === 'ALL' || r.status === resStatusFilter,
  )

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: isAdmin ? 'Administración' : currentUser.role === 'AUXILIAR' ? 'Operación' : 'Espacio Clínico' },
          { label: 'Consultorios y quirófanos' },
        ]}
        icon={<ClinicIcon className="h-5 w-5" />}
        title="Consultorios y quirófanos"
        description={`Gestión de consultorios por turno, asignación de especialistas y reservas de quirófanos para ${currentTenant.name}.`}
        stats={
          <div className="flex flex-wrap gap-3">
            <HeaderStatCard
              icon={<ClinicIcon className="h-5 w-5" />}
              label="Consultorios activos"
              value={activeRoomsList.length}
              tone="blue"
            />
            <HeaderStatCard
              icon={<ClockIcon className="h-5 w-5" />}
              label="Quirófanos pendientes"
              value={pendingOrCount}
              tone={pendingOrCount > 0 ? 'amber' : 'blue'}
            />
          </div>
        }
      />

      {banner ? (
        <AlertBanner tone={banner.tone} message={banner.text} onDismiss={() => setBanner(null)} />
      ) : null}

      <div className="flex flex-wrap gap-2 border-b border-divider pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('consultorios')}
          className={activeTab === 'consultorios' ? BTN_PRIMARY : BTN_SECONDARY}
        >
          Consultorios y turnos ({rooms.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('quirofanos')}
          className={activeTab === 'quirofanos' ? BTN_PRIMARY : BTN_SECONDARY}
        >
          Quirófanos y reservas ({operatingRooms.length})
        </button>
        {isLive ? (
          <button
            type="button"
            disabled={loadingLive}
            onClick={reloadLiveFacilities}
            className={BTN_GHOST}
          >
            {loadingLive ? 'Actualizando…' : 'Actualizar datos'}
          </button>
        ) : null}
      </div>

      {activeTab === 'consultorios' ? (
        <div className="space-y-6">
          {isAdmin ? (
            <div className="grid gap-6 lg:grid-cols-2">
              <SectionCard
                title="Registrar consultorio"
                description="Cada consultorio cuenta con su identificador y nombre único dentro de la clínica."
              >
                <form className="space-y-3" onSubmit={(e) => void handleCreateConsultationRoom(e)}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField id="croom-code" label="Identificador" required>
                      <input
                        id="croom-code"
                        className={`${INPUT_CLASS} font-mono uppercase`}
                        placeholder="Ej. CONS-103"
                        value={roomCode}
                        onChange={(e) => setRoomCode(e.target.value)}
                        required
                      />
                    </FormField>
                    <FormField id="croom-name" label="Nombre del consultorio" required>
                      <input
                        id="croom-name"
                        className={INPUT_CLASS}
                        placeholder="Ej. Consultorio 3 - Pediatría"
                        value={roomName}
                        onChange={(e) => setRoomName(e.target.value)}
                        required
                      />
                    </FormField>
                  </div>
                  <FormField id="croom-loc" label="Ubicación física">
                    <input
                      id="croom-loc"
                      className={INPUT_CLASS}
                      placeholder="Ej. Planta Alta, Ala Sur"
                      value={roomLocation}
                      onChange={(e) => setRoomLocation(e.target.value)}
                    />
                  </FormField>
                  <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                    <PlusIcon className="h-4 w-4" />
                    <span>Agregar consultorio</span>
                  </button>
                </form>
              </SectionCard>

              <SectionCard
                title="Asignar consultorio por periodo y horario diario"
                description="Asigna turnos contiguos sin traslapes en el mismo consultorio (por ejemplo 07:00-14:00 y 14:00-21:00)."
              >
                <form className="space-y-3" onSubmit={(e) => void handleCreateAssignment(e)}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField id="assign-room" label="Consultorio" required>
                      <select
                        id="assign-room"
                        className={INPUT_CLASS}
                        value={effectiveAssignRoomId}
                        onChange={(e) => setAssignRoomId(e.target.value)}
                      >
                        {activeRoomsList.map((room) => (
                          <option key={room.id} value={room.id}>
                            {room.code} - {room.name}
                          </option>
                        ))}
                      </select>
                    </FormField>
                    <FormField id="assign-spec" label="Especialista" required>
                      <select
                        id="assign-spec"
                        className={INPUT_CLASS}
                        value={effectiveAssignSpecId}
                        onChange={(e) => setAssignSpecialistId(e.target.value)}
                      >
                        {specialistOptions.map((spec) => (
                          <option key={spec.id} value={spec.id}>
                            {spec.fullName}
                            {spec.specialty ? ` (${spec.specialty})` : ''}
                          </option>
                        ))}
                      </select>
                    </FormField>
                    <FormField id="assign-start-date" label="Fecha de inicio" required>
                      <input
                        id="assign-start-date"
                        type="date"
                        className={`${INPUT_CLASS} font-mono`}
                        value={assignStartDate}
                        onChange={(e) => setAssignStartDate(e.target.value)}
                        required
                      />
                    </FormField>
                    <FormField id="assign-end-date" label="Fecha de fin" required>
                      <input
                        id="assign-end-date"
                        type="date"
                        className={`${INPUT_CLASS} font-mono`}
                        value={assignEndDate}
                        onChange={(e) => setAssignEndDate(e.target.value)}
                        required
                      />
                    </FormField>
                    <FormField id="assign-start-time" label="Hora entrada diaria" required>
                      <input
                        id="assign-start-time"
                        type="time"
                        className={`${INPUT_CLASS} font-mono`}
                        value={assignStartTime}
                        onChange={(e) => setAssignStartTime(e.target.value)}
                        required
                      />
                    </FormField>
                    <FormField id="assign-end-time" label="Hora salida diaria" required>
                      <input
                        id="assign-end-time"
                        type="time"
                        className={`${INPUT_CLASS} font-mono`}
                        value={assignEndTime}
                        onChange={(e) => setAssignEndTime(e.target.value)}
                        required
                      />
                    </FormField>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={BTN_SOFT}
                      onClick={() => {
                        setAssignStartTime('07:00')
                        setAssignEndTime('14:00')
                        setAssignNotes('Turno matutino')
                      }}
                    >
                      Turno matutino (07:00 a 14:00)
                    </button>
                    <button
                      type="button"
                      className={BTN_SOFT}
                      onClick={() => {
                        setAssignStartTime('14:00')
                        setAssignEndTime('21:00')
                        setAssignNotes('Turno vespertino')
                      }}
                    >
                      Turno vespertino (14:00 a 21:00)
                    </button>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-ink">Días aplicables</span>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {SCHEDULE_DAY_ORDER.map((day) => {
                        const checked = assignDays.includes(day)
                        return (
                          <label
                            key={day}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium ${
                              checked
                                ? 'border-clinical bg-clinical/10 text-ink'
                                : 'border-divider bg-surface text-ink-muted'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleDay(day)}
                            />
                            <span>{SCHEDULE_DAY_LABELS[day]}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>

                  <FormField id="assign-notes" label="Notas del turno">
                    <input
                      id="assign-notes"
                      className={INPUT_CLASS}
                      placeholder="Ej. Turno matutino o consulta de seguimiento"
                      value={assignNotes}
                      onChange={(e) => setAssignNotes(e.target.value)}
                    />
                  </FormField>

                  <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                    Asignar consultorio
                  </button>
                </form>
              </SectionCard>
            </div>
          ) : null}

          <SectionCard
            title="Catálogo de consultorios de la clínica"
            description="Consultorios disponibles y especialistas asignados por periodo y horario diario."
          >
            {rooms.length === 0 ? (
              <p className="text-sm text-ink-muted">No hay consultorios registrados todavía.</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {rooms.map((room) => {
                  const roomAssignments = assignments.filter((a) => a.consultationRoomId === room.id)
                  return (
                    <article
                      key={room.id}
                      className="space-y-3 rounded-lg border border-divider bg-surface p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-ink">{room.code}</span>
                            <StatusBadge
                              tone={room.active ? 'positive' : 'neutral'}
                              label={room.active ? 'Activo' : 'Inactivo'}
                            />
                          </div>
                          <h3 className="mt-1 text-base font-bold text-ink">{room.name}</h3>
                          {room.location ? (
                            <p className="text-xs text-ink-muted">{room.location}</p>
                          ) : null}
                        </div>
                        {isAdmin ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleRoomStatus(room)}
                            className={BTN_SECONDARY}
                          >
                            {room.active ? 'Desactivar' : 'Activar'}
                          </button>
                        ) : null}
                      </div>

                      <div className="border-t border-divider pt-3">
                        <p className="text-xs font-semibold text-ink">
                          Turnos asignados ({roomAssignments.length})
                        </p>
                        {roomAssignments.length === 0 ? (
                          <p className="mt-1 text-xs text-ink-muted">Sin especialistas asignados.</p>
                        ) : (
                          <ul className="mt-2 space-y-2">
                            {roomAssignments.map((assign) => {
                              const isOwnShift =
                                currentUser.role === 'ESPECIALISTA' &&
                                isSameSpecialistBff(currentUser.id, assign.specialistId)
                              return (
                                <li
                                  key={assign.id}
                                  className={`rounded-md border px-3 py-2 text-xs ${
                                    isOwnShift
                                      ? 'border-clinical/40 bg-clinical/5'
                                      : 'border-divider bg-slate-50'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold text-ink">
                                      {assign.specialistName}
                                      {isOwnShift ? ' (Tu turno)' : ''}
                                    </span>
                                    <span className="font-mono font-bold text-ink">
                                      {assign.dailyStartTime} - {assign.dailyEndTime}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-ink-muted">
                                    Periodo: <span className="font-mono">{assign.startDateGmt6}</span> al{' '}
                                    <span className="font-mono">{assign.endDateGmt6}</span>
                                  </p>
                                  <p className="mt-0.5 text-ink-muted">
                                    Días:{' '}
                                    {assign.daysOfWeek
                                      .map((d) => SCHEDULE_DAY_LABELS[d] ?? d)
                                      .join(', ')}
                                  </p>
                                  {assign.notes ? (
                                    <p className="mt-0.5 text-ink-muted">Nota: {assign.notes}</p>
                                  ) : null}
                                  {isAdmin ? (
                                    <div className="mt-2">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleDeleteAssignment(assign.id)}
                                        className="text-xs font-semibold text-critical-ink hover:underline"
                                      >
                                        Retirar asignación
                                      </button>
                                    </div>
                                  ) : null}
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </SectionCard>
        </div>
      ) : (
        <div className="space-y-6">
          {isAdmin ? (
            <SectionCard
              title="Registrar quirófano"
              description="Da de alta los quirófanos disponibles en la clínica para que el personal médico pueda reservarlos."
            >
              <form className="space-y-3" onSubmit={(e) => void handleCreateOperatingRoom(e)}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <FormField id="or-code" label="Identificador" required>
                    <input
                      id="or-code"
                      className={`${INPUT_CLASS} font-mono uppercase`}
                      placeholder="Ej. QUIR-03"
                      value={orCode}
                      onChange={(e) => setOrCode(e.target.value)}
                      required
                    />
                  </FormField>
                  <FormField id="or-name" label="Nombre del quirófano" required>
                    <input
                      id="or-name"
                      className={INPUT_CLASS}
                      placeholder="Ej. Quirófano Oftalmológico"
                      value={orName}
                      onChange={(e) => setOrName(e.target.value)}
                      required
                    />
                  </FormField>
                  <FormField id="or-loc" label="Ubicación física">
                    <input
                      id="or-loc"
                      className={INPUT_CLASS}
                      placeholder="Nivel 2, Área Quirúrgica"
                      value={orLocation}
                      onChange={(e) => setOrLocation(e.target.value)}
                    />
                  </FormField>
                  <FormField id="or-equip" label="Equipamiento">
                    <input
                      id="or-equip"
                      className={INPUT_CLASS}
                      placeholder="Microscopio quirúrgico, monitor"
                      value={orEquipment}
                      onChange={(e) => setOrEquipment(e.target.value)}
                    />
                  </FormField>
                </div>
                <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                  <PlusIcon className="h-4 w-4" />
                  <span>Agregar quirófano</span>
                </button>
              </form>
            </SectionCard>
          ) : null}

          {canRequestOr ? (
            <SectionCard
              title="Solicitar reserva de quirófano"
              description="Solicita fecha, hora de inicio, duración y motivo o procedimiento. El administrador confirmará la disponibilidad."
            >
              <form className="space-y-3" onSubmit={(e) => void handleRequestOrReservation(e)}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <FormField id="res-or-id" label="Quirófano" required>
                    <select
                      id="res-or-id"
                      className={INPUT_CLASS}
                      value={effectiveResOrId}
                      onChange={(e) => setResOrId(e.target.value)}
                    >
                      {activeOrList.map((room) => (
                        <option key={room.id} value={room.id}>
                          {room.code} - {room.name}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  {currentUser.role === 'AUXILIAR' ? (
                    <FormField id="res-spec-id" label="Especialista responsable" required>
                      <select
                        id="res-spec-id"
                        className={INPUT_CLASS}
                        value={effectiveResSpecId}
                        onChange={(e) => setResSpecialistId(e.target.value)}
                      >
                        {auxiliarySpecialistOptions.map((spec) => (
                          <option key={spec.id} value={spec.id}>
                            {spec.fullName}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  ) : null}
                  <FormField id="res-date" label="Fecha" required>
                    <input
                      id="res-date"
                      type="date"
                      className={`${INPUT_CLASS} font-mono`}
                      value={resDate}
                      onChange={(e) => setResDate(e.target.value)}
                      required
                    />
                  </FormField>
                  <FormField id="res-time" label="Hora de inicio" required>
                    <input
                      id="res-time"
                      type="time"
                      className={`${INPUT_CLASS} font-mono`}
                      value={resTime}
                      onChange={(e) => setResTime(e.target.value)}
                      required
                    />
                  </FormField>
                  <FormField id="res-dur" label="Duración (minutos)" required>
                    <input
                      id="res-dur"
                      type="number"
                      min={15}
                      max={720}
                      step={15}
                      className={`${INPUT_CLASS} font-mono`}
                      value={resDuration}
                      onChange={(e) => setResDuration(e.target.value)}
                      required
                    />
                  </FormField>
                </div>
                <FormField id="res-purpose" label="Motivo o uso programado" required>
                  <input
                    id="res-purpose"
                    className={INPUT_CLASS}
                    placeholder="Ej. Implante de marcapasos definitivo o colecistectomía laparoscópica"
                    value={resPurpose}
                    onChange={(e) => setResPurpose(e.target.value)}
                    required
                  />
                </FormField>
                <button type="submit" disabled={busy || activeOrList.length === 0} className={BTN_PRIMARY}>
                  Solicitar reserva de quirófano
                </button>
              </form>
            </SectionCard>
          ) : null}

          <SectionCard
            title="Quirófanos registrados"
            description="Salas quirúrgicas habilitadas en la clínica."
          >
            {operatingRooms.length === 0 ? (
              <p className="text-sm text-ink-muted">No hay quirófanos registrados.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {operatingRooms.map((room) => (
                  <div
                    key={room.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-divider bg-surface p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-ink">{room.code}</span>
                        <StatusBadge
                          tone={room.active ? 'positive' : 'neutral'}
                          label={room.active ? 'Activo' : 'Inactivo'}
                        />
                      </div>
                      <h3 className="mt-1 text-base font-bold text-ink">{room.name}</h3>
                      {room.location ? (
                        <p className="text-xs text-ink-muted">{room.location}</p>
                      ) : null}
                      {room.equipmentNotes ? (
                        <p className="mt-1 text-xs text-ink-muted">Equipo: {room.equipmentNotes}</p>
                      ) : null}
                    </div>
                    {isAdmin ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleOrStatus(room)}
                        className={BTN_SECONDARY}
                      >
                        {room.active ? 'Desactivar' : 'Activar'}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard
            title="Agenda y confirmaciones de quirófano"
            description="Seguimiento de solicitudes, confirmación administrativa de disponibilidad y procedimientos completados."
            actions={
              <select
                aria-label="Filtrar reservas por estado"
                className={INPUT_CLASS}
                value={resStatusFilter}
                onChange={(e) =>
                  setResStatusFilter(e.target.value as 'ALL' | OperatingRoomReservationStatus)
                }
              >
                <option value="ALL">Todos los estados</option>
                <option value="PENDIENTE_CONFIRMACION">Pendientes de confirmación</option>
                <option value="CONFIRMADA">Confirmadas</option>
                <option value="COMPLETADA">Completadas</option>
                <option value="RECHAZADA">Rechazadas</option>
                <option value="CANCELADA">Canceladas</option>
              </select>
            }
          >
            {filteredReservations.length === 0 ? (
              <p className="text-sm text-ink-muted">Sin reservas registradas con el filtro actual.</p>
            ) : (
              <ul className="space-y-3">
                {filteredReservations.map((res) => {
                  const badge = STATUS_BADGE_MAP[res.status] ?? {
                    tone: 'neutral' as BadgeTone,
                    label: res.status,
                  }
                  const canCancel =
                    (res.status === 'PENDIENTE_CONFIRMACION' || res.status === 'CONFIRMADA') &&
                    (isAdmin ||
                      res.requestedByAccountId === currentUser.id ||
                      isSameSpecialistBff(currentUser.id, res.specialistId))
                  return (
                    <li
                      key={res.id}
                      className="space-y-3 rounded-lg border border-divider bg-surface p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-ink">
                            {res.operatingRoomCode}
                          </span>
                          <span className="font-semibold text-ink">{res.operatingRoomName}</span>
                          <StatusBadge tone={badge.tone} label={badge.label} />
                        </div>
                        <span className="font-mono text-xs text-ink-muted">
                          {formatDateTimeGmt6(res.reservedStartGmt6)} ({res.durationMinutes} min)
                        </span>
                      </div>

                      <div className="grid gap-1 text-xs text-ink-muted sm:grid-cols-2">
                        <p>
                          <strong className="text-ink">Especialista:</strong> {res.specialistName}
                        </p>
                        <p>
                          <strong className="text-ink">Solicitó:</strong> {res.requestedByName}
                        </p>
                        <p className="sm:col-span-2">
                          <strong className="text-ink">Motivo / uso:</strong> {res.purpose}
                        </p>
                        {res.decidedByName ? (
                          <p className="sm:col-span-2">
                            <strong className="text-ink">Resolución ({res.decidedByName}):</strong>{' '}
                            {res.decisionNote ?? 'Sin observaciones adicionales.'}
                          </p>
                        ) : null}
                      </div>

                      {isAdmin &&
                      (res.status === 'PENDIENTE_CONFIRMACION' || res.status === 'CONFIRMADA') ? (
                        <div className="flex flex-wrap items-end gap-2 border-t border-divider pt-3">
                          <div className="min-w-[14rem] flex-1">
                            <label
                              htmlFor={`or-note-${res.id}`}
                              className="block text-[11px] font-semibold text-ink-muted"
                            >
                              Observación administrativa (opcional)
                            </label>
                            <input
                              id={`or-note-${res.id}`}
                              className={INPUT_CLASS}
                              placeholder="Ej. Sala confirmada con equipo completo"
                              value={decisionNotes[res.id] ?? ''}
                              onChange={(e) =>
                                setDecisionNotes((prev) => ({
                                  ...prev,
                                  [res.id]: e.target.value,
                                }))
                              }
                            />
                          </div>
                          {res.status === 'PENDIENTE_CONFIRMACION' ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDecision(res.id, 'CONFIRM')}
                                className={BTN_PRIMARY}
                              >
                                Confirmar disponibilidad
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDecision(res.id, 'REJECT')}
                                className={BTN_DANGER}
                              >
                                Rechazar
                              </button>
                            </>
                          ) : null}
                          {res.status === 'CONFIRMADA' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDecision(res.id, 'COMPLETE')}
                              className={BTN_SECONDARY}
                            >
                              Marcar completada
                            </button>
                          ) : null}
                          {canCancel ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDecision(res.id, 'CANCEL')}
                              className={BTN_GHOST}
                            >
                              Cancelar reserva
                            </button>
                          ) : null}
                        </div>
                      ) : canCancel ? (
                        <div className="border-t border-divider pt-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDecision(res.id, 'CANCEL')}
                            className={BTN_GHOST}
                          >
                            Cancelar solicitud
                          </button>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  )
}
