import { expect, test, type Locator, type Page } from '@playwright/test'

const firstPatientPath = '/patients/880a4e1f-ea4d-51e2-ad47-0b2733440835'
const eventsDisclosureLabel = 'Événements et difficultés rencontrées'

async function assertNoPageOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }))
  expect(dimensions.pageWidth).toBeLessThanOrEqual(dimensions.viewportWidth + 1)
}

async function patientLinks(page: Page) {
  const links = page.getByRole('link', { name: /Voir le dossier/ })
  await expect(links.first()).toBeVisible()
  return links.evaluateAll((elements) =>
    [...new Set(elements.map((link) => new URL((link as HTMLAnchorElement).href).pathname))],
  )
}

async function assertFocusInside(dialog: Locator) {
  await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
}

function displayedNumber(value: string) {
  return Number(value.replace(/[^\d,.-]/g, '').replace(',', '.'))
}

async function journeyEntries(rows: Locator) {
  return rows.evaluateAll((elements) => elements.map((row) => {
    const cells = row.querySelectorAll('td')
    const headers = [...(row.closest('table')?.querySelectorAll('thead th') ?? [])].map((header) => header.textContent?.trim())
    const cell = (label: string) => cells[headers.indexOf(label)]
    return {
      duration: cell('Durée')?.textContent ?? '',
      context: cell('Contexte')?.textContent ?? '',
      day: cell('Date')?.querySelector('.table-date')?.textContent ?? '',
      requested: cell('Demandées')?.textContent ?? '',
      automatic: cell('Automatiques')?.textContent ?? '',
    }
  }))
}

async function assertHistoryMatchesMetrics(page: Page, rows: Locator) {
  const metric = (label: string) => page.locator('.metric-card').filter({ has: page.getByText(label, { exact: true }) }).locator('.metric-value')
  await expect(metric('Déplacements')).toHaveText(String(await rows.count()))
  const entries = await journeyEntries(rows)
  const totalMinutes = entries.reduce((total, row) => total + displayedNumber(row.duration), 0)
  const activeDays = new Set(entries.filter((row) => row.context === 'Vie quotidienne').map((row) => row.day)).size
  expect(displayedNumber(await metric('Temps de déplacement').innerText())).toBe(totalMinutes)
  expect(displayedNumber(await metric('Jours actifs').innerText())).toBe(activeDays)
  const requests = entries.reduce((total, row) => total + displayedNumber(row.requested), 0)
  const chartBuckets = await page.locator('.requested-trend-panel .chart-data tbody td').allTextContents()
  expect(chartBuckets.reduce((total, value) => total + displayedNumber(value), 0)).toBe(requests)
}

async function openJourneyHistory(page: Page) {
  const disclosure = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: eventsDisclosureLabel }) })
  await expect(disclosure).toBeVisible()
  const isOpen = await disclosure.evaluate((element) => (element as HTMLDetailsElement).open)
  if (!isOpen) await disclosure.locator('summary').click()
  await expect(disclosure).toHaveAttribute('open', '')
  await expect(page.locator('.journey-table')).toBeVisible()
  return disclosure
}

async function manualObservations(page: Page) {
  const panel = page.locator('.functional-panel')
  return {
    dates: await panel.locator('time').evaluateAll((elements) => elements.map((element) => element.getAttribute('datetime'))),
    fields: await panel.locator('.functional-values dd').allTextContents(),
    patientFeedback: await panel.locator('.patient-feedback p').allTextContents(),
    clinicianNotes: await panel.locator('.clinician-note p').allTextContents(),
  }
}

test.beforeEach(async ({ page }) => {
  const browserErrors: string[] = []
  page.on('pageerror', (error) => browserErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text())
  })
  test.info().annotations.push({ type: 'browser-errors', description: 'Aucune erreur de rendu attendue.' })
  await page.exposeFunction('reportBrowserErrors', () => browserErrors)
})

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return
  const errors = await page.evaluate(async () => {
    const report = (window as unknown as { reportBrowserErrors: () => Promise<string[]> }).reportBrowserErrors
    return report()
  })
  expect(errors, 'La démo ne doit produire aucune erreur JavaScript ou console.').toEqual([])
})

test('la navigation relie les quatre vues et les dossiers de l’accueil', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: /Vue d[’']ensemble/ })).toBeVisible()
  await expect(page.getByText('Données de démonstration', { exact: true }).first()).toBeVisible()
  for (const label of ['Patients suivis', 'Trajets au quotidien', 'Temps au quotidien', 'Objectifs en cours']) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
  }
  const dashboardPatientLink = page.locator('a[href^="/patients/"]').first()
  const targetPath = await dashboardPatientLink.getAttribute('href')
  await dashboardPatientLink.click()
  await expect(page).toHaveURL(new RegExp(`${targetPath}$`))
  await expect(page.getByRole('heading', { level: 1, name: /Patient \d+/ })).toBeVisible()
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: /^Patients/ }).click()
  await expect(page).toHaveURL(/\/patients$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Patients', exact: true })).toBeVisible()
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Séances', exact: true }).click()
  await expect(page).toHaveURL(/\/seances$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Séances', exact: true })).toBeVisible()
})

test('les dossiers affichent les données reçues de l’API PostgreSQL', async ({ page }) => {
  await page.route('**/api/v1/dashboard/patients?*', async route => {
    const response = await route.fetch()
    const body = await response.json()
    body.data[0].label = 'Patient modifié par l’API'
    await route.fulfill({ response, json: body })
  })
  await page.goto('/patients')
  await expect(page.getByRole('link', { name: /Patient modifié par l’API/ }).first()).toBeVisible()
})

test('la recherche, les filtres et l’état vide modifient la liste des patients', async ({ page }) => {
  await page.goto('/patients')
  const rows = page.getByRole('table').locator('tbody tr')
  await expect(rows).toHaveCount(6)
  await page.getByRole('button', { name: 'À consulter', exact: true }).click()
  await expect(rows).toHaveCount(3)
  await page.getByRole('button', { name: 'Actifs', exact: true }).click()
  await expect(rows).toHaveCount(3)
  for (const row of await rows.all()) await expect(row).toContainText('Actif')
  await page.getByRole('button', { name: 'Tous', exact: true }).click()
  await expect(rows).toHaveCount(6)
  const search = page.getByRole('searchbox', { name: 'Recherche patients' })
  await search.fill('024')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Patient 024')
  await search.fill('identifiant-inexistant')
  await expect(page.getByText(/Aucun patient/).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /Voir le dossier/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Réinitialiser les filtres', exact: true }).click()
  await expect(search).toHaveValue('')
  await expect(rows).toHaveCount(6)
})

test('chacun des six patients dispose d’un dossier accessible', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/patients')
  const paths = await patientLinks(page)
  expect(paths).toHaveLength(6)
  for (const path of paths) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: /Patient \d+/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Préparer la séance', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Objectifs de rééducation', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Autonomie et confiance', exact: true })).toBeVisible()
    await expect(page.locator('.functional-panel .observation-source').first()).toBeVisible()
    const observationHistory = page.locator('.observation-history-item').first()
    await expect(observationHistory).not.toHaveAttribute('open', '')
    await observationHistory.locator('summary').click()
    await expect(observationHistory.locator('.functional-values')).toBeVisible()
    await observationHistory.locator('summary').click()
    const events = page.locator('.events-section')
    await expect(events).not.toHaveAttribute('open', '')
    await expect(page.locator('.journey-table')).not.toBeVisible()
    expect(await events.evaluate((element) => ['.daily-goals-panel', '.functional-panel'].every((selector) => {
      const panel = document.querySelector(selector)
      return panel && Boolean(panel.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
    }))).toBe(true)
    await expect(page.getByText(/^Score d[’']autonomie/i)).toHaveCount(0)
    await openJourneyHistory(page)
    await expect(page.getByRole('button', { name: /Voir le déplacement du/ }).first()).toBeVisible()
  }
})

test('les filtres du dossier modifient réellement les déplacements affichés', async ({ page }) => {
  await page.goto(firstPatientPath)
  await openJourneyHistory(page)
  const rows = page.locator('.journey-table tbody tr')
  await page.getByRole('button', { name: '30 jours', exact: true }).click()
  const fullCount = await rows.count()
  expect(fullCount).toBeGreaterThan(0)
  await assertHistoryMatchesMetrics(page, rows)
  const observations = page.locator('.functional-panel')
  const allObservations = await observations.locator('.observation-history-item').count()
  await expect(observations.locator('.panel-description')).toContainText('30 derniers jours')
  await expect(observations.locator('.panel-description')).toContainText('indépendantes du filtre de contexte')
  await page.getByRole('button', { name: '7 jours', exact: true }).click()
  const weekCount = await rows.count()
  expect(weekCount).toBeLessThan(fullCount)
  await assertHistoryMatchesMetrics(page, rows)
  await expect(observations.locator('.panel-description')).toContainText('7 derniers jours')
  expect(await observations.locator('.observation-history-item').count()).toBeLessThan(allObservations)
  await page.getByRole('button', { name: '30 jours', exact: true }).click()
  const manualSnapshot = await manualObservations(page)
  expect(manualSnapshot.fields.length).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'En séance', exact: true }).click()
  const sessionCount = await rows.count()
  expect(sessionCount).toBeGreaterThan(0)
  expect(sessionCount).toBeLessThan(fullCount)
  await assertHistoryMatchesMetrics(page, rows)
  expect(await manualObservations(page)).toEqual(manualSnapshot)
  expect((await journeyEntries(rows)).every(row => row.context === 'En séance')).toBe(true)
  for (const row of await page.locator('.comparison-table tbody tr').all()) await expect(row).toContainText('En séance')
  await page.getByRole('button', { name: 'Vie quotidienne', exact: true }).click()
  const dailyCount = await rows.count()
  expect(dailyCount).toBeGreaterThan(0)
  await assertHistoryMatchesMetrics(page, rows)
  expect(await manualObservations(page)).toEqual(manualSnapshot)
  expect((await journeyEntries(rows)).every(row => row.context === 'Vie quotidienne')).toBe(true)
  for (const row of await page.locator('.comparison-table tbody tr').all()) await expect(row).toContainText('Vie quotidienne')
  expect(sessionCount + dailyCount).toBe(fullCount)
  await page.getByRole('button', { name: 'Tous', exact: true }).click()
  await expect(rows).toHaveCount(fullCount)
  await assertHistoryMatchesMetrics(page, rows)
  expect(await manualObservations(page)).toEqual(manualSnapshot)
})

test('la carte filtre les trajets avec les raccourcis et le curseur à deux poignées', async ({ page }) => {
  const eventRequests: string[] = []
  page.on('request', request => {
    if (/\/journeys\/[^/]+\/events\?/.test(request.url())) eventRequests.push(request.url())
  })
  await page.goto(firstPatientPath)
  const map = page.locator('.journey-map-panel')
  await expect(map.getByRole('heading', { name: 'Carte des trajets' })).toBeVisible()
  const items = map.locator('.journey-map-item')
  const monthCount = await items.count()
  expect(monthCount).toBeGreaterThanOrEqual(120)
  await expect(map).toContainText('ne représente pas un trajet effectué par le patient')
  await expect(map.getByLabel('Type de destination')).toHaveValue('bakery')
  await map.getByLabel('Type de destination').selectOption('supermarket')
  await expect(map.getByLabel('Type de destination')).toHaveValue('supermarket')
  await map.getByLabel('Type de destination').selectOption('pharmacy')
  await expect(map.getByLabel('Type de destination')).toHaveValue('pharmacy')
  const externalSearch = map.getByRole('link', { name: /Explorer ces commerces dans Google Maps/ })
  if (await externalSearch.count()) await expect(externalSearch).toHaveAttribute('href', /google\.com\/maps\/search\/\?api=1/)

  await map.getByRole('button', { name: 'Aujourd’hui', exact: true }).click()
  const todayCount = await items.count()
  expect(todayCount).toBeGreaterThan(0)
  await expect(map.getByRole('slider', { name: 'Début de période' })).toHaveValue('30')
  await expect(map.getByRole('slider', { name: 'Fin de période' })).toHaveValue('30')
  await map.getByRole('button', { name: 'Hier', exact: true }).click()
  expect(await items.count()).toBeGreaterThanOrEqual(4)
  expect(eventRequests).toHaveLength(0)
  await items.filter({ hasText: /du Canal|de République|de la Bastille|d’Aligre|de Nation|Gare de Lyon|Beaubourg|Bibliothèque de quartier/ })
    .first().getByRole('button', { name: /Voir le détail du trajet/ }).click()
  const dialog = page.getByRole('dialog', { name: /Détail du déplacement/ })
  await expect(dialog.getByRole('heading', { name: 'Trace GPS simulée' })).toBeVisible()
  await expect(dialog.getByText(/^\d+ points simulés/)).toBeVisible()
  await expect(dialog.locator('.patient-trace-map, .patient-trace-preview')).toBeVisible()
  await expect(dialog.locator('.timeline-event').filter({ hasText: /Demande volontaire/ }).first()).toBeVisible()
  expect(eventRequests).toHaveLength(1)
  await page.keyboard.press('Escape')
  await map.getByRole('button', { name: 'Période', exact: true }).click()
  await expect(items).toHaveCount(monthCount)

  const start = map.getByRole('slider', { name: 'Début de période' })
  await start.focus()
  await start.press('End')
  await expect(start).toHaveValue('30')
  await expect(items).toHaveCount(todayCount)
  await map.getByRole('button', { name: /Voir le détail du trajet/ }).first().click()
  await expect(page.getByRole('dialog', { name: /Détail du déplacement/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
})

test('le détail du déplacement affiche une chronologie et se ferme au clavier', async ({ page }) => {
  await page.goto(firstPatientPath)
  await openJourneyHistory(page)
  const entry = (await journeyEntries(page.locator('.journey-table tbody tr')))[0]
  const trigger = page.getByRole('button', { name: /Voir le déplacement du/ }).first()
  await trigger.focus()
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('heading', { name: /Chronologie/ })).toBeVisible()
  await expect(dialog.locator('.assistance-breakdown > div').filter({ hasText: 'Signaux automatiques' }).locator('strong')).toHaveText(String(displayedNumber(entry.automatic)))
  await expect(dialog.locator('.assistance-breakdown > div').filter({ hasText: 'Demandes volontaires du patient' }).locator('strong')).toHaveText(String(displayedNumber(entry.requested)))
  await assertFocusInside(dialog)
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(trigger).toBeFocused()
})

test('la préparation de séance contient sa synthèse et conserve le focus dans le panneau', async ({ page }) => {
  await page.goto(firstPatientPath)
  const trigger = page.getByRole('button', { name: 'Préparer la séance', exact: true })
  await expect(page.locator('.functional-panel .functional-observation').first()).toBeVisible()
  const observationValues = await page.locator('.functional-panel .functional-observation').first().locator('.functional-values dd').allTextContents()
  const clinicianNote = await page.locator('.functional-panel .clinician-note p').first().innerText()
  await trigger.focus()
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Patient 024')
  await expect(dialog).toContainText('Pistes à aborder')
  await expect(dialog).toContainText('Synthèse illustrative à vérifier par le professionnel')
  await expect(dialog.getByRole('heading', { name: 'Dernier retour de séance', exact: true })).toBeVisible()
  expect(await dialog.locator('.functional-values dd').allTextContents()).toEqual(observationValues)
  await expect(dialog.locator('.clinician-note p')).toHaveText(clinicianNote)
  await expect(dialog.locator('.preparation-metrics').getByText('demandes volontaires', { exact: true })).toBeVisible()
  await expect(dialog.locator('.preparation-auto-signals')).toContainText('automatiques enregistrées séparément')
  await assertFocusInside(dialog)
  for (let index = 0; index < 8; index += 1) {
    await page.keyboard.press('Tab')
    await assertFocusInside(dialog)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(trigger).toBeFocused()
  await trigger.click()
  await dialog.getByRole('button', { name: /Fermer/ }).first().click()
  await expect(dialog).not.toBeVisible()
})

test('les séances à venir et terminées permettent d’ouvrir le dossier associé', async ({ page }) => {
  await page.goto('/seances')
  await expect(page.getByRole('heading', { name: 'À venir', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Terminées', exact: true })).toBeVisible()
  const link = page.getByRole('link', { name: /Voir le dossier/ }).first()
  const path = await link.getAttribute('href')
  expect(path).toMatch(/^\/patients\//)
  await link.click()
  await expect(page).toHaveURL(new RegExp(`${path}$`))
  await expect(page.getByRole('heading', { level: 1, name: /Patient \d+/ })).toBeVisible()
})

for (const viewport of [{ name: 'ordinateur', width: 1440, height: 1000 }, { name: 'mobile', width: 390, height: 844 }]) {
  test(`les quatre vues restent utilisables sans débordement sur ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    for (const route of ['/', '/patients', firstPatientPath, '/seances']) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await assertNoPageOverflow(page)
      const filename = route === '/' ? 'dashboard' : route.replaceAll('/', '-').replace(/^-/, '')
      await page.screenshot({ path: test.info().outputPath(`${viewport.name}-${filename}.png`), fullPage: true, animations: 'disabled' })
      if (route === firstPatientPath) {
        await openJourneyHistory(page)
        await assertNoPageOverflow(page)
        await page.screenshot({ path: test.info().outputPath(`${viewport.name}-patients-p024-evenements.png`), fullPage: true, animations: 'disabled' })
      }
    }
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: /^Patients/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Patients', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Voir le dossier de Patient 024', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${firstPatientPath}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Patient 024', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Préparer la séance', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await assertNoPageOverflow(page)
    await page.screenshot({ path: test.info().outputPath(`${viewport.name}-preparation.png`), animations: 'disabled' })
    const disclaimer = page.getByRole('dialog').getByText(/Synthèse illustrative à vérifier par le professionnel/)
    await disclaimer.scrollIntoViewIfNeeded()
    await expect(disclaimer).toBeInViewport()
    await page.screenshot({ path: test.info().outputPath(`${viewport.name}-preparation-suite.png`), animations: 'disabled' })
    await page.keyboard.press('Escape')
  })
}
