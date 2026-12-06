import { useEffect, useRef, useState } from 'react'
import { searchPatients, type PatientSearchItem } from '../../services/clinicalClient.ts'

export function PatientPicker({ selected, onSelect }: {
  selected: PatientSearchItem | null
  onSelect: (patient: PatientSearchItem) => void
}) {
  const [query, setQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [result, setResult] = useState<Awaited<ReturnType<typeof searchPatients>>>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function search(term: string, page: number) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setSubmittedQuery(term)
    setLoading(true)
    setError('')
    setResult(undefined)
    try {
      setResult(await searchPatients(term, page, controller.signal))
    } catch (failure) {
      if (!controller.signal.aborted) setError((failure as Error).message)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return <fieldset className="space-y-2">
    <legend className="font-semibold text-ink">Paciente</legend>
    {selected && <p role="status">Seleccionado: {selected.patientCode} · {selected.fullName}</p>}
    <label className="block">Nombre o código del paciente
      <input className="mt-1 w-full rounded-md border px-3 py-2" value={query}
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          if (query.trim()) void search(query.trim(), 1)
        }} />
    </label>
    <button className="rounded-md border px-3 py-2" type="button" disabled={!query.trim() || loading}
      onClick={() => void search(query.trim(), 1)}>Buscar paciente</button>
    {loading && <p role="status">Buscando pacientes…</p>}
    {error && <p role="alert">{error}</p>}
    {result && (result.items.length === 0 ? <p>Sin coincidencias.</p> : <>
      <ul className="space-y-1">{result.items.map(patient => <li key={patient.patientId}>
        <button type="button" className="rounded-md border px-3 py-2 text-left"
          onClick={() => { onSelect(patient); setResult(undefined) }}>
          {patient.patientCode} · {patient.fullName} · {patient.birthYear}
        </button>
      </li>)}</ul>
      {result.page > 1 && <button type="button"
        onClick={() => void search(submittedQuery, result.page - 1)}>Anterior</button>}
      {result.page * result.pageSize < result.totalCount && <button type="button"
        onClick={() => void search(submittedQuery, result.page + 1)}>Siguiente</button>}
    </>)}
  </fieldset>
}
