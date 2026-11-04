import { describe,expect,it } from 'vitest'
import { dateRange,parisMidnight,sumKnown,within } from './domain'

describe('calendar periods and incomplete measurements',()=>{
  it('uses Paris midnights across the 25-hour autumn day',()=>{
    const range=dateRange(new Date('2026-10-25T12:00:00Z'),1)
    expect(range).toEqual({from:'2026-10-24T22:00:00.000Z',to:'2026-10-25T23:00:00.000Z'})
    expect(within(range.from,range.from,range.to)).toBe(true)
    expect(within(range.to,range.from,range.to)).toBe(false)
  })
  it('uses Paris midnights across the 23-hour spring day',()=>{
    expect(Date.parse(parisMidnight('2026-03-30'))-Date.parse(parisMidnight('2026-03-29'))).toBe(23*3600000)
  })
  it('does not convert missing measurements to zero',()=>{
    expect(sumKnown([3,null,2])).toBeNull()
    expect(sumKnown([0,0])).toBe(0)
  })
})
