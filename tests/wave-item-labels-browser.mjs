import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import ExcelJS from 'exceljs';
import {createQuarterPricingHarness,actor} from './helpers/quarter-pricing-harness.mjs';
const {chromium}=createRequire(import.meta.url)('/Users/kiliansternath/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=fileURLToPath(new URL('../',import.meta.url)),output=root+'outputs/wave-item-labels-2026-11-30';await mkdir(output,{recursive:true});
const h=await createQuarterPricingHarness(),origin='http://127.0.0.1:5217';
await writeFile(output+'/vite.config.mjs','export default '+JSON.stringify({root,envDir:false,define:{'import.meta.env.VITE_API_URL':JSON.stringify(h.origin+'/api')},server:{host:'127.0.0.1',port:5217,strictPort:true}})+';');
const vite=spawn(process.execPath,[root+'node_modules/vite/bin/vite.js','--config',output+'/vite.config.mjs'],{cwd:root,stdio:'pipe'});let log='',browser,page;vite.stdout.on('data',c=>log+=c);vite.stderr.on('data',c=>log+=c);
const errors=[],checks=[],blocked=[],dialogs=[];
const labels=['12.04./15.04. – Synthetic Display Aktion','18.05. – Synthetic Megapack Zusatz','20.06. – Synthetic Single Angebot'];
const editedLabels=['12.08./15.08. – Synthetic Display geändert','18.09. – Synthetic Megapack geändert','20.10. – Synthetic Single geändert'];
const api=(path,body,role='admin',method=body===undefined?'GET':'POST')=>fetch(h.origin+'/api'+path,{method,headers:{'content-type':'application/json','test-role':role},...(body===undefined?{}:{body:JSON.stringify(body)})});
const snapshot=async(wave)=>(await h.db.query('SELECT * FROM wellen_submissions WHERE welle_id=$1 ORDER BY id',[wave])).rows;
const go=(q='')=>page.goto(origin+'/tests/quarter-pricing-preview.html'+q);
const fieldNames=['Display','Kartonware','Produkt'];
// Calendar days are named like „Dienstag, 1. Dezember 2026“.
const calendarDay=n=>page.getByRole('dialog',{name:/Kalender$/}).getByRole('button',{name:new RegExp(', '+n+'\\. ')});
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/tests/quarter-pricing-preview.html')).ok)break;}catch{}if(i===99)throw Error(log);await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1360,height:1000},timezoneId:'Europe/Vienna'});
 await context.route('**/*',r=>{const u=new URL(r.request().url());if([origin,h.origin].includes(u.origin)||u.protocol==='data:')return r.continue();if(u.hostname==='fonts.googleapis.com')return r.fulfill({status:200,contentType:'text/css',body:''});blocked.push(u.origin);return r.abort();});
 page=await context.newPage();page.setDefaultTimeout(18000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());void d.dismiss();});
 await go();await page.getByRole('button',{name:'Neue synthetische Welle',exact:true}).click();
 for(const type of ['Display','Kartonware','Einzelprodukte'])await page.getByText(type,{exact:true}).click();
 await page.getByRole('button',{name:'Weiter',exact:true}).click();
 await page.getByPlaceholder('z.B. KW 48-49 oder Q4 2024').fill('Synthetic ISP Quarter Notes');
 const lastDay=new Date(new Date().getFullYear(),new Date().getMonth()+1,0).getDate();
 await page.getByPlaceholder('Start-Datum auswählen').click();await calendarDay(1).click();
 await page.getByPlaceholder('End-Datum auswählen').click();await calendarDay(lastDay).click();
 await page.getByPlaceholder('z.B. 80').fill('80');await page.getByRole('button',{name:'Märkte auswählen',exact:true}).click();await page.locator('button[class*=marketItem]').first().click();await page.getByRole('button',{name:'1 Markt bestätigen',exact:true}).click();await page.getByRole('button',{name:'Weiter',exact:true}).click();
 for(let i=0;i<3;i++){
  await page.getByRole('button',{name:/hinzufügen/}).first().click();
  const catalog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:/aus Katalog auswählen/})});await catalog.getByPlaceholder('Artikelnummer oder Name').fill('90000'+(i+1));await catalog.getByRole('button',{name:new RegExp('^90000'+(i+1)+' ·')}).click();
  const label=page.getByRole('textbox',{name:'Beschreibung / Datum '+fieldNames[i]+' 1',exact:true});assert.equal(await label.isEditable(),true);await label.fill(' ');assert.ok(await page.getByRole('button',{name:'Weiter',exact:true}).isDisabled());await label.fill(labels[i]);
  await page.locator('input[type=number]:not([readonly]):not([disabled])').fill(i===2?'60':'10');
  if(i===0){await page.getByRole('button',{name:'Katalogartikel auswählen',exact:true}).click();const picker=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:/aus Katalog auswählen/})});await picker.getByRole('button',{name:/^900001 ·/}).click();assert.equal(await label.inputValue(),labels[i]);await page.screenshot({path:output+'/admin-description.png',fullPage:true,animations:'disabled'});}
  await page.getByRole('button',{name:'Weiter',exact:true}).click();
 }
 await page.getByPlaceholder('Startdatum',{exact:true}).click();await calendarDay(1).click();await page.getByPlaceholder('Enddatum',{exact:true}).click();await calendarDay(lastDay).click();await page.getByRole('button',{name:'KWs aus Zeitspanne übernehmen',exact:true}).click();
 const createdResponse=page.waitForResponse(r=>r.url()===h.origin+'/api/wellen'&&r.request().method()==='POST');await page.getByRole('button',{name:'Welle erstellen',exact:true}).click();assert.equal((await createdResponse).status(),201);
 const created=(await h.db.query("SELECT * FROM wellen WHERE name='Synthetic ISP Quarter Notes'")).rows[0];assert.ok(created?.id);
 const getWave=async()=>{const r=await api('/wellen/'+created.id);assert.equal(r.status,200);return r.json();};
 let wave=await getWave();const itemFields=['displays','kartonwareItems','einzelproduktItems'];assert.deepEqual(itemFields.map(f=>wave[f][0].name),labels);const ids=itemFields.map(f=>wave[f][0].id);
 checks.push('actual admin wizard creates all three catalog item types with custom descriptions/date notes; reselecting the same catalog article retains the custom label');
 await go('?mode=gl&wave='+created.id);await page.getByText('Synthetic Market',{exact:true}).click();await page.getByRole('button',{name:'Weiter',exact:true}).click();
 for(let i=0;i<3;i++){const item=page.locator('[class*=itemCard]').filter({has:page.getByText(labels[i],{exact:true})});await item.getByRole('textbox').fill(i===1?'3':'2');}
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:output+'/gl-mobile-labels.png',fullPage:true,animations:'disabled'});await page.setViewportSize({width:1360,height:1000});
 const ordered=page.waitForResponse(r=>r.url().endsWith('/progress/batch')&&r.request().method()==='POST');await page.getByRole('button',{name:'Fertig',exact:true}).click();assert.equal((await ordered).status(),200);
 let bookings=await snapshot(created.id);assert.equal(bookings.length,3);assert.equal(bookings.reduce((s,r)=>s+Number(r.order_quantity)*Number(r.order_unit_price),0),348);
 checks.push('GL sees the custom dates/descriptions and orders the correct SKU/VE with server-frozen quarter prices, independent of dates in the label');
 // Add independently generated historical quarters, never production price lists.
 for(const [quarter,price,date] of [[1,90,'2026-02-11T12:00:00Z'],[2,110,'2026-05-13T12:00:00Z']]){
  await h.db.query('SELECT import_quarter_prices($1,$2,$3,$4,$5,$6)',[2026,quarter,'synthetic-history-'+quarter+'.xlsx',String(quarter).repeat(64),JSON.stringify([{department:'food',item_type:'display',artikel_nr:'900001',name:'Synthetic Display',units_per_ve:1,price_per_order:price,source_cell:'Synthetic!A1:C1'}]),actor]);
  const seeded=(await h.db.query("INSERT INTO wellen_submissions(welle_id,gebietsleiter_id,market_id,item_type,item_id,quantity,created_at) VALUES($1,$2,'test-market-0','display',$3,1,$4) RETURNING id",[created.id,actor,ids[0],date])).rows[0];
  // The INSERT guard correctly uses the actual entry quarter. Establish a
  // generated historical snapshot through the existing price-validation guard.
  const source=(await h.db.query("SELECT id FROM quarter_price_catalog WHERE year=2026 AND quarter=$1 AND catalog_key='food:display:900001'",[quarter])).rows[0];
  await h.db.query('UPDATE wellen_submissions SET price_source_id=$1,value_per_unit=$2 WHERE id=$3',[source.id,price,seeded.id]);
 }
 const before=await snapshot(created.id);assert.ok(before.some(b=>Number(b.value_per_unit)===90));assert.ok(before.some(b=>Number(b.value_per_unit)===110));
 await go('?edit='+created.id);await page.getByRole('button',{name:'Weiter',exact:true}).click();
 for(let i=0;i<3;i++){await page.getByRole('textbox',{name:'Beschreibung / Datum '+fieldNames[i]+' 1',exact:true}).fill(editedLabels[i]);await page.getByRole('button',{name:'Weiter',exact:true}).click();}
 const updatedResponse=page.waitForResponse(r=>r.url()===h.origin+'/api/wellen/'+created.id&&r.request().method()==='PUT');await page.getByRole('button',{name:'Welle aktualisieren',exact:true}).click();assert.equal((await updatedResponse).status(),200);
 wave=await getWave();assert.deepEqual(itemFields.map(f=>wave[f][0].name),editedLabels);assert.deepEqual(itemFields.map(f=>wave[f][0].id),ids);assert.deepEqual(await snapshot(created.id),before);
 await go('?edit='+created.id);await page.getByRole('button',{name:'Weiter',exact:true}).click();assert.equal(await page.getByRole('textbox',{name:'Beschreibung / Datum Display 1',exact:true}).inputValue(),editedLabels[0]);
 checks.push('editing and reopening preserves descriptions, item IDs and every original booking field, including different Q1/Q2/Q4 frozen prices');
 const exportResponse=await api('/export/custom',{datasets:['wellen_submissions'],columns:{wellen_submissions:['artikel_nr','item_name','order_quantity','order_unit','order_unit_price','price_quarter','price_status','total_value']},filters:{welleIds:[created.id]},options:{singleWaveExport:true,singleWaveId:created.id}});assert.equal(exportResponse.status,200);
 const bytes=Buffer.from(await exportResponse.arrayBuffer());await writeFile(output+'/synthetic-export.xlsx',bytes);const wb=new ExcelJS.Workbook();await wb.xlsx.load(bytes);const header=wb.worksheets[0].getRow(3).values.join(' ');assert.ok(header.includes('Art.-Nr. 900001'));for(const label of editedLabels)assert.ok(header.includes(label),label);assert.equal(wb.getWorksheet('Buchungsdetails').rowCount,6);
 checks.push('actual Excel export contains edited descriptions/date notes and article numbers while retaining all quarter-specific prices');
 for(const role of ['gl','customer','none']){const n=h.writes.length;const denied=await api('/wellen/'+created.id,{...wave,displays:[{...wave.displays[0],name:'Denied'}]},role,'PUT');assert.ok([401,403].includes(denied.status));assert.equal(h.writes.length,n);}
 for(const label of ['', 'x'.repeat(256)]){const n=h.writes.length;const invalid=await api('/wellen/'+created.id,{...wave,displays:[{...wave.displays[0],name:label}]},'admin','PUT');assert.equal(invalid.status,422);assert.equal(h.writes.length,n);}
 const forged={...wave,displays:[{...wave.displays[0],name:editedLabels[0],artikelNr:'FORGED',itemValue:0.01,catalogVeSize:999,catalogOrderPrice:0.01}],einzelproduktItems:[{...wave.einzelproduktItems[0],name:editedLabels[2],ve:999}]};assert.equal((await api('/wellen/'+created.id,forged,'admin','PUT')).status,200);wave=await getWave();assert.equal(wave.displays[0].artikelNr,'900001');assert.equal(wave.displays[0].itemValue,120);assert.equal(wave.einzelproduktItems[0].ve,6);assert.deepEqual(await snapshot(created.id),before);
 checks.push('server denies unauthorized edits and invalid labels before writes; attempted price/SKU/VE tampering cannot change catalog identity or frozen bookings');
 const duplicateBody={name:'Synthetic repeat dates',startDate:(created.start_date instanceof Date?created.start_date.toISOString().slice(0,10):String(created.start_date)),endDate:(created.end_date instanceof Date?created.end_date.toISOString().slice(0,10):String(created.end_date)),types:['display'],goalType:'percentage',goalPercentage:80,displays:[{catalogKey:'food:display:900001',name:'05.04. – Synthetic same SKU',targetNumber:10},{catalogKey:'food:display:900001',name:'19.04. – Synthetic same SKU',targetNumber:10}],kartonwareItems:[],einzelproduktItems:[],assignedMarketIds:['test-market-1'],kwDays:[]};
 const duplicateResponse=await api('/wellen',duplicateBody);assert.equal(duplicateResponse.status,201);const duplicateId=(await duplicateResponse.json()).id;const repeated=(await h.db.query('SELECT * FROM wellen_displays WHERE welle_id=$1 ORDER BY name',[duplicateId])).rows;assert.equal(repeated.length,2);assert.notEqual(repeated[0].id,repeated[1].id);assert.equal(repeated[0].artikel_nr,repeated[1].artikel_nr);
 const repeatedOrder=await api('/wellen/'+duplicateId+'/progress/batch',{gebietsleiter_id:actor,market_id:'test-market-1',submission_batch_id:crypto.randomUUID(),items:repeated.map((r,i)=>({item_type:'display',item_id:r.id,current_number:i+1}))},'gl');assert.equal(repeatedOrder.status,200);
 const repeatedBookings=await snapshot(duplicateId);assert.equal(repeatedBookings.length,2);assert.notEqual(repeatedBookings[0].item_id,repeatedBookings[1].item_id);assert.ok(repeatedBookings.every(r=>r.artikel_nr==='900001'&&Number(r.value_per_unit)===120));
 const repeatedExport=await api('/export/custom',{datasets:['wellen_submissions'],columns:{wellen_submissions:['artikel_nr','item_name','total_value']},filters:{welleIds:[duplicateId]},options:{singleWaveExport:true,singleWaveId:duplicateId}});assert.equal(repeatedExport.status,200);const repeatedWb=new ExcelJS.Workbook();await repeatedWb.xlsx.load(Buffer.from(await repeatedExport.arrayBuffer()));const repeatedHeader=repeatedWb.worksheets[0].getRow(3).values.join(' ');assert.ok(repeatedHeader.includes('05.04.'));assert.ok(repeatedHeader.includes('19.04.'));
 checks.push('same SKU appears on separate dated positions in one quarterly wave; independent order IDs and distinct export columns preserve both appointments');
 assert.deepEqual(errors,[]);assert.deepEqual(h.errors,[]);assert.deepEqual(dialogs,[]);
 await writeFile(output+'/result.json',JSON.stringify({ok:true,syntheticOnly:true,productionConnections:false,checks,errors,blocked},null,2));console.log(JSON.stringify({ok:true,checks,output}));
}catch(error){console.error('BROWSER FAILURE',error);await page?.screenshot({path:output+'/failure.png',fullPage:true});console.error(log.slice(-800));throw error;}
finally{await browser?.close();vite.kill('SIGTERM');await h.close();}
