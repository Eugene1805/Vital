import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test.use({ trace: 'off', screenshot: 'off', video: 'off' })

test('crea, vincula, habilita el primer acceso y desactiva una cuenta auxiliar', async ({ page, browser, request }) => {
  const { VITAL_FIXTURE_CLINIC_EMAIL: email, VITAL_FIXTURE_CLINIC_PASSWORD: password,
    VITAL_FIXTURE_TENANT_SLUG: slug } = process.env
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' || !email || !password || !slug,
    'Requiere una clínica sintética con cupo de personal y un especialista activo.')
  await page.goto('/login')
  await page.locator('#clinic-slug').fill(slug!)
  await page.locator('input[type=email]').fill(email!)
  await page.locator('#clinic-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar a la clínica' }).click()
  await expect(page).toHaveURL(/\/admin\/staff/)

  const auth = async (activePage: typeof page) => ({
    Authorization: 'Bearer ' + await activePage.evaluate(() =>
      JSON.parse(localStorage.getItem('vital_identity_tokens_v1')!).accessToken as string),
  })
  const admin = await auth(page)
  const suffix = randomUUID()
  const name = 'Auxiliar Web ' + suffix.slice(0, 8)
  const newEmail = 'aux-' + suffix + '@example.test'
  await page.getByRole('button', { name: 'Agregar integrante' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Nombre completo').fill(name)
  await form.getByLabel('Correo institucional').fill(newEmail)
  const role = form.getByRole('combobox', { name: 'Rol en la clínica' })
  await expect(role.locator('option[value=SUPER_ADMIN]')).toHaveCount(0)
  await role.selectOption('AUXILIAR')
  await form.getByRole('checkbox', { name: /Registrar pacientes de la clínica/ }).check()
  await form.getByRole('checkbox', { name: /Asignar responsable principal inicial/ }).check()
  await expect(form.getByLabel('Generar contraseña temporal segura')).toBeChecked()
  const creation = page.waitForResponse(response => new URL(response.url()).pathname === '/v1/staff' &&
    response.request().method() === 'POST')
  await form.getByRole('button', { name: 'Crear cuenta' }).click()
  const response = await creation
  expect(response.status()).toBe(201)
  const created = await response.json()
  expect(Boolean(created.temporaryPassword)).toBe(true)
  expect(created.account.mustChangePassword).toBe(true)

  const row = page.getByRole('row').filter({ hasText: newEmail })
  const auxiliaryPage = await browser.newPage()
  try {
    await row.getByRole('button', { name: 'Especialistas vinculados' }).click()
    await form.getByRole('checkbox').first().check()
    await form.getByRole('button', { name: 'Guardar vínculos' }).click()
    await expect(form).toBeHidden()
    const escalation = await request.put('/v1/staff/' + created.account.id + '/role',
      { headers: admin, data: { role: 'SUPER_ADMIN', note: 'Prueba sintética de alcance' } })
    expect(escalation.status()).toBe(403)

    await auxiliaryPage.goto('/login')
    await auxiliaryPage.locator('#clinic-slug').fill(slug!)
    await auxiliaryPage.locator('input[type=email]').fill(newEmail)
    await auxiliaryPage.locator('#clinic-password').fill(created.temporaryPassword)
    await auxiliaryPage.getByRole('button', { name: 'Ingresar a la clínica' }).click()
    const change = auxiliaryPage.getByRole('dialog', { name: 'Cambio obligatorio de contraseña temporal' })
    await expect(change).toBeVisible()
    await auxiliaryPage.keyboard.press('Escape')
    await expect(change).toBeVisible()
    await expect(auxiliaryPage.getByRole('heading', { name: 'Pacientes', exact: true })).toHaveCount(0)
    const before = await request.get('/v1/appointments', { headers: await auth(auxiliaryPage) })
    expect(before.status()).toBe(403)

    await change.getByLabel('Contraseña actual').fill(created.temporaryPassword)
    await change.getByLabel('Nueva contraseña').fill('V!1-' + suffix.slice(0, 22))
    await change.getByRole('button', { name: 'Actualizar contraseña' }).click()
    await expect(change).toBeHidden()
    await expect(auxiliaryPage.getByRole('heading', { name: 'Pacientes', exact: true })).toBeVisible()
    await auxiliaryPage.getByRole('link', { name: 'Mi ámbito' }).click()
    const auxiliary = await auth(auxiliaryPage)
    const profile = await request.get('/v1/auth/me', { headers: auxiliary })
    expect(profile.status()).toBe(200)
    const account = await profile.json()
    expect(account.mustChangePassword).toBe(false)
    expect(account.linkedSpecialists).toHaveLength(1)
    await expect(auxiliaryPage.getByText(account.linkedSpecialists[0].fullName, { exact: true })).toBeVisible()
    await auxiliaryPage.getByRole('link', { name: 'Buscar pacientes' }).click()
    await auxiliaryPage.getByRole('link', { name: 'Registrar paciente', exact: true }).click()
    await auxiliaryPage.getByLabel('Nombres', { exact: true }).fill('Paciente Auxiliar ' + Date.now())
    await auxiliaryPage.getByLabel('Primer apellido').fill('Sintético')
    await auxiliaryPage.getByLabel('Fecha de nacimiento').fill('1992-07-10')
    await auxiliaryPage.getByRole('button', { name: 'Registrar paciente', exact: true }).click()
    await auxiliaryPage.getByRole('combobox', { name: 'Responsable inicial', exact: true })
      .selectOption(account.linkedSpecialists[0].id)
    await auxiliaryPage.getByRole('button', { name: 'Asignar responsable inicial' }).click()
    await expect(auxiliaryPage.getByText('Responsable inicial asignado.')).toBeVisible()
    await auxiliaryPage.getByRole('link', { name: 'Abrir ficha administrativa' }).click()
    await expect(auxiliaryPage.getByRole('heading', { name: 'Ficha administrativa' })).toBeVisible()

    await row.getByRole('button', { name: 'Desactivar', exact: true }).click()
    await form.getByRole('button', { name: 'Confirmar desactivación' }).click()
    await expect(row.getByRole('button', { name: 'Reactivar', exact: true })).toBeVisible()
    const after = await request.get('/v1/appointments', { headers: auxiliary })
    expect([401, 403]).toContain(after.status())
  } finally {
    await request.patch('/v1/staff/' + created.account.id + '/status', { headers: admin, data: { active: false } })
    await auxiliaryPage.close()
  }
})
