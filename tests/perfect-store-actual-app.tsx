// This entry boots the real src/main.tsx → App → Dashboard. No replacement
// navigation, questionnaire or history UI is rendered by the preview fixture.
const nativeFetch = window.fetch.bind(window);
window.fetch = (input,init) => {
  const url = new URL(typeof input==='string'?input:input instanceof Request?input.url:String(input),location.href);
  if(url.origin!==location.origin)throw Error('Isolierte Vorschau: externe Verbindung blockiert.');
  const headers = new Headers(init?.headers); headers.set('test-role','gl');
  return nativeFetch(input,{...init,headers});
};
const params=new URLSearchParams(location.search);
if(params.has('reset')){
  const r=await fetch('/__test__/app-reset',{method:'POST'});if(!r.ok)throw Error('Testumgebung konnte nicht zurückgesetzt werden.');
  for(const key of Object.keys(localStorage))if(key==='marspets_active_visit'||key.startsWith('mars_deferred_questionnaire_v1:'))localStorage.removeItem(key);
  sessionStorage.setItem('gl_active_tab','dashboard');history.replaceState(null,'',location.pathname);
}
localStorage.setItem('mars_rover_user',JSON.stringify({id:'00000000-0000-4000-8000-000000000099',gebietsleiter_id:'00000000-0000-4000-8000-000000000099',role:'gl',username:'synthetic',firstName:'Vorschau',lastName:'GL',name:'Vorschau GL',email:'synthetic@example.invalid'}));
localStorage.setItem('mars_rover_access_token','isolated-fixture');localStorage.setItem('mars_rover_refresh_token','isolated-fixture');
const {mockDashboardData}=await import('../src/data/mockData');mockDashboardData.quickActions.openVisitsToday=1;
await import('../src/main');
export {};
