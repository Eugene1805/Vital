import { useEffect, useState, type FormEvent } from 'react'
import {
  AlertBanner,
  BTN_DANGER,
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_SOFT,
  ConfirmDialog,
  FormField,
  INPUT_CLASS,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { CloseIcon, PlusIcon } from '../../design-system/Icons.tsx'
import { StatusBadge } from '../../design-system/StatusBadge.tsx'
import { useMockStore } from '../../mocks/useMockStore.ts'
import {
  createPrescriptionClient,
  type PrescriptionDto,
  type PrescriptionItemInputDto,
} from '../../services/prescriptionClient.ts'
import { PrescriptionHtmlPreviewPanel } from './PrescriptionHtmlPreviewPanel.tsx'
import { MedicationAutocompleteInput } from './MedicationAutocompleteInput.tsx'

const client = createPrescriptionClient('')
const itemFields = [
  ['medication', 'Medicamento', 200],
  ['dose', 'Dosis', 120],
  ['frequency', 'Frecuencia', 120],
  ['duration', 'Duración', 120],
  ['notes', 'Observaciones', 500],
] as const

export interface PrescriptionCountSummary {
  total: number
  issued: number
  drafts: number
}

type Context = {
  patientId: string
  recordId: string
  encounterId?: string
  readOnly?: boolean
  onCountChange?: (summary: PrescriptionCountSummary) => void
}

function prescriptionTone(status: string): 'positive' | 'warning' | 'critical' | 'neutral' {
  if (status === 'EMITIDA') return 'positive'
  if (status === 'ANULADA') return 'critical'
  if (status === 'BORRADOR') return 'warning'
  return 'neutral'
}

export function IntegratedPrescriptions({
  patientId,
  recordId,
  encounterId,
  readOnly = false,
  onCountChange,
}: Context) {
  const { currentUser } = useMockStore()
  const [revision, reload] = useState(0)
  const [selectedId, setSelectedId] = useState<string>()
  const [editingDraftId, setEditingDraftId] = useState<string>()
  const [confirmIssue, setConfirmIssue] = useState<PrescriptionDto | null>(null)
  const [issuing, setIssuing] = useState(false)
  const [creating, setCreating] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [actionError, setActionError] = useState('')
  const [filterText, setFilterText] = useState('')
  const [filterDate, setFilterDate] = useState('')
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'BORRADOR' | 'EMITIDA' | 'ANULADA'>('ALL')

  const key = [currentUser?.id, patientId, recordId, encounterId, revision].join(':')
  const [result, setResult] = useState<{ key: string; items?: PrescriptionDto[]; error?: string }>()
  const current = result?.key === key ? result : undefined
  const selected = current?.items?.find((item) => item.id === selectedId)
  const canPrescribe =
    !readOnly &&
    currentUser?.role === 'ESPECIALISTA' &&
    currentUser.permissions.canPrescribe &&
    Boolean(currentUser.professionalAttribution)

  useEffect(() => {
    let active = true
    client
      .listPrescriptions({ recordId, encounterId })
      .then((response) => {
        if (!active) return
        setResult({ key, items: response.items })
        onCountChange?.({
          total: response.items.length,
          issued: response.items.filter((i) => i.status === 'EMITIDA').length,
          drafts: response.items.filter((i) => i.status === 'BORRADOR').length,
        })
      })
      .catch((failure: Error) => {
        if (active) setResult({ key, error: failure.message })
      })
    return () => {
      active = false
    }
  }, [key, recordId, encounterId, onCountChange])

  const filteredItems = (current?.items ?? []).filter((item) => {
    if (filterStatus !== 'ALL' && item.status !== filterStatus) return false
    if (filterDate) {
      const targetDate = (item.issuedAtGmt6 ?? item.createdAtGmt6 ?? '').slice(0, 10)
      if (targetDate !== filterDate) return false
    }
    if (filterText.trim()) {
      const q = filterText.trim().toLowerCase()
      const matchesFolio = item.folio.toLowerCase().includes(q)
      const matchesMed = item.items.some((m) => m.medication.toLowerCase().includes(q))
      if (!matchesFolio && !matchesMed) return false
    }
    return true
  })

  function handleCreatedDraft() {
    setCreating(false)
    setSelectedId(undefined)
    setEditingDraftId(undefined)
    setFeedback(
      'Borrador de receta guardado. Selecciónalo en la lista para revisarlo, editarlo o emitirlo.',
    )
    reload((value) => value + 1)
  }

  function handleUpdatedOrCancelled(item: PrescriptionDto, message: string) {
    setSelectedId(item.id)
    setEditingDraftId(undefined)
    setCreating(false)
    setFeedback(message)
    reload((value) => value + 1)
  }

  async function issueSelectedDraft() {
    if (!confirmIssue) return
    setIssuing(true)
    setActionError('')
    try {
      const issued = await client.issuePrescription(confirmIssue.id, {
        items: confirmIssue.items.map((m) => ({
          medicationCatalogId: m.medicationCatalogId ?? null,
          medication: m.medication,
          dose: m.dose,
          frequency: m.frequency,
          duration: m.duration,
          notes: m.notes ?? '',
        })),
        generalInstructions: confirmIssue.generalInstructions ?? '',
      })
      setConfirmIssue(null)
      handleUpdatedOrCancelled(issued, `Receta ${issued.folio} emitida correctamente.`)
    } catch (failure) {
      setConfirmIssue(null)
      setActionError((failure as Error).message)
    } finally {
      setIssuing(false)
    }
  }

  const ownsSelected = selected?.authorAccountId === currentUser?.id
  const hasActiveFilter = Boolean(filterText.trim() || filterDate || filterStatus !== 'ALL')

  return (
    <SectionCard
      title="Recetas"
      description="Borradores, recetas emitidas y vista previa oficial para impresión."
      actions={
        current?.items && !creating && encounterId && canPrescribe ? (
          <button
            type="button"
            className={`${BTN_SOFT} sm:min-w-[11rem]`}
            onClick={() => {
              setCreating(true)
              setSelectedId(undefined)
              setEditingDraftId(undefined)
              setFeedback('')
              setActionError('')
            }}
          >
            <PlusIcon className="h-4 w-4" />
            <span>Nueva receta</span>
          </button>
        ) : undefined
      }
    >
      <div id="recetas" className="space-y-4">
        {feedback ? (
          <AlertBanner tone="positive" message={feedback} onDismiss={() => setFeedback('')} />
        ) : null}
        {actionError ? (
          <AlertBanner tone="critical" message={actionError} onDismiss={() => setActionError('')} />
        ) : null}

        {!current ? (
          <p role="status" className="text-sm text-ink-muted">
            Consultando recetas…
          </p>
        ) : null}

        {current?.error ? (
          <AlertBanner
            tone="critical"
            message={current.error}
            actions={
              <button
                type="button"
                className={BTN_SECONDARY}
                onClick={() => reload((value) => value + 1)}
              >
                Reintentar
              </button>
            }
          />
        ) : null}

        {current?.items && current.items.length > 0 ? (
          <div className="grid gap-3 rounded-md border border-divider bg-slate-50/70 p-3 sm:grid-cols-4">
            <FormField id={`rx-filter-text-${recordId}`} label="Folio o medicamento">
              <input
                id={`rx-filter-text-${recordId}`}
                type="search"
                className={INPUT_CLASS}
                placeholder="Ej. RX-2026 o Paracetamol"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
            </FormField>
            <FormField id={`rx-filter-date-${recordId}`} label="Fecha">
              <input
                id={`rx-filter-date-${recordId}`}
                type="date"
                className={INPUT_CLASS}
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
              />
            </FormField>
            <FormField id={`rx-filter-status-${recordId}`} label="Estado">
              <select
                id={`rx-filter-status-${recordId}`}
                className={INPUT_CLASS}
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(e.target.value as 'ALL' | 'BORRADOR' | 'EMITIDA' | 'ANULADA')
                }
              >
                <option value="ALL">Todas</option>
                <option value="BORRADOR">Borrador</option>
                <option value="EMITIDA">Emitida</option>
                <option value="ANULADA">Anulada</option>
              </select>
            </FormField>
            <div className="flex items-end">
              {hasActiveFilter ? (
                <button
                  type="button"
                  className={BTN_SECONDARY + ' w-full'}
                  onClick={() => {
                    setFilterText('')
                    setFilterDate('')
                    setFilterStatus('ALL')
                  }}
                >
                  Limpiar filtros
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {current?.items ? (
          filteredItems.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {filteredItems.map((item) => {
                const active = selected?.id === item.id
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={active ? BTN_PRIMARY : BTN_SECONDARY}
                      onClick={() => {
                        setSelectedId(active ? undefined : item.id)
                        setEditingDraftId(undefined)
                        setCreating(false)
                      }}
                      aria-pressed={active}
                    >
                      <span>{item.folio}</span>
                      <StatusBadge tone={prescriptionTone(item.status)} label={item.status} />
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">
              {hasActiveFilter
                ? 'Sin recetas que coincidan con los filtros seleccionados.'
                : 'Sin recetas registradas.'}
            </p>
          )
        ) : null}

        {creating && encounterId && canPrescribe ? (
          <DraftEditor
            context={{ patientId, recordId, encounterId }}
            onSaved={handleCreatedDraft}
            onCancel={() => setCreating(false)}
          />
        ) : null}

        {selected ? (
          <article className="space-y-4 rounded-md border border-divider bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">Receta {selected.folio}</h3>
                <p className="text-xs text-ink-muted">{selected.authorName}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={prescriptionTone(selected.status)} label={selected.status} />
                <button
                  type="button"
                  className={BTN_GHOST}
                  onClick={() => {
                    setSelectedId(undefined)
                    setEditingDraftId(undefined)
                  }}
                >
                  <CloseIcon className="h-4 w-4" />
                  <span>Ocultar detalle</span>
                </button>
              </div>
            </div>

            {selected.cancellationReason ? (
              <AlertBanner
                tone="warning"
                title="Receta anulada"
                message={`Motivo: ${selected.cancellationReason}`}
              />
            ) : null}

            {selected.status === 'BORRADOR' &&
            ownsSelected &&
            canPrescribe &&
            editingDraftId === selected.id ? (
              <DraftEditor
                key={selected.id + selected.updatedAtGmt6}
                draft={selected}
                context={{
                  patientId: selected.patientId,
                  recordId: selected.recordId,
                  encounterId: selected.encounterId,
                }}
                onSaved={(item) =>
                  handleUpdatedOrCancelled(
                    item,
                    item.status === 'EMITIDA'
                      ? `Receta ${item.folio} emitida correctamente.`
                      : 'Borrador actualizado correctamente.',
                  )
                }
                onCancel={() => setEditingDraftId(undefined)}
              />
            ) : (
              <div className="space-y-3">
                <ul className="space-y-2">
                  {selected.items.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-md border border-divider bg-surface px-3 py-2 text-sm"
                    >
                      <p className="font-semibold text-ink">
                        {item.medication} · {item.dose} · {item.frequency} · {item.duration}
                      </p>
                      {item.notes ? <p className="mt-0.5 text-xs text-ink-muted">{item.notes}</p> : null}
                    </li>
                  ))}
                </ul>
                {selected.generalInstructions ? (
                  <p className="text-sm text-ink">{selected.generalInstructions}</p>
                ) : null}
                {selected.status === 'BORRADOR' && ownsSelected && canPrescribe ? (
                  <div className="flex flex-wrap gap-3 border-t border-divider pt-3">
                    <button
                      type="button"
                      className={BTN_SECONDARY}
                      onClick={() => setEditingDraftId(selected.id)}
                    >
                      Editar borrador
                    </button>
                    <button
                      type="button"
                      className={BTN_PRIMARY}
                      disabled={issuing}
                      onClick={() => setConfirmIssue(selected)}
                    >
                      Emitir receta
                    </button>
                  </div>
                ) : null}
              </div>
            )}

            {selected.status !== 'BORRADOR' ? (
              <PrescriptionHtmlPreviewPanel
                key={selected.id + selected.status}
                prescriptionClient={client}
                prescriptionId={selected.id}
                folio={selected.folio}
                isLive
              />
            ) : null}

            {selected.status === 'EMITIDA' && canPrescribe && ownsSelected ? (
              <CancelPrescription
                key={selected.id}
                item={selected}
                onSaved={(item) => handleUpdatedOrCancelled(item, 'Receta actualizada.')}
              />
            ) : null}
          </article>
        ) : null}
      </div>

      <ConfirmDialog
        open={Boolean(confirmIssue)}
        title="¿Emitir receta médica?"
        description="Al emitir la receta se asignará folio definitivo y su contenido quedará inmutable."
        summary={
          confirmIssue ? (
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-ink">Receta {confirmIssue.folio}</p>
              <p className="text-xs text-ink-muted">
                {confirmIssue.items.length} medicamento(s) registrado(s)
              </p>
            </div>
          ) : undefined
        }
        confirmLabel="Confirmar emisión"
        tone="primary"
        busy={issuing}
        onCancel={() => setConfirmIssue(null)}
        onConfirm={issueSelectedDraft}
      />
    </SectionCard>
  )
}

function DraftEditor({
  context,
  draft,
  onSaved,
  onCancel,
}: {
  context: { patientId: string; recordId: string; encounterId: string }
  draft?: PrescriptionDto
  onSaved: (item: PrescriptionDto) => void
  onCancel?: () => void
}) {
  const [medications, setMedications] = useState(() =>
    (
      draft?.items ?? [
        { medicationCatalogId: null, medication: '', dose: '', frequency: '', duration: '', notes: '' },
      ]
    ).map((item) => ({
      medicationCatalogId: item.medicationCatalogId ?? null,
      medication: item.medication ?? '',
      dose: item.dose ?? '',
      frequency: item.frequency ?? '',
      duration: item.duration ?? '',
      notes: item.notes ?? '',
      formKey: crypto.randomUUID(),
    })),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function updateItem(
    formKey: string,
    updater: (prev: (typeof medications)[number]) => (typeof medications)[number],
  ) {
    setMedications((prev) => prev.map((item) => (item.formKey === formKey ? updater(item) : item)))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const issue = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'issue'
    const items: PrescriptionItemInputDto[] = medications.map((item) => ({
      medicationCatalogId: item.medicationCatalogId ?? null,
      medication: item.medication.trim(),
      dose: item.dose.trim(),
      frequency: item.frequency.trim(),
      duration: item.duration.trim(),
      notes: item.notes.trim(),
    }))
    const generalInstructions = String(values.get('generalInstructions') ?? '').trim()
    setBusy(true)
    setError('')
    try {
      const input = { items, generalInstructions }
      const saved = draft
        ? await (issue ? client.issuePrescription(draft.id, input) : client.updateDraft(draft.id, input))
        : await client.createDraft({ ...context, ...input })
      onSaved(saved)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="space-y-4 rounded-md border border-divider bg-slate-50/70 p-4"
      onSubmit={(event) => void submit(event)}
    >
      {medications.map((item, index) => (
        <fieldset
          key={item.formKey}
          className="grid gap-3 rounded-md border border-divider bg-surface p-4 sm:grid-cols-2"
        >
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Medicamento {index + 1}
          </legend>
          {itemFields.map(([field, label, limit]) => (
            <FormField
              key={field}
              id={`${item.formKey}-${field}`}
              label={label}
              required={field !== 'notes'}
            >
              {field === 'medication' ? (
                <MedicationAutocompleteInput
                  id={`${item.formKey}-${field}`}
                  name={`${item.formKey}:${field}`}
                  value={item.medication}
                  disabled={busy}
                  required
                  maxLength={limit}
                  onChange={(nextVal) =>
                    updateItem(item.formKey, (prev) => ({
                      ...prev,
                      medication: nextVal,
                      medicationCatalogId: null,
                    }))
                  }
                  onSelectCatalogItem={(selected) =>
                    updateItem(item.formKey, (prev) => ({
                      ...prev,
                      medicationCatalogId: selected.id,
                      medication: selected.displayName,
                      dose: prev.dose.trim() ? prev.dose : selected.suggestedDose,
                      frequency: prev.frequency.trim() ? prev.frequency : selected.suggestedFrequency,
                      duration: prev.duration.trim() ? prev.duration : selected.suggestedDuration,
                    }))
                  }
                />
              ) : (
                <input
                  id={`${item.formKey}-${field}`}
                  className={INPUT_CLASS}
                  name={`${item.formKey}:${field}`}
                  value={item[field] ?? ''}
                  disabled={busy}
                  required={field !== 'notes'}
                  maxLength={limit}
                  onChange={(event) =>
                    updateItem(item.formKey, (prev) => ({
                      ...prev,
                      [field]: event.target.value,
                    }))
                  }
                />
              )}
            </FormField>
          ))}
          {medications.length > 1 ? (
            <div className="sm:col-span-2">
              <button
                type="button"
                className={BTN_GHOST}
                disabled={busy}
                onClick={() =>
                  setMedications((items) =>
                    items.filter((candidate) => candidate.formKey !== item.formKey),
                  )
                }
              >
                Quitar medicamento {index + 1}
              </button>
            </div>
          ) : null}
        </fieldset>
      ))}

      <button
        type="button"
        className={BTN_SECONDARY}
        disabled={busy}
        onClick={() =>
          setMedications((items) => [
            ...items,
            {
              formKey: crypto.randomUUID(),
              medicationCatalogId: null,
              medication: '',
              dose: '',
              frequency: '',
              duration: '',
              notes: '',
            },
          ])
        }
      >
        Añadir medicamento
      </button>

      <FormField id="prescription-general-instructions" label="Indicaciones generales">
        <textarea
          id="prescription-general-instructions"
          className={INPUT_CLASS}
          name="generalInstructions"
          rows={3}
          maxLength={2000}
          defaultValue={draft?.generalInstructions ?? ''}
        />
      </FormField>

      {error ? <AlertBanner tone="critical" message={error} /> : null}

      <div className="flex flex-wrap gap-3">
        <button type="submit" className={BTN_PRIMARY} disabled={busy}>
          {busy ? 'Guardando...' : draft ? 'Guardar cambios del borrador' : 'Guardar borrador'}
        </button>
        {draft ? (
          <button type="submit" className={BTN_SECONDARY} disabled={busy} value="issue">
            Guardar y emitir
          </button>
        ) : null}
        {onCancel ? (
          <button type="button" className={BTN_GHOST} disabled={busy} onClick={onCancel}>
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  )
}

function CancelPrescription({
  item,
  onSaved,
}: {
  item: PrescriptionDto
  onSaved: (item: PrescriptionDto) => void
}) {
  const [reason, setReason] = useState('')
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function cancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const duplicate =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'duplicate'
    setBusy(true)
    setError('')
    try {
      const saved = duplicate
        ? (await client.cancelAndDuplicate(item.id, reason.trim(), requestKey)).duplicatedDraft
        : await client.cancelPrescription(item.id, reason.trim())
      onSaved(saved)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="space-y-3 border-t border-divider pt-4" onSubmit={(event) => void cancel(event)}>
      <FormField id={`cancel-rx-${item.id}`} label="Motivo de anulación" required>
        <input
          id={`cancel-rx-${item.id}`}
          className={INPUT_CLASS}
          value={reason}
          required
          maxLength={500}
          disabled={busy}
          onChange={(event) => {
            setReason(event.target.value)
            setRequestKey(crypto.randomUUID())
          }}
        />
      </FormField>
      {error ? <AlertBanner tone="critical" message={error} /> : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={BTN_DANGER} disabled={busy || !reason.trim()}>
          Anular receta
        </button>
        <button
          type="submit"
          className={BTN_SECONDARY}
          disabled={busy || !reason.trim()}
          value="duplicate"
        >
          Anular y duplicar
        </button>
      </div>
    </form>
  )
}
