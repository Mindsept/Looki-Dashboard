import { readFileSync, writeFileSync } from 'node:fs'
import { URL } from 'node:url'
const source = new URL('../../backend/contracts/dashboard.openapi.json', import.meta.url)
const schemas = JSON.parse(readFileSync(source, 'utf8')).components.schemas
function type(s) {
  if (s.$ref) return s.$ref.split('/').at(-1)
  if ('const' in s) return JSON.stringify(s.const)
  if (s.enum) return s.enum.map(v => JSON.stringify(v)).join(' | ')
  if (s.oneOf || s.anyOf) return (s.oneOf || s.anyOf).map(type).join(' | ')
  if (Array.isArray(s.type)) return s.type.map(t => type({ ...s, type: t })).join(' | ')
  if (s.type === 'array') return `(${type(s.items)})[]`
  if (s.type === 'object' || s.properties) return `{ ${Object.entries(s.properties || {}).map(([k, v]) => `${JSON.stringify(k)}${s.required?.includes(k) ? '' : '?'}: ${type(v)}`).join('; ')} }`
  return ({ integer: 'number', number: 'number', boolean: 'boolean', string: 'string', null: 'null' })[s.type] || 'unknown'
}
writeFileSync(new URL('../src/data/api-types.ts', import.meta.url), '// Generated from backend/contracts/dashboard.openapi.json. Do not edit by hand.\n' + Object.entries(schemas).map(([name, schema]) => `export type ${name} = ${type(schema)}`).join('\n') + '\n')
