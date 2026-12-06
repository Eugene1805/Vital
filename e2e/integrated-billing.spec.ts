import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

test('cobra una atención finalizada y el especialista confirma su corte', async ({ browser, request }) => {
  const { VITAL_FIXTURE_CLINIC_EMAIL: email, VITAL_FIXTURE_CLINIC_PASSWORD: password,
    VITAL_FIXTURE_TENANT_SLUG: slug, VITAL_FIXTURE_SPECIALIST_ID: specialistId,
    VITAL_FIXTURE_SPECIALIST_EMAIL: specialistEmail, VITAL_FIXTURE_SPECIALIST_PASSWORD: specialistPassword,
    VITAL_FIXTURE_AUXILIARY_ID: auxiliaryId, VITAL_FIXTURE_AUXILIARY_EMAIL: auxiliaryEmail,
    VITAL_FIXTURE_AUXILIARY_PASSWORD: auxiliaryPassword } = process.env
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' ||
    ![email, password, slug, specialistId, specialistEmail, specialistPassword,
      auxiliaryId, auxiliaryEmail, auxiliaryPassword].every(Boolean), 'Requiere una clínica sintética con Billing y los tres roles.')
  test.setTimeout(60_000)
  const login = await request.post('/v1/auth/login', { data: { clinicSlug: slug, email, password } })
  expect(login.status()).toBe(200)
  const headers = { Authorization: 'Bearer ' + (await login.json()).accessToken }
  const directory = await request.get('/v1/staff', { headers })
  expect(directory.status()).toBe(200)
  const { accounts } = await directory.json()
  const auxiliary = accounts.find((entry: { id: string }) => entry.id === auxiliaryId)
  const linksPath = '/v1/staff/' + auxiliaryId + '/links'
  const patient = await request.post('/v1/patients', { headers, data: {
    givenNames: 'Paciente Cobro ' + Date.now(), firstSurname: 'Sintético', birthDate: '1992-02-02',
  } })
  expect(patient.status()).toBe(201)
  const { clinicalRecordId } = await patient.json()
  const assigned = await request.post('/v1/clinical-records/' + clinicalRecordId + '/primary-assignment',
    { headers, data: { specialistAccountId: specialistId } })
  expect(assigned.status()).toBe(201)

  async function signIn(page: Page, actorEmail: string, actorPassword: string, landing: RegExp) {
    await page.goto('/login')
    await page.locator('#clinic-slug').fill(slug!)
    await page.locator('input[type=email]').fill(actorEmail)
    await page.locator('#clinic-password').fill(actorPassword)
    await page.getByRole('button', { name: 'Ingresar a la clínica' }).click()
    await expect(page).toHaveURL(landing)
  }
  function mutation(page: Page, method: string, suffix: string) {
    return page.waitForResponse(response => response.request().method() === method &&
      new URL(response.url()).pathname.endsWith(suffix))
  }
  const clinician = await browser.newPage()
  const collector = await browser.newPage()
  try {
    const linked = await request.put(linksPath, { headers, data: { specialistIds: [specialistId] } })
    expect([200, 204]).toContain(linked.status())
    await signIn(clinician, specialistEmail!, specialistPassword!, /\/clinical\//)
    await clinician.goto('/clinical/records/' + clinicalRecordId + '/encounters/new')
    await clinician.getByLabel('Motivo de atención').fill('Atención sintética para cargo ' + randomUUID())
    await clinician.getByRole('button', { name: 'Iniciar atención' }).click()
    const reference = clinician.getByLabel('Referencia de atención para cargos')
    await expect(reference).toBeVisible()
    const encounterId = await reference.inputValue()
    await clinician.getByRole('button', { name: 'Nueva nota' }).click()
    await clinician.getByLabel('Subjetivo').fill('Borrador sintético que permanece abierto durante el cobro.')
    await clinician.getByRole('button', { name: 'Guardar borrador' }).click()
    await expect(clinician.getByRole('heading', { name: 'Nota en borrador' })).toBeVisible()

    await signIn(collector, auxiliaryEmail!, auxiliaryPassword!, /\/admin\//)
    await collector.getByRole('link', { name: 'Cobranza y cortes' }).click()
    await collector.getByLabel('Referencia de atención', { exact: true }).fill(encounterId)
    await collector.getByRole('button', { name: 'Abrir hoja de cargos' }).click()
    const dialog = collector.getByRole('dialog')
    const saved = mutation(collector, 'PUT', '/encounters/' + encounterId + '/charge-sheet')
    await dialog.getByRole('button', { name: 'Guardar cargos (ABIERTA)' }).click()
    const sheet = await saved
    expect([200, 201]).toContain(sheet.status())
    const sheetId = (await sheet.json()).id as string
    const card = collector.getByRole('listitem').filter({ hasText: encounterId }).filter({
      has: collector.getByRole('button', { name: 'Gestionar cargos' }),
    })
    await card.getByRole('button', { name: 'Confirmar cargos revisados' }).click()
    await expect(card.getByText('Cargos: REVISADA', { exact: true })).toBeVisible()

    await card.getByRole('button', { name: 'Registrar cobro completo' }).click()
    const blocked = mutation(collector, 'POST', '/v1/payments')
    await dialog.getByRole('button', { name: 'Confirmar cobro completo' }).click()
    expect((await blocked).status()).toBe(409)
    await expect(dialog.getByRole('alert')).toBeVisible()
    const before = await request.get('/v1/payments', { headers })
    expect((await before.json()).items.some((item: { chargeSheetId: string }) => item.chargeSheetId === sheetId)).toBe(false)
    await clinician.getByRole('button', { name: 'Finalizar atención' }).click()
    await expect(clinician.getByText('Atención finalizada', { exact: true })).toBeVisible()
    await expect(clinician.getByRole('heading', { name: 'Nota en borrador' })).toBeVisible()
    const paid = mutation(collector, 'POST', '/v1/payments')
    await dialog.getByRole('button', { name: 'Confirmar cobro completo' }).click()
    const paidResponse = await paid
    expect(paidResponse.status()).toBe(201)
    const payment = await paidResponse.json()
    await expect(collector.getByRole('row').filter({ hasText: payment.folio })).toBeVisible()
    await expect(collector.getByText('Cargos: COBRADA', { exact: true }).first()).toBeVisible()

    await collector.getByRole('tab', { name: /Cortes por especialista/ }).click()
    await collector.getByRole('button', { name: /Preparar nuevo corte/ }).click()
    const paymentChoice = dialog.getByRole('checkbox', { name: new RegExp(payment.folio) })
    await expect(paymentChoice).toBeChecked()
    for (const checkbox of await dialog.getByRole('checkbox').all()) {
      const label = await checkbox.evaluate(input => (input as HTMLInputElement).labels?.[0]?.textContent ?? '')
      if (!label.includes(payment.folio)) await checkbox.uncheck()
    }
    const prepared = mutation(collector, 'POST', '/v1/cuts')
    await dialog.getByRole('button', { name: 'Guardar corte en PREPARADO' }).click()
    const cutResponse = await prepared
    expect(cutResponse.status()).toBe(201)
    const cut = await cutResponse.json()
    expect(cut.payments.map((entry: { id: string }) => entry.id)).toEqual([payment.id])
    await clinician.getByRole('link', { name: 'Mis cortes' }).click()
    const publishedCut = clinician.getByRole('listitem').filter({ hasText: cut.folio })
    await publishedCut.getByRole('button', { name: 'Reportar discrepancia (Observar)' }).click()
    const specialistDialog = clinician.getByRole('dialog')
    await specialistDialog.getByLabel('Comentario de discrepancia').fill('Verificación sintética del folio.')
    await specialistDialog.getByRole('button', { name: 'Marcar como OBSERVADO' }).click()
    await expect(publishedCut.getByText('OBSERVADO', { exact: true })).toBeVisible()
    await collector.reload()
    await collector.getByRole('tab', { name: /Cortes por especialista/ }).click()
    const cutRow = collector.getByRole('row').filter({ hasText: cut.folio })
    await expect(cutRow.getByText('OBSERVADO', { exact: true })).toBeVisible()
    await cutRow.getByRole('button', { name: 'Corregir y reenviar a PREPARADO' }).click()
    await dialog.getByLabel('Nota de corrección trazable').fill('Folio sintético comprobado.')
    await dialog.getByRole('button', { name: 'Reenviar a PREPARADO' }).click()
    await expect(cutRow.getByText('PREPARADO', { exact: true })).toBeVisible()
    await clinician.reload()
    await publishedCut.getByRole('button', { name: 'Confirmar corte registrado' }).click()
    await clinician.getByRole('dialog').getByRole('button', { name: 'Confirmar corte' }).click()
    await expect(clinician.getByText(new RegExp(cut.folio + ' confirmado'))).toBeVisible()
    await collector.reload()
    await collector.getByRole('tab', { name: /Cortes por especialista/ }).click()
    const finalCut = collector.getByRole('row').filter({ hasText: cut.folio })
    await expect(finalCut.getByText('CONFIRMADO', { exact: true })).toBeVisible()
  } finally {
    await request.put(linksPath, { headers, data: { specialistIds: auxiliary.linkedSpecialistIds } })
    await clinician.close()
    await collector.close()
  }
})

test('mantiene la atención clínica en un tenant que opera sin Billing', async ({ page, browser, request }) => {
  const { VITAL_FIXTURE_NO_BILLING_SLUG: slug, VITAL_FIXTURE_NO_BILLING_EMAIL: email,
    VITAL_FIXTURE_NO_BILLING_PASSWORD: password, VITAL_FIXTURE_NO_BILLING_SPECIALIST_ID: specialistId,
    VITAL_FIXTURE_NO_BILLING_SPECIALIST_EMAIL: specialistEmail,
    VITAL_FIXTURE_NO_BILLING_SPECIALIST_PASSWORD: specialistPassword } = process.env
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' ||
    ![slug, email, password, specialistId, specialistEmail, specialistPassword].every(Boolean),
    'Requiere el tenant sintético B con Billing deshabilitado.')

  async function signIn(actorPage: Page, actorEmail: string, actorPassword: string, landing: RegExp) {
    await actorPage.goto('/login')
    await actorPage.locator('#clinic-slug').fill(slug!)
    await actorPage.locator('input[type=email]').fill(actorEmail)
    await actorPage.locator('#clinic-password').fill(actorPassword)
    await actorPage.getByRole('button', { name: 'Ingresar a la clínica' }).click()
    await expect(actorPage).toHaveURL(landing)
  }
  await signIn(page, email!, password!, /\/admin\//)
  await page.getByRole('link', { name: 'Cobranza y cortes' }).click()
  await expect(page.getByRole('heading', { name: 'Clínica sin cobranza a pacientes habilitada' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Abrir hoja de cargos' })).toHaveCount(0)
  const accessToken = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('vital_identity_tokens_v1')!).accessToken as string)
  const headers = { Authorization: 'Bearer ' + accessToken }
  const billing = await request.get('/v1/charge-sheets', { headers })
  expect(billing.status()).toBe(403)
  expect((await billing.json()).code).toBe('BILLING_DISABLED')
  const response = await request.post('/v1/patients', { headers, data: {
    givenNames: 'Paciente Sin Billing ' + Date.now(), firstSurname: 'Sintético', birthDate: '1994-02-02',
  } })
  expect(response.status()).toBe(201)
  const { clinicalRecordId } = await response.json()
  const assigned = await request.post('/v1/clinical-records/' + clinicalRecordId + '/primary-assignment',
    { headers, data: { specialistAccountId: specialistId } })
  expect(assigned.status()).toBe(201)
  const clinician = await browser.newPage()
  try {
    await signIn(clinician, specialistEmail!, specialistPassword!, /\/clinical\//)
    await clinician.goto('/clinical/records/' + clinicalRecordId + '/encounters/new')
    await clinician.getByLabel('Motivo de atención').fill('Atención sintética sin módulo económico.')
    await clinician.getByRole('button', { name: 'Iniciar atención' }).click()
    await clinician.getByRole('button', { name: 'Finalizar atención' }).click()
    await expect(clinician.getByText('Atención finalizada', { exact: true })).toBeVisible()
  } finally {
    await clinician.close()
  }
})
