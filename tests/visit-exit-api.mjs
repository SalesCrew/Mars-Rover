import assert from 'node:assert/strict';
import {createDeferredHarness,ids} from './helpers/perfect-store-deferred-harness.mjs';
const h=await createDeferredHarness(),checks=[];
const call=(path,body,role='gl',owner=ids.actor,method='POST')=>fetch(h.origin+'/api/fragebogen'+path,{method,headers:{'content-type':'application/json','test-role':role,'test-user':owner},body:JSON.stringify(body)});
const snapshot=async()=>Object.fromEntries(await Promise.all(['fb_responses','fb_response_answers','fb_response_visit_context','fb_zeiterfassung_submissions'].map(async t=>[t,(await h.db.query('SELECT * FROM '+t+' ORDER BY 1')).rows])));
const abort=(body,role='gl',owner=ids.actor)=>call('/responses/abort-visit',body,role,owner);
try{
 const original=await snapshot(),body={visit_id:ids.visit,market_id:'test-market-0',response_ids:[]};
 for(const role of ['none','customer','admin'])assert.ok([401,403].includes((await abort(body,role)).status));
 assert.equal((await abort({...body,visit_id:ids.foreignVisit})).status,403);
 assert.equal((await abort({...body,market_id:'unrelated-market'})).status,403);
 assert.deepEqual(await snapshot(),original);checks.push('only the authenticated GL can delete their own exact market visit');
 const created=await call('/responses/defer',{visit_id:ids.visit,fragebogen_id:ids.questionnaire});assert.equal(created.status,200);const rid=(await created.json()).response_id;
 await h.db.query('UPDATE fb_zeiterfassung_submissions SET response_id=$1 WHERE id=$2',[rid,ids.visit]);
 const history=await fetch(h.origin+'/api/fragebogen/responses/deferred',{headers:{'test-role':'gl'}}).then(r=>r.json());
 assert.equal((await call('/responses/deferred/'+rid,{answers:[{module_id:ids.module,question_id:ids.question,answer_boolean:true}],complete:false,answer_token:history[0].deferred.answerToken},'gl',ids.actor,'PUT')).status,200);
 const before=await snapshot();
 await h.db.exec("CREATE FUNCTION reject_test_visit_delete() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'Synthetic delete failure' USING ERRCODE='22023'; END$$; CREATE TRIGGER reject_test_visit_delete BEFORE DELETE ON fb_zeiterfassung_submissions FOR EACH ROW EXECUTE FUNCTION reject_test_visit_delete()");
 assert.equal((await abort({...body,response_ids:[rid]})).status,422);assert.deepEqual(await snapshot(),before);
 await h.db.exec('DROP TRIGGER reject_test_visit_delete ON fb_zeiterfassung_submissions; DROP FUNCTION reject_test_visit_delete()');
 checks.push('a failure deleting time data rolls back answer, response and proof deletion together');
 assert.equal((await abort({...body,response_ids:[rid]})).status,200);const after=await snapshot();assert.equal(after.fb_responses.length,0);assert.equal(after.fb_response_answers.length,0);assert.equal(after.fb_response_visit_context.length,0);assert.deepEqual(after.fb_zeiterfassung_submissions,before.fb_zeiterfassung_submissions.filter(v=>v.id!==ids.visit));
 assert.equal((await abort({...body,response_ids:[rid]})).status,200);assert.deepEqual(await snapshot(),after);checks.push('explicit delete removes responses, answers, context and start/end row; repeats are idempotent and other visits remain unchanged');
 const unlinked=await call('/responses',{fragebogen_id:ids.questionnaire,market_id:'test-market-0',gebietsleiter_id:ids.actor});assert.equal(unlinked.status,201);const run=await unlinked.json();assert.equal((await abort({visit_id:null,market_id:'test-market-0',response_ids:[run.id]})).status,200);assert.deepEqual(await snapshot(),after);checks.push('delete before starting the timer clears only the unlinked draft and never creates time data');
 await h.db.query("INSERT INTO fb_responses(id,fragebogen_id,gebietsleiter_id,market_id,status) VALUES($1,$2,$3,'test-market-0','completed')",[rid,ids.questionnaire,ids.actor]);const completed=await snapshot();assert.equal((await abort({visit_id:null,market_id:'test-market-0',response_ids:[rid]})).status,422);assert.deepEqual(await snapshot(),completed);checks.push('completed responses remain protected without partial deletion');
 await h.db.query('UPDATE fb_zeiterfassung_submissions SET response_id=$1 WHERE id=$2',[rid,ids.closedVisit]);
 const legacyCompleted=await snapshot();assert.equal((await abort({visit_id:ids.closedVisit,market_id:'test-market-0',response_ids:[]})).status,422);assert.deepEqual(await snapshot(),legacyCompleted);checks.push('a completed response linked only by the legacy time-row FK also prevents deleting its visit');
 await h.db.query('UPDATE fb_zeiterfassung_submissions SET response_id=$1 WHERE id=$2',[rid,ids.closedVisit]);
 const reverseOnly=await snapshot();
 assert.equal((await abort({visit_id:ids.closedVisit,market_id:'test-market-0',response_ids:[]})).status,422);
 assert.deepEqual(await snapshot(),reverseOnly);
 checks.push('the legacy reverse time-to-response FK also protects completed responses when the client omits their IDs');
 for(const role of ['anon','authenticated']){await h.db.exec('SET ROLE '+role);try{await assert.rejects(h.db.query('SELECT abort_questionnaire_visit($1,$2,$3,$4)',[null,ids.actor,'test-market-0','[]']),/permission denied/);}finally{await h.db.exec('RESET ROLE');}}
 assert.deepEqual(h.errors,[]);checks.push('client database roles cannot call the deletion function');console.log(JSON.stringify({ok:true,syntheticOnly:true,productionConnections:false,checks}));
}finally{await h.close();}
