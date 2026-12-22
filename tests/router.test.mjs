import test from 'node:test';import assert from 'node:assert/strict';import {quote,prepare,normalize,callN8n} from '../lib/ai-router.mjs';
test('35% markup, not 35% gross margin',()=>assert.deepEqual(quote({inputTokens:1000000,outputTokens:0,inputMicroPerMillion:1000000,outputMicroPerMillion:0}),{costMicros:1000000,priceMicros:1350000,marginMicros:350000}));
test('reject negative tokens and invalid tasks',()=>{assert.throws(()=>quote({inputTokens:-1}));assert.throws(()=>prepare({task:'constructor'},{}));});
test('route is selected server-side',()=>assert.equal(prepare({task:'redteam',locale:'fr',prompt:'Test'}, {reasoning:{id:'approved-model'}}).model,'approved-model'));
test('fail closed',async()=>{await assert.rejects(callN8n({env:{},request:{},fetcher:()=>{throw Error('Must never run')}}),/disabled/);assert.throws(()=>normalize({usage:{}},'model'));});
