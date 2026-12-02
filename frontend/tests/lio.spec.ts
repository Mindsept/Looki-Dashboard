import { expect,test } from '@playwright/test'
import { readFileSync } from 'node:fs'

test('la demande Lio, sa génération et sa lecture restent distinctes après rechargement',async({page})=>{
  test.skip(!process.env.LOOKI_E2E_LIO_FIXTURE,'Provision the fictitious Lio journal in isolated Compose first.')
  const fixture=JSON.parse(readFileSync(process.env.LOOKI_E2E_LIO_FIXTURE!,'utf8')) as {patientId:string;journeyId:string}
  await page.goto(`/patients/${fixture.patientId}`)
  for(let i=0;i<2;i++){
    await page.locator('.journey-map-item').filter({hasText:'Vérification Lio'}).getByRole('button',{name:/Voir le détail/}).click()
    const dialog=page.getByRole('dialog')
    await expect(dialog.locator('.assistance-breakdown > div').filter({hasText:'Demandes volontaires du patient'}).locator('strong')).toHaveText('1')
    await expect(dialog.getByText('Demande volontaire admise',{exact:true})).toBeVisible()
    await expect(dialog.getByText('Réponse générée',{exact:true})).toBeVisible()
    await expect(dialog.getByText('Lecture de la réponse terminée',{exact:true})).toBeVisible()
    await expect(dialog.locator('.timeline-event')).toHaveCount(3)
    await page.reload()
  }
})
