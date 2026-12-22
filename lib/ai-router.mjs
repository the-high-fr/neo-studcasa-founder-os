// Server-only adapter. No public model endpoint until account authentication, wallet and reservations exist.
export const TASKS=Object.freeze({unblock:'coach',redteam:'reasoning',fivewhy:'reasoning',outreach:'writing',translate:'translation',economics:'finance',incorporation:'research',postmortem:'reasoning'});
const allowedLocales=new Set(['en-GB','en-US','fr','es','it']);
export const MARKUP_BPS=3500;
export function quote({inputTokens,outputTokens,inputMicroPerMillion,outputMicroPerMillion,markupBps=MARKUP_BPS}){
 for(const n of [inputTokens,outputTokens,inputMicroPerMillion,outputMicroPerMillion,markupBps])if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid quote input');
 const base=(BigInt(inputTokens)*BigInt(inputMicroPerMillion)+BigInt(outputTokens)*BigInt(outputMicroPerMillion)+999999n)/1000000n;
 const price=(base*(10000n+BigInt(markupBps))+9999n)/10000n;
 if(price>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Quote too large');
 return {costMicros:Number(base),priceMicros:Number(price),marginMicros:Number(price-base)};
}
export function prepare(input,catalog){
 if(!Object.hasOwn(TASKS,input.task)||!allowedLocales.has(input.locale)||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>4000)throw Error('Invalid AI request');
 const role=TASKS[input.task], model=catalog[role];
 if(!model||typeof model.id!=='string'||!model.id)throw Error('No approved model configured');
 const maxOutputTokens=500;
 return {role,model:model.id,maxOutputTokens,task:input.task,locale:input.locale,prompt:input.prompt,requestId:input.requestId};
}
export function normalize(response,expectedModel){
 const u=response?.usage;
 if(response?.model!==expectedModel||!u||![u.prompt_tokens,u.completion_tokens].every(n=>Number.isSafeInteger(n)&&n>=0)||typeof response.choices?.[0]?.message?.content!=='string')throw Error('Unreconciled provider response');
 return {model:response.model,inputTokens:u.prompt_tokens,outputTokens:u.completion_tokens,text:response.choices[0].message.content};
}
export async function callN8n({request,account,reservation,fetcher=fetch,env=process.env}){
 if(env.NEO_LIVE_AI!=='1'||!account?.verified||!reservation?.locked||reservation.accountId!==account.id||reservation.requestId!==request.requestId)throw Error('AI disabled or no verified budget reservation');
 if(!env.NEO_N8N_URL||!env.NEO_N8N_KEY)throw Error('Missing workflow credentials');
 const url=new URL(env.NEO_N8N_URL);if(url.protocol!=='https:')throw Error('HTTPS required');
 const res=await fetcher(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json','x-neo-key':env.NEO_N8N_KEY},body:JSON.stringify(request),signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error('Workflow failed; reconcile reservation before retry');
 return normalize(await res.json(),request.model);
}
