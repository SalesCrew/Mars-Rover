import React from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from '../src/contexts/AuthContext';
import { AdminAccessProvider } from '../src/contexts/AdminAccessContext';
import { Dashboard } from '../src/components/gl/Dashboard';
import { ZeiterfassungPage } from '../src/components/admin/ZeiterfassungPage';
import { mockDashboardData } from '../src/data/mockData';
import '../src/index.css';
import '../src/styles/design-system.css';

// Isolated preview: the real GL dashboard or the real admin Zeiterfassung page,
// talking only to the local synthetic test API.
const params = new URLSearchParams(location.search);
const token = params.get('token')!;
const actor = params.get('actor')!;
const admin = params.get('role') === 'admin';
localStorage.setItem('mars_rover_user', JSON.stringify(admin
  ? { id: actor, role: 'admin', username: 'synthetic-admin', firstName: 'Alex', lastName: 'Admin', email: 'admin@example.test' }
  : { id: actor, gebietsleiter_id: actor, role: 'gl', username: 'synthetic', firstName: 'Robin', lastName: 'Gebietsleiter', email: 'gl@example.test' }));
localStorage.setItem('mars_rover_access_token', token);
localStorage.setItem('mars_rover_refresh_token', 'isolated-fixture');
const actualFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof Request ? input.url : String(input), location.href);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw Error('Fixture blocks external requests');
  const headers = new Headers(init?.headers);
  headers.set('Authorization', 'Bearer ' + token);
  return actualFetch(input, { ...init, headers });
};
const data = { ...mockDashboardData, user: { ...mockDashboardData.user, avatar: '' } };
createRoot(document.getElementById('root')!).render(<AuthProvider><AdminAccessProvider>
  {admin ? <div style={{ padding: 24 }}><ZeiterfassungPage viewMode="profile" /></div> : <Dashboard data={data} />}
</AdminAccessProvider></AuthProvider>);
