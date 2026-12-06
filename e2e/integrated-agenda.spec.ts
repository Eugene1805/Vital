import { expect, test, type Page } from '@playwright/test'

async function findAppointment(page: Page, reason: string) {
  const row = page.getByRole('row').filter({ hasText: reason })
  const pages = page.getByRole('navigation', { name: 'Páginas de citas' })
  const next = pages.getByRole('button', { name: 'Siguiente' })
  const previous = pages.getByRole('button', { name: 'Anterior' })
  await expect(page.getByRole('columnheader', { name: 'Paciente y expediente' })).toBeVisible()
  while (!(await row.count()) && await previous.count() && await previous.isEnabled()) {
    await previous.click()
  }
  while (!(await row.count()) && await next.count() && await next.isEnabled()) {
    await next.click()
  }
  await expect(row).toBeVisible()
  return row
}

test('programa la primera cita sin asignación y conserva su historial', async ({ page }) => {
  const { VITAL_FIXTURE_CLINIC_EMAIL: email, VITAL_FIXTURE_CLINIC_PASSWORD: password,
    VITAL_FIXTURE_TENANT_SLUG: slug, VITAL_FIXTURE_SPECIALIST_ID: specialistId } = process.env
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' || !email || !password || !slug || !specialistId,
    'Requiere el fixture integrado con un especialista y jornada configurada.')

  await page.goto('/login')
  await page.locator('#clinic-slug').fill(slug!)
  await page.locator('input[type=email]').fill(email!)
  await page.locator('#clinic-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar a la clínica' }).click()
  await expect(page).toHaveURL(/\/admin\//)

  await page.goto('/admin/patients/new')
  const name = 'Primera Cita ' + Date.now()
  await page.getByLabel('Nombres', { exact: true }).fill(name)
  await page.getByLabel('Primer apellido').fill('Validación')
  await page.getByLabel('Fecha de nacimiento').fill('1990-05-10')
  await page.getByRole('button', { name: 'Registrar paciente', exact: true }).click()
  await page.getByRole('link', { name: 'Abrir ficha administrativa' }).click()
  await expect(page.getByText('Pendiente de asignación.')).toBeVisible()

  await page.goto('/admin/appointments')
  await page.getByRole('button', { name: 'Nueva cita' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nombre o código del paciente').fill(name)
  await dialog.getByRole('button', { name: 'Buscar paciente' }).click()
  await dialog.getByRole('button', { name: new RegExp(name) }).click()
  const specialist = dialog.getByRole('combobox', { name: 'Especialista', exact: true })
  await specialist.selectOption(specialistId!)
  await dialog.getByRole('button', { name: /^\d\d:\d\d$/ }).first().click()
  const reason = 'Primera cita sintética ' + Date.now()
  await dialog.getByLabel('Motivo administrativo').fill(reason)
  await dialog.getByRole('button', { name: 'Programar cita' }).click()
  await expect(page.getByText(/^Cita registrada en estado PROGRAMADA/)).toBeVisible()

  const row = await findAppointment(page, reason)
  await expect(row.getByText('PROGRAMADA', { exact: true })).toBeVisible()
  await row.getByRole('button', { name: 'Reprogramar', exact: true }).click()
  await dialog.getByRole('button', { name: /^\d\d:\d\d$/ }).last().click()
  await dialog.getByRole('button', { name: 'Confirmar cambio' }).click()
  await expect(dialog).toBeHidden()
  await findAppointment(page, reason)
  await row.getByRole('button', { name: 'Pasar a CANCELADA' }).click()
  await expect(row.getByText('CANCELADA', { exact: true })).toBeVisible()
  await page.reload()
  await findAppointment(page, reason)
  await expect(row.getByText('CANCELADA', { exact: true })).toBeVisible()
  await expect(row.getByText(name + ' Validación', { exact: true })).toBeVisible()
  await expect(row.getByRole('link', { name: 'Ficha' })).toBeVisible()
  await row.getByRole('button', { name: 'Historial' }).click()
  await expect(dialog.getByText('RESCHEDULED: PROGRAMADA -> PROGRAMADA')).toBeVisible()
  await expect(dialog.getByText('STATUS_CHANGED: PROGRAMADA -> CANCELADA')).toBeVisible()
})

test('delimita Agenda para auxiliar y especialista con el acceso vigente', async ({ browser, request }) => {
  const { VITAL_FIXTURE_CLINIC_EMAIL: email, VITAL_FIXTURE_CLINIC_PASSWORD: password,
    VITAL_FIXTURE_TENANT_SLUG: slug, VITAL_FIXTURE_SPECIALIST_ID: specialistId,
    VITAL_FIXTURE_SPECIALIST_EMAIL: specialistEmail, VITAL_FIXTURE_SPECIALIST_PASSWORD: specialistPassword,
    VITAL_FIXTURE_AUXILIARY_ID: auxiliaryId, VITAL_FIXTURE_AUXILIARY_EMAIL: auxiliaryEmail,
    VITAL_FIXTURE_AUXILIARY_PASSWORD: auxiliaryPassword } = process.env
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' ||
    ![email, password, slug, specialistId, specialistEmail, specialistPassword,
      auxiliaryId, auxiliaryEmail, auxiliaryPassword].every(Boolean), 'Requiere cuentas sintéticas de los tres roles.')

  const login = await request.post('/v1/auth/login', { data: { clinicSlug: slug, email, password } })
  expect(login.status()).toBe(200)
  const headers = { Authorization: 'Bearer ' + (await login.json()).accessToken }
  const staff = await request.get('/v1/staff', { headers })
  expect(staff.status()).toBe(200)
  const { accounts } = await staff.json()
  const auxiliary = accounts.find((account: { id: string }) => account.id === auxiliaryId)
  const other = accounts.find((account: { id: string; role: string; active: boolean }) =>
    account.id !== specialistId && account.role === 'ESPECIALISTA' && account.active)
  expect(Boolean(auxiliary && other), 'Requiere además otro especialista activo en la misma clínica.').toBe(true)

  const linksPath = '/v1/staff/' + auxiliaryId + '/links'
  const setLinks = async (specialistIds: string[]) => {
    const response = await request.put(linksPath, { headers, data: { specialistIds } })
    expect([200, 204]).toContain(response.status())
  }
  const suffix = Date.now()
  const appointmentIds: string[] = []
  async function createPatient(name: string, assign: boolean) {
    const response = await request.post('/v1/patients', { headers,
      data: { givenNames: name + ' ' + suffix, firstSurname: 'Agenda', birthDate: '1991-06-03' } })
    expect(response.status()).toBe(201)
    const patient = await response.json()
    if (assign) {
      const assignment = await request.post('/v1/clinical-records/' + patient.clinicalRecordId + '/primary-assignment',
        { headers, data: { specialistAccountId: specialistId } })
      expect(assignment.status()).toBe(201)
    }
    return patient
  }
  async function createAppointment(patientId: string, targetSpecialist: string, reason: string) {
    const date = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const availability = await request.get('/v1/schedules/specialists/' + targetSpecialist + '/availability',
      { headers, params: { dateGmt6: date, durationMinutes: '30' } })
    expect(availability.status()).toBe(200)
    const slot = (await availability.json()).availableSlots[0]
    expect(Boolean(slot), 'El especialista sintético necesita disponibilidad en el día de prueba.').toBe(true)
    const response = await request.post('/v1/appointments', { headers, data: {
      patientId, specialistId: targetSpecialist, reason, durationMinutes: 30,
      scheduledStartGmt6: slot.scheduledStartGmt6,
    } })
    expect(response.status()).toBe(201)
    const id: string = (await response.json()).id
    appointmentIds.push(id)
    return id
  }
  async function signIn(page: Awaited<ReturnType<typeof browser.newPage>>, actorEmail: string, actorPassword: string) {
    await page.goto('/login')
    await page.locator('#clinic-slug').fill(slug!)
    await page.locator('input[type=email]').fill(actorEmail)
    await page.locator('#clinic-password').fill(actorPassword)
    await page.getByRole('button', { name: 'Ingresar a la clínica' }).click()
    await expect(page).toHaveURL(/\/(admin|clinical)\//)
  }

  const auxiliaryPage = await browser.newPage()
  const specialistPage = await browser.newPage()
  try {
    const linked = await createPatient('Paciente vinculado', true)
    const unassigned = await createPatient('Paciente pendiente', false)
    const ownReason = 'Ámbito propio ' + suffix
    const otherReason = 'Otro especialista ' + suffix
    const pendingReason = 'Primera cita administrativa ' + suffix
    await createAppointment(linked.patientId, specialistId!, ownReason)
    const otherId = await createAppointment(linked.patientId, other.id, otherReason)
    const pendingId = await createAppointment(unassigned.patientId, specialistId!, pendingReason)
    await setLinks([specialistId!])

    await signIn(specialistPage, specialistEmail!, specialistPassword!)
    await specialistPage.getByRole('link', { name: 'Mi agenda', exact: true }).click()
    const specialistRow = await findAppointment(specialistPage, ownReason)
    await expect(specialistRow.getByText(linked.patientCode, { exact: true })).toBeVisible()
    await expect(specialistPage.getByText(otherReason, { exact: true })).toHaveCount(0)
    await expect(specialistPage.getByText(pendingReason, { exact: true })).toHaveCount(0)
    await expect(specialistPage.getByRole('button', { name: 'Nueva cita' })).toHaveCount(0)
    await specialistRow.getByRole('button', { name: 'Historial' }).click()
    await expect(specialistPage.getByRole('dialog').getByText('CREATED: PROGRAMADA')).toBeVisible()
    await specialistPage.getByRole('dialog').getByRole('button', { name: 'Cerrar ventana' }).click()
    await specialistRow.getByRole('link', { name: 'Expediente' }).click()
    await specialistPage.getByRole('button', { name: 'Cargar estudio' }).click()
    const documentTitle = 'Estudio sintético ' + suffix
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n')
    await specialistPage.getByLabel('Título del estudio').fill(documentTitle)
    await specialistPage.getByLabel('Archivo PDF').setInputFiles({
      name: 'estudio-fixture.pdf', mimeType: 'application/pdf', buffer: pdf,
    })
    const uploaded = specialistPage.waitForResponse(response => response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/v1/documents')
    await specialistPage.getByRole('button', { name: 'Guardar estudio' }).click()
    const uploadResponse = await uploaded
    expect(uploadResponse.status()).toBe(201)
    const documentId: string = (await uploadResponse.json()).id
    await expect(specialistPage.getByRole('heading', { name: documentTitle })).toBeVisible()

    await signIn(auxiliaryPage, auxiliaryEmail!, auxiliaryPassword!)
    const linkedName = accounts.find((account: { id: string }) => account.id === specialistId).fullName
    await auxiliaryPage.getByRole('link', { name: 'Mi ámbito' }).click()
    await expect(auxiliaryPage.getByText(linkedName, { exact: true })).toBeVisible()
    await expect(auxiliaryPage.getByText(other.fullName, { exact: true })).toHaveCount(0)
    await auxiliaryPage.getByRole('link', { name: 'Agenda', exact: true }).click()
    const auxiliaryRow = await findAppointment(auxiliaryPage, ownReason)
    await expect(auxiliaryRow.getByText(linked.patientCode, { exact: true })).toBeVisible()
    await expect(auxiliaryRow.getByText(linkedName, { exact: true })).toBeVisible()
    await expect(auxiliaryPage.getByText(pendingReason, { exact: true })).toHaveCount(0)
    await auxiliaryRow.getByRole('button', { name: 'Pasar a CONFIRMADA' }).click()
    await expect(auxiliaryRow.getByText('CONFIRMADA', { exact: true })).toBeVisible()
    await auxiliaryPage.getByRole('button', { name: 'Nueva cita' }).click()
    const dialog = auxiliaryPage.getByRole('dialog')
    await dialog.getByLabel('Nombre o código del paciente').fill(unassigned.patientCode)
    await dialog.getByRole('button', { name: 'Buscar paciente' }).click()
    await expect(dialog.getByText('Sin coincidencias.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Programar cita' })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Cerrar ventana' }).click()
    await auxiliaryRow.getByRole('link', { name: 'Ficha' }).click()
    await expect(auxiliaryPage.getByRole('heading', { name: documentTitle })).toBeVisible()
    await expect(auxiliaryPage.getByRole('button', { name: 'Cargar estudio', exact: true })).toHaveCount(0)
    const downloaded = auxiliaryPage.waitForEvent('download')
    await auxiliaryPage.getByRole('button', { name: 'Descargar ' + documentTitle }).click()
    const download = await downloaded
    expect(download.suggestedFilename()).toBe('estudio-fixture.pdf')
    expect(await download.failure()).toBeNull()
    await auxiliaryPage.getByRole('link', { name: 'Preparación preliminar' }).click()
    await auxiliaryPage.getByRole('button', { name: 'Nueva preparación' }).click()
    await auxiliaryPage.getByLabel('Antecedentes declarados').fill('Preparación sintética de agenda.')
    await auxiliaryPage.getByLabel('Temperatura (°C)').fill('36.5')
    await auxiliaryPage.getByRole('button', { name: 'Guardar preparación' }).click()
    await expect(auxiliaryPage.getByText('Preparación sintética de agenda.', { exact: true })).toBeVisible()
    await auxiliaryPage.getByRole('button', { name: 'Editar preparación' }).click()
    await auxiliaryPage.getByLabel('Temperatura (°C)').fill('36.6')
    await auxiliaryPage.getByRole('button', { name: 'Guardar preparación' }).click()
    await expect(auxiliaryPage.getByText('36.6', { exact: true })).toBeVisible()

    const authHeaders = async (page: typeof auxiliaryPage) => ({
      Authorization: 'Bearer ' + await page.evaluate(() =>
        JSON.parse(localStorage.getItem('vital_identity_tokens_v1')!).accessToken as string),
    })
    const auxiliaryHeaders = await authHeaders(auxiliaryPage)
    const specialistHeaders = await authHeaders(specialistPage)
    const auxiliaryDirectory = await request.get('/v1/staff', { headers: auxiliaryHeaders })
    expect(auxiliaryDirectory.status()).toBe(403)
    const ownProfile = await request.get('/v1/auth/me', { headers: auxiliaryHeaders })
    expect(ownProfile.status()).toBe(200)
    expect((await ownProfile.json()).linkedSpecialists).toEqual([{ id: specialistId, fullName: linkedName }])
    const forbidden = await request.get('/v1/appointments/' + pendingId, { headers: auxiliaryHeaders })
    expect([403, 404]).toContain(forbidden.status())
    const outside = await request.get('/v1/appointments/' + otherId, { headers: specialistHeaders })
    expect([403, 404]).toContain(outside.status())
    const deniedUpload = await request.post('/v1/documents', { headers: auxiliaryHeaders, multipart: {
      patientId: linked.patientId, recordId: linked.clinicalRecordId, title: 'Estudio denegado ' + suffix,
      file: { name: 'estudio-fixture.pdf', mimeType: 'application/pdf', buffer: pdf },
    } })
    expect(deniedUpload.status()).toBe(403)
    await setLinks([])
    await auxiliaryPage.getByRole('link', { name: 'Agenda', exact: true }).click()
    await auxiliaryPage.reload()
    await expect(auxiliaryPage.getByText('Sin citas registradas para este filtro')).toBeVisible()
    expect((await authHeaders(auxiliaryPage)).Authorization === auxiliaryHeaders.Authorization).toBe(true)
    await auxiliaryPage.getByRole('link', { name: 'Mi ámbito' }).click()
    await expect(auxiliaryPage.getByText('Sin especialistas vinculados activos.')).toBeVisible()
    const deniedDownload = await request.get('/v1/documents/' + documentId + '/content', { headers: auxiliaryHeaders })
    expect([403, 404]).toContain(deniedDownload.status())

    await specialistPage.getByRole('link', { name: 'Mi agenda', exact: true }).click()
    const rowToStart = await findAppointment(specialistPage, ownReason)
    await rowToStart.getByRole('link', { name: 'Iniciar atención' }).click()
    await expect(specialistPage.getByText('Atención vinculada a la cita seleccionada.')).toBeVisible()
    await expect(specialistPage.getByText('36.6', { exact: true })).toBeVisible()
    await specialistPage.getByRole('button', { name: 'Revisar al iniciar atención' }).click()
    await specialistPage.getByLabel('Motivo de atención').fill('Atención vinculada ' + suffix)
    await specialistPage.getByRole('button', { name: 'Iniciar atención', exact: true }).click()
    await expect(specialistPage.getByText('Atención en curso', { exact: true })).toBeVisible()
    await specialistPage.getByRole('button', { name: 'Finalizar atención', exact: true }).click()
    await expect(specialistPage.getByText('Atención finalizada', { exact: true })).toBeVisible()
    await specialistPage.getByRole('link', { name: 'Volver al expediente' }).click()
    await expect(specialistPage.getByText(/^Revisada ·/)).toBeVisible()
    await expect(specialistPage.getByRole('button', { name: 'Editar preparación' })).toHaveCount(0)
  } finally {
    for (const id of appointmentIds) {
      await request.patch('/v1/appointments/' + id + '/status', { headers, data: { nextStatus: 'CANCELADA' } })
    }
    await setLinks(auxiliary.linkedSpecialistIds)
    await auxiliaryPage.close()
    await specialistPage.close()
  }
})
