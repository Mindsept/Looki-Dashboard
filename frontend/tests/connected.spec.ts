import { expect,test } from '@playwright/test'
import { readFileSync,writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

test.describe.configure({mode:'default'})
test.skip(process.env.LOOKI_E2E_MUTATIONS!=='true','Enable writes only against an isolated Compose project.')
test.setTimeout(60000)
const marker=`Essai connecté ${Date.now()}`

test('création et modification d’un objectif persistées par PostgreSQL',async({page})=>{
  await page.goto('/patients')
  await page.getByRole('link',{name:'Voir le dossier de Patient 024',exact:true}).click()
  const patientId=page.url().split('/').at(-1)!
  await page.getByRole('button',{name:'Nouvel objectif',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByRole('textbox',{name:'Objectif',exact:true}).fill(marker)
  await dialog.getByRole('textbox',{name:'Observation du soignant',exact:true}).fill('Saisie depuis le navigateur')
  const created=page.waitForResponse(r=>r.url().endsWith('/goals')&&r.request().method()==='POST')
  await dialog.getByRole('button',{name:'Enregistrer',exact:true}).click()
  const response=await created;expect(response.status()).toBe(201)
  const goal=await response.json()
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading',{name:marker,exact:true})).toBeVisible()
  await page.getByRole('button',{name:`Modifier l’objectif ${marker}`,exact:true}).click()
  await dialog.getByRole('combobox',{name:'État',exact:true}).selectOption('progress')
  await dialog.getByRole('textbox',{name:'Observation du soignant',exact:true}).fill('Modification persistée')
  await dialog.getByRole('button',{name:'Enregistrer',exact:true}).click()
  await expect(dialog).toHaveCount(0)
  await page.reload()
  const row=page.locator('.goal-row').filter({has:page.getByRole('heading',{name:marker,exact:true})})
  await expect(row).toContainText('Modification persistée')
  await expect(row).toContainText('En cours')
  const conflict=await page.request.patch(`/api/v1/dashboard/patients/${patientId}/goals/${goal.id}`,{headers:{'X-Looki-CSRF':'1','If-Match':'"1"'},data:{status:'achieved'}})
  expect(conflict.status()).toBe(412)
  writeFileSync(resolve('../.local/e2e-persistence.json'),JSON.stringify({patientId,goalId:goal.id,title:marker}))
})

test('rendez-vous et observation se retrouvent après rechargement',async({page})=>{
  await page.goto('/patients')
  await page.getByRole('link',{name:'Voir le dossier de Patient 042',exact:true}).click()
  await page.getByRole('button',{name:'Planifier une séance',exact:true}).click()
  let dialog=page.getByRole('dialog')
  await dialog.getByRole('textbox',{name:'Objectif de séance',exact:true}).fill(marker+' séance')
  await dialog.getByRole('button',{name:'Enregistrer',exact:true}).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button',{name:'Ajouter une observation',exact:true}).click()
  dialog=page.getByRole('dialog')
  await dialog.getByRole('textbox',{name:'Activité observée',exact:true}).fill(marker+' activité')
  await dialog.getByRole('combobox',{name:'Réalisation de l’activité',exact:true}).selectOption('unknown')
  await dialog.getByRole('textbox',{name:'Observation du soignant',exact:true}).fill('Confiance non renseignée, aucune déduction automatique.')
  await dialog.getByRole('button',{name:'Enregistrer',exact:true}).click()
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.functional-panel')).toContainText(marker+' activité')
  await expect(page.locator('.functional-panel')).toContainText('Non évaluée')
  await page.getByRole('navigation').getByRole('link',{name:'Séances',exact:true}).click()
  await expect(page.getByText(marker+' séance',{exact:true})).toBeVisible()
})

test('un lot GPS envoyé à l’API apparaît dans le dossier avec sa trace',async({page})=>{
  test.skip(!process.env.LOOKI_E2E_TRACKING_FIXTURE,'Provision the isolated verification device first.')
  const fixture=JSON.parse(readFileSync(process.env.LOOKI_E2E_TRACKING_FIXTURE!,'utf8')) as {patientId:string;token:string;sessionId:string}
  const start=Date.now()-120000,journeyId=crypto.randomUUID()
  const event=(type:string,payload:unknown,seconds:number)=>({event_id:crypto.randomUUID(),type,payload,occurred_at:new Date(start+seconds*1000).toISOString()})
  const batch={schema_version:1,batch_id:crypto.randomUUID(),journey_id:journeyId,vision_session_id:fixture.sessionId,records:[
    event('journey.started',{context:'daily',route_id:null,environment:'new'},0),
    event('position.recorded',{sequence:1,segment_id:'test',latitude:48.8674,longitude:2.3631,accuracy_meters:4},5),
    event('position.recorded',{sequence:2,segment_id:'test',latitude:48.8676,longitude:2.3635,accuracy_meters:5},30),
    event('journey.ended',{active_duration_seconds:45,distance_meters:null,distance_method:'unknown',last_point_sequence:2},60),
  ]}
  const headers={Authorization:`Bearer ${fixture.token}`}
  const result=await page.request.post('/api/v1/tracking/batches',{headers,data:batch})
  expect(result.status()).toBe(201)
  const retry=await page.request.post('/api/v1/tracking/batches',{headers,data:batch})
  expect(retry.status()).toBe(200);expect(await retry.json()).toEqual(await result.json())
  await page.goto(`/patients/${fixture.patientId}`)
  await page.locator('.journey-map-item').filter({hasText:'Parcours non renseigné'}).first().getByRole('button',{name:/Voir le détail/}).click()
  const dialog=page.getByRole('dialog')
  await expect(dialog.getByRole('heading',{name:'Trace GPS enregistrée'})).toBeVisible()
  await expect(dialog).toContainText('2 points reçus')
  await dialog.getByText('Consulter les points enregistrés',{exact:true}).click()
  await expect(dialog).toContainText('48.86740')
  await expect(dialog.locator('.assistance-breakdown')).toContainText('—')
})

test('une indisponibilité API ne réactive pas les anciennes fixtures',async({page})=>{
  await page.route('**/api/v1/dashboard/patients?*',route=>route.fulfill({status:503,contentType:'application/problem+json',body:JSON.stringify({detail:'Stockage indisponible',code:'storage_unavailable'})}))
  await page.goto('/patients')
  await expect(page.getByRole('heading',{name:'Service de suivi indisponible'})).toBeVisible()
  await expect(page.getByRole('link',{name:/Patient 024/})).toHaveCount(0)
  await page.unroute('**/api/v1/dashboard/patients?*')
  await page.getByRole('button',{name:'Réessayer',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Patients',exact:true})).toBeVisible()
})
