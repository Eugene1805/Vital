import { useEffect, useState, type FormEvent } from 'react'
import {
  AlertBanner,
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  FormField,
  INPUT_CLASS,
  PageHeader,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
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

  async function submit(event: FormEvent<HTMLFormElement>, run: (data: FormData) => Promise<void>) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      await run(new FormData(event.currentTarget))
      refresh(value => value + 1)
    } catch (failure) {
      setError((failure as Error).message)
      refresh(value => value + 1)
    } finally {
      setSaving(false)
    }
  }

  function mutate(suffix: string, method: string, body?: object) {
    return api.requestWithAutoRefresh<Tenant>(tenantsPath + '/' + selected + suffix, {
      method, headers: { 'X-Expected-Tenant-Version': version },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  const selectedTenant = tenant?.id === selected ? tenant : undefined
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Gobernanza de plataforma"
        title="Clínicas y planes"
        description="Administra el alta de clínicas, su vigencia comercial, cuota de cuentas activas y módulo de cobranza."
        actions={
          <button
            type="button"
            className={BTN_SECONDARY}
            onClick={() => refresh((value) => value + 1)}
          >
            Actualizar
          </button>
        }
      />

      {error ? (
        <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} />
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <SectionCard title="Registrar nueva clínica">
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-clinical">
              Abrir formulario de alta de clínica
            </summary>
            <form
              className="mt-4 grid gap-3"
              onSubmit={(event) =>
                void submit(event, async (data) => {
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
                })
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
              <div>
                <button type="submit" className={BTN_PRIMARY} disabled={saving}>
                  {saving ? 'Registrando...' : 'Registrar clínica'}
                </button>
              </div>
            </form>
          </details>
        </SectionCard>

        <SectionCard title="Catálogo de planes">
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-clinical">
              Abrir formulario para crear plan
            </summary>
            <form
              className="mt-4 grid gap-3"
              onSubmit={(event) =>
                void submit(event, async (data) => {
                  await api.requestWithAutoRefresh('/v1/plans', {
                    method: 'POST',
                    body: JSON.stringify({
                      code: data.get('code'),
                      name: data.get('name'),
                      maxActiveAccounts: Number(data.get('quota')),
                    }),
                  })
                })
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
              <div>
                <button type="submit" className={BTN_PRIMARY} disabled={saving}>
                  {saving ? 'Creando...' : 'Crear plan'}
                </button>
              </div>
            </form>
          </details>
        </SectionCard>
      </div>

      <SectionCard title="Clínicas registradas">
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
                    onClick={() => setSelected(item.id)}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-left transition-colors ${
                      selected === item.id
                        ? 'border-clinical bg-teal-50'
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
            <StatusBadge
              tone={selectedTenant.mayAuthenticate ? 'positive' : 'critical'}
              label={selectedTenant.mayAuthenticate ? 'Acceso habilitado' : 'Acceso bloqueado'}
            />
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

            <div className="grid gap-6 md:grid-cols-2">
              <form
                key={`${selected}:${selectedTenant.name}:${selectedTenant.contactEmail}`}
                className="space-y-3 rounded-md border border-divider p-4"
                onSubmit={(event) =>
                  void submit(event, async (data) => {
                    await mutate('', 'PATCH', {
                      name: data.get('name'),
                      contactEmail: data.get('contact'),
                    })
                  })
                }
              >
                <h3 className="text-sm font-bold text-ink">Datos generales</h3>
                <FormField id="edit-tenant-name" label="Nombre de la clínica" required>
                  <input
                    id="edit-tenant-name"
                    name="name"
                    required
                    defaultValue={selectedTenant.name}
                    className={INPUT_CLASS}
                  />
                </FormField>
                <FormField id="edit-tenant-contact" label="Correo de la clínica" required>
                  <input
                    id="edit-tenant-contact"
                    name="contact"
                    type="email"
                    required
                    defaultValue={selectedTenant.contactEmail}
                    className={INPUT_CLASS}
                  />
                </FormField>
                <button type="submit" className={BTN_PRIMARY} disabled={saving || !version}>
                  Guardar datos generales
                </button>
              </form>

              {subscription ? (
                <form
                  key={`${selected}:${subscription.planId}:${subscription.validFrom}:${subscription.validUntil}`}
                  className="space-y-3 rounded-md border border-divider p-4"
                  onSubmit={(event) =>
                    void submit(event, async (data) => {
                      await mutate('/subscription', 'PUT', {
                        planId: data.get('plan'),
                        validFrom: data.get('from'),
                        validUntil: data.get('until'),
                      })
                    })
                  }
                >
                  <h3 className="text-sm font-bold text-ink">Plan y vigencia comercial (GMT-6)</h3>
                  <p className="text-xs text-ink-muted">
                    La fecha de fin es exclusiva: la vigencia termina al iniciar ese día en GMT-6.
                  </p>
                  <FormField id="edit-sub-plan" label="Plan" required>
                    <select
                      id="edit-sub-plan"
                      name="plan"
                      required
                      defaultValue={subscription.planId ?? ''}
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
                        defaultValue={subscription.validFrom ?? ''}
                        className={INPUT_CLASS}
                      />
                    </FormField>
                    <FormField id="edit-sub-until" label="Fin exclusivo (GMT-6)" required>
                      <input
                        id="edit-sub-until"
                        name="until"
                        type="date"
                        required
                        defaultValue={subscription.validUntil ?? ''}
                        className={INPUT_CLASS}
                      />
                    </FormField>
                  </div>
                  <button type="submit" className={BTN_PRIMARY} disabled={saving || !version}>
                    Guardar vigencia
                  </button>
                </form>
              ) : null}
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <form
                key={`${selected}:${selectedTenant.maxActiveAccounts}`}
                className="space-y-3 rounded-md border border-divider p-4"
                onSubmit={(event) =>
                  void submit(event, async (data) => {
                    await mutate('/quota', 'PUT', { maxActiveAccounts: Number(data.get('quota')) })
                  })
                }
              >
                <FormField id="edit-tenant-quota" label="Cuota efectiva de cuentas" required>
                  <input
                    id="edit-tenant-quota"
                    name="quota"
                    type="number"
                    min="1"
                    required
                    defaultValue={selectedTenant.maxActiveAccounts ?? ''}
                    className={INPUT_CLASS}
                  />
                </FormField>
                <button type="submit" className={BTN_SECONDARY} disabled={saving || !version}>
                  Guardar cuota
                </button>
              </form>

              <div className="flex flex-col justify-between gap-3 rounded-md border border-divider p-4">
                <div>
                  <h3 className="text-sm font-bold text-ink">Cobranza a pacientes</h3>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Define si la clínica utiliza hojas de cargo, cobros y cortes.
                  </p>
                </div>
                <form
                  onSubmit={(event) =>
                    void submit(event, async () => {
                      await mutate('/billing-applicability', 'PUT', {
                        usesBilling: selectedTenant.usesBilling !== true,
                      })
                    })
                  }
                >
                  <button type="submit" className={BTN_SECONDARY} disabled={saving || !version}>
                    {selectedTenant.usesBilling ? 'Deshabilitar cobranza' : 'Habilitar cobranza'}
                  </button>
                </form>
              </div>
            </div>

            {selectedTenant.operationalState === 'ACTIVA' ? (
              <form
                className="space-y-3 rounded-md border border-red-200 bg-red-50/40 p-4"
                onSubmit={(event) =>
                  void submit(event, async (data) => {
                    await mutate('/suspend', 'POST', {
                      reason: String(data.get('reason')).trim(),
                    })
                  })
                }
              >
                <FormField id="suspend-tenant-reason" label="Motivo de suspensión" required>
                  <textarea
                    id="suspend-tenant-reason"
                    name="reason"
                    required
                    maxLength={500}
                    className={INPUT_CLASS}
                  />
                </FormField>
                <button type="submit" className={BTN_DANGER} disabled={saving || !version}>
                  Suspender clínica
                </button>
              </form>
            ) : null}

            {selectedTenant.operationalState === 'SUSPENDIDA' ? (
              <form
                onSubmit={(event) =>
                  void submit(event, async () => {
                    await mutate('/reactivate', 'POST')
                  })
                }
              >
                <button type="submit" className={BTN_PRIMARY} disabled={saving || !version}>
                  Reactivar clínica
                </button>
              </form>
            ) : null}
          </div>
        </SectionCard>
      ) : null}
    </div>
  )
}
