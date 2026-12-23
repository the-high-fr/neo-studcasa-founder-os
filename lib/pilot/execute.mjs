import { prepare, quote, callN8n } from '../ai-router.mjs';
import { fingerprint } from './store.mjs';
// Private server orchestration; injected catalog must be approved and server-owned.
// Input upper bound is deliberately conservative; actual provider rates incl tools
// require a production adapter. No live execution by default.
export async function execute({store,founder,operator,task,locale,prompt,requestId,catalog,env={},fetcher,approveLive=false}) {
 if(!operator?.verified||operator.role!=='operator')throw Error('operator required');
 if(approveLive!==true||env.NEO_LIVE_AI!=='1')throw Error('live AI disabled');
 const req=prepare({task,locale,prompt,requestId},catalog);
 const rate=catalog[req.role]?.rate;
 if(!rate||!Number.isSafeInteger(rate.inputMicroPerMillion)||!Number.isSafeInteger(rate.outputMicroPerMillion))throw Error('approved price missing');
 const upper=quote({...rate,inputTokens:Buffer.byteLength(prompt,'utf8')+2048,outputTokens:req.maxOutputTokens});
 if(!upper.priceMicros)throw Error('zero ceiling not supported');
 const reservation=store.reserve(founder,{id:requestId,model:req.model,rate,ceiling:upper.priceMicros,fingerprint:fingerprint(req)});
 if(!reservation.created)return {status:reservation.status,replayed:true};
 try {
  const result=await callN8n({request:req,account:{id:founder.id,verified:founder.verified},reservation,env,fetcher});
  const actual=quote({...rate,inputTokens:result.inputTokens,outputTokens:result.outputTokens});
  const s=store.settle(operator,requestId,{charged:actual.priceMicros,cost:actual.costMicros,inputTokens:result.inputTokens,outputTokens:result.outputTokens});
  if(s?.reconcile)return {status:'reconcile'};
  return {status:'settled',text:result.text,model:result.model,chargedMicros:actual.priceMicros,usage:{inputTokens:result.inputTokens,outputTokens:result.outputTokens}};
 } catch(e){store.reconcile(operator,requestId);return {status:'reconcile'};}
}
