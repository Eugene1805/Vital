import { useEffect, useState } from 'react'
import { readClinical } from '../../services/clinicalClient.ts'

export type ClinicalPage<T> = { items: T[]; page: number; pageSize: number; totalCount: number }

export function useClinicalRead<T>(path: string) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>()
  const [revision, setRevision] = useState(0)
  const key = path + ':' + revision
  useEffect(() => {
    const controller = new AbortController()
    readClinical<T>(path, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ key, data })
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setState({ key, error: failure.message })
    })
    return () => controller.abort()
  }, [key, path])
  return { ...(state?.key === key ? state : undefined), reload: () => setRevision(value => value + 1) }
}
