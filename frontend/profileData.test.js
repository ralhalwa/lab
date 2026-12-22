import test from 'node:test'
import assert from 'node:assert/strict'
import {applyPart,fetchPart} from './src/profileData.js'

test('failed refresh preserves successful data and releases the button', () => {
  const first = {pending:['details'], failed:[], details:{auditRatio:0}, identity:{}}
  const next = applyPart(first,'details',undefined)
  assert.equal(next.details,first.details)
  assert.equal(next.identity,first.identity)
  assert.deepEqual(next.pending,[])
  assert.deepEqual(next.failed,['details'])
  assert.equal(applyPart(first,'details',{denied:true}).details,null)
})
test('temporary errors retry once, permanent errors stop',async t=>{
  let calls = 0
  t.mock.method(globalThis,'fetch',async () => {
    calls++
    return calls === 2 ? Response.json({complete:true}) : new Response(null,{status:calls===1?502:403})
  })
  const signal = new AbortController().signal
  assert.deepEqual(await fetchPart('details',signal),{complete:true})
  assert.deepEqual(await fetchPart('details',signal),{denied:true})
  assert.equal(calls,3)
})
