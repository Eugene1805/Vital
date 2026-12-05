import { expect, test } from '@playwright/test'

test('guarda, emite, imprime y anula una receta con un borrador independiente', async ({ page }) => {
  const { VITAL_FIXTURE_TENANT_SLUG: slug, VITAL_FIXTURE_SPECIALIST_EMAIL: email,
    VITAL_FIXTURE_SPECIALIST_PASSWORD: password, VITAL_FIXTURE_RX_RECORD_ID: recordId,
    VITAL_FIXTURE_RX_ENCOUNTER_ID: encounterId } = process.env
  test.skip(process.env.VITE_VITAL_INTEGRATED !== 'true' ||
    ![slug, email, password, recordId, encounterId].every(Boolean), 'Requiere una atención sintética y prescriptor facultado.')

  await page.goto('/login')
  await page.locator('#clinic-slug').fill(slug!)
  await page.locator('input[type=email]').fill(email!)
  await page.locator('#clinic-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar a la clínica' }).click()
  await expect(page).toHaveURL(/\/clinical\//)
  await page.goto('/clinical/records/' + recordId + '/encounters/' + encounterId)

  const synthetic = 'Medicamento sintético ' + Date.now()
  await page.getByRole('button', { name: 'Nueva receta', exact: true }).click()
  const firstItem = page.getByRole('group', { name: 'Medicamento 1' })
  await firstItem.getByLabel('Medicamento', { exact: true }).fill(synthetic)
  await firstItem.getByLabel('Dosis').fill('Una unidad')
  await firstItem.getByLabel('Frecuencia').fill('Cada 24 horas')
  await firstItem.getByLabel('Duración').fill('Tres días')
  const creation = page.waitForResponse(response => new URL(response.url()).pathname === '/v1/prescriptions' &&
    response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Guardar receta en borrador' }).click()
  const createdResponse = await creation
  expect(createdResponse.status()).toBe(201)
  const created = await createdResponse.json()
  const title = page.getByRole('heading', { name: 'Receta ' + created.folio })
  await expect(title).toBeVisible()

  await firstItem.getByLabel('Dosis').fill('Dos unidades sintéticas')
  const update = page.waitForResponse(response => new URL(response.url()).pathname === '/v1/prescriptions/' + created.id &&
    response.request().method() === 'PUT')
  await page.getByRole('button', { name: 'Guardar receta en borrador' }).click()
  expect((await update).status()).toBe(200)
  await expect(firstItem.getByLabel('Dosis')).toHaveValue('Dos unidades sintéticas')
  await page.getByRole('button', { name: 'Emitir receta' }).click()
  await expect(page.getByRole('button', { name: created.folio + ' · EMITIDA' })).toBeVisible()
  const template = page.frameLocator('iframe[title="Plantilla oficial de receta ' + created.folio + '"]')
  await expect(template.getByText('1. ' + synthetic + ' (Dos unidades sintéticas)', { exact: true })).toBeVisible()
  const print = page.getByRole('button', { name: 'Imprimir receta' })
  await expect(print).toBeEnabled()
  await print.click()
  await expect(page.getByRole('link', { name: 'Descargar HTML oficial' })).toHaveAttribute('download', created.folio + '.html')
  await expect(page.getByRole('button', { name: 'Guardar receta en borrador' })).toHaveCount(0)

  await page.getByLabel('Motivo de anulación').fill('Corrección sintética de receta')
  const duplication = page.waitForResponse(response => new URL(response.url()).pathname ===
    '/v1/prescriptions/' + created.id + '/cancel-and-duplicate')
  await page.getByRole('button', { name: 'Anular y duplicar' }).click()
  const duplicatedResponse = await duplication
  expect(duplicatedResponse.status()).toBe(200)
  const pair = await duplicatedResponse.json()
  expect(pair.cancelledPrescription.id).toBe(created.id)
  expect(pair.duplicatedDraft.id).not.toBe(created.id)
  await expect(page.getByRole('heading', { name: 'Receta ' + pair.duplicatedDraft.folio })).toBeVisible()
  await expect(firstItem.getByLabel('Medicamento', { exact: true })).toHaveValue(synthetic)

  await page.reload()
  await page.getByRole('button', { name: created.folio + ' · ANULADA' }).click()
  await expect(page.getByText('Motivo de anulación: Corrección sintética de receta')).toBeVisible()
  await expect(template.getByText('RECETA ANULADA:', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: pair.duplicatedDraft.folio + ' · BORRADOR' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Emitir receta' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Volver al expediente' }).click()
  const chronology = page.getByRole('region', { name: 'Historial cronológico' })
  await expect(chronology.getByText(new RegExp('Receta emitida · ' + created.folio))).toBeVisible()
  await expect(chronology.getByText(new RegExp('Receta anulada · ' + created.folio))).toBeVisible()
  await expect(chronology.getByText(/Estudio cargado · Fixture Study/)).toBeVisible()
})
