import { expect, test } from '@playwright/test'
import type { AssistantAnswer, AssistantConfig } from '../src/data/api-types'

const patient = '880a4e1f-ea4d-51e2-ad47-0b2733440835'

test('l’assistant affiche le graphique, le tableau et les liens vers le dossier', async ({ page }) => {
  const config: AssistantConfig = { available: true, reason: null, demo: true, default_model: 'gpt-6.2-sol',
    models: [{ id: 'gpt-6.2-sol', label: 'GPT‑6.2 Sol' }, { id: 'gpt-6-luna', label: 'GPT‑6 Luna' }] }
  await page.route('**/dashboard/assistant/config', route => route.fulfill({ json: config }))
  const reply: AssistantAnswer = {
    model: 'gpt-6-luna', answer: 'Voici les demandes Lio de ce dossier.',
    facts: [{ label: 'Demandes Lio', value: 7, unit: 'demandes' }],
    sources: [{ label: 'Carte et historique des trajets', path: `/patients/${patient}#journey-map-title` }],
    chart: { kind: 'bar', title: 'Demandes Lio', period: { from: '2026-11-25', to: '2026-12-03' }, truncated: false,
      series: [{ key: 'requests', label: 'Demandes Lio', unit: 'demandes' }],
      rows: [{ label: '2026-11-23', values: [5] }, { label: '2026-11-30', values: [2] }] },
  }
  await page.route('**/dashboard/assistant/ask', async route => {
    expect(route.request().postDataJSON()).toMatchObject({ model: 'gpt-6-luna', patient_id: patient })
    await route.fulfill({ json: reply })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/patients/${patient}`)
  await page.getByRole('link', { name: 'Interroger ce dossier' }).click()
  await expect(page.getByRole('heading', { name: 'Assistant LOOKi' })).toBeVisible()
  await expect(page.getByLabel('Périmètre')).toHaveValue(patient)
  await page.getByLabel('Modèle').selectOption('gpt-6-luna')
  await page.getByRole('button', { name: 'Comparer les demandes Lio' }).click()
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(page.getByText(reply.answer)).toBeVisible()
  await expect(page.getByRole('img', { name: 'Graphique : Demandes Lio' })).toBeVisible()
  await page.getByText('Consulter les données du graphique', { exact: true }).click()
  await expect(page.getByRole('cell', { name: '5', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.getByRole('link', { name: 'Carte et historique des trajets' }).click()
  await expect(page).toHaveURL(new RegExp(`/patients/${patient}#journey-map-title$`))
  await expect(page.getByRole('heading', { name: 'Carte des trajets' })).toBeInViewport()
})
