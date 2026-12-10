import { useEffect, useState } from 'react'
import { createIdentityClient } from '../../services/identityClient.ts'

const identity = createIdentityClient('')

export function useLinkedSpecialists(accountId?: string, tenantId?: string) {
  const key = accountId && tenantId ? accountId + ':' + tenantId : ''
  const [state, setState] = useState<{
    key: string
    specialists?: Array<{ id: string; fullName: string }>
    error?: string
  }>()
  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    identity.getMe(controller.signal).then(profile => {
      if (controller.signal.aborted) return
      if (profile.id !== accountId || profile.tenantId !== tenantId || profile.role !== 'AUXILIAR') {
        throw new Error('Identity no devolvió el resumen de especialistas vinculados.')
      }
      setState({
        key,
        specialists: Array.isArray(profile.linkedSpecialists) ? profile.linkedSpecialists : [],
      })
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setState({ key, error: failure.message })
    })
    return () => controller.abort()
  }, [key, accountId, tenantId])
  return state?.key === key ? state : undefined
}
