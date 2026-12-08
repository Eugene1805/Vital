import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import {
  AlertBanner,
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_SOFT,
  FormField,
  INPUT_CLASS,
  KeyValueGrid,
  SectionCard,
} from '../../design-system/FormPrimitives.tsx'
import { PlusIcon } from '../../design-system/Icons.tsx'
import { ModalDialog } from '../../design-system/ModalDialog.tsx'
import { StatusBadge } from '../../design-system/StatusBadge.tsx'
import { formatDateTimeGmt6 } from '../../design-system/gmt6.ts'
import { writeClinical } from '../../services/clinicalClient.ts'
import { createDocumentsClient } from '../../services/documentsClient.ts'
import { createPrescriptionClient } from '../../services/prescriptionClient.ts'
import { useClinicalRead, type ClinicalPage } from './clinicalRead.ts'

const bloodTypes = ['A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−']
const categories = [
  'Enfermedades crónicas y padecimientos (Personal patológico)',
  'Antecedentes no patológicos',
  'Cirugías previas (Quirúrgico)',
  'Antecedentes familiares',
  'Medicación habitual (Uso continuo)',
]
const CATEGORY_SUMMARY_ORDER: Array<{ id: number; title: string; emptyText: string }> = [
  {
    id: 1,
    title: 'Enfermedades crónicas y padecimientos',
    emptyText: 'Sin enfermedades crónicas o padecimientos registrados.',
  },
  {
    id: 3,
    title: 'Cirugías previas',
    emptyText: 'Sin cirugías previas registradas.',
  },
  {
    id: 5,
    title: 'Medicación habitual',
    emptyText: 'Sin medicamentos de uso continuo registrados.',
  },
  {
    id: 4,
    title: 'Antecedentes familiares',
    emptyText: 'Sin antecedentes familiares registrados.',
  },
  {
    id: 2,
    title: 'Antecedentes no patológicos',
    emptyText: 'Sin antecedentes no patológicos registrados.',
  },
]
const severities = ['Leve', 'Moderada', 'Grave']

type EntryBase = {
  id: string
  source: number
  recordedAtUtc: string
  isCurrent: boolean
  correctionReason: string | null
}
type Entry = EntryBase &
  (
    | { kind: 'allergies'; allergen: string; reaction: string | null; severity: number | null }
    | { kind: 'medical-entries'; category: number; description: string }
  )
type Header = {
  bloodType: number | null
  bloodTypeSource: number | null
  allergyStatus: number
  concurrencyStamp: string | null
}
type History = {
  specialistView?: Header & {
    allergies: Omit<Extract<Entry, { kind: 'allergies' }>, 'kind'>[]
    medicalHistoryEntries: Omit<Extract<Entry, { kind: 'medical-entries' }>, 'kind'>[]
  }
  auxiliarView?: Header & {
    declaredAllergies: Omit<Extract<Entry, { kind: 'allergies' }>, 'kind'>[]
    declaredMedicalHistoryEntries: Omit<Extract<Entry, { kind: 'medical-entries' }>, 'kind'>[]
  }
}
type Editor = { kind: Entry['kind'] | 'blood-type'; entry?: Entry; defaultCategory?: number }

export function IntegratedHistory({ recordId }: { recordId: string }) {
  const path = 'clinical-records/' + recordId + '/history'
  const history = useClinicalRead<History>(path)
  const [editor, setEditor] = useState<Editor>()
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)

  const specialist = history.data?.specialistView
  const auxiliary = history.data?.auxiliarView
  const header = specialist ?? auxiliary
  const entries: Entry[] = [
    ...(specialist?.allergies ?? auxiliary?.declaredAllergies ?? []).map((item) => ({
      ...item,
      kind: 'allergies' as const,
    })),
    ...(specialist?.medicalHistoryEntries ?? auxiliary?.declaredMedicalHistoryEntries ?? []).map(
      (item) => ({ ...item, kind: 'medical-entries' as const }),
    ),
  ]

  async function declareNoKnownAllergies() {
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      await writeClinical(path + '/no-known-allergies', 'PUT', {
        expectedConcurrencyStamp: header?.concurrencyStamp,
      })
      setFeedback('Se registró que el paciente no tiene alergias conocidas.')
      history.reload()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const bloodLabel = header?.bloodType ? bloodTypes[header.bloodType - 1] : 'Sin registrar'
  const allergyLabel = header
    ? ['Sin información', 'Sin alergias conocidas', 'Alergias registradas'][header.allergyStatus]
    : '—'

  return (
    <SectionCard
      title="Historia clínica"
      description="Grupo sanguíneo, alergias y antecedentes relevantes del paciente."
      actions={
        header ? (
          <div className="flex flex-wrap gap-2">
            {header.allergyStatus === 0 ? (
              <button
                type="button"
                className={BTN_SECONDARY}
                disabled={busy}
                onClick={() => void declareNoKnownAllergies()}
              >
                Sin alergias conocidas
              </button>
            ) : null}
            <button
              type="button"
              className={BTN_PRIMARY}
              onClick={() => {
                setError('')
                setFeedback('')
                setEditor({ kind: 'blood-type' })
              }}
            >
              Editar historia clínica
            </button>
          </div>
        ) : undefined
      }
    >
      {!header ? (
        history.error ? (
          <AlertBanner
            tone="critical"
            message={history.error}
            actions={
              <button type="button" className={BTN_SECONDARY} onClick={history.reload}>
                Reintentar
              </button>
            }
          />
        ) : (
          <p role="status" className="text-sm text-ink-muted">
            Consultando historia clínica…
          </p>
        )
      ) : (
        <div className="space-y-5">
          {feedback ? (
            <AlertBanner tone="positive" message={feedback} onDismiss={() => setFeedback('')} />
          ) : null}
          {error ? (
            <AlertBanner tone="critical" message={error} onDismiss={() => setError('')} />
          ) : null}

          <KeyValueGrid
            items={[
              { label: 'Grupo sanguíneo', value: bloodLabel },
              {
                label: 'Estado de alergias',
                value: (
                  <StatusBadge
                    tone={
                      header.allergyStatus === 2
                        ? 'warning'
                        : header.allergyStatus === 1
                          ? 'positive'
                          : 'neutral'
                    }
                    label={allergyLabel}
                  />
                ),
              },
            ]}
          />

          {(() => {
            const allergyEntries = entries.filter(
              (item): item is Extract<Entry, { kind: 'allergies' }> => item.kind === 'allergies',
            )
            const medicalEntries = entries.filter(
              (item): item is Extract<Entry, { kind: 'medical-entries' }> =>
                item.kind === 'medical-entries',
            )

            return (
              <div className="space-y-4">
                <div className="rounded-lg border border-divider bg-slate-50/70 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-ink">Alergias</h3>
                      <StatusBadge
                        tone={allergyEntries.length > 0 ? 'warning' : 'neutral'}
                        label={`${allergyEntries.length}`}
                      />
                    </div>
                    <button
                      type="button"
                      className={BTN_SOFT + ' !min-h-9 !px-3 !py-1.5 text-xs'}
                      onClick={() => {
                        setError('')
                        setFeedback('')
                        setEditor({ kind: 'allergies' })
                      }}
                    >
                      <PlusIcon className="h-3.5 w-3.5" />
                      <span>Registrar alergia</span>
                    </button>
                  </div>

                  {allergyEntries.length > 0 ? (
                    <ul className="grid gap-2.5">
                      {allergyEntries.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex flex-col gap-2 rounded-md border border-divider bg-surface p-3 sm:flex-row sm:items-start sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-ink">
                                {entry.allergen}
                              </span>
                              {entry.severity ? (
                                <StatusBadge
                                  tone={entry.severity === 3 ? 'critical' : 'warning'}
                                  label={severities[entry.severity - 1]}
                                />
                              ) : null}
                              <StatusBadge
                                tone={entry.isCurrent ? 'info' : 'neutral'}
                                label={entry.isCurrent ? 'Vigente' : 'Sustituido'}
                              />
                            </div>
                            <p className="whitespace-pre-wrap text-sm text-ink">
                              {entry.reaction || 'Sin reacción descrita'}
                            </p>
                            <p className="text-xs text-ink-muted">
                              Registrado el {formatDateTimeGmt6(entry.recordedAtUtc)}
                            </p>
                            {entry.correctionReason ? (
                              <p className="text-xs text-ink-muted">
                                Motivo de corrección: {entry.correctionReason}
                              </p>
                            ) : null}
                          </div>
                          {entry.isCurrent ? (
                            <button
                              type="button"
                              className={BTN_GHOST + ' shrink-0'}
                              onClick={() => {
                                setError('')
                                setFeedback('')
                                setEditor({ kind: 'allergies', entry })
                              }}
                            >
                              Corregir
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-ink-muted">
                      {header.allergyStatus === 1
                        ? 'El paciente declaró no tener alergias conocidas.'
                        : 'Sin alergias registradas en este expediente.'}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {CATEGORY_SUMMARY_ORDER.map((cat) => {
                    const catEntries = medicalEntries.filter((e) => e.category === cat.id)
                    return (
                      <div
                        key={cat.id}
                        className="flex flex-col justify-between rounded-lg border border-divider bg-slate-50/70 p-4"
                      >
                        <div>
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-bold text-ink">{cat.title}</h3>
                              <StatusBadge
                                tone={catEntries.length > 0 ? 'info' : 'neutral'}
                                label={`${catEntries.length}`}
                              />
                            </div>
                            <button
                              type="button"
                              className={BTN_GHOST + ' !min-h-9 !px-2.5 !py-1 text-xs'}
                              onClick={() => {
                                setError('')
                                setFeedback('')
                                setEditor({ kind: 'medical-entries', defaultCategory: cat.id })
                              }}
                            >
                              <PlusIcon className="h-3.5 w-3.5" />
                              <span>Agregar</span>
                            </button>
                          </div>

                          {catEntries.length > 0 ? (
                            <ul className="space-y-2.5">
                              {catEntries.map((entry) => (
                                <li
                                  key={entry.id}
                                  className="flex flex-col gap-1.5 rounded-md border border-divider bg-surface p-3"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <StatusBadge
                                      tone={entry.isCurrent ? 'info' : 'neutral'}
                                      label={entry.isCurrent ? 'Vigente' : 'Sustituido'}
                                    />
                                    {entry.isCurrent ? (
                                      <button
                                        type="button"
                                        className={BTN_GHOST + ' !min-h-8 !px-2 !py-1 text-xs'}
                                        onClick={() => {
                                          setError('')
                                          setFeedback('')
                                          setEditor({ kind: 'medical-entries', entry })
                                        }}
                                      >
                                        Corregir
                                      </button>
                                    ) : null}
                                  </div>
                                  <p className="whitespace-pre-wrap text-sm text-ink">
                                    {entry.description}
                                  </p>
                                  <p className="text-xs text-ink-muted">
                                    Registrado el {formatDateTimeGmt6(entry.recordedAtUtc)}
                                  </p>
                                  {entry.correctionReason ? (
                                    <p className="text-xs text-ink-muted">
                                      Motivo de corrección: {entry.correctionReason}
                                    </p>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-ink-muted">{cat.emptyText}</p>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })()}
        </div>
      )}

      {header && editor ? (
        <HistoryEditorModal
          key={`${editor.entry?.id ?? editor.kind}-${editor.defaultCategory ?? ''}`}
          path={path}
          editor={editor}
          header={header}
          specialist={Boolean(specialist)}
          onSelectKind={(kind) => setEditor({ kind })}
          onCancel={() => setEditor(undefined)}
          onSaved={(msg) => {
            setEditor(undefined)
            setFeedback(msg)
            history.reload()
          }}
        />
      ) : null}
    </SectionCard>
  )
}

function HistoryEditorModal({
  path,
  editor,
  header,
  specialist,
  onSelectKind,
  onSaved,
  onCancel,
}: {
  path: string
  editor: Editor
  header: Header
  specialist: boolean
  onSelectKind: (kind: Editor['kind']) => void
  onSaved: (message: string) => void
  onCancel: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { kind, entry } = editor
  const allergy = entry?.kind === 'allergies' ? entry : undefined
  const antecedent = entry?.kind === 'medical-entries' ? entry : undefined
  const hasExistingBloodType = Boolean(header.bloodType && header.bloodType > 0)
  const needsChangeReason = Boolean(entry) || (kind === 'blood-type' && hasExistingBloodType)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const value = (name: string) => String(fields.get(name) ?? '').trim()
    const source = entry?.source ?? (specialist ? 2 : 1)
    const stamp = header.concurrencyStamp
    const correctionReason = entry ? value('reason') : undefined

    setError('')
    setBusy(true)
    try {
      const resource = path + '/' + kind + (entry ? '/' + entry.id + '/corrections' : '')
      if (kind === 'blood-type') {
        await writeClinical(resource, 'PUT', {
          bloodType: Number(value('bloodType')) || null,
          source,
          changeReason: needsChangeReason ? value('reason') || null : null,
          expectedConcurrencyStamp: stamp,
        })
        onSaved('Grupo sanguíneo guardado correctamente.')
      } else if (kind === 'allergies') {
        await writeClinical(resource, 'POST', {
          allergen: value('allergen'),
          reaction: value('reaction') || null,
          severity: Number(value('severity')) || null,
          source,
          correctionReason,
          expectedHistoryConcurrencyStamp: entry ? undefined : stamp,
        })
        onSaved(entry ? 'Alergia corregida correctamente.' : 'Alergia registrada correctamente.')
      } else {
        await writeClinical(resource, 'POST', {
          category: Number(value('category')),
          description: value('description'),
          source,
          correctionReason,
        })
        onSaved(
          entry ? 'Antecedente corregido correctamente.' : 'Antecedente registrado correctamente.',
        )
      }
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalDialog
      open
      title={entry ? 'Corregir registro de historia clínica' : 'Editar historia clínica'}
      description={
        entry
          ? 'Registra la corrección manteniendo el historial previo.'
          : 'Selecciona la sección que deseas actualizar en la historia clínica.'
      }
      onClose={onCancel}
    >
      <div className="space-y-4">
        {!entry ? (
          <div className="vital-tablist" role="tablist" aria-label="Secciones de historia clínica">
            <button
              type="button"
              role="tab"
              aria-selected={kind === 'blood-type'}
              className="vital-tab"
              onClick={() => onSelectKind('blood-type')}
            >
              Grupo sanguíneo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kind === 'allergies'}
              className="vital-tab"
              onClick={() => onSelectKind('allergies')}
            >
              Agregar alergia
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kind === 'medical-entries'}
              className="vital-tab"
              onClick={() => onSelectKind('medical-entries')}
            >
              Agregar antecedente
            </button>
          </div>
        ) : null}

        <form
          className="space-y-4"
          aria-label="Formulario de historia clínica"
          onSubmit={(event) => void save(event)}
        >
          {kind === 'blood-type' ? (
            <FormField id="history-blood-type" label="Grupo sanguíneo">
              <select
                id="history-blood-type"
                name="bloodType"
                defaultValue={header.bloodType ?? 0}
                className={INPUT_CLASS}
              >
                <option value="0">Sin registrar</option>
                {bloodTypes.map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </select>
            </FormField>
          ) : null}

          {kind === 'allergies' ? (
            <>
              <FormField id="history-allergen" label="Alérgeno" required>
                <input
                  id="history-allergen"
                  className={INPUT_CLASS}
                  name="allergen"
                  required
                  maxLength={200}
                  defaultValue={allergy?.allergen}
                />
              </FormField>
              <FormField id="history-reaction" label="Reacción">
                <textarea
                  id="history-reaction"
                  className={INPUT_CLASS}
                  name="reaction"
                  rows={3}
                  maxLength={1000}
                  defaultValue={allergy?.reaction ?? ''}
                />
              </FormField>
              <FormField id="history-severity" label="Gravedad">
                <select
                  id="history-severity"
                  name="severity"
                  defaultValue={allergy?.severity ?? 0}
                  className={INPUT_CLASS}
                >
                  <option value="0">Sin especificar</option>
                  {severities.map((label, index) => (
                    <option key={label} value={index + 1}>
                      {label}
                    </option>
                  ))}
                </select>
              </FormField>
            </>
          ) : null}

          {kind === 'medical-entries' ? (
            <>
              <FormField id="history-category" label="Categoría del antecedente" required>
                <select
                  id="history-category"
                  name="category"
                  defaultValue={editor.defaultCategory ?? antecedent?.category ?? 1}
                  className={INPUT_CLASS}
                >
                  {categories.map((label, index) => (
                    <option key={label} value={index + 1}>
                      {label}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="history-description" label="Descripción del antecedente" required>
                <textarea
                  id="history-description"
                  className={INPUT_CLASS}
                  name="description"
                  rows={4}
                  required
                  maxLength={4000}
                  defaultValue={antecedent?.description}
                />
              </FormField>
            </>
          ) : null}

          {needsChangeReason ? (
            <FormField
              id="history-change-reason"
              label="Motivo del cambio"
              required={Boolean(entry)}
              hint="Requerido para auditar modificaciones sobre registros existentes."
            >
              <textarea
                id="history-change-reason"
                className={INPUT_CLASS}
                name="reason"
                rows={2}
                required={Boolean(entry)}
                maxLength={1000}
              />
            </FormField>
          ) : null}

          {error ? <AlertBanner tone="critical" message={error} /> : null}

          <div className="flex flex-wrap justify-end gap-3 border-t border-divider pt-4">
            <button type="button" className={BTN_SECONDARY} onClick={onCancel} disabled={busy}>
              Cancelar
            </button>
            <button type="submit" className={BTN_PRIMARY} disabled={busy}>
              {busy ? 'Guardando...' : entry ? 'Guardar corrección' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  )
}

const eventLabels: Record<string, string> = {
  ENCOUNTER_STARTED: 'Atención iniciada',
  ENCOUNTER_FINALIZED: 'Atención finalizada',
  CLINICAL_NOTE_CLOSED: 'Nota cerrada',
  CLINICAL_NOTE_ADDENDUM_RECORDED: 'Adenda de nota',
  PREPARATION_REVIEWED: 'Preparación revisada',
  PREPARATION_ADDENDUM_RECORDED: 'Adenda de preparación',
  ALLERGY_RECORDED: 'Alergia registrada',
  ALLERGY_CORRECTED: 'Alergia corregida',
  MEDICAL_HISTORY_RECORDED: 'Antecedente registrado',
  MEDICAL_HISTORY_CORRECTED: 'Antecedente corregido',
  BLOOD_TYPE_CHANGED: 'Grupo sanguíneo actualizado',
  INDICATION_RECORDED: 'Indicación registrada',
}
type TimelineEvent = {
  eventId: string
  eventType: string
  occurredAtUtc: string
  encounterId: string | null
}
type RelatedEvent = { id: string; date: string; description: string; author: string; targetTab: 'estudios' | 'recetas' }
const documents = createDocumentsClient('')
const prescriptions = createPrescriptionClient('')

function useRelatedEvents(recordId: string) {
  const [state, setState] = useState<{
    recordId: string
    items: RelatedEvent[]
    unavailable: string[]
  }>()
  useEffect(() => {
    let active = true
    async function load() {
      const [studies, recipes] = await Promise.allSettled([
        documents.listDocuments({ recordId }),
        prescriptions.listPrescriptions({ recordId }),
      ])
      if (!active) return
      const items: RelatedEvent[] = []
      const unavailable: string[] = []
      if (studies.status === 'fulfilled') {
        for (const item of studies.value.items) {
          items.push({
            id: 'document:' + item.id,
            date: item.uploadedAtGmt6,
            description: 'Estudio cargado · ' + item.title,
            author: item.uploadedByName,
            targetTab: 'estudios',
          })
        }
      } else {
        unavailable.push('Estudios')
      }
      if (recipes.status === 'fulfilled') {
        for (const item of recipes.value.items) {
          if (item.issuedAtGmt6) {
            items.push({
              id: 'prescription:' + item.id,
              date: item.issuedAtGmt6,
              description: 'Receta emitida · ' + (item.folio ?? item.id),
              author: item.authorName,
              targetTab: 'recetas',
            })
          }
        }
      } else {
        unavailable.push('Recetas')
      }
      setState({ recordId, items, unavailable })
    }
    void load()
    return () => {
      active = false
    }
  }, [recordId])
  return state?.recordId === recordId ? state : undefined
}

export function IntegratedTimeline({
  recordId,
  onSelectTab,
}: {
  recordId: string
  onSelectTab?: (tab: 'estudios' | 'recetas') => void
}) {
  const timeline = useClinicalRead<ClinicalPage<TimelineEvent>>(
    'clinical-records/' + recordId + '/timeline?page=1&pageSize=30',
  )
  const related = useRelatedEvents(recordId)
  const items = [
    ...(timeline.data?.items ?? []).map((event) => ({
      id: event.eventId,
      date: formatDateTimeGmt6(event.occurredAtUtc),
      description: eventLabels[event.eventType] ?? event.eventType,
      author: '',
      encounterId: event.encounterId,
      targetTab: undefined as 'estudios' | 'recetas' | undefined,
    })),
    ...(related?.items ?? []).map((item) => ({
      ...item,
      encounterId: null,
    })),
  ].sort((left, right) => right.date.localeCompare(left.date))

  return (
    <SectionCard
      title="Historial cronológico"
      description="Eventos clínicos, estudios y recetas ordenados del más reciente al más antiguo."
    >
      {timeline.error ? (
        <AlertBanner
          tone="critical"
          message={timeline.error}
          actions={
            <button type="button" className={BTN_SECONDARY} onClick={timeline.reload}>
              Reintentar
            </button>
          }
        />
      ) : null}
      {related && related.unavailable.length > 0 ? (
        <AlertBanner
          tone="warning"
          message={`Fuentes temporalmente no disponibles: ${related.unavailable.join(', ')}.`}
        />
      ) : null}
      {!timeline.data && !timeline.error ? (
        <p role="status" className="text-sm text-ink-muted">
          Consultando historial cronológico…
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-ink-muted">Sin eventos registrados en este expediente.</p>
      ) : (
        <ul className="divide-y divide-divider rounded-md border border-divider bg-surface">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium text-ink">{item.description}</p>
                <p className="text-xs text-ink-muted">
                  {item.date}
                  {item.author ? ` · ${item.author}` : ''}
                </p>
              </div>
              {item.encounterId ? (
                <Link
                  to={`/clinical/records/${recordId}/encounters/${item.encounterId}`}
                  className={BTN_GHOST}
                >
                  Ver atención
                </Link>
              ) : item.targetTab && onSelectTab ? (
                <button
                  type="button"
                  onClick={() => onSelectTab(item.targetTab!)}
                  className={BTN_GHOST}
                >
                  {item.targetTab === 'estudios' ? 'Ver estudios' : 'Ver recetas'}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}
