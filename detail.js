(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));

  const page = document.body.dataset.detailPage;
  let currentUser = null;
  let detail = null;
  let allClients = [];

  function fmtDate(value, withTime = false) {
    if (!value) return '—';
    const d = new Date(value);
    if (!Number.isFinite(d.getTime())) return '—';
    return withTime
      ? d.toLocaleString('en-MY', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })
      : d.toLocaleDateString('en-MY', { day:'2-digit', month:'short', year:'numeric' });
  }

  function money(value) {
    const n = Number(value || 0);
    return `$${n.toFixed(2)}`;
  }

  function statusPill(active) {
    return `<span class="status-pill ${active ? 'active' : 'disabled'}">${active ? 'ACTIVE' : 'DISABLED'}</span>`;
  }

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials:'same-origin',
      headers:{ Accept:'application/json', ...(options.body ? {'Content-Type':'application/json'} : {}), ...(options.headers || {}) },
      ...options
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 && body.code !== 'ADMIN_REAUTH_REQUIRED') {
      window.location.replace('/login');
      throw new Error('SESSION_EXPIRED');
    }
    if (!response.ok) {
      const error = new Error(body.error || `HTTP ${response.status}`);
      error.fields=body.fields;
      throw error;
    }
    return body;
  }

  async function loadUser() {
    const body = await api('/auth/me');
    currentUser = body.user;
  }

  function currentId() {
    return window.location.pathname.split('/').filter(Boolean).pop() || '';
  }

  function renderIbClients(list) {
    const tbody = byId('detailClientTable');
    if (!tbody) return;
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="mg-loading">Belum ada client di bawah IB ini.</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(client => `<tr>
      <td><a class="table-link" href="/admin/client/${encodeURIComponent(client.id)}"><strong>${esc(client.displayName)}</strong><small>${esc(client.email)}</small></a>
      <a class="table-action client-password-shortcut" href="/admin/client/${encodeURIComponent(client.id)}#adminClientPasswordForm">Reset kata laluan</a></td>
      <td><strong>${esc(client.phone || '—')}</strong><small>${esc(fmtDate(client.lastLoginAt, true))}</small></td>
      <td><span class="link-code">${esc(client.id.slice(0,8))}</span></td>
      <td>${esc(fmtDate(client.createdAt))}</td>
      <td>${statusPill(client.status === 'active')}</td>
      <td><a class="table-action mg-link-btn" href="/admin/client/${encodeURIComponent(client.id)}">OPEN</a></td>
    </tr>`).join('');
  }

  async function loadIbDetail() {
    if (currentUser?.role !== 'admin') {
      window.location.replace(currentUser?.role === 'ib' ? '/ib' : '/app');
      return;
    }
    const code = currentId().toLowerCase();
    const body = await api(`/api/admin/ibs/${encodeURIComponent(code)}`);
    detail = body;
    allClients = body.clients || [];
    const ref = body.referrer || {};
    byId('detailTitle').textContent = `${ref.displayName || 'IB'} — Detail`;
    byId('ibName').textContent = ref.displayName || 'IB';
    byId('ibDescription').textContent = `Partner code ${String(ref.code || '').toUpperCase()} • ${allClients.length} client assigned`;
    byId('ibCodeTag').textContent = `CODE ${String(ref.code || '').toUpperCase()}`;
    byId('ibStatusTag').textContent = ref.active ? 'STATUS ACTIVE' : 'STATUS DISABLED';
    byId('ibClientCount').textContent = `${allClients.length} CLIENT`;
    const link = `${window.location.origin}/u/${encodeURIComponent(ref.code || '')}`;
    byId('ibReferralLink').textContent = link;
    byId('ibAccessText').textContent = ref.active ? 'IB Login Active' : 'IB Login Disabled';
    const button = byId('toggleIbStatus');
    if (ref.code === 'nazir') {
      button.textContent = 'SYSTEM OWNER';
      button.className = 'table-action good';
      button.disabled = true;
      button.dataset.referrerId = '';
      button.dataset.active = 'true';
    } else if (ref.ownerManagedAccess) {
      button.textContent = 'SYSTEM OWNER SAHAJA';
      button.disabled = true;
      button.dataset.referrerId = '';
    } else {
      button.textContent = ref.active ? 'DISABLE IB' : 'ACTIVATE IB';
      button.className = `table-action ${ref.active ? 'danger' : 'good'}`;
      button.disabled = false;
      button.dataset.referrerId = ref.id || '';
      button.dataset.active = ref.active ? 'false' : 'true';
    }
    const canResetIb = !!ref.userId && ref.code !== 'nazir' && !ref.ownerManagedAccess;
    byId('ibPasswordShortcut').hidden = !canResetIb;
    byId('ibPasswordPanel').classList.toggle('hidden', !canResetIb);
    if (canResetIb && window.location.hash === '#adminClientPasswordForm') byId('adminNewClientPassword').focus();
    renderIbClients(allClients);
  }

  function renderTrading(trading) {
    const available = trading?.available === true;
    const control = trading?.control || {};
    const conn = trading?.connection || {};
    const mt5 = trading?.mt5 || {};
    const settings = trading?.settings || null;
    const summary = trading?.summary || {};

    byId('tradeState').textContent = available ? (control.effectiveState || 'STOPPED') : 'UNAVAILABLE';
    byId('tradeConnection').textContent = available
      ? (conn.label || conn.state || 'NOT CONNECTED')
      : 'Auto Trade status unavailable';
    byId('mt5Status').textContent = mt5.status || 'NOT CONNECTED';
    byId('mt5Account').textContent = mt5.accountMask || '—';
    byId('mt5Server').textContent = mt5.serverMask || '—';
    byId('mt5Connection').textContent = conn.connected ? 'CONNECTED' : (conn.state || 'NOT CONNECTED');

    byId('tradeSettingsState').textContent = settings ? 'Configured' : 'Not configured';
    byId('tradeCapital').textContent = settings?.capitalUsd != null ? money(settings.capitalUsd) : '—';
    byId('tradeLot').textContent = settings?.lotPerLayer != null ? String(settings.lotPerLayer) : '—';
    byId('tradeLayers').textContent = settings?.layers != null ? String(settings.layers) : '—';
    byId('openPositions').textContent = `${Number(summary.openPositions || 0)} Open`;
    byId('totalVolume').textContent = String(Number(summary.totalVolume || 0));
    byId('floatingProfit').textContent = money(summary.floatingProfitUsd || 0);
    byId('tradeMode').textContent = trading?.mode || 'DEMO';
  }

  async function loadClientDetail() {
    const id = currentId();
    const adminView = window.location.pathname.startsWith('/admin/client/');
    const ibView = window.location.pathname.startsWith('/ib/client/');
    if (adminView && currentUser?.role !== 'admin') {
      window.location.replace(currentUser?.role === 'ib' ? '/ib' : '/app');
      return;
    }
    if (ibView && currentUser?.role !== 'ib' && currentUser?.ibPartnerAccess !== true) {
      window.location.replace(currentUser?.role === 'admin' ? '/admin' : '/app');
      return;
    }

    const scope = adminView ? 'admin' : 'ib';
    const body = await api(`/api/${scope}/clients/${encodeURIComponent(id)}`);
    detail = body;
    const client = body.client || {};

    if (ibView) {
      byId('sideHome').href = '/ib';
      byId('sideRole').textContent = 'IB PARTNER';
      byId('navDashboard').href = '/ib';
      byId('navClients').href = '/ib#clients';
      byId('backButton').href = '/ib';
      byId('scopeLabel').textContent = 'OWN CLIENT ONLY';
      byId('adminIbControl')?.classList.add('hidden');
      const canReset = !window.ZenCoreDemoLocation && ['active','disabled','expired'].includes(client.status);
      byId('adminClientSettings').classList.toggle('hidden', !canReset);
      byId('adminClientProfileForm').hidden = true;
      byId('clientSettingsGrid').classList.add('password-only');
      byId('clientSettingsKicker').textContent = 'IB PARTNER';
      byId('clientSettingsTitle').textContent = 'Tetapkan semula kata laluan pengguna';
      byId('clientSettingsDescription').textContent = 'Sahkan kata laluan akaun IB anda untuk menetapkan semula kata laluan pengguna dalam kumpulan anda.';
      byId('resetActorPasswordLabel').textContent = 'Kata laluan akaun IB anda';
    } else {
      byId('backButton').href = '/admin#clients';
      byId('scopeLabel').textContent = 'GLOBAL ADMIN VIEW';
      byId('adminIbControl')?.classList.remove('hidden');
      byId('adminClientSettings')?.classList.remove('hidden');
      try {
        const adminOverview = await api('/api/admin/overview');
        const ibs = Array.isArray(adminOverview.ibs) ? adminOverview.ibs : [];
        const select = byId('adminIbSelect');
        if (select) {
          select.innerHTML = ibs.map(item =>
            `<option value="${esc(item.code)}" ${String(item.code) === String(client.ibCode || 'nazir') ? 'selected' : ''}>${esc(item.displayName)} (${esc(String(item.code).toUpperCase())})${item.active ? '' : ' • DISABLED'}</option>`
          ).join('');
        }
        const promoteName = byId('promoteIbName');
        if (promoteName && !promoteName.value) promoteName.value = client.displayName || '';
      } catch (error) {
        const status = byId('adminIbStatus');
        if (status) {
          status.className = 'mg-form-status error';
          status.textContent = error.message;
        }
      }
    }

    byId('detailTitle').textContent = `${client.displayName || 'Client'} — Detail`;
    byId('clientName').textContent = client.displayName || 'Client';
    byId('clientEmail').textContent = client.email || '—';
    byId('clientPasswordShortcut').hidden = byId('adminClientSettings').classList.contains('hidden');
    byId('clientStatusTag').textContent = `STATUS ${String(client.status || '').toUpperCase()}`;
    byId('clientIbTag').textContent = `IB ${String(client.ibCode || 'nazir').toUpperCase()}`;
    byId('clientPhone').textContent = client.phone || '—';
    if(byId('adminClientIcRow'))byId('adminClientIcRow').hidden=!adminView;
    if(byId('clientIdentityNumber'))byId('clientIdentityNumber').textContent=adminView?(client.identityNumber || 'Belum direkodkan'):'';

    byId('clientCreated').textContent = fmtDate(client.createdAt, true);
    byId('clientLastLogin').textContent = fmtDate(client.lastLoginAt, true);
    byId('clientIbName').textContent = client.ibName || 'Nazir (Admin)';
    byId('clientIbCode').textContent = adminView
      ? `Code: ${String(client.ibCode || 'nazir').toUpperCase()} • admin boleh pindahkan assignment`
      : `Code: ${String(client.ibCode || 'nazir').toUpperCase()} • assignment dikunci untuk client/IB`;
    byId('clientAccessText').textContent = (client.accessExpired?'EXPIRED • Hubungi Admin':client.status==='active'?'Login Active':'Login Disabled')+(client.accessExpiresAt?' • Tamat: '+new Date(client.accessExpiresAt).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur',hour12:false}):'');

    if (adminView) {
      if (byId('adminClientName')) byId('adminClientName').value = client.displayName || '';
      if (byId('adminClientEmail')) byId('adminClientEmail').value = client.email || '';
      if (byId('adminClientPhone')) byId('adminClientPhone').value = client.phone || '';
      if (byId('adminClientIdentity')) {
        byId('adminClientIdentity').value = client.identityNumber || '';
      }
    }

    const button = byId('toggleClientStatus');
    button.textContent = client.status === 'active' ? 'DISABLE CLIENT' : 'AKTIFKAN 14 HARI';
    button.className = `table-action ${client.status === 'active' ? 'danger' : 'good'}`;
    button.dataset.active = client.status === 'active' ? 'false' : 'true';
    button.dataset.clientId = client.id || '';
    button.dataset.scope = scope;
    button.disabled=!adminView&&client.accessExpired===true;
    if(button.disabled)button.textContent='HANYA ADMIN BOLEH AKTIFKAN';

    renderTrading(body.trading);
    if (window.location.hash === '#adminClientPasswordForm' && !byId('adminClientSettings').classList.contains('hidden')) {
      byId('adminNewClientPassword').focus();
    }
  }

  byId('detailSearch')?.addEventListener('input', () => {
    const q = String(byId('detailSearch').value || '').trim().toLowerCase();
    const filtered = !q ? allClients : allClients.filter(client =>
      [client.displayName, client.email, client.phone, client.icMasked]
        .some(value => String(value || '').toLowerCase().includes(q))
    );
    renderIbClients(filtered);
  });

  byId('copyIbLink')?.addEventListener('click', async () => {
    const value = byId('ibReferralLink')?.textContent || '';
    if (!value || value === '—') return;
    try {
      await navigator.clipboard.writeText(value);
      byId('copyIbLink').textContent = 'COPIED';
      setTimeout(() => { byId('copyIbLink').textContent = 'COPY LINK'; }, 1200);
    } catch (_) {
      window.prompt('Copy registration link:', value);
    }
  });

  byId('toggleIbStatus')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    const id = button.dataset.referrerId;
    if (!id) return;
    button.disabled = true;
    try {
      await api(`/api/admin/ibs/${encodeURIComponent(id)}/status`, {
        method:'PATCH',
        body:JSON.stringify({ active: button.dataset.active === 'true' })
      });
      await loadIbDetail();
    } catch (error) {
      window.alert(error.message);
    } finally {
      button.disabled = false;
    }
  });

  byId('adminClientProfileForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (currentUser?.role !== 'admin' || !detail?.client?.id) return;
    const button = byId('saveAdminClientProfile');
    const status = byId('adminClientProfileStatus');
    button.disabled = true;
    status.className = 'mg-form-status';
    status.textContent = 'Saving client info...';
    try {
      const body = await api(`/api/admin/clients/${encodeURIComponent(detail.client.id)}/profile`, {
        method:'PATCH',
        body:JSON.stringify({
          displayName: byId('adminClientName').value,
          email: byId('adminClientEmail').value,
          phone: byId('adminClientPhone').value,
          adminPassword: byId('adminProfilePassword').value
        })
      });
      detail.client = body.client;
      byId('adminProfilePassword').value = '';
      status.className = 'mg-form-status success';
      status.textContent = 'Maklumat client berjaya dikemaskini.';
      await loadClientDetail();
    } catch (error) {
      status.className = 'mg-form-status error';
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  byId('adminClientPasswordForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const ibAccount=page==='ib';
    const ibView=window.location.pathname.startsWith('/ib/client/');
    const client=detail?.client,ref=detail?.referrer;
    const allowed=ibAccount?currentUser?.role==='admin'&&ref?.userId&&ref.code!=='nazir'&&!ref.ownerManagedAccess:
      client?.id&&(ibView?!window.ZenCoreDemoLocation&&(currentUser?.role==='ib'||currentUser?.ibPartnerAccess===true):currentUser?.role==='admin');
    if(!allowed)return;
    const endpoint=ibAccount?`/api/admin/ibs/${encodeURIComponent(ref.code)}/password`:
      `/api/${ibView?'ib':'admin'}/clients/${encodeURIComponent(client.id)}/password`;
    const button=byId('resetClientPassword'),status=byId('adminClientPasswordStatus');
    if(button.disabled)return;
    const myPassword=byId('adminResetPassword'),change=byId('adminNewClientPassword');
    const confirm=byId('adminConfirmClientPassword'),confirmed=byId('confirmPasswordReset');
    const newPassword=change.value,confirmPassword=confirm.value;
    const invalid=newPassword.length<10||newPassword.length>128||!/[a-z]/i.test(newPassword)||!/\d/.test(newPassword)
      ? [change,'Kata laluan baharu mesti 10 hingga 128 aksara dan mengandungi huruf serta nombor.']
      :newPassword!==confirmPassword?[confirm,'Pengesahan kata laluan tidak sepadan.']
      :!myPassword.value?[myPassword,ibView?'Masukkan kata laluan akaun IB anda.':'Masukkan kata laluan Admin anda.']
      :!confirmed.checked?[confirmed,'Tandakan kotak pengesahan sebelum reset.']:null;
    if(invalid){
      status.className='mg-form-status error';
      status.textContent=invalid[1];
      invalid[0].focus();
      return;
    }
    button.disabled = true;
    status.className = 'mg-form-status';
    status.textContent = 'Sedang menetapkan semula kata laluan…';
    try {
      const body = await api(endpoint, {
        method:'POST',
        body:JSON.stringify({
          [ibView ? 'ibPassword' : 'adminPassword']: myPassword.value,
          newPassword,
          confirmPassword
        })
      });
      form.reset();
      status.className = 'mg-form-status success';
      status.textContent = body.message || 'Kata laluan pengguna berjaya ditetapkan semula.';
    } catch (error) {
      status.className = 'mg-form-status error';
      status.textContent = error.fields?.newPassword || error.fields?.confirmPassword || error.message;
    } finally {
      myPassword.value = '';
      button.disabled = false;
    }
  });

  byId('moveClientIb')?.addEventListener('click', async () => {
    if (currentUser?.role !== 'admin' || !detail?.client?.id) return;
    const code = String(byId('adminIbSelect')?.value || '').trim().toLowerCase();
    if (!code) return;
    const current = String(detail.client.ibCode || 'nazir').toLowerCase();
    const status = byId('adminIbStatus');
    if (code === current) {
      if (status) {
        status.className = 'mg-form-status';
        status.textContent = 'Client sudah berada di bawah IB ini.';
      }
      return;
    }
    if (!window.confirm(`Pindahkan ${detail.client.displayName} dari ${current.toUpperCase()} ke ${code.toUpperCase()}?`)) return;
    const button = byId('moveClientIb');
    button.disabled = true;
    if (status) {
      status.className = 'mg-form-status';
      status.textContent = 'Memindahkan client...';
    }
    try {
      const body = await api(`/api/admin/clients/${encodeURIComponent(detail.client.id)}/ib`, {
        method:'PATCH',
        body:JSON.stringify({ ibCode: code })
      });
      detail.client = body.client;
      if (status) {
        status.className = 'mg-form-status success';
        status.textContent = `Client dipindahkan ke ${body.referrer.displayName} (${String(body.referrer.code).toUpperCase()}).`;
      }
      await loadClientDetail();
    } catch (error) {
      if (status) {
        status.className = 'mg-form-status error';
        status.textContent = error.message;
      }
    } finally {
      button.disabled = false;
    }
  });

  byId('promoteClientIb')?.addEventListener('click', async () => {
    if (currentUser?.role !== 'admin' || !detail?.client?.id) return;
    const code = String(byId('promoteIbCode')?.value || '').trim().toLowerCase();
    const displayName = String(byId('promoteIbName')?.value || '').trim();
    const status = byId('adminIbStatus');
    if (!code) {
      if (status) {
        status.className = 'mg-form-status error';
        status.textContent = 'Masukkan kod IB baru.';
      }
      return;
    }
    if (!window.confirm(`Tukar ${detail.client.displayName} daripada CLIENT kepada IB ${code.toUpperCase()}? Akaun ini tidak lagi berada dalam senarai client.`)) return;
    const button = byId('promoteClientIb');
    button.disabled = true;
    if (status) {
      status.className = 'mg-form-status';
      status.textContent = 'Menukar client kepada IB...';
    }
    try {
      const body = await api(`/api/admin/clients/${encodeURIComponent(detail.client.id)}/promote-ib`, {
        method:'POST',
        body:JSON.stringify({ code, displayName })
      });
      const link = `${window.location.origin}/u/${encodeURIComponent(body.referrer.code)}`;
      try { await navigator.clipboard.writeText(link); } catch (_) {}
      window.location.replace(`/admin/ib/${encodeURIComponent(body.referrer.code)}`);
    } catch (error) {
      if (status) {
        status.className = 'mg-form-status error';
        status.textContent = error.message;
      }
      button.disabled = false;
    }
  });

  byId('toggleClientStatus')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    const id = button.dataset.clientId;
    const scope = button.dataset.scope;
    if (!id || !scope) return;
    button.disabled = true;
    try {
      await api(`/api/${scope}/clients/${encodeURIComponent(id)}/status`, {
        method:'PATCH',
        body:JSON.stringify({ active: button.dataset.active === 'true' })
      });
      await loadClientDetail();
    } catch (error) {
      window.alert(error.message);
    } finally {
      button.disabled = false;
    }
  });

  byId('logoutButton')?.addEventListener('click', async () => {
    try {
      await fetch('/auth/logout', { method:'POST', credentials:'same-origin', headers:{Accept:'application/json'} });
    } finally {
      window.location.replace('/login');
    }
  });

  (async () => {
    try {
      await loadUser();
      if (page === 'ib') await loadIbDetail();
      else await loadClientDetail();
    } catch (error) {
      if (error.message !== 'SESSION_EXPIRED') {
        window.alert(error.message);
      }
    }
  })();
})();