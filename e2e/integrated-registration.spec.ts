import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

test.use({ trace: 'off', screenshot: 'off', video: 'off' })

const fixture = fileURLToPath(new URL('../../_coordination/BACKEND-INTEGRATION-CLOSE-VALIDATION/fixture.mjs', import.meta.url))
const mailbox = fileURLToPath(new URL('../../_coordination/BACKEND-INTEGRATION-CLOSE-VALIDATION/.runtime/mail/messages.txt',
  import.meta.url))

function deliveredPassword(email: string) {
  try {
    const message = readFileSync(mailbox, 'utf8').split(/^MIME-Version:/m).find(part => part.includes(email))
    const encoded = message?.split('\n\n')[1]
    return encoded && Buffer.from(encoded, 'base64').toString('utf8')
      .match(/Contrase.a temporal \(uso inicial\): (\S+)/u)?.[1]
  } catch {
    return undefined
  }
}

test('registra una clínica nueva, acredita su respaldo y habilita el primer acceso', async ({ page, browser }) => {
  const { VITAL_FIXTURE_ADMIN_EMAIL: superEmail, VITAL_FIXTURE_ADMIN_PASSWORD: superPassword,
    VITAL_FIXTURE_NEW_CLINIC_SLUG: slug, VITAL_FIXTURE_RESUME_CLINIC: resume } = process.env
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' || !superEmail || !superPassword || !slug,
    'Requiere el Worker real y un destino PostgreSQL libre en el fixture local.')
  test.setTimeout(140_000)
  const email = slug + '-admin@example.test'
  await page.goto('/platform/login')
  await page.locator('input[type=email]').fill(superEmail!)
  await page.locator('input[type=password]').fill(superPassword!)
  await page.getByRole('button', { name: 'Ingresar a Plataforma' }).click()
  await expect(page.getByRole('heading', { name: 'Clínicas y planes' })).toBeVisible()
  const loadingTenant = page.waitForResponse(response => /^\/v1\/tenants\/[a-f0-9-]{36}$/.test(new URL(response.url()).pathname) &&
    response.request().method() === 'GET' && response.status() === 200)
  if (resume === 'true' || resume === 'active') {
    await page.getByRole('button', { name: new RegExp(slug!) }).click()
  } else {
    await page.getByText('Registrar clínica', { exact: true }).click()
    await page.getByLabel('Nombre', { exact: true }).fill('Clínica sintética de navegador')
    await page.getByLabel('Identificador').fill(slug!)
    await page.getByLabel('Correo de contacto').fill(slug + '-contact@example.test')
    await page.getByLabel('Nombre del administrador').fill('Administración sintética inicial')
    await page.getByLabel('Correo del administrador').fill(email)
    await page.getByLabel('Cuota inicial').fill('3')
    const registration = page.waitForResponse(response => new URL(response.url()).pathname === '/v1/tenants' &&
      response.request().method() === 'POST')
    await page.getByRole('button', { name: 'Registrar', exact: true }).click()
    expect((await registration).status()).toBe(201)
  }
  const tenant = await (await loadingTenant).json()
  const detail = page.getByRole('region', { name: 'Detalle de clínica' })
  if (resume !== 'active') {
    await expect(detail.getByText('Estado operativo: PENDIENTE_ADMIN')).toBeVisible()
    await expect(detail.getByText('Acceso: Bloqueado')).toBeVisible()
    await expect(detail.getByText('CLINICAL_KEY_BACKUP_REQUIRED', { exact: true })).toBeVisible({ timeout: 55_000 })
    await expect(detail.getByText('Estado operativo: PENDIENTE_ADMIN')).toBeVisible()

    // The real worker remains on hold until the fixture verifies restoration of the encrypted artifact.
    execFileSync(process.execPath, [fixture, 'backup', tenant.id], { stdio: 'pipe', timeout: 12_000 })
    execFileSync(process.execPath, [fixture, 'worker', 'resume-operation', tenant.initialProvisioning.operationId],
      { stdio: 'pipe', timeout: 12_000 })
  }
  await expect(detail.getByText('Estado operativo: ACTIVA')).toBeVisible({ timeout: 65_000 })
  await expect(detail.getByText('Aprovisionamiento: COMPLETED')).toBeVisible()
  await expect(detail.getByText('Billing: Deshabilitado')).toBeVisible()
  await expect(detail.getByText('Acceso: Bloqueado')).toBeVisible()
  await expect.poll(() => Boolean(deliveredPassword(email)), { timeout: 15_000 }).toBe(true)
  const password = deliveredPassword(email)!

  const clinic = await browser.newPage()
  try {
    async function login() {
      await clinic.goto('/login')
      await clinic.locator('#clinic-slug').fill(slug!)
      await clinic.locator('input[type=email]').fill(email)
      await clinic.locator('#clinic-password').fill(password)
      const attempt = clinic.waitForResponse(response => new URL(response.url()).pathname === '/v1/auth/login' &&
        response.request().method() === 'POST')
      await clinic.getByRole('button', { name: 'Ingresar a la clínica' }).click()
      return await attempt
    }
    expect((await login()).status()).toBe(403)
    await expect(clinic).toHaveURL(/\/login$/)

    const plan = detail.getByRole('combobox', { name: 'Plan', exact: true })
    await plan.selectOption({ label: 'Synthetic Validation Plan · 15 cuentas' }, { timeout: 8000 })
    const date = (days: number) => new Date(Date.now() - 6 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)
    await detail.getByLabel('Inicio (GMT-6)').fill(date(0))
    await detail.getByLabel('Fin exclusivo (GMT-6)').fill(date(30))
    await detail.getByRole('button', { name: 'Guardar vigencia' }).click()
    await expect(detail.getByText('Acceso: Habilitado')).toBeVisible()

    expect((await login()).status()).toBe(200)
    const change = clinic.getByRole('dialog', { name: 'Cambio obligatorio de contraseña temporal' })
    await expect(change).toBeVisible()
    await change.getByLabel('Contraseña actual').fill(password)
    await change.getByLabel('Nueva contraseña').fill('V!1-' + crypto.randomUUID().slice(0, 20))
    await change.getByRole('button', { name: 'Actualizar contraseña' }).click()
    await expect(change).toBeHidden()
    await expect(clinic.getByRole('heading', { name: 'Personal, roles y vínculos auxiliares' })).toBeVisible()
  } finally {
    await clinic.close()
  }
})
