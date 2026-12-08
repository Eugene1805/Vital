import { useCallback, useEffect, useState } from 'react'
import {
  AlertBanner,
  BTN_SECONDARY,
  INPUT_CLASS,
  PageHeader,
  PaginationBar,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { FileTextIcon, RefreshIcon } from '../../design-system/Icons.tsx'
import { StatusBadge, type BadgeTone } from '../../design-system/StatusBadge.tsx'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { createIdentityClient } from '../../services/identityClient.ts'

const api = createIdentityClient('')

interface GovernanceAuditItem {
  id: string
  tenantId: string | null
  tenantPublicId: string | null
  tenantName: string | null
  eventType: string
  actorSubjectId: string
  summary: string
  occurredAtGmt6: string
}

interface TenantOption {
  id: string
  name: string
  publicId: string
}

const EVENT_LABELS: Record<string, { label: string; tone: BadgeTone }> = {
  TENANT_REGISTERED: { label: 'Alta de clínica', tone: 'positive' },
  TENANT_UPDATED: { label: 'Datos actualizados', tone: 'info' },
  TENANT_SUBSCRIPTION_UPDATED: { label: 'Vigencia / plan', tone: 'info' },
  TENANT_QUOTA_UPDATED: { label: 'Cuota actualizada', tone: 'info' },
  TENANT_BILLING_UPDATED: { label: 'Módulo de cobranza', tone: 'info' },
  TENANT_SUSPENDED: { label: 'Suspensión', tone: 'critical' },
  TENANT_REACTIVATED: { label: 'Reactivación', tone: 'positive' },
  TENANT_PENDING_DELETED: { label: 'Clínica eliminada', tone: 'warning' },
  PLAN_CREATED: { label: 'Plan creado', tone: 'positive' },
}

const PAGE_SIZE = 15

export function PlatformAuditLogPage() {
  const [items, setItems] = useState<GovernanceAuditItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [tenantFilter, setTenantFilter] = useState('')
  const [eventTypeFilter, setEventTypeFilter] = useState('')
  const [tenants, setTenants] = useState<TenantOption[]>([])
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')

  const handleRefresh = useCallback(() => {
    setLoading(true)
    setError('')
    setRevision((r) => r + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void api
      .requestWithAutoRefresh<{ items: TenantOption[] }>('/v1/tenants?page=1&pageSize=50', {
        signal: controller.signal,
      })
      .then((res) => {
        if (!controller.signal.aborted) setTenants(res.items)
      })
      .catch(() => {
        // Mantiene filtro opcional sin bloquear bitácora
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const qs = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })
    if (tenantFilter) qs.set('tenantId', tenantFilter)
    if (eventTypeFilter) qs.set('eventType', eventTypeFilter)

    void api
      .requestWithAutoRefresh<{
        items: GovernanceAuditItem[]
        totalCount: number
      }>(`/v1/audit?${qs.toString()}`, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return
        setItems(res.items)
        setTotalCount(res.totalCount)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError((err as Error).message)
        setLoading(false)
      })

    return () => controller.abort()
  }, [eventTypeFilter, page, revision, tenantFilter])

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Plataforma' }, { label: 'Bitácora' }]}
        icon={<FileTextIcon className="h-5 w-5" />}
        accent="platform"
        title="Bitácora de plataforma"
        description="Registro global de gobernanza: altas, bajas pendientes, cambios de plan, cuota, cobranza, suspensiones y reactivaciones (sin datos clínicos)."
      />

      {error ? (
        <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} />
      ) : null}

      <SectionCard
        title="Eventos de gobernanza"
        description={`${totalCount} evento(s) registrado(s) en la plataforma.`}
        actions={
          <button
            type="button"
            className={BTN_SECONDARY}
            disabled={loading}
            onClick={handleRefresh}
          >
            <RefreshIcon className="h-4 w-4" />
            <span>{loading ? 'Actualizando...' : 'Actualizar'}</span>
          </button>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="platform-audit-tenant" className="block text-xs font-semibold text-ink">
                Clínica
              </label>
              <select
                id="platform-audit-tenant"
                value={tenantFilter}
                onChange={(e) => {
                  setTenantFilter(e.target.value)
                  setPage(1)
                }}
                className={INPUT_CLASS}
              >
                <option value="">Todas las clínicas</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.publicId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="platform-audit-type" className="block text-xs font-semibold text-ink">
                Tipo de evento
              </label>
              <select
                id="platform-audit-type"
                value={eventTypeFilter}
                onChange={(e) => {
                  setEventTypeFilter(e.target.value)
                  setPage(1)
                }}
                className={INPUT_CLASS}
              >
                <option value="">Todos los eventos</option>
                {Object.entries(EVENT_LABELS).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && items.length === 0 ? (
            <p className="text-sm text-ink-muted">Cargando eventos de bitácora...</p>
          ) : items.length === 0 ? (
            <p className="rounded-md border border-divider bg-slate-50 p-4 text-sm text-ink-muted">
              Aún no hay eventos registrados para los filtros seleccionados. Las acciones administrativas realizadas a partir de esta versión aparecerán aquí.
            </p>
          ) : (
            <div className="table-wrapper rounded-lg border border-divider bg-surface">
              <table className="vital-table">
                <caption className="sr-only">Bitácora de gobernanza de plataforma</caption>
                <thead>
                  <tr>
                    <th scope="col">Fecha (GMT-6)</th>
                    <th scope="col">Clínica</th>
                    <th scope="col" className="text-center">Evento</th>
                    <th scope="col">Resumen</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const meta = EVENT_LABELS[item.eventType] ?? {
                      label: item.eventType,
                      tone: 'neutral' as BadgeTone,
                    }
                    return (
                      <tr key={item.id}>
                        <td data-label="Fecha (GMT-6)" className="font-mono text-xs whitespace-nowrap text-ink-muted">
                          {formatDateTimeGmt6(item.occurredAtGmt6)}
                        </td>
                        <td data-label="Clínica" className="text-sm">
                          {item.tenantName ? (
                            <div>
                              <p className="font-semibold text-ink">{item.tenantName}</p>
                              {item.tenantPublicId ? (
                                <p className="font-mono text-xs text-ink-muted">{item.tenantPublicId}</p>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-ink-muted">Plataforma global</span>
                          )}
                        </td>
                        <td data-label="Evento" className="text-center">
                          <StatusBadge tone={meta.tone} label={meta.label} />
                        </td>
                        <td data-label="Resumen" className="text-xs text-ink-muted">
                          {item.summary}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            totalCount={totalCount}
            noun="eventos"
            onPageChange={setPage}
          />
        </div>
      </SectionCard>
    </div>
  )
}
