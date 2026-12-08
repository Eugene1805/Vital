import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { AlertTriangleIcon, CheckCircleIcon, CloseIcon, XCircleIcon } from './Icons.tsx'
import { ModalDialog } from './ModalDialog.tsx'

export const BTN_PRIMARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-clinical px-4 py-2 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-clinical-hover disabled:opacity-60'

export const BTN_PLATFORM =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-platform px-4 py-2 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-platform-hover disabled:opacity-60'

export const BTN_SECONDARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-slate-500 bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-slate-100 disabled:opacity-60'

export const BTN_SOFT =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-teal-700 bg-teal-50/80 px-4 py-2 text-sm font-semibold text-teal-900 transition-colors hover:bg-teal-100 disabled:opacity-60'

export const BTN_DANGER =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-red-400 bg-critical-bg px-4 py-2 text-sm font-semibold text-critical-ink transition-colors hover:bg-red-100 disabled:opacity-60'

export const BTN_GHOST =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink disabled:opacity-60'

export const INPUT_CLASS =
  'mt-1 block w-full rounded-md border border-input-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-slate-500'

interface PageHeaderProps {
  eyebrow?: string
  breadcrumbs?: Array<{ label: string; to?: string }>
  icon?: ReactNode
  accent?: 'clinical' | 'platform'
  title: string
  description?: string
  meta?: ReactNode
  stats?: ReactNode
  actions?: ReactNode
}

/** Encabezado estándar de página con contexto, migas de pan opcionales, icono, KPIs y acción principal. */
export function PageHeader({
  eyebrow,
  breadcrumbs,
  icon,
  accent = 'clinical',
  title,
  description,
  meta,
  stats,
  actions,
}: PageHeaderProps) {
  const isPlatform = accent === 'platform'
  return (
    <div className="space-y-5 border-b border-divider pb-7">
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <nav aria-label="Ruta de navegación" className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          {breadcrumbs.map((crumb, index) => (
            <span key={crumb.label} className="inline-flex items-center gap-1.5">
              {index > 0 ? <span aria-hidden="true">/</span> : null}
              {crumb.to ? (
                <Link to={crumb.to} className="font-medium hover:text-clinical hover:underline">
                  {crumb.label}
                </Link>
              ) : (
                <span className={index === breadcrumbs.length - 1 ? 'font-semibold text-ink' : ''}>
                  {crumb.label}
                </span>
              )}
            </span>
          ))}
        </nav>
      ) : null}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          {icon ? (
            <span
              className={`mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${
                isPlatform
                  ? 'border-blue-200 bg-blue-50 text-platform'
                  : 'border-teal-200 bg-teal-50 text-clinical'
              }`}
            >
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            {eyebrow && !breadcrumbs?.length ? (
              <p className={`text-xs font-medium ${isPlatform ? 'text-platform' : 'text-clinical'}`}>
                {eyebrow}
              </p>
            ) : null}
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
            {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
            {meta ? <div className="mt-2">{meta}</div> : null}
          </div>
        </div>

        {stats || actions ? (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {stats}
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  )
}

interface SectionCardProps {
  title?: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}

/** Contenedor de sección con borde, sombra sutil y jerarquía uniforme. */
export function SectionCard({
  title,
  description,
  actions,
  children,
  className = '',
}: SectionCardProps) {
  return (
    <section className={`rounded-xl border border-divider bg-surface p-6 shadow-xs ${className}`}>
      {title || description || actions ? (
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            {title ? <h2 className="text-lg font-bold text-ink">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-xs text-ink-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

interface FormFieldProps {
  id: string
  label: string
  required?: boolean
  hint?: string
  error?: string | null
  children: ReactNode
}

/** Campo de formulario accesible con etiqueta superior, marca de obligatoriedad, ayuda y error inline. */
export function FormField({ id, label, required, hint, error, children }: FormFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-ink">
        {label}
        {required ? (
          <span className="ml-1 text-critical-ink" aria-hidden="true">
            *
          </span>
        ) : null}
        {required ? <span className="sr-only"> (obligatorio)</span> : null}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs font-medium text-critical-ink">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export type AlertTone = 'positive' | 'warning' | 'critical' | 'info'

const ALERT_STYLES: Record<AlertTone, string> = {
  positive: 'border-green-300 bg-positive-bg text-positive-ink',
  warning: 'border-amber-300 bg-warning-bg text-warning-ink',
  critical: 'border-red-300 bg-critical-bg text-critical-ink',
  info: 'border-blue-300 bg-info-bg text-info-ink',
}

interface AlertBannerProps {
  tone: AlertTone
  title?: string
  message: string
  onDismiss?: () => void
  autoDismissMs?: number
  actions?: ReactNode
}

/** Aviso contextual reutilizable con rol accesible apropiado, cierre con × y desvanecimiento automático en confirmaciones. */
export function AlertBanner({
  tone,
  title,
  message,
  onDismiss,
  autoDismissMs,
  actions,
}: AlertBannerProps) {
  const effectiveDismissMs = autoDismissMs ?? (tone === 'positive' && onDismiss ? 5000 : 0)

  useEffect(() => {
    if (!onDismiss || effectiveDismissMs <= 0) return
    const timer = window.setTimeout(() => onDismiss(), effectiveDismissMs)
    return () => window.clearTimeout(timer)
  }, [onDismiss, effectiveDismissMs, message])

  const Icon =
    tone === 'positive'
      ? CheckCircleIcon
      : tone === 'critical'
        ? XCircleIcon
        : AlertTriangleIcon

  return (
    <div
      role={tone === 'critical' || tone === 'warning' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-sm transition-opacity duration-300 ${ALERT_STYLES[tone]}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Icon className="mt-0.5 shrink-0" width={18} height={18} />
        <div className="min-w-0 flex-1">
          {title ? <p className="font-bold">{title}</p> : null}
          <p className={title ? 'mt-0.5 font-medium' : 'font-medium'}>{message}</p>
          {actions ? <div className="mt-2 flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar aviso"
          title="Cerrar aviso"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded opacity-75 transition-opacity hover:bg-black/5 hover:opacity-100"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  )
}

/** Cuadrícula estructurada de pares clave/valor para datos clínicos y administrativos. */
export function KeyValueGrid({
  items,
  columns = 2,
}: {
  items: Array<{ label: string; value: ReactNode }>
  columns?: 2 | 3
}) {
  const colClass =
    columns === 3 ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'

  return (
    <dl className={`grid gap-3 ${colClass}`}>
      {items.map((item) => (
        <div key={item.label} className="rounded-md border border-divider bg-slate-50/70 px-3 py-2.5">
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {item.label}
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

interface ConfirmDialogProps {
  open: boolean
  title: string
  description?: string
  summary?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  tone?: 'primary' | 'platform' | 'danger'
  busy?: boolean
  noteLabel?: string
  notePlaceholder?: string
  initialNote?: string
  onCancel: () => void
  onConfirm: (note: string) => void | Promise<void>
}

/** Diálogo de confirmación contextual con resumen y nota opcional. */
export function ConfirmDialog({
  open,
  title,
  description,
  summary,
  confirmLabel,
  cancelLabel = 'Cancelar',
  tone = 'danger',
  busy = false,
  noteLabel,
  notePlaceholder,
  initialNote = '',
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const [note, setNote] = useState(initialNote)

  return (
    <ModalDialog open={open} title={title} description={description} onClose={onCancel}>
      <div className="space-y-4 text-sm">
        {summary ? (
          <div className="rounded-md border border-divider bg-slate-50 p-3 text-ink">{summary}</div>
        ) : null}

        {noteLabel ? (
          <div>
            <label htmlFor="confirm-dialog-note" className="block text-xs font-semibold text-ink">
              {noteLabel}
            </label>
            <textarea
              id="confirm-dialog-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={notePlaceholder}
              className={INPUT_CLASS}
            />
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 border-t border-divider pt-4">
          <button type="button" onClick={onCancel} disabled={busy} className={BTN_SECONDARY}>
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm(note)}
            className={
              tone === 'danger'
                ? BTN_DANGER
                : tone === 'platform'
                  ? BTN_PLATFORM
                  : BTN_PRIMARY
            }
          >
            {busy ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}

/** Tarjeta compacta de indicador real para el encabezado de página. */
export function HeaderStatCard({
  icon,
  label,
  value,
  tone = 'teal',
}: {
  icon: ReactNode
  label: string
  value: ReactNode
  tone?: 'teal' | 'amber' | 'blue' | 'platform'
}) {
  const iconTone =
    tone === 'amber'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : tone === 'platform'
        ? 'bg-blue-50 text-platform border-blue-200'
        : tone === 'blue'
          ? 'bg-blue-50 text-blue-800 border-blue-200'
          : 'bg-teal-50 text-clinical border-teal-200'

  return (
    <div className="flex min-w-[14rem] flex-1 items-center gap-4 rounded-xl border border-divider bg-surface px-5 py-4 shadow-xs sm:flex-none">
      <span
        className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${iconTone}`}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink-muted sm:text-sm">{label}</p>
        <p className="mt-0.5 font-mono text-2xl font-bold leading-tight text-ink">{value}</p>
      </div>
    </div>
  )
}

/** Barra de paginación numerada con rango de elementos mostrados. */
export function PaginationBar({
  page,
  pageSize,
  totalCount,
  noun = 'registros',
  onPageChange,
}: {
  page: number
  pageSize: number
  totalCount: number
  noun?: string
  onPageChange: (nextPage: number) => void
}) {
  if (totalCount <= 0) return null
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const start = (page - 1) * pageSize + 1
  const end = Math.min(totalCount, page * pageSize)

  const pages: number[] = []
  const maxButtons = 5
  let first = Math.max(1, page - 2)
  const last = Math.min(totalPages, first + maxButtons - 1)
  first = Math.max(1, last - maxButtons + 1)
  for (let i = first; i <= last; i++) pages.push(i)

  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-ink-muted"
      aria-label="Paginación"
    >
      <span>
        Mostrando {start}–{end} de {totalCount} {noun}
      </span>
      {totalPages > 1 ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Página anterior"
            className="inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-slate-500 bg-surface px-2.5 font-semibold text-ink transition-colors hover:bg-slate-100 disabled:opacity-45"
          >
            ‹
          </button>
          {pages.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => onPageChange(num)}
              aria-current={num === page ? 'page' : undefined}
              className={`inline-flex h-9 min-w-9 items-center justify-center rounded-md border px-2.5 font-semibold transition-colors ${
                num === page
                  ? 'border-clinical bg-clinical text-white'
                  : 'border-slate-400 bg-surface text-ink hover:bg-slate-100'
              }`}
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Página siguiente"
            className="inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-slate-500 bg-surface px-2.5 font-semibold text-ink transition-colors hover:bg-slate-100 disabled:opacity-45"
          >
            ›
          </button>
        </div>
      ) : null}
    </nav>
  )
}

/** Menú de acciones en tabla renderizado en portal para evitar recortes en tablas cortas o con scroll. */
export function TableActionMenu({
  label,
  triggerLabel = 'Más acciones',
  children,
}: {
  label: string
  triggerLabel?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number }>({ right: 12 })
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const handleViewportChange = () => setOpen(false)

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', handleViewportChange, true)
    window.addEventListener('resize', handleViewportChange)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', handleViewportChange, true)
      window.removeEventListener('resize', handleViewportChange)
    }
  }, [open])

  const handleToggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      const right = Math.max(12, window.innerWidth - rect.right)
      const spaceBelow = window.innerHeight - rect.bottom
      if (spaceBelow < 240 && rect.top > 240) {
        setPos({ bottom: window.innerHeight - rect.top + 6, right })
      } else {
        setPos({ top: rect.bottom + 6, right })
      }
    }
    setOpen(true)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={handleToggle}
        className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-500 bg-surface text-base font-bold text-ink transition-colors hover:bg-slate-100"
      >
        ⋮
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label={label}
              style={{ position: 'fixed', top: pos.top, bottom: pos.bottom, right: pos.right }}
              className="z-[60] w-56 rounded-xl border border-divider bg-surface py-1.5 text-left text-xs text-ink shadow-xl"
            >
              {children(() => setOpen(false))}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
