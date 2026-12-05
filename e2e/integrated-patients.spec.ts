import { expect, test } from '@playwright/test'

const email = process.env.VITAL_FIXTURE_CLINIC_EMAIL
const password = process.env.VITAL_FIXTURE_CLINIC_PASSWORD
const slug = process.env.VITAL_FIXTURE_TENANT_SLUG

test('registra, recupera y asigna un expediente por Gateway', async ({ page }) => {
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' || !email || !password || !slug,
    'Requiere una clínica sintética activa y su cuenta administrativa.')
  await page.goto('/login')
  await page.locator('#clinic-slug').fill(slug!)
  await page.locator('input[type=email]').fill(email!)
  await page.locator('#clinic-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar a la clínica' }).click()
  await expect(page).toHaveURL(/\/admin\//)

  await page.goto('/admin/patients/new')
  const name = 'Paciente Web ' + Date.now()
  await page.getByLabel('Nombres', { exact: true }).fill(name)
  await page.getByLabel('Primer apellido').fill('Validación')
  await page.getByLabel('Fecha de nacimiento').fill('1995-03-22')
  await page.getByRole('button', { name: 'Registrar paciente', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Paciente registrado' })).toBeVisible()
  await page.getByRole('link', { name: 'Abrir ficha administrativa' }).click()
  await expect(page.getByRole('heading', { name: 'Ficha administrativa' })).toBeVisible()

  await page.getByLabel('Ocupación').fill('Docente sintético')
  await page.getByRole('button', { name: 'Guardar ficha' }).click()
  await expect(page.getByText('Ficha guardada.')).toBeVisible()
  const specialist = page.getByRole('combobox', { name: 'Especialista', exact: true })
  await expect(specialist.locator('option').nth(1)).toBeAttached()
  await specialist.selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Asignar responsable', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Reasignar responsable' })).toBeVisible()

  await page.goto('/admin/patients')
  await page.getByLabel('Nombre o código').fill(name)
  await page.getByRole('button', { name: 'Buscar' }).click()
  await page.getByRole('link', { name: new RegExp(name) }).click()
  await expect(page.getByLabel('Ocupación')).toHaveValue('Docente sintético')
  await expect(page.getByRole('button', { name: 'Reasignar responsable' })).toBeVisible()

  await page.getByRole('button', { name: 'Ver asignaciones' }).click()
  const additional = page.getByRole('combobox', { name: 'Tratante adicional', exact: true })
  await expect(additional.locator('option').nth(1)).toBeAttached()
  await additional.selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Vincular tratante' }).click()
  const end = page.getByRole('button', { name: 'Finalizar vínculo' })
  await expect(end).toBeVisible()
  await end.click()
  await expect(page.getByText(/Finalizada el/)).toBeVisible()
  await expect(end).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: 'Ver asignaciones' }).click()
  await expect(page.getByText(/Finalizada el/)).toBeVisible()
})
