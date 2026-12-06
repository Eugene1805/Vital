import { expect, test, type Page } from '@playwright/test'

const {
  VITAL_FIXTURE_ADMIN_EMAIL: platformEmail, VITAL_FIXTURE_ADMIN_PASSWORD: platformPassword,
  VITAL_FIXTURE_TENANT_SLUG: slug, VITAL_FIXTURE_CLINIC_EMAIL: clinicEmail, VITAL_FIXTURE_CLINIC_PASSWORD: clinicPassword,
  VITAL_FIXTURE_NO_BILLING_SLUG: noBillingSlug, VITAL_FIXTURE_NO_BILLING_EMAIL: noBillingEmail,
  VITAL_FIXTURE_NO_BILLING_PASSWORD: noBillingPassword, VITAL_FIXTURE_BI_BILLING_DOWN: billingDown,
} = process.env

function card(page: Page, title: string) {
  return page.getByRole('article').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
}

async function clinicSignIn(page: Page, clinic: string, email: string, password: string) {
  await page.goto('/login')
  await page.locator('#clinic-slug').fill(clinic)
  await page.locator('input[type=email]').fill(email)
  await page.locator('#clinic-password').fill(password)
  await page.getByRole('button', { name: 'Ingresar a la clínica' }).click()
  await expect(page).toHaveURL(/\/admin\//)
  await page.goto('/admin/bi')
}

test('renderiza los ocho KPI reales y distingue cero de no aplicabilidad', async ({ page, browser }) => {
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' || billingDown === 'true' ||
    ![platformEmail, platformPassword, slug, clinicEmail, clinicPassword, noBillingSlug,
      noBillingEmail, noBillingPassword].every(Boolean), 'Requiere los dos tenants sintéticos y los proveedores operativos.')
  await page.goto('/platform/login')
  await page.locator('input[type=email]').fill(platformEmail!)
  await page.locator('input[type=password]').fill(platformPassword!)
  await page.getByRole('button', { name: 'Ingresar a Plataforma' }).click()
  await expect(page.getByRole('heading', { name: 'Clínicas y planes' })).toBeVisible()
  await page.goto('/platform/bi')
  for (const title of ['Clínicas por estado', 'Ocupación de planes', 'Actividad de citas', 'Consumo documental']) {
    await expect(card(page, title).getByText('Disponible', { exact: true })).toBeVisible()
  }
  await expect(page.getByRole('checkbox')).toHaveCount(0)

  const active = await browser.newPage()
  const disabled = await browser.newPage()
  try {
    await clinicSignIn(active, slug!, clinicEmail!, clinicPassword!)
    for (const title of ['Actividad de agenda', 'Consultas realizadas', 'Cobros registrados', 'Estado de cortes']) {
      await expect(card(active, title).getByText('Disponible', { exact: true })).toBeVisible()
    }
    await expect(card(active, 'Consultas realizadas').getByText(/Fixture Specialist a: \d+/)).toBeVisible()
    await expect(active.getByRole('checkbox')).toHaveCount(0)
    await active.getByLabel('Desde', { exact: true }).fill('2025-01-01')
    await active.getByLabel('Hasta', { exact: true }).fill('2025-01-01')
    const consultations = card(active, 'Consultas realizadas')
    await expect(consultations.getByText('Disponible', { exact: true })).toBeVisible()
    await expect(consultations.getByText('0', { exact: true })).toBeVisible()
    await expect(card(active, 'Cobros registrados').getByText(/0 cobro\(s\)/)).toBeVisible()

    await clinicSignIn(disabled, noBillingSlug!, noBillingEmail!, noBillingPassword!)
    await expect(card(disabled, 'Actividad de agenda').getByText('Disponible', { exact: true })).toBeVisible()
    await expect(card(disabled, 'Consultas realizadas').getByText(/Fixture Specialist a:\s/)).toHaveCount(0)
    for (const title of ['Cobros registrados', 'Estado de cortes']) {
      await expect(card(disabled, title).getByText('No aplica', { exact: true }).first()).toBeVisible()
    }
  } finally {
    await active.close()
    await disabled.close()
  }
})

test('muestra indisponibilidad económica con Billing detenido en el fixture', async ({ page }) => {
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' || billingDown !== 'true' ||
    ![slug, clinicEmail, clinicPassword].every(Boolean), 'Se ejecuta separadamente con Billing del fixture detenido.')
  await clinicSignIn(page, slug!, clinicEmail!, clinicPassword!)
  await expect(card(page, 'Consultas realizadas').getByText('Disponible', { exact: true })).toBeVisible()
  for (const title of ['Cobros registrados', 'Estado de cortes']) {
    await expect(card(page, title).getByText('No disponible', { exact: true }).first()).toBeVisible()
  }
})
