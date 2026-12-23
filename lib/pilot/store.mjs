// Local, isolated development implementation. Not a Vercel production database.
// All calls require a trusted server-authenticated actor; never expose actor or
// payment evidence as client-controlled request body fields.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
const positive=n=>Number.isSafeInteger(n)&&n>0;
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
const requireId=v=>{if(typeof v!=='string'||!v.trim()||v.length>128)throw Error('invalid identifier');return v;};
const actorId=(a,role)=>{if(!a?.verified||a.role!==role)throw Error('forbidden');return requireId(a.id);};
export class PilotStore {
 constructor(path=':memory:'){
  this.db=new DatabaseSync(path);this.db.exec(`
   PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS wallet(account TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0), reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved>=0 AND reserved<=balance), spent INTEGER NOT NULL DEFAULT 0 CHECK(spent>=0), cap INTEGER NOT NULL CHECK(cap>=0));
   CREATE TABLE IF NOT EXISTS journal(id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES wallet(account), kind TEXT NOT NULL, amount INTEGER NOT NULL, ref TEXT NOT NULL, at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
   CREATE TABLE IF NOT EXISTS usage(id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES wallet(account), fingerprint TEXT NOT NULL, model TEXT NOT NULL, rate TEXT NOT NULL, ceiling INTEGER NOT NULL CHECK(ceiling>0), status TEXT NOT NULL CHECK(status IN('reserved','settled','released','reconcile')), charged INTEGER, cost INTEGER, input_tokens INTEGER, output_tokens INTEGER);
   CREATE TABLE IF NOT EXISTS mentor_request(id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES wallet(account), topic TEXT NOT NULL, locale TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN('requested','offered','confirmed','completed','declined','cancelled','refund_pending','refunded')), mentor TEXT, start_at TEXT, end_at TEXT, price INTEGER, payout INTEGER, payment_ref TEXT UNIQUE, outcome TEXT);
  `);
 }
 close(){this.db.close()}
 get(q,...p){return this.db.prepare(q).get(...p)}
 run(q,...p){return this.db.prepare(q).run(...p)}
 tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r}catch(e){this.db.exec('ROLLBACK');throw e}}
 createWallet(operator,account,cap){actorId(operator,'operator');requireId(account);if(!nonnegative(cap))throw Error('invalid cap');this.run('INSERT OR IGNORE INTO wallet(account,cap) VALUES(?,?)',account,cap);return this.get('SELECT * FROM wallet WHERE account=?',account)}
 balance(founder){const a=actorId(founder,'founder');const w=this.get('SELECT * FROM wallet WHERE account=?',a);if(!w)throw Error('wallet missing');return {...w,available:w.balance-w.reserved}}
 grant(operator,account,ref,amount){actorId(operator,'operator');requireId(account);requireId(ref);if(!positive(amount))throw Error('invalid credit');return this.tx(()=>{let old=this.get('SELECT * FROM journal WHERE id=?','grant:'+ref);if(old){if(old.account!==account||old.amount!==amount)throw Error('idempotency conflict');return false}if(!this.get('SELECT account FROM wallet WHERE account=?',account))throw Error('wallet missing');this.run('UPDATE wallet SET balance=balance+? WHERE account=?',amount,account);this.run("INSERT INTO journal(id,account,kind,amount,ref) VALUES(?,?,'grant',?,?)",'grant:'+ref,account,amount,ref);return true})}
 history(founder){const a=actorId(founder,'founder');return this.db.prepare('SELECT kind,amount,ref,at FROM journal WHERE account=? ORDER BY rowid').all(a)}
 reserve(founder,{id,model,rate,ceiling,fingerprint}){
  const a=actorId(founder,'founder');requireId(id);requireId(model);requireId(fingerprint);if(!positive(ceiling))throw Error('invalid ceiling');const rateJSON=JSON.stringify(rate);if(!rateJSON||rateJSON.length>3000)throw Error('invalid rate');
  return this.tx(()=>{const old=this.get('SELECT * FROM usage WHERE id=?',id);if(old){if(old.account!==a||old.fingerprint!==fingerprint||old.model!==model||old.ceiling!==ceiling||old.rate!==rateJSON)throw Error('idempotency conflict');return {created:false,status:old.status}}
   const w=this.balance(founder);if(w.available<ceiling||w.spent+w.reserved+ceiling>w.cap)throw Error('insufficient credit or cap');
   this.run('UPDATE wallet SET reserved=reserved+? WHERE account=?',ceiling,a);this.run("INSERT INTO usage(id,account,fingerprint,model,rate,ceiling,status) VALUES(?,?,?,?,?,?,'reserved')",id,a,fingerprint,model,rateJSON,ceiling);return {created:true,status:'reserved',locked:true,accountId:a,requestId:id};})
 }
 settle(operator,id,{charged,cost,inputTokens,outputTokens}){
  actorId(operator,'operator');requireId(id);if(![charged,cost,inputTokens,outputTokens].every(nonnegative)||charged<cost)throw Error('invalid actuals');
  return this.tx(()=>{const u=this.get('SELECT * FROM usage WHERE id=?',id);if(!u)throw Error('unknown reservation');if(u.status==='settled'){if(u.charged!==charged||u.cost!==cost||u.input_tokens!==inputTokens||u.output_tokens!==outputTokens)throw Error('settlement conflict');return false}
   if(!['reserved','reconcile'].includes(u.status))throw Error('invalid transition');if(charged>u.ceiling){this.run("UPDATE usage SET status='reconcile' WHERE id=?",id);return {reconcile:true,reason:'ceiling exceeded'}}
   this.run('UPDATE wallet SET reserved=reserved-?,balance=balance-?,spent=spent+? WHERE account=?',u.ceiling,charged,charged,u.account);
   this.run("UPDATE usage SET status='settled',charged=?,cost=?,input_tokens=?,output_tokens=? WHERE id=?",charged,cost,inputTokens,outputTokens,id);
   this.run("INSERT INTO journal(id,account,kind,amount,ref) VALUES(?,?,'ai_usage',?,?)",'usage:'+id,u.account,-charged,id);return true;})
 }
 reconcile(operator,id){actorId(operator,'operator');requireId(id);this.run("UPDATE usage SET status='reconcile' WHERE id=? AND status='reserved'",id)}
 release(operator,id,confirmedUncharged=false){actorId(operator,'operator');requireId(id);if(confirmedUncharged!==true)throw Error('provider cost unknown');return this.tx(()=>{const u=this.get('SELECT * FROM usage WHERE id=?',id);if(!u)throw Error('unknown reservation');if(u.status==='released')return false;if(!['reserved','reconcile'].includes(u.status))throw Error('invalid transition');this.run('UPDATE wallet SET reserved=reserved-? WHERE account=?',u.ceiling,u.account);this.run("UPDATE usage SET status='released' WHERE id=?",id);return true})}
 requestMentor(founder,{id,topic,locale}){const a=actorId(founder,'founder');requireId(id);if(typeof topic!=='string'||!topic.trim()||topic.length>240||!['en-GB','en-US','fr','es','it'].includes(locale))throw Error('invalid request');return this.tx(()=>{const old=this.get('SELECT * FROM mentor_request WHERE id=?',id);if(old){if(old.account!==a||old.topic!==topic||old.locale!==locale)throw Error('idempotency conflict');return this.mentorStatus(founder,id)}this.run("INSERT INTO mentor_request(id,account,topic,locale,status) VALUES(?,?,?,?,'requested')",id,a,topic,locale);return this.mentorStatus(founder,id)})}
 mentorStatus(founder,id){const a=actorId(founder,'founder');const r=this.get('SELECT id,topic,locale,status,mentor,start_at,end_at,price,outcome FROM mentor_request WHERE id=? AND account=?',id,a);if(!r)throw Error('not found');return r}
 queue(operator){actorId(operator,'operator');return this.db.prepare("SELECT * FROM mentor_request WHERE status IN('requested','offered','confirmed','refund_pending') ORDER BY rowid").all()}
 offerMentor(operator,id,{mentor,startAt,endAt,price,payout}){actorId(operator,'operator');requireId(mentor);if(!positive(price)||!nonnegative(payout)||payout>price)throw Error('invalid price');const start=new Date(startAt),end=new Date(endAt);if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start||start<=new Date())throw Error('invalid time');return this.tx(()=>{const u=this.get('SELECT * FROM mentor_request WHERE id=?',id);if(!u||u.status!=='requested')throw Error('invalid transition');const s=start.toISOString(),e=end.toISOString();if(this.get("SELECT id FROM mentor_request WHERE mentor=? AND status IN('offered','confirmed') AND start_at<? AND end_at>?",mentor,e,s))throw Error('slot unavailable');this.run("UPDATE mentor_request SET status='offered',mentor=?,start_at=?,end_at=?,price=?,payout=? WHERE id=?",mentor,s,e,price,payout,id);return true})}
 confirmMentor(operator,id,{paymentRef,account,amount}){actorId(operator,'operator');requireId(paymentRef);requireId(account);return this.tx(()=>{const u=this.get('SELECT * FROM mentor_request WHERE id=?',id);if(!u||u.account!==account||u.price!==amount)throw Error('payment mismatch');if(u.status==='confirmed'&&u.payment_ref===paymentRef)return false;if(u.status!=='offered'||Date.parse(u.start_at)<=Date.now())throw Error('invalid transition');this.run("UPDATE mentor_request SET status='confirmed',payment_ref=? WHERE id=?",paymentRef,id);return true})}
 cancelMentor(founder,id){const a=actorId(founder,'founder');return this.tx(()=>{const u=this.get('SELECT * FROM mentor_request WHERE id=? AND account=?',id,a);if(!u)throw Error('not found');if(['cancelled','refund_pending','refunded'].includes(u.status))return false;if(!['requested','offered','confirmed'].includes(u.status))throw Error('invalid transition');this.run('UPDATE mentor_request SET status=? WHERE id=?',u.status==='confirmed'?'refund_pending':'cancelled',id);return true})}
 finishMentor(operator,id,outcome){actorId(operator,'operator');if(typeof outcome!=='string'||!outcome.trim()||outcome.length>500)throw Error('invalid outcome');const r=this.run("UPDATE mentor_request SET status='completed',outcome=? WHERE id=? AND status='confirmed'",outcome,id);if(!r.changes)throw Error('invalid transition')}
 recordRefund(operator,id,verifiedPaymentRef){actorId(operator,'operator');requireId(verifiedPaymentRef);const r=this.run("UPDATE mentor_request SET status='refunded' WHERE id=? AND payment_ref=? AND status='refund_pending'",id,verifiedPaymentRef);if(!r.changes)throw Error('invalid transition')}
}
export const fingerprint=(request)=>createHash('sha256').update(JSON.stringify(request)).digest('hex');
