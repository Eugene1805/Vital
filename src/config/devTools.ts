import { integratedProfile } from '../services/integratedProfile.ts'

export const DEV_TOOLS_ENABLED = !integratedProfile && import.meta.env.VITE_DEV_TOOLS === 'true'
