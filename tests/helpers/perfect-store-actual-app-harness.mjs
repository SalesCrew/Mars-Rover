import { createDeferredHarness, ids } from './perfect-store-deferred-harness.mjs';

// App chrome and unrelated modules use generated boundary responses. The
// changed deferral/resume routes and their PostgreSQL writes remain real.
export async function createActualAppHarness() {
  let visitsRecorded = 0;
  let day;
  return createDeferredHarness({
    prepareData: async db => {
      await db.exec('DELETE FROM fb_zeiterfassung_submissions');
      await db.exec("DELETE FROM wellen_markets WHERE market_id<>'test-market-0'; DELETE FROM markets WHERE id<>'test-market-0'");
      await db.query("UPDATE markets SET name='Musterfiliale Stadtpark' WHERE id='test-market-0'");
      const now = new Date().toISOString();
      day = { id: '00000000-0000-4000-8000-000000008900', gebietsleiter_id: ids.actor,
        tracking_date: new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
        day_start_time:'08:00:00',day_end_time:null,skipped_first_fahrzeit:false,vehicle_usage:'with_car',vehicle_usage_version:1,
        vehicle_start_time:'08:00:00',km_stand_start:12345,km_stand_end:null,status:'active',created_at:now,updated_at:now,markets_visited:0 };
    },
    configureApp: async (app, db) => {
      const profile = { id:ids.actor,name:'Vorschau GL',first_name:'Vorschau',last_name:'GL',email:'synthetic@example.invalid',address:'Musterstraße 1',postal_code:'1010',city:'Wien',phone:'',profile_picture_url:'',created_at:'2026-01-01T08:00:00Z' };
      app.get('/api/gebietsleiter/:id/onboarding/produkttausch-v1',(_q,r)=>r.json({hasRead:true}));
      app.get('/api/gebietsleiter/:id/dashboard-stats',(_q,r)=>r.json({yearTotal:0,percentageChange:0,vorverkaufCount:0,vorbestellungCount:0,marketsVisited:visitsRecorded,totalMarkets:1}));
      app.get('/api/gebietsleiter/:id/suggested-markets',(_q,r)=>r.json([{marketId:'test-market-0',name:'Musterfiliale Stadtpark',address:'Musterstraße 10, 1010 Wien',visits:{current:visitsRecorded,required:12},status:'behind',lastVisitWeeks:4,priorityReason:'Testmarkt für Perfect Store',priorityScore:100}]));
      app.get('/api/gebietsleiter/:id/profile-stats',(_q,r)=>r.json({monthlyVisits:visitsRecorded,totalMarkets:1,sellInSuccessRate:0,monthChangePercent:0,sellInChangePercent:0,mostVisitedMarket:null,topMarkets:[]}));
      app.get('/api/gebietsleiter/:id',(_q,r)=>r.json(profile));
      app.get('/api/wochen-check/:id',(_q,r)=>r.json({confirmed:true}));
      app.get(['/api/vorverkauf','/api/vorverkauf/pending/:id','/api/wellen/dashboard/waves'],(_q,r)=>r.json([]));
      app.get('/api/fragebogen/day-tracking/pending-closure/:id',(_q,r)=>r.json(null));
      app.get('/api/fragebogen/day-tracking/status/:id',(_q,r)=>r.json(day));
      app.get('/api/fragebogen/day-tracking/:id/:date/summary',async(_q,r)=>r.json({dayTracking:day,marketVisits:(await db.query('SELECT * FROM fb_zeiterfassung_submissions WHERE gebietsleiter_id=$1',[ids.actor])).rows,lastEntry:{source:'day_start',label:'Arbeitsbeginn',time:'08:00:00',date:day.tracking_date},totalFahrzeit:'00:00:00',totalBesuchszeit:'00:00:00',totalUnterbrechung:'00:00:00',totalArbeitszeit:'00:00:00',marketsVisited:visitsRecorded}));
      app.post('/api/fragebogen/zeiterfassung',async(q,r)=>{
        if(q.user?.id!==ids.actor||q.body.market_id!=='test-market-0')return r.status(403).json({error:'Nur der generierte Vorschau-GL ist zugelassen.'});
        const row=(await db.query('INSERT INTO fb_zeiterfassung_submissions(market_id,gebietsleiter_id,besuchszeit_von,besuchszeit_bis) VALUES($1,$2,$3,$4) RETURNING *',[q.body.market_id,ids.actor,q.body.besuchszeit_von,q.body.besuchszeit_bis||null])).rows[0];r.json(row);
      });
      app.post('/api/markets/:id/visit',(_q,r)=>{visitsRecorded=1;r.json({incremented:true,current_visits:visitsRecorded});});
      const full = async () => {
        const f=(await db.query('SELECT * FROM fb_fragebogen WHERE id=$1',[ids.questionnaire])).rows[0];
        const m=(await db.query('SELECT * FROM fb_modules WHERE id=$1',[ids.module])).rows[0];
        const questions=(await db.query('SELECT mq.*,to_jsonb(q) AS question FROM fb_module_questions mq JOIN fb_questions q ON q.id=mq.question_id WHERE mq.module_id=$1 ORDER BY mq.order_index',[ids.module])).rows;
        const rules=(await db.query('SELECT * FROM fb_module_rules WHERE module_id=$1',[ids.module])).rows;
        return {...f,market_ids:['test-market-0'],modules:[{id:ids.module,order_index:0,module:{...m,questions,rules}}]};
      };
      app.get('/api/fragebogen/fragebogen',async(_q,r)=>r.json([await full()]));
      app.get('/api/fragebogen/fragebogen/status/gl/:id',async(_q,r)=>{
        const f=await full();const completed=(await db.query("SELECT id,completed_at FROM fb_responses WHERE fragebogen_id=$1 AND status='completed'",[ids.questionnaire])).rows[0];
        r.json({fragebogen:[{id:f.id,name:f.name,startDate:f.start_date,endDate:f.end_date,status:'active'}],markets:[{id:'test-market-0',name:'Musterfiliale Stadtpark',chain:'SPAR',address:'Musterstraße 10',postalCode:'1010',city:'Wien',statuses:[{fragebogenId:f.id,completed:!!completed,completedAt:completed?.completed_at,responseId:completed?.id}]}]});
      });
      app.get('/api/fragebogen/fragebogen/:id',async(_q,r)=>r.json(await full()));
      app.get('/__test__/app-state',async(_q,r)=>r.json({syntheticOnly:true,day,visitsRecorded,visits:(await db.query('SELECT * FROM fb_zeiterfassung_submissions ORDER BY id')).rows,responses:(await db.query('SELECT * FROM fb_responses ORDER BY id')).rows,answers:(await db.query('SELECT * FROM fb_response_answers ORDER BY id')).rows}));
      app.post('/__test__/app-reset',async(_q,r)=>{await db.exec('TRUNCATE fb_response_visit_context,fb_response_answers,fb_responses,fb_zeiterfassung_submissions');visitsRecorded=0;r.json({ok:true});});
    }
  });
}
