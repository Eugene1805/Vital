import { expect, test } from '@playwright/test'

const email = process.env.VITAL_FIXTURE_ADMIN_EMAIL
const password = process.env.VITAL_FIXTURE_ADMIN_PASSWORD
const tenantSlug = process.env.VITAL_FIXTURE_TENANT_SLUG

test('administra una clínica real mediante Gateway', async ({ page }) => {
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' || !email || !password || !tenantSlug,
    'Requiere el fixture integrado y credenciales sintéticas.')
  await page.goto('/platform/login')
  await page.locator('input[type=email]').fill(email!)
  await page.locator('input[type=password]').fill(password!)
  await page.getByRole('button', { name: 'Ingresar a Plataforma' }).click()
  await expect(page.getByRole('heading', { name: 'Clínicas y planes' })).toBeVisible()
  await page.getByRole('button', { name: new RegExp(tenantSlug!) }).click()
  const details = page.getByRole('region', { name: 'Detalle de clínica' })
  await expect(details.getByText('Estado operativo: ACTIVA')).toBeVisible()
  await details.getByLabel('Motivo de suspensión').fill('Validación integrada de suspensión')
  await details.getByRole('button', { name: 'Suspender', exact: true }).click()
  await expect(details.getByText('Estado operativo: SUSPENDIDA')).toBeVisible()
  await details.getByRole('button', { name: 'Reactivar', exact: true }).click()
  await expect(details.getByText('Estado operativo: ACTIVA')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: new RegExp(tenantSlug!) }).click()
  await expect(details.getByText('Estado operativo: ACTIVA')).toBeVisible()
})
