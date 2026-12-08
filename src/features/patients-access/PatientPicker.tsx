import { useEffect, useState } from 'react'
import {
  AlertBanner,
  BTN_GHOST,
  BTN_SECONDARY,
  FormField,
  INPUT_CLASS,
} from '../../design-system/FormPrimitives.tsx'
import { listVisiblePatients, type PatientSearchItem } from '../../services/clinicalClient.ts'

export function PatientPicker({
  selected,
  onSelect,
}: {
  selected: PatientSearchItem | null
  onSelect: (patient: PatientSearchItem) => void
}) {
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [page, setPage] = useState(1)
  const [picking, setPicking] = useState(!selected)
  const [revision, setRevision] = useState(0)

  const requestKey = [debouncedQuery, page, revision].join(':')
  const [state, setState] = useState<{
    key: string
    items: PatientSearchItem[]
    totalCount: number
    page: number
    pageSize: number
    error?: string
  }>()

  const activeResult = state?.key === requestKey ? state : undefined
  const loading = !activeResult

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!picking) return
    const controller = new AbortController()
    listVisiblePatients({ q: debouncedQuery, page, pageSize: 10 }, controller.signal)
      .then((res) => {
        setState({
          key: requestKey,
          items: res.items,
          totalCount: res.totalCount,
          page: res.page,
          pageSize: res.pageSize,
        })
      })
      .catch((failure: Error) => {
        if (controller.signal.aborted) return
        setState({
          key: requestKey,
          items: [],
          totalCount: 0,
          page,
          pageSize: 10,
          error: failure.message,
        })
      })
    return () => controller.abort()
  }, [picking, debouncedQuery, page, requestKey])

  return (
    <fieldset className="space-y-3 rounded-md border border-divider bg-slate-50/70 p-3.5">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Paciente
      </legend>

      {selected ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-teal-300 bg-teal-50 px-3 py-2 text-sm text-teal-900"
        >
          <span>
            <strong className="font-mono">{selected.patientCode}</strong> · {selected.fullName}
          </span>
          <button
            type="button"
            className={BTN_GHOST}
            onClick={() => setPicking((prev) => !prev)}
          >
            {picking ? 'Ocultar lista' : 'Cambiar'}
          </button>
        </div>
      ) : null}

      {picking ? (
        <div className="space-y-3">
          <FormField
            id="patient-picker-search"
            label="Filtrar por nombre o código"
            hint="Escribe para filtrar o selecciona directamente de la lista."
          >
            <input
              id="patient-picker-search"
              type="search"
              className={INPUT_CLASS}
              value={query}
              placeholder="Ej. Elena Martínez o PAC-000001"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault()
              }}
            />
          </FormField>

          {activeResult?.error ? (
            <AlertBanner
              tone="critical"
              message={activeResult.error}
              actions={
                <button
                  type="button"
                  className={BTN_SECONDARY}
                  onClick={() => setRevision((r) => r + 1)}
                >
                  Reintentar
                </button>
              }
            />
          ) : loading ? (
            <p role="status" className="text-xs text-ink-muted">
              Consultando pacientes…
            </p>
          ) : activeResult.items.length === 0 ? (
            <p className="text-xs text-ink-muted">
              {debouncedQuery
                ? `Sin coincidencias para «${debouncedQuery}».`
                : 'No hay pacientes disponibles en tu ámbito.'}
            </p>
          ) : (
            <div className="space-y-2">
              <ul className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {activeResult.items.map((patient) => {
                  const isSelected = selected?.patientId === patient.patientId
                  return (
                    <li key={patient.patientId}>
                      <button
                        type="button"
                        className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                          isSelected
                            ? 'border-clinical bg-teal-50 font-semibold text-ink'
                            : 'border-divider bg-surface text-ink hover:bg-slate-100'
                        }`}
                        onClick={() => {
                          onSelect(patient)
                          setPicking(false)
                        }}
                      >
                        <span>
                          <span className="font-mono font-semibold text-clinical">
                            {patient.patientCode}
                          </span>{' '}
                          · {patient.fullName}
                        </span>
                        <span className="shrink-0 font-mono text-ink-muted">
                          {patient.birthYear}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>

              {activeResult.totalCount > activeResult.pageSize ? (
                <div className="flex items-center justify-between gap-2 pt-1 text-xs text-ink-muted">
                  <span>
                    Página {activeResult.page} de{' '}
                    {Math.max(1, Math.ceil(activeResult.totalCount / activeResult.pageSize))} ·{' '}
                    {activeResult.totalCount} pacientes
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={BTN_SECONDARY}
                      disabled={activeResult.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Anterior
                    </button>
                    <button
                      type="button"
                      className={BTN_SECONDARY}
                      disabled={activeResult.page * activeResult.pageSize >= activeResult.totalCount}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Siguiente
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </fieldset>
  )
}
