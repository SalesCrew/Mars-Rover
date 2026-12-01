import {readFile} from 'node:fs/promises';
import {createQuarterPricingHarness,actor,testId} from './quarter-pricing-harness.mjs';
export const ids={actor,other:testId(98),visit:testId(8100),foreignVisit:testId(8101),closedVisit:testId(8102),questionnaire:testId(8200),otherQuestionnaire:testId(8201),module:testId(8300),question:testId(8400),reason:testId(8401),number:testId(8402)};
export async function createDeferredHarness(options = {}){
 let h;
 h=await createQuarterPricingHarness({
  allowedRpcs:['defer_visit_questionnaire','save_deferred_questionnaire','abort_questionnaire_visit'],
  prepareData:async db=>{
   await db.exec(`
    CREATE TABLE fb_fragebogen(id uuid PRIMARY KEY,name text,description text,start_date date,end_date date,status text,archived bool default false,is_deleted bool default false);
    CREATE TABLE fb_fragebogen_markets(fragebogen_id uuid REFERENCES fb_fragebogen,market_id text REFERENCES markets);
    CREATE TABLE fb_modules(id uuid PRIMARY KEY,name text,description text);
    CREATE TABLE fb_fragebogen_modules(fragebogen_id uuid REFERENCES fb_fragebogen,module_id uuid REFERENCES fb_modules,order_index int);
    CREATE TABLE fb_questions(id uuid PRIMARY KEY,type text,question_text text,instruction text,options jsonb,likert_scale jsonb,matrix_config jsonb,numeric_constraints jsonb,slider_config jsonb,images jsonb,distributionsziel bool default false,qualitaetsziel bool default false);
    CREATE TABLE fb_module_questions(module_id uuid REFERENCES fb_modules,question_id uuid REFERENCES fb_questions,order_index int,required bool,local_id text);
    CREATE TABLE fb_module_rules(id uuid PRIMARY KEY,module_id uuid,trigger_local_id text,trigger_answer text,operator text,trigger_answer_max text,action text,target_local_ids text[]);
    CREATE TABLE fb_zeiterfassung_submissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),market_id text,gebietsleiter_id uuid,besuchszeit_von time,besuchszeit_bis time,kommentar text,food_prozent numeric,created_at timestamptz DEFAULT now());
    CREATE TABLE fb_responses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),fragebogen_id uuid REFERENCES fb_fragebogen,gebietsleiter_id uuid,market_id text REFERENCES markets,zeiterfassung_submission_id uuid REFERENCES fb_zeiterfassung_submissions,status text,started_at timestamptz default now(),completed_at timestamptz,UNIQUE(fragebogen_id,gebietsleiter_id,market_id));
    CREATE TABLE fb_response_answers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),response_id uuid REFERENCES fb_responses ON DELETE CASCADE,question_id uuid REFERENCES fb_questions,module_id uuid REFERENCES fb_modules,question_type text,answer_kind text,answer_text text,answer_numeric numeric,answer_boolean bool,answer_json jsonb,answer_file_url text,answered_at timestamptz default now(),created_at timestamptz default now(),updated_at timestamptz default now());
    -- Mirror the legacy reverse FK present in the production schema (schema
    -- metadata only; every row in this database is generated).
    ALTER TABLE fb_zeiterfassung_submissions ADD COLUMN response_id uuid UNIQUE REFERENCES fb_responses(id) ON DELETE CASCADE;
    ALTER TABLE fb_response_answers ADD CONSTRAINT unique_response_answer UNIQUE(response_id,question_id,module_id);
   `);
   await db.exec(await readFile(new URL('../../backend/supabase/migrations/20261201162045_perfect_store_deferred_visits.sql',import.meta.url),'utf8'));
   await db.query("UPDATE markets SET name='Musterfiliale Stadtpark',chain='SPAR',address='Musterstraße 10',postal_code='1010',city='Wien' WHERE id='test-market-0'");
   for(const [qid,name] of [[ids.questionnaire,'Perfect Store · Lokale Testwelle'],[ids.otherQuestionnaire,'Nicht zugeordneter Testfragebogen']])await db.query("INSERT INTO fb_fragebogen VALUES($1,$2,'Synthetische Daten für die lokale Vorschau',current_date-30,current_date+30,'active',false,false)",[qid,name]);
   await db.query("INSERT INTO fb_fragebogen_markets VALUES($1,'test-market-0')",[ids.questionnaire]);
   await db.query("INSERT INTO fb_modules VALUES($1,'Perfect Store','Synthetisches Testmodul')",[ids.module]);
   await db.query('INSERT INTO fb_fragebogen_modules VALUES($1,$2,0)',[ids.questionnaire,ids.module]);
   for(const [id,type,text,required,local,config] of [[ids.question,'yesno','Sind alle vereinbarten Produkte verfügbar?',true,'q1',null],[ids.reason,'open_text','Welche Produkte fehlen?',true,'q2',null],[ids.number,'open_numeric','Regalmeter (optional)',false,'q3',{min:0,max:100}]]){
    await db.query('INSERT INTO fb_questions(id,type,question_text,numeric_constraints) VALUES($1,$2,$3,$4)',[id,type,text,config]);
    await db.query('INSERT INTO fb_module_questions VALUES($1,$2,$3,$4,$5)',[ids.module,id,Number(local.slice(1)),required,local]);
   }
   await db.query("INSERT INTO fb_module_rules VALUES($1,$2,'q1','false','equals',null,'show',ARRAY['q2'])",[testId(8500),ids.module]);
   for(const [id,owner,end] of [[ids.visit,actor,null],[ids.foreignVisit,ids.other,null],[ids.closedVisit,actor,'09:00']])await db.query("INSERT INTO fb_zeiterfassung_submissions(id,market_id,gebietsleiter_id,besuchszeit_von,besuchszeit_bis) VALUES($1,'test-market-0',$2,'08:00',$3)",[id,owner,end]);
   await db.query("UPDATE fb_zeiterfassung_submissions SET created_at=now()-interval '1 day' WHERE id=$1",[ids.closedVisit]);
   await options.prepareData?.(db);
  },
  configureApp:async(app,db)=>{
   app.use((req,_res,next)=>{if(req.user&&req.headers['test-user']){req.user.id=String(req.headers['test-user']);req.user.gebietsleiter_id=String(req.headers['test-user']);}next();});
   app.get('/api/markets/:id/visit-crm',(_req,res)=>res.json({market:{id:'test-market-0',name:'Musterfiliale Stadtpark',chain:'SPAR',addressLine:'Musterstraße 10',postalCode:'1010',city:'Wien',address:'Musterstraße 10'},lastVisit:{date:null,visitComment:null,visitWindow:null,timestamp:null,label:'Kein vorheriger Besuch',actionsOnLastVisit:[]},sections:Object.fromEntries(['fragebogen','vorbesteller','vorverkauf','produkttausch','nara'].map(k=>[k,{count:0,latest:null,items:[]}]))}));
   // The unchanged time API is a narrow synthetic boundary; new questionnaire
   // APIs below are the real production router, SDK, SQL functions and tables.
   app.patch('/api/fragebogen/zeiterfassung/:id',async(req,res)=>{
    const allowed=['besuchszeit_von','besuchszeit_bis','kommentar','food_prozent'];const fields=Object.keys(req.body).filter(k=>allowed.includes(k));
    const row=(await db.query(`UPDATE fb_zeiterfassung_submissions SET ${fields.map((k,i)=>k+'=$'+(i+1)).join(',')} WHERE id=$${fields.length+1} AND gebietsleiter_id=$${fields.length+2} RETURNING *`,[...fields.map(k=>req.body[k]),req.params.id,req.user.id])).rows[0];res.status(row?200:404).json(row||{});
   });
   app.get('/__test__/state',async(_req,res)=>res.json({syntheticOnly:true,visits:(await db.query('SELECT * FROM fb_zeiterfassung_submissions ORDER BY id')).rows,responses:(await db.query('SELECT * FROM fb_responses ORDER BY id')).rows,answers:(await db.query('SELECT * FROM fb_response_answers ORDER BY id')).rows}));
   app.post('/__test__/reset',async(_req,res)=>{await db.exec('UPDATE fb_zeiterfassung_submissions SET response_id=null; DELETE FROM fb_responses');await db.query('UPDATE fb_zeiterfassung_submissions SET besuchszeit_bis=null WHERE id=$1',[ids.visit]);res.json({ok:true});});
   await options.configureApp?.(app,db);
   const {default:router}=await import('../../backend/src/routes/fragebogen.ts');app.use('/api/fragebogen',router);
  }
 });return h;
}
