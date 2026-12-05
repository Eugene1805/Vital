import { useEffect, useState, type FormEvent } from 'react'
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
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">Clínicas y planes</h1>
      <button type="button" onClick={() => refresh(value => value + 1)}>Actualizar</button>
      {error && <p role="alert">{error}</p>}
      <details>
        <summary>Registrar clínica</summary>
        <form className="grid gap-2" onSubmit={event => void submit(event, async data => {
          const created = await api.requestWithAutoRefresh<Tenant>(tenantsPath, {
            method: 'POST',
            body: JSON.stringify({
              name: data.get('name'), publicId: data.get('slug'), contactEmail: data.get('contact'),
              initialAdminFullName: data.get('admin'), initialAdminEmail: data.get('email'),
              maxActiveAccounts: Number(data.get('quota')),
            }),
          })
          setSelected(created.id)
        })}>
          <label>Nombre <input name="name" required /></label>
          <label>Identificador <input name="slug" required /></label>
          <label>Correo de contacto <input name="contact" type="email" required /></label>
          <label>Nombre del administrador <input name="admin" required /></label>
          <label>Correo del administrador <input name="email" type="email" required /></label>
          <label>Cuota inicial <input name="quota" type="number" min="1" required /></label>
          <button disabled={saving}>Registrar</button>
        </form>
      </details>
      <details>
        <summary>Crear plan</summary>
        <form className="grid gap-2" onSubmit={event => void submit(event, async data => {
          await api.requestWithAutoRefresh('/v1/plans', { method: 'POST', body: JSON.stringify({
            code: data.get('code'), name: data.get('name'), maxActiveAccounts: Number(data.get('quota')),
          }) })
        })}>
          <label>Código <input name="code" required /></label>
          <label>Nombre del plan <input name="name" required /></label>
          <label>Capacidad <input name="quota" type="number" min="1" required /></label>
          <button disabled={saving}>Crear plan</button>
        </form>
      </details>
      {loading ? <p role="status">Cargando clínicas…</p> : items.length === 0 ? <p>No hay clínicas.</p> : (
        <ul className="space-y-2">
          {items.map(item => <li key={item.id}><button type="button" onClick={() => setSelected(item.id)}>
            {item.name} · {item.publicId} · {item.operationalState}
          </button></li>)}
        </ul>
      )}
      {totalPages > 1 && <nav aria-label="Páginas de clínicas">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
        <span> {page} / {totalPages} </span>
        <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Siguiente</button>
      </nav>}
      {selectedTenant && (
        <section className="space-y-3 rounded border p-4" aria-label="Detalle de clínica">
          <h2 className="text-xl font-semibold">{selectedTenant.name}</h2>
          <p>Estado operativo: {selectedTenant.operationalState}</p>
          <p>Aprovisionamiento: {selectedTenant.initialProvisioning?.status ?? 'Sin operación'}</p>
          {selectedTenant.initialProvisioning?.lastErrorCode && <p>{selectedTenant.initialProvisioning.lastErrorCode}</p>}
          <p>Vigencia: {subscription?.commercialValidityStatus ?? 'Consultando'}</p>
          <p>Acceso: {selectedTenant.mayAuthenticate ? 'Habilitado' : 'Bloqueado'}</p>
          <p>Billing: {selectedTenant.usesBilling === null ? 'Sin configurar' : selectedTenant.usesBilling ? 'Habilitado' : 'Deshabilitado'}</p>
          <form key={selected + ':' + selectedTenant.name + ':' + selectedTenant.contactEmail} className="grid gap-2"
            onSubmit={event => void submit(event, async data => {
              await mutate('', 'PATCH', { name: data.get('name'), contactEmail: data.get('contact') })
            })}>
            <label>Nombre de la clínica <input name="name" required defaultValue={selectedTenant.name} /></label>
            <label>Correo de la clínica <input name="contact" type="email" required defaultValue={selectedTenant.contactEmail} /></label>
            <button disabled={saving || !version}>Guardar datos generales</button>
          </form>
          {subscription && <form key={selected + ':' + subscription.planId + ':' + subscription.validFrom + ':' + subscription.validUntil}
            className="grid gap-2" onSubmit={event => void submit(event, async data => {
              await mutate('/subscription', 'PUT', {
                planId: data.get('plan'), validFrom: data.get('from'), validUntil: data.get('until'),
              })
            })}>
            <label>Plan <select name="plan" required defaultValue={subscription.planId ?? ''}>
              <option value="">Selecciona un plan</option>
              {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name} · {plan.maxActiveAccounts} cuentas</option>)}
            </select></label>
            <label>Inicio (GMT-6) <input name="from" type="date" required defaultValue={subscription.validFrom ?? ''} /></label>
            <label>Fin exclusivo (GMT-6) <input name="until" type="date" required defaultValue={subscription.validUntil ?? ''} /></label>
            <button disabled={saving || !version}>Guardar vigencia</button>
          </form>}
          <form key={selected + ':' + selectedTenant.maxActiveAccounts} onSubmit={event => void submit(event, async data => {
            await mutate('/quota', 'PUT', { maxActiveAccounts: Number(data.get('quota')) })
          })}>
            <label>Cuota efectiva <input name="quota" type="number" min="1" required defaultValue={selectedTenant.maxActiveAccounts ?? ''} /></label>
            <button disabled={saving || !version}>Guardar cuota</button>
          </form>
          <form onSubmit={event => void submit(event, async () => {
            await mutate('/billing-applicability', 'PUT', { usesBilling: selectedTenant.usesBilling !== true })
          })}>
            <button disabled={saving || !version}>{selectedTenant.usesBilling ? 'Deshabilitar Billing' : 'Habilitar Billing'}</button>
          </form>
          {selectedTenant.operationalState === 'ACTIVA' && <form onSubmit={event => void submit(event, async data => {
            await mutate('/suspend', 'POST', { reason: String(data.get('reason')).trim() })
          })}>
            <label>Motivo de suspensión <textarea name="reason" required maxLength={500} /></label>
            <button disabled={saving || !version}>Suspender</button>
          </form>}
          {selectedTenant.operationalState === 'SUSPENDIDA' && <form onSubmit={event => void submit(event, async () => {
            await mutate('/reactivate', 'POST')
          })}>
            <button disabled={saving || !version}>Reactivar</button>
          </form>}
        </section>
      )}
    </section>
  )
}
