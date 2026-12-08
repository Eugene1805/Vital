import { useEffect, useState, type FormEvent } from 'react'
import {
  AlertBanner,
  BTN_DANGER,
  BTN_PLATFORM,
  BTN_SECONDARY,
  ConfirmDialog,
  FormField,
  HeaderStatCard,
  INPUT_CLASS,
  PageHeader,
  SectionCard,
  TableActionMenu,
} from '../../design-system/FormPrimitives.tsx'
import { CheckCircleIcon, ClinicIcon, XCircleIcon } from '../../design-system/Icons.tsx'
import { ModalDialog } from '../../design-system/ModalDialog.tsx'
import { StateView } from '../../design-system/StateView.tsx'
import { StatusBadge } from '../../design-system/StatusBadge.tsx'
import { createIdentityClient } from '../../services/identityClient.ts'

const api = createIdentityClient('')
const tenantsPath = '/v1/tenants'

type Tenant = {
  id: string
  name: string
  publicId: string
  contactEmail?: string
  operationalState: string
  mayAuthenticate: boolean
  usesBilling: boolean | null
  maxActiveAccounts: number | null
  initialProvisioning?: { status: string; lastErrorCode?: string }
}
type Plan = { id: string; name: string; maxActiveAccounts: number }
type Subscription = { planId: string | null; validFrom: string | null; validUntil: string | null; commercialValidityStatus: string }

export function IntegratedClinicsPage() {
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [items, setItems] = useState<Tenant[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [selected, setSelected] = useState('')
  const [tenant, setTenant] = useState<Tenant>()
  const [subscription, setSubscription] = useState<Subscription>()
  const [version, setVersion] = useState('')
  const [revision, refresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [createClinicOpen, setCreateClinicOpen] = useState(false)
  const [createPlanOpen, setCreatePlanOpen] = useState(false)

  // Modo edición, suspensión y diálogos de confirmación / resultado
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState('')
  const [editContact, setEditContact] = useState('')
  const [editPlanId, setEditPlanId] = useState('')
  const [editValidFrom, setEditValidFrom] = useState('')
  const [editValidUntil, setEditValidUntil] = useState('')
  const [editQuota, setEditQuota] = useState('')
  const [editUsesBilling, setEditUsesBilling] = useState<'true' | 'false'>('false')

  const [suspendModalOpen, setSuspendModalOpen] = useState(false)
  const [suspendReason, setSuspendReason] = useState('')
  const [confirmAction, setConfirmAction] = useState<
    | { type: 'update' }
    | { type: 'suspend'; reason: string }
    | { type: 'reactivate' }
    | { type: 'deletePending' }
    | null
  >(null)
  const [resultModal, setResultModal] = useState<{
    tone: 'positive' | 'critical'
    title: string
    message: string
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const init = { signal: controller.signal }
    api.requestWithAutoRefresh<{ items: Tenant[]; totalPages: number }>(tenantsPath + '?page=' + page, init).then(async list => {
      const catalog = await api.requestWithAutoRefresh<{ items: Plan[] }>('/v1/plans', init)
      if (controller.signal.aborted) return
      setItems(list.items)
      setTotalPages(list.totalPages)
      setPlans(catalog.items)
      setLoading(false)
    }).catch((failure: Error) => {
      if (controller.signal.aborted) return
      setError(failure.message)
      setLoading(false)
    })
    return () => controller.abort()
  }, [page, revision])

  useEffect(() => {
    if (!selected) return
    const controller = new AbortController()
    const path = tenantsPath + '/' + selected
    const init = { signal: controller.signal }
    let timeout: number | undefined
    async function load() {
      let stamp = ''
      try {
        const detail = await api.requestWithAutoRefresh<Tenant>(path, init, headers => {
          stamp = headers.get('X-Tenant-Version') ?? ''
        })
        const currentSubscription = await api.requestWithAutoRefresh<Subscription>(path + '/subscription', init)
        if (controller.signal.aborted) return
        setTenant(detail)
        setVersion(stamp)
        setSubscription(currentSubscription)
        if (detail.operationalState === 'PENDIENTE_ADMIN' && detail.initialProvisioning?.status !== 'FAILED_TERMINAL') {
          timeout = window.setTimeout(() => { void load() }, 4000)
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message)
      }
    }
    void load()
    return () => { controller.abort(); window.clearTimeout(timeout) }
  }, [selected, revision])

  async function submit(
    event: FormEvent<HTMLFormElement>,
    run: (data: FormData) => Promise<void>,
    onSuccess?: string,
  ) {
    event.preventDefault()
    setError('')
    setSuccessMessage('')
    setSaving(true)
    try {
      await run(new FormData(event.currentTarget))
      if (onSuccess) setSuccessMessage(onSuccess)
      refresh(value => value + 1)
    } catch (failure) {
      setError((failure as Error).message)
      refresh(value => value + 1)
    } finally {
      setSaving(false)
    }
  }

  async function mutateWithVersion(
    suffix: string,
    method: string,
    expectedVersion: string,
    body?: object,
  ): Promise<string> {
    let nextVersion = expectedVersion
    await api.requestWithAutoRefresh<Tenant>(
      tenantsPath + '/' + selected + suffix,
      {
        method,
        headers: { 'X-Expected-Tenant-Version': expectedVersion },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      (headers) => {
        const headerVersion = headers.get('X-Tenant-Version')
        if (headerVersion) nextVersion = headerVersion
      },
    )
    return nextVersion
  }

  function enterEditMode(current: Tenant, currentSub?: Subscription) {
    setEditName(current.name)
    setEditContact(current.contactEmail ?? '')
    setEditPlanId(currentSub?.planId ?? '')
    setEditValidFrom(currentSub?.validFrom ?? '')
    setEditValidUntil(currentSub?.validUntil ?? '')
    setEditQuota(current.maxActiveAccounts != null ? String(current.maxActiveAccounts) : '')
    setEditUsesBilling(current.usesBilling === true ? 'true' : 'false')
    setIsEditing(true)
  }

  async function executeConfirmedAction() {
    if (!confirmAction || !selectedTenant) return
    const action = confirmAction
    setSaving(true)
    setError('')
    try {
      let currentVer = version
      if (action.type === 'update') {
        const nextName = editName.trim()
        const nextContact = editContact.trim()
        if (
          nextName !== selectedTenant.name ||
          nextContact !== (selectedTenant.contactEmail ?? '')
        ) {
          currentVer = await mutateWithVersion('', 'PATCH', currentVer, {
            name: nextName,
            contactEmail: nextContact,
          })
        }

        if (
          subscription &&
          editPlanId &&
          (editPlanId !== (subscription.planId ?? '') ||
            editValidFrom !== (subscription.validFrom ?? '') ||
            editValidUntil !== (subscription.validUntil ?? ''))
        ) {
          currentVer = await mutateWithVersion('/subscription', 'PUT', currentVer, {
            planId: editPlanId,
            validFrom: editValidFrom,
            validUntil: editValidUntil,
          })
        }

        const nextQuota = Number(editQuota)
        if (
          Number.isFinite(nextQuota) &&
          nextQuota >= 1 &&
          nextQuota !== selectedTenant.maxActiveAccounts
        ) {
          currentVer = await mutateWithVersion('/quota', 'PUT', currentVer, {
            maxActiveAccounts: nextQuota,
          })
        }

        const nextUsesBilling = editUsesBilling === 'true'
        if (nextUsesBilling !== (selectedTenant.usesBilling === true)) {
          await mutateWithVersion('/billing-applicability', 'PUT', currentVer, {
            usesBilling: nextUsesBilling,
          })
        }

        setIsEditing(false)
        setConfirmAction(null)
        refresh((value) => value + 1)
        setResultModal({
          tone: 'positive',
          title: 'Información actualizada',
          message: `Los datos de "${nextName}" se actualizaron correctamente.`,
        })
      } else if (action.type === 'suspend') {
        await mutateWithVersion('/suspend', 'POST', currentVer, { reason: action.reason })
        setConfirmAction(null)
        refresh((value) => value + 1)
        setResultModal({
          tone: 'positive',
          title: 'Clínica suspendida',
          message: `La clínica "${selectedTenant.name}" fue suspendida correctamente.`,
        })
      } else if (action.type === 'reactivate') {
        await mutateWithVersion('/reactivate', 'POST', currentVer)
        setConfirmAction(null)
        refresh((value) => value + 1)
        setResultModal({
          tone: 'positive',
          title: 'Clínica reactivada',
          message: `La clínica "${selectedTenant.name}" fue reactivada correctamente.`,
        })
      } else if (action.type === 'deletePending') {
        await mutateWithVersion('', 'DELETE', currentVer)
        const deletedName = selectedTenant.name
        setSelected('')
        setTenant(undefined)
        setSubscription(undefined)
        setIsEditing(false)
        setConfirmAction(null)
        refresh((value) => value + 1)
        setResultModal({
          tone: 'positive',
          title: 'Clínica pendiente eliminada',
          message: `La clínica pendiente "${deletedName}" fue eliminada permanentemente.`,
        })
      }
    } catch (failure) {
      setConfirmAction(null)
      refresh((value) => value + 1)
      setResultModal({
        tone: 'critical',
        title: 'No se pudo completar la operación',
        message: (failure as Error).message,
      })
    } finally {
      setSaving(false)
    }
  }

  const selectedTenant = tenant?.id === selected ? tenant : undefined
  const activeClinicsCount = items.filter((item) => item.operationalState === 'ACTIVA').length

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Plataforma' }, { label: 'Clínicas y planes' }]}
        icon={<ClinicIcon className="h-5 w-5" />}
        accent="platform"
        title="Clínicas y planes"
        description="Administra el alta de clínicas, su vigencia comercial, cuota de cuentas activas y módulo de cobranza."
        stats={
          <>
            <HeaderStatCard
              icon={<ClinicIcon className="h-5 w-5" />}
              label="Clínicas registradas"
              value={items.length}
              tone="platform"
            />
            <HeaderStatCard
              icon={<CheckCircleIcon className="h-5 w-5" />}
              label="Activas"
              value={activeClinicsCount}
              tone="blue"
            />
          </>
        }
      />

      {error ? (
        <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} />
      ) : null}

      {successMessage ? (
        <AlertBanner
          tone="positive"
          message={successMessage}
          onDismiss={() => setSuccessMessage('')}
        />
      ) : null}

      <SectionCard
        title="Clínicas registradas"
        description="Selecciona una clínica para consultar su estado operativo, vigencia comercial y configuración."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => refresh((value) => value + 1)}
            >
              Actualizar
            </button>
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => {
                setError('')
                setCreatePlanOpen(true)
              }}
            >
              Nuevo plan
            </button>
            <button
              type="button"
              className={BTN_PLATFORM}
              onClick={() => {
                setError('')
                setCreateClinicOpen(true)
              }}
            >
              Registrar clínica
            </button>
          </div>
        }
      >
        {loading ? (
          <StateView mode="loading" title="Cargando clínicas..." message="Consultando el padrón de clínicas." />
        ) : items.length === 0 ? (
          <StateView mode="empty" title="No hay clínicas registradas" message="Registra una nueva clínica para comenzar." />
        ) : (
          <div className="space-y-4">
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(item.id)
                      setIsEditing(false)
                    }}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-left transition-colors ${
                      selected === item.id
                        ? 'border-platform bg-blue-50/70'
                        : 'border-divider bg-surface hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-ink">{item.name}</p>
                      <p className="font-mono text-xs text-ink-muted">{item.publicId}</p>
                    </div>
                    <StatusBadge
                      tone={
                        item.operationalState === 'ACTIVA'
                          ? 'positive'
                          : item.operationalState === 'SUSPENDIDA'
                            ? 'critical'
                            : 'warning'
                      }
                      label={item.operationalState}
                    />
                  </button>
                </li>
              ))}
            </ul>
            {totalPages > 1 ? (
              <nav aria-label="Páginas de clínicas" className="flex items-center gap-3 text-xs text-ink-muted">
                <button
                  type="button"
                  className={BTN_SECONDARY}
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Anterior
                </button>
                <span>
                  Página {page} de {totalPages}
                </span>
                <button
                  type="button"
                  className={BTN_SECONDARY}
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Siguiente
                </button>
              </nav>
            ) : null}
          </div>
        )}
      </SectionCard>

      {selectedTenant ? (
        <SectionCard
          title={selectedTenant.name}
          description={`Identificador: ${selectedTenant.publicId}`}
          actions={
            <div className="flex items-center gap-2">
              <StatusBadge
                tone={selectedTenant.mayAuthenticate ? 'positive' : 'critical'}
                label={selectedTenant.mayAuthenticate ? 'Acceso habilitado' : 'Acceso bloqueado'}
              />
              {!isEditing ? (
                <TableActionMenu label={`Acciones para ${selectedTenant.name}`}>
                  {(close) => (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          close()
                          enterEditMode(selectedTenant, subscription)
                        }}
                        className="flex w-full items-center px-3.5 py-2.5 font-medium text-ink hover:bg-slate-50"
                      >
                        Editar datos
                      </button>
                      {selectedTenant.operationalState === 'ACTIVA' ? (
                        <>
                          <div className="my-1 border-t border-divider" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              close()
                              setSuspendReason('')
                              setSuspendModalOpen(true)
                            }}
                            className="flex w-full items-center px-3.5 py-2.5 font-semibold text-critical-ink hover:bg-critical-bg"
                          >
                            Suspender clínica
                          </button>
                        </>
                      ) : null}
                      {selectedTenant.operationalState === 'SUSPENDIDA' ? (
                        <>
                          <div className="my-1 border-t border-divider" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              close()
                              setConfirmAction({ type: 'reactivate' })
                            }}
                            className="flex w-full items-center px-3.5 py-2.5 font-semibold text-platform hover:bg-blue-50/70"
                          >
                            Reactivar clínica
                          </button>
                        </>
                      ) : null}
                      {selectedTenant.operationalState === 'PENDIENTE_ADMIN' ? (
                        <>
                          <div className="my-1 border-t border-divider" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              close()
                              setConfirmAction({ type: 'deletePending' })
                            }}
                            className="flex w-full items-center px-3.5 py-2.5 font-semibold text-critical-ink hover:bg-critical-bg"
                          >
                            Eliminar clínica pendiente
                          </button>
                        </>
                      ) : null}
                    </>
                  )}
                </TableActionMenu>
              ) : null}
            </div>
          }
        >
          <div className="space-y-6">
            <dl className="grid gap-3 rounded-md border border-divider bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs text-ink-muted">Estado operativo</dt>
                <dd className="font-semibold text-ink">{selectedTenant.operationalState}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Aprovisionamiento</dt>
                <dd className="font-semibold text-ink">
                  {selectedTenant.initialProvisioning?.status ?? 'Sin operación'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Vigencia comercial</dt>
                <dd className="font-semibold text-ink">
                  {subscription?.commercialValidityStatus ?? 'Consultando'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Módulo de cobranza</dt>
                <dd className="font-semibold text-ink">
                  {selectedTenant.usesBilling === null
                    ? 'Sin configurar'
                    : selectedTenant.usesBilling
                      ? 'Habilitado'
                      : 'Deshabilitado'}
                </dd>
              </div>
            </dl>

            {selectedTenant.initialProvisioning?.lastErrorCode ? (
              <AlertBanner
                tone="critical"
                message={`Último código de aprovisionamiento: ${selectedTenant.initialProvisioning.lastErrorCode}`}
              />
            ) : null}

            {isEditing ? (
              <form
                className="space-y-6"
                onSubmit={(event) => {
                  event.preventDefault()
                  setConfirmAction({ type: 'update' })
                }}
              >
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-3 rounded-md border border-divider p-4">
                    <h3 className="text-sm font-bold text-ink">Datos generales</h3>
                    <FormField id="edit-tenant-name" label="Nombre de la clínica" required>
                      <input
                        id="edit-tenant-name"
                        name="name"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </FormField>
                    <FormField id="edit-tenant-contact" label="Correo de la clínica" required>
                      <input
                        id="edit-tenant-contact"
                        name="contact"
                        type="email"
                        required
                        value={editContact}
                        onChange={(e) => setEditContact(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </FormField>
                  </div>

                  {subscription ? (
                    <div className="space-y-3 rounded-md border border-divider p-4">
                      <h3 className="text-sm font-bold text-ink">Plan y vigencia comercial (GMT-6)</h3>
                      <p className="text-xs text-ink-muted">
                        La fecha de fin es exclusiva: la vigencia termina al iniciar ese día en GMT-6.
                      </p>
                      <FormField id="edit-sub-plan" label="Plan" required>
                        <select
                          id="edit-sub-plan"
                          name="plan"
                          required
                          value={editPlanId}
                          onChange={(e) => setEditPlanId(e.target.value)}
                          className={INPUT_CLASS}
                        >
                          <option value="">Selecciona un plan</option>
                          {plans.map((plan) => (
                            <option key={plan.id} value={plan.id}>
                              {plan.name} · {plan.maxActiveAccounts} cuentas
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="edit-sub-from" label="Inicio (GMT-6)" required>
                          <input
                            id="edit-sub-from"
                            name="from"
                            type="date"
                            required
                            value={editValidFrom}
                            onChange={(e) => setEditValidFrom(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </FormField>
                        <FormField id="edit-sub-until" label="Fin exclusivo (GMT-6)" required>
                          <input
                            id="edit-sub-until"
                            name="until"
                            type="date"
                            required
                            value={editValidUntil}
                            onChange={(e) => setEditValidUntil(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </FormField>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-3 rounded-md border border-divider p-4">
                    <h3 className="text-sm font-bold text-ink">Capacidad de cuentas</h3>
                    <FormField id="edit-tenant-quota" label="Cuota efectiva de cuentas" required>
                      <input
                        id="edit-tenant-quota"
                        name="quota"
                        type="number"
                        min="1"
                        required
                        value={editQuota}
                        onChange={(e) => setEditQuota(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </FormField>
                  </div>

                  <div className="space-y-3 rounded-md border border-divider p-4">
                    <h3 className="text-sm font-bold text-ink">Cobranza a pacientes</h3>
                    <p className="text-xs text-ink-muted">
                      Define si la clínica utiliza hojas de cargo, cobros y cortes.
                    </p>
                    <FormField id="edit-tenant-billing" label="Estado del módulo">
                      <select
                        id="edit-tenant-billing"
                        value={editUsesBilling}
                        onChange={(e) => setEditUsesBilling(e.target.value as 'true' | 'false')}
                        className={INPUT_CLASS}
                      >
                        <option value="true">Habilitado</option>
                        <option value="false">Deshabilitado</option>
                      </select>
                    </FormField>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-divider pt-4">
                  <button
                    type="button"
                    className={BTN_SECONDARY}
                    disabled={saving}
                    onClick={() => setIsEditing(false)}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className={BTN_PLATFORM} disabled={saving || !version}>
                    Actualizar información
                  </button>
                </div>
              </form>
            ) : (
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-3 rounded-md border border-divider p-4">
                  <h3 className="text-sm font-bold text-ink">Datos generales</h3>
                  <dl className="space-y-2 text-sm">
                    <div>
                      <dt className="text-xs text-ink-muted">Nombre de la clínica</dt>
                      <dd className="font-semibold text-ink">{selectedTenant.name}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-muted">Correo de contacto</dt>
                      <dd className="font-mono text-xs text-ink">{selectedTenant.contactEmail || '—'}</dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-3 rounded-md border border-divider p-4">
                  <h3 className="text-sm font-bold text-ink">Plan y vigencia comercial (GMT-6)</h3>
                  <dl className="space-y-2 text-sm">
                    <div>
                      <dt className="text-xs text-ink-muted">Plan asignado</dt>
                      <dd className="font-semibold text-ink">
                        {plans.find((p) => p.id === subscription?.planId)?.name ?? 'Sin plan asignado'}
                      </dd>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-ink-muted">Inicio (GMT-6)</dt>
                        <dd className="font-mono text-xs text-ink">{subscription?.validFrom ?? '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-muted">Fin exclusivo (GMT-6)</dt>
                        <dd className="font-mono text-xs text-ink">{subscription?.validUntil ?? '—'}</dd>
                      </div>
                    </div>
                  </dl>
                </div>

                <div className="space-y-2 rounded-md border border-divider p-4">
                  <h3 className="text-sm font-bold text-ink">Cuota efectiva de cuentas</h3>
                  <p className="font-mono text-xl font-bold text-ink">
                    {selectedTenant.maxActiveAccounts ?? '—'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Límite máximo de cuentas activas simultáneas en la clínica.
                  </p>
                </div>

                <div className="space-y-2 rounded-md border border-divider p-4">
                  <h3 className="text-sm font-bold text-ink">Cobranza a pacientes</h3>
                  <p className="text-sm font-semibold text-ink">
                    {selectedTenant.usesBilling === null
                      ? 'Sin configurar'
                      : selectedTenant.usesBilling
                        ? 'Habilitado'
                        : 'Deshabilitado'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Define si la clínica utiliza hojas de cargo, cobros y cortes.
                  </p>
                </div>
              </div>
            )}
          </div>
        </SectionCard>
      ) : null}

      <ModalDialog
        open={createClinicOpen}
        title="Registrar nueva clínica"
        description="Da de alta una clínica con su administrador inicial y cuota de cuentas activas."
        onClose={() => setCreateClinicOpen(false)}
        closeOnBackdrop={false}
      >
        <form
          className="grid gap-3"
          onSubmit={(event) =>
            void submit(
              event,
              async (data) => {
                const created = await api.requestWithAutoRefresh<Tenant>(tenantsPath, {
                  method: 'POST',
                  body: JSON.stringify({
                    name: data.get('name'),
                    publicId: data.get('slug'),
                    contactEmail: data.get('contact'),
                    initialAdminFullName: data.get('admin'),
                    initialAdminEmail: data.get('email'),
                    maxActiveAccounts: Number(data.get('quota')),
                  }),
                })
                setSelected(created.id)
                setCreateClinicOpen(false)
              },
              'Clínica registrada correctamente.',
            )
          }
        >
          <FormField id="new-tenant-name" label="Nombre de la clínica" required>
            <input id="new-tenant-name" name="name" required className={INPUT_CLASS} />
          </FormField>
          <FormField
            id="new-tenant-slug"
            label="Identificador (slug)"
            required
            hint="Usado en el acceso de la clínica (minúsculas y guiones)."
          >
            <input id="new-tenant-slug" name="slug" required className={`${INPUT_CLASS} font-mono`} />
          </FormField>
          <FormField id="new-tenant-contact" label="Correo de contacto" required>
            <input id="new-tenant-contact" name="contact" type="email" required className={INPUT_CLASS} />
          </FormField>
          <FormField id="new-tenant-admin" label="Nombre del administrador inicial" required>
            <input id="new-tenant-admin" name="admin" required className={INPUT_CLASS} />
          </FormField>
          <FormField id="new-tenant-admin-email" label="Correo del administrador inicial" required>
            <input id="new-tenant-admin-email" name="email" type="email" required className={INPUT_CLASS} />
          </FormField>
          <FormField id="new-tenant-quota" label="Cuota inicial de cuentas" required>
            <input id="new-tenant-quota" name="quota" type="number" min="1" required className={INPUT_CLASS} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => setCreateClinicOpen(false)}
              disabled={saving}
            >
              Cancelar
            </button>
            <button type="submit" className={BTN_PLATFORM} disabled={saving}>
              {saving ? 'Registrando...' : 'Registrar clínica'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={createPlanOpen}
        title="Crear plan comercial"
        description="Registra un nuevo plan en el catálogo de plataforma."
        onClose={() => setCreatePlanOpen(false)}
        closeOnBackdrop={false}
      >
        <form
          className="grid gap-3"
          onSubmit={(event) =>
            void submit(
              event,
              async (data) => {
                await api.requestWithAutoRefresh('/v1/plans', {
                  method: 'POST',
                  body: JSON.stringify({
                    code: data.get('code'),
                    name: data.get('name'),
                    maxActiveAccounts: Number(data.get('quota')),
                  }),
                })
                setCreatePlanOpen(false)
              },
              'Plan creado correctamente.',
            )
          }
        >
          <FormField id="new-plan-code" label="Código" required>
            <input id="new-plan-code" name="code" required className={`${INPUT_CLASS} font-mono`} />
          </FormField>
          <FormField id="new-plan-name" label="Nombre del plan" required>
            <input id="new-plan-name" name="name" required className={INPUT_CLASS} />
          </FormField>
          <FormField id="new-plan-quota" label="Capacidad de cuentas" required>
            <input id="new-plan-quota" name="quota" type="number" min="1" required className={INPUT_CLASS} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => setCreatePlanOpen(false)}
              disabled={saving}
            >
              Cancelar
            </button>
            <button type="submit" className={BTN_PLATFORM} disabled={saving}>
              {saving ? 'Creando...' : 'Crear plan'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={suspendModalOpen}
        title="Suspender clínica"
        description={
          selectedTenant
            ? `Indica el motivo de suspensión para "${selectedTenant.name}".`
            : undefined
        }
        onClose={() => setSuspendModalOpen(false)}
        closeOnBackdrop={false}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const trimmed = suspendReason.trim()
            if (!trimmed) return
            setSuspendModalOpen(false)
            setConfirmAction({ type: 'suspend', reason: trimmed })
          }}
        >
          <FormField id="suspend-tenant-reason" label="Motivo de suspensión" required>
            <textarea
              id="suspend-tenant-reason"
              name="reason"
              required
              maxLength={500}
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Describe el motivo operativo o administrativo..."
              className={INPUT_CLASS}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => setSuspendModalOpen(false)}
              disabled={saving}
            >
              Cancelar
            </button>
            <button type="submit" className={BTN_DANGER} disabled={saving || !suspendReason.trim()}>
              Suspender clínica
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction?.type === 'suspend'
            ? 'Confirmar suspensión de clínica'
            : confirmAction?.type === 'reactivate'
              ? 'Confirmar reactivación de clínica'
              : confirmAction?.type === 'deletePending'
                ? 'Confirmar eliminación de clínica pendiente'
                : 'Confirmar actualización de datos'
        }
        description={
          confirmAction?.type === 'suspend'
            ? `¿Estás seguro de suspender la clínica "${selectedTenant?.name ?? ''}"? Motivo: "${confirmAction.reason}".`
            : confirmAction?.type === 'reactivate'
              ? `¿Estás seguro de reactivar el acceso operativo de "${selectedTenant?.name ?? ''}"?`
              : confirmAction?.type === 'deletePending'
                ? `¿Estás seguro de eliminar permanentemente la clínica pendiente "${selectedTenant?.name ?? ''}"? Esta acción no se puede deshacer.`
                : `¿Estás seguro de actualizar la información de la clínica "${selectedTenant?.name ?? ''}"?`
        }
        confirmLabel={
          confirmAction?.type === 'suspend'
            ? 'Sí, suspender clínica'
            : confirmAction?.type === 'reactivate'
              ? 'Sí, reactivar clínica'
              : confirmAction?.type === 'deletePending'
                ? 'Sí, eliminar clínica'
                : 'Sí, actualizar información'
        }
        tone={
          confirmAction?.type === 'suspend' || confirmAction?.type === 'deletePending'
            ? 'danger'
            : 'platform'
        }
        busy={saving}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void executeConfirmedAction()}
      />

      <ModalDialog
        open={resultModal !== null}
        title={resultModal?.title ?? ''}
        onClose={() => setResultModal(null)}
      >
        {resultModal ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              {resultModal.tone === 'positive' ? (
                <CheckCircleIcon className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
              ) : (
                <XCircleIcon className="mt-0.5 h-6 w-6 shrink-0 text-critical-ink" />
              )}
              <p className="text-sm text-ink">{resultModal.message}</p>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                className={BTN_PLATFORM}
                onClick={() => setResultModal(null)}
              >
                Aceptar
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  )
}
