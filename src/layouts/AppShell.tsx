import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router'
import { CloseIcon, KeyIcon, LogoutIcon, MenuIcon, UserIcon } from '../design-system/Icons.tsx'
import { ModalDialog } from '../design-system/ModalDialog.tsx'
import { ROLE_LABELS } from '../guards/policy.ts'
import { useMockStore } from '../mocks/useMockStore.ts'
import { validatePasswordPolicy } from '../services/identityClient.ts'
import { integratedProfile } from '../services/integratedProfile.ts'

export interface NavItem {
  to: string
  label: string
  icon?: ReactNode
}

interface AppShellProps {
  accent: 'platform' | 'admin' | 'clinical'
  brandIcon: ReactNode
  contextBadge: string
  subtitle: string
  navItems: NavItem[]
  children: ReactNode
}

const HEADER_THEME: Record<AppShellProps['accent'], string> = {
  platform: 'bg-platform text-white',
  admin: 'bg-clinical text-white',
  clinical: 'bg-clinical text-white',
}

const SUBNAV_ACTIVE_THEME: Record<AppShellProps['accent'], string> = {
  platform: 'border-b-2 border-platform bg-blue-50/70 text-platform font-semibold',
  admin: 'border-b-2 border-clinical bg-teal-50/70 text-clinical font-semibold',
  clinical: 'border-b-2 border-clinical bg-teal-50/70 text-clinical font-semibold',
}

const MOBILE_ACTIVE_THEME: Record<AppShellProps['accent'], string> = {
  platform: 'bg-white text-platform font-semibold',
  admin: 'bg-white text-clinical font-semibold',
  clinical: 'bg-white text-clinical font-semibold',
}

/** Cascarón institucional compartido por Plataforma, Administración de Clínica y Espacio Clínico. */
export function AppShell({
  accent,
  brandIcon,
  contextBadge,
  subtitle,
  navItems,
  children,
}: AppShellProps) {
  const { currentUser, authMode, logout, changeOwnPassword } = useMockStore()
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)

  useEffect(() => {
    if (!profileMenuOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileMenuOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [profileMenuOpen])
  const [dismissedTempPrompt, setDismissedTempPrompt] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null)
  const [savingPassword, setSavingPassword] = useState(false)

  const requiresPasswordChange = integratedProfile && Boolean(currentUser?.mustChangePassword)
  const effectivePasswordModalOpen =
    requiresPasswordChange ||
    passwordModalOpen ||
    (authMode === 'identity' && Boolean(currentUser?.mustChangePassword) && !dismissedTempPrompt)

  const handleLogout = async () => {
    const targetLogin = currentUser?.role === 'SUPER_ADMIN' ? '/platform/login' : '/login'
    await logout()
    navigate(targetLogin, { replace: true })
  }

  const handlePasswordSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setPasswordError(null)
    setPasswordSuccess(null)

    if (!currentPassword) {
      setPasswordError('Ingresa tu contraseña actual o temporal.')
      return
    }

    const policyError = validatePasswordPolicy(newPassword)
    if (policyError) {
      setPasswordError(policyError)
      return
    }

    setSavingPassword(true)
    const decision = await changeOwnPassword(currentPassword, newPassword)
    setSavingPassword(false)

    if (!decision.allowed) {
      setPasswordError(decision.message)
      return
    }

    setCurrentPassword('')
    setNewPassword('')
    setPasswordModalOpen(false)
    setPasswordSuccess('Contraseña actualizada correctamente.')
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Saltar al contenido principal
      </a>

      <header className="shadow-2xs">
        <div className={`header-dark ${HEADER_THEME[accent]}`}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between gap-4 py-3.5">
              <div className="flex min-w-0 items-center gap-3.5">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white shadow-2xs">
                  {brandIcon}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-display text-xl font-bold tracking-tight">Vital</span>
                    <span className="hidden h-4 w-px bg-white/25 sm:inline-block" aria-hidden="true" />
                    <span className="rounded-md border border-white/25 bg-white/12 px-2.5 py-0.5 text-xs font-semibold">
                      {contextBadge}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-xs font-medium text-white/90 sm:text-sm">
                    {subtitle}
                  </p>
                </div>
              </div>

              <div ref={profileMenuRef} className="relative hidden shrink-0 md:block">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((prev) => !prev)}
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Menú de cuenta"
                  className="inline-flex min-h-11 items-center gap-3 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
                >
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white">
                    <UserIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight text-white">
                      {currentUser?.fullName}
                    </p>
                    <p className="text-xs text-white/80">
                      {currentUser ? ROLE_LABELS[currentUser.role] : ''}
                    </p>
                  </div>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                    className={`shrink-0 text-white/80 transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                {profileMenuOpen ? (
                  <div
                    role="menu"
                    aria-label="Opciones de cuenta"
                    className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-divider bg-surface py-1.5 text-ink shadow-lg"
                  >
                    <div className="border-b border-divider px-4 py-2.5">
                      <p className="truncate text-sm font-bold text-ink">{currentUser?.fullName}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {currentUser ? ROLE_LABELS[currentUser.role] : ''}
                      </p>
                    </div>
                    {authMode === 'identity' ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileMenuOpen(false)
                          setPasswordError(null)
                          setPasswordModalOpen(true)
                        }}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:bg-slate-50"
                      >
                        <KeyIcon className="h-4 w-4 text-ink-muted" />
                        <span>
                          {currentUser?.mustChangePassword
                            ? 'Cambiar clave temporal'
                            : 'Cambiar contraseña'}
                        </span>
                      </button>
                    ) : null}
                    <div className="my-1 border-t border-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false)
                        void handleLogout()
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold text-critical-ink transition-colors hover:bg-critical-bg"
                    >
                      <LogoutIcon className="h-4 w-4" />
                      <span>Cerrar sesión</span>
                    </button>
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-primary-nav"
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-white/35 bg-white/10 px-3 py-2 text-sm font-semibold text-white md:hidden"
              >
                {mobileMenuOpen ? <CloseIcon className="h-4 w-4" /> : <MenuIcon className="h-4 w-4" />}
                <span>Menú</span>
              </button>
            </div>
          </div>

          {mobileMenuOpen ? (
            <div id="mobile-primary-nav" className="border-t border-white/20 px-4 py-3 md:hidden">
              <div className="mb-3 border-b border-white/15 pb-3">
                <p className="text-sm font-semibold">{currentUser?.fullName}</p>
                <p className="text-xs text-white/85">
                  {currentUser ? ROLE_LABELS[currentUser.role] : ''}
                </p>
              </div>
              <nav aria-label="Navegación móvil" className="flex flex-col gap-2">
                {navItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 py-2 text-sm ${
                        isActive ? MOBILE_ACTIVE_THEME[accent] : 'bg-white/10 text-white'
                      }`
                    }
                  >
                    {item.icon ? <span className="shrink-0">{item.icon}</span> : null}
                    <span>{item.label}</span>
                  </NavLink>
                ))}
                {authMode === 'identity' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      setPasswordError(null)
                      setPasswordModalOpen(true)
                    }}
                    className="inline-flex min-h-11 items-center rounded-md border border-white/35 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white"
                  >
                    {currentUser?.mustChangePassword ? 'Cambiar clave temporal' : 'Cambiar contraseña'}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md border border-white/35 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white"
                >
                  <LogoutIcon className="h-4 w-4" />
                  <span>Cerrar sesión</span>
                </button>
              </nav>
            </div>
          ) : null}
        </div>

        <div className="hidden border-b border-divider bg-surface md:block">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <nav
              aria-label="Navegación principal"
              className="flex items-center gap-1 overflow-x-auto"
            >
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `inline-flex min-h-14 items-center gap-2 whitespace-nowrap px-5 py-3.5 text-sm sm:text-[15px] transition-colors ${
                      isActive
                        ? SUBNAV_ACTIVE_THEME[accent]
                        : 'border-b-2 border-transparent text-ink-muted hover:bg-slate-50 hover:text-ink'
                    }`
                  }
                >
                  {item.icon ? <span className="shrink-0 opacity-85">{item.icon}</span> : null}
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pt-10 pb-10 sm:px-6 lg:px-8">
        {passwordSuccess ? (
          <div
            role="status"
            className="mb-4 rounded-md border border-green-300 bg-positive-bg px-4 py-3 text-sm font-medium text-positive-ink"
          >
            {passwordSuccess}
          </div>
        ) : null}
        {!requiresPasswordChange && children}
      </main>

      <ModalDialog
        open={effectivePasswordModalOpen}
        dismissible={!requiresPasswordChange}
        title={
          currentUser?.mustChangePassword
            ? 'Cambio obligatorio de contraseña temporal'
            : 'Cambiar contraseña'
        }
        description="Política de seguridad: entre 8 y 40 caracteres con al menos una letra, un número y un símbolo."
        onClose={() => {
          setPasswordModalOpen(false)
          setDismissedTempPrompt(true)
        }}
      >
        <form onSubmit={handlePasswordSubmit} className="space-y-4 text-sm">
          <div>
            <label htmlFor="shell-current-pass" className="block font-semibold text-ink">
              Contraseña actual / temporal
            </label>
            <input
              id="shell-current-pass"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              className="mt-1 w-full rounded-md border px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="shell-new-pass" className="block font-semibold text-ink">
              Nueva contraseña (8 a 40 caracteres)
            </label>
            <input
              id="shell-new-pass"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              className="mt-1 w-full rounded-md border px-3 py-2"
            />
          </div>
          {passwordError ? (
            <p
              role="alert"
              className="rounded-md border border-red-300 bg-critical-bg px-3 py-2 font-medium text-critical-ink"
            >
              {passwordError}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-3 border-t border-divider pt-4">
            {requiresPasswordChange ? <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-4 py-2 font-semibold text-ink"
            >Cerrar sesión</button> : <button
              type="button"
              onClick={() => {
                setPasswordModalOpen(false)
                setDismissedTempPrompt(true)
              }}
              className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-4 py-2 font-semibold text-ink hover:bg-slate-100"
            >
              Cancelar
            </button>}
            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex min-h-11 items-center rounded-md bg-clinical px-4 py-2 font-semibold text-white hover:bg-clinical-hover disabled:opacity-60"
            >
              {savingPassword ? 'Guardando...' : 'Actualizar contraseña'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <footer className="border-t border-divider bg-surface px-4 py-3 text-xs text-ink-muted sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <span>Vital · Sistema de gestión clínica</span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span>
              Soporte técnico de plataforma:{' '}
              <a
                href="mailto:soporte@vital.plataforma"
                className="font-semibold text-ink hover:text-clinical hover:underline"
              >
                soporte@vital.plataforma
              </a>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
              <span>
                {accent === 'platform'
                  ? 'Gobernanza global de plataforma'
                  : 'Operación aislada por clínica'}
              </span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}
