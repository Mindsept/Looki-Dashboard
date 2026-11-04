import { writeFile } from 'node:fs/promises'
import console from 'node:console'
import { fileURLToPath, URL } from 'node:url'
import { createServer } from 'vite'

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  server: { middlewareMode: true },
  appType: 'custom',
})

try {
  const demo = await server.ssrLoadModule('/src/data/demo.ts')
  const rehabilitation = await server.ssrLoadModule('/src/data/rehabilitation.ts')
  const seed = {
    referenceDate: demo.DEMO_NOW.toISOString(),
    patients: demo.patients,
    journeys: demo.journeys,
    sessions: demo.sessions,
    functionalObservations: rehabilitation.functionalObservations,
  }
  const destination = new URL('../../backend/seed.json', import.meta.url)
  await writeFile(destination, `${JSON.stringify(seed, null, 2)}\n`, 'utf8')
  console.log(`Seed SQLite exporté : ${seed.patients.length} patients, ${seed.journeys.length} trajets, ${seed.sessions.length} séances.`)
} finally {
  await server.close()
}
