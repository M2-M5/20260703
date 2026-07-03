// ====== SUPABASE CLIENT ======
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ====== STATE ======
let currentUser = null;
let pendingEmail = null;
let deleteTargetId = null;
let allLogs = [];
let searchQuery = "";
let sortBy = "newest";

// ====== DOM HELPER ======
const $ = (id) => document.getElementById(id);

const views = {
  auth: $('authView'),
  verification: $('verificationView'),
  dashboard: $('dashboardView'),
};

const loadingOverlay = $('loadingOverlay');
const toast = $('toast');

// ====== VIEW MANAGEMENT ======
function showView(name) {
  Object.keys(views).forEach((key) => {
    views[key].classList.remove('active');
    views[key].style.display = 'none';
  });
  views[name].style.display = 'block';
  setTimeout(() => {
    views[name].classList.add('active');
  }, 50);
}

// ====== TOAST NOTIFICATIONS ======
let toastTimer = null;
function showToast(message, type = 'success') {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = 'toast ' + type;
  toast.classList.add('show');
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}

// ====== LOADING STATE ======
function setLoading(on) {
  if (on) {
    loadingOverlay.style.display = 'flex';
    setTimeout(() => loadingOverlay.classList.add('active'), 10);
  } else {
    loadingOverlay.classList.remove('active');
    setTimeout(() => loadingOverlay.style.display = 'none', 250);
  }
}

// ====== AUTH TABS ======
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    document.querySelectorAll('.auth-form').forEach((f) => f.classList.remove('active'));
    $(tab.dataset.tab + 'Form').classList.add('active');
  });
});

// ====== AUTH FUNCTIONS ======
async function signUp(email, password) {
  setLoading(true);
  try {
    const { error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
    pendingEmail = email;
    showView('verification');
    $('signupForm').reset();
    $('signupError').textContent = '';
  } catch (err) {
    $('signupError').textContent = err.message;
  } finally {
    setLoading(false);
  }
}

async function signIn(email, password) {
  setLoading(true);
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    const user = data.user;
    if (user && !user.email_confirmed_at) {
      pendingEmail = email;
      showView('verification');
      return;
    }
    currentUser = user;
    showView('dashboard');
    setupDashboardUser(user);
    loadLogs();
    $('loginForm').reset();
    $('loginError').textContent = '';
  } catch (err) {
    $('loginError').textContent = err.message;
  } finally {
    setLoading(false);
  }
}

async function signOut() {
  setLoading(true);
  try {
    await supabaseClient.auth.signOut();
    currentUser = null;
    pendingEmail = null;
    showView('auth');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(false);
  }
}

async function handleAuthCallback() {
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    showToast(error.message, 'error');
    showView('auth');
    return;
  }
  if (data.session) {
    const user = data.session.user;
    if (user.email_confirmed_at) {
      currentUser = user;
      showView('dashboard');
      setupDashboardUser(user);
      loadLogs();
    } else {
      showView('verification');
    }
  } else {
    showView('auth');
  }
}

async function resendVerification() {
  const email = pendingEmail || currentUser?.email || $('loginEmail').value;
  if (!email) {
    $('resendMsg').textContent = 'Please enter your email first.';
    $('resendMsg').className = 'form-error';
    return;
  }
  setLoading(true);
  try {
    const { error } = await supabaseClient.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
    $('resendMsg').textContent = 'Verification link sent to ' + email;
    $('resendMsg').className = 'form-success';
  } catch (err) {
    $('resendMsg').textContent = err.message;
    $('resendMsg').className = 'form-error';
  } finally {
    setLoading(false);
  }
}

async function sendPasswordReset(email) {
  setLoading(true);
  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
    if (error) throw error;
    $('forgotSuccess').textContent = 'Verification email sent! Check your inbox.';
    $('forgotError').textContent = '';
  } catch (err) {
    $('forgotError').textContent = err.message;
    $('forgotSuccess').textContent = '';
  } finally {
    setLoading(false);
  }
}

function setupDashboardUser(user) {
  $('navEmail').textContent = user.email;
  const initial = user.email ? user.email.charAt(0).toUpperCase() : 'U';
  $('userAvatar').textContent = initial;
}

// ====== CRUD: LOGS ======
async function loadLogs() {
  if (!currentUser) return;
  setLoading(true);
  try {
    const { data, error } = await supabaseClient
      .from('logs')
      .select('*')
      .eq('user_id', currentUser.id);

    if (error) throw error;

    allLogs = data || [];
    renderAndFilterLogs();
  } catch (err) {
    showToast('Failed to load logs: ' + err.message, 'error');
  } finally {
    setLoading(false);
  }
}

function renderAndFilterLogs() {
  let filtered = [...allLogs];

  // Search logic
  if (searchQuery) {
    const query = searchQuery.toLowerCase();
    filtered = filtered.filter((log) => 
      (log.title && log.title.toLowerCase().includes(query)) ||
      (log.description && log.description.toLowerCase().includes(query))
    );
  }

  // Sorting logic
  if (sortBy === 'newest') {
    filtered.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  } else if (sortBy === 'oldest') {
    filtered.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  } else if (sortBy === 'alphabetical') {
    filtered.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  }

  const list = $('logsList');
  const empty = $('emptyState');

  if (filtered.length === 0) {
    list.innerHTML = '';
    empty.style.display = 'block';
  } else {
    empty.style.display = 'none';
    list.innerHTML = filtered.map((log) => renderLogCard(log)).join('');
  }
}

function renderLogCard(log) {
  const created = new Date(log.created_at).toLocaleString();
  const updated = new Date(log.updated_at).toLocaleString();
  
  // Truncate description preview on card
  const desc = log.description
    ? log.description.length > 150
      ? log.description.slice(0, 150) + '...'
      : log.description
    : '';

  return `
    <div class="log-card" data-id="${log.id}">
      <div class="log-card-header">
        <h3 class="log-card-title">${escapeHtml(log.title)}</h3>
        <div class="log-card-actions">
          <button class="btn-transitions" data-action="transitions" data-id="${log.id}" title="View Transition Logs">History</button>
          <button class="btn-edit" data-action="edit" data-id="${log.id}" title="Edit Log">Edit</button>
          <button class="btn-delete" data-action="delete" data-id="${log.id}" title="Delete Log">Delete</button>
        </div>
      </div>
      ${desc ? `<p class="log-card-description">${escapeHtml(desc)}</p>` : ''}
      <div class="log-card-meta">
        <div class="meta-item">
          <span>📅 Created:</span> <span>${created}</span>
        </div>
        <div class="meta-item">
          <span>🔄 Updated:</span> <span>${updated}</span>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function openAddModal() {
  $('modalTitle').textContent = 'Create Log Entry';
  $('modalSaveBtn').textContent = 'Create Entry';
  $('logId').value = '';
  $('logForm').reset();
  
  const modal = $('logModal');
  modal.style.display = 'flex';
  setTimeout(() => modal.classList.add('active'), 10);
}

function openEditModal(log) {
  $('modalTitle').textContent = 'Edit Log Entry';
  $('modalSaveBtn').textContent = 'Save Changes';
  $('logId').value = log.id;
  $('logTitle').value = log.title;
  $('logDescription').value = log.description || '';
  
  const modal = $('logModal');
  modal.style.display = 'flex';
  setTimeout(() => modal.classList.add('active'), 10);
}

function closeModal() {
  const modal = $('logModal');
  modal.classList.remove('active');
  setTimeout(() => modal.style.display = 'none', 250);
}

async function saveLog(title, description, logId) {
  if (!currentUser) return;
  setLoading(true);
  try {
    if (logId) {
      // UPDATE: Fetch original, save update, log transition
      const { data: oldLog, error: fetchErr } = await supabaseClient
        .from('logs')
        .select('*')
        .eq('id', logId)
        .single();
      if (fetchErr) throw fetchErr;

      const { data: newLog, error: updateErr } = await supabaseClient
        .from('logs')
        .update({ title, description })
        .eq('id', logId)
        .select()
        .single();
      if (updateErr) throw updateErr;

      await supabaseClient.from('log_transitions').insert({
        log_id: logId,
        user_id: currentUser.id,
        action: 'update',
        previous_data: oldLog,
        new_data: newLog,
      });

      showToast('Log entry updated successfully', 'success');
    } else {
      // ADD: Insert new log, log transition
      const { data: newLog, error: insertErr } = await supabaseClient
        .from('logs')
        .insert({ user_id: currentUser.id, title, description })
        .select()
        .single();
      if (insertErr) throw insertErr;

      await supabaseClient.from('log_transitions').insert({
        log_id: newLog.id,
        user_id: currentUser.id,
        action: 'add',
        new_data: newLog,
      });

      showToast('Log entry created successfully', 'success');
    }

    closeModal();
    loadLogs();
  } catch (err) {
    showToast('Failed to save log: ' + err.message, 'error');
  } finally {
    setLoading(false);
  }
}

function openDeleteConfirm(logId) {
  deleteTargetId = logId;
  const modal = $('confirmModal');
  modal.style.display = 'flex';
  setTimeout(() => modal.classList.add('active'), 10);
}

function closeDeleteConfirm() {
  const modal = $('confirmModal');
  modal.classList.remove('active');
  setTimeout(() => {
    modal.style.display = 'none';
    deleteTargetId = null;
  }, 250);
}

async function confirmDelete() {
  if (!deleteTargetId || !currentUser) return;
  setLoading(true);
  try {
    const logId = deleteTargetId;

    const { data: oldLog, error: fetchErr } = await supabaseClient
      .from('logs')
      .select('*')
      .eq('id', logId)
      .single();
    if (fetchErr) throw fetchErr;

    const { error: deleteErr } = await supabaseClient
      .from('logs')
      .delete()
      .eq('id', logId);
    if (deleteErr) throw deleteErr;

    await supabaseClient.from('log_transitions').insert({
      log_id: logId,
      user_id: currentUser.id,
      action: 'delete',
      previous_data: oldLog,
    });

    showToast('Log entry deleted', 'success');
    closeDeleteConfirm();
    loadLogs();
  } catch (err) {
    showToast('Failed to delete log: ' + err.message, 'error');
  } finally {
    setLoading(false);
  }
}

// ====== TRANSITIONS PANEL TIMELINE ======
async function openTransitions(logId) {
  setLoading(true);
  try {
    const { data: log } = await supabaseClient
      .from('logs')
      .select('title')
      .eq('id', logId)
      .maybeSingle();

    const title = log ? log.title : 'Deleted Log Record';
    $('transitionLogTitle').textContent = `Record: ${title}`;

    const { data: transitions, error: transErr } = await supabaseClient
      .from('log_transitions')
      .select('*')
      .eq('log_id', logId)
      .order('created_at', { ascending: false });

    if (transErr) throw transErr;

    const body = $('transitionsBody');

    if (!transitions || transitions.length === 0) {
      body.innerHTML = '<div class="transitions-empty">No transition audits recorded for this item.</div>';
    } else {
      body.innerHTML = transitions.map((t) => renderTransition(t)).join('');
    }

    const panel = $('transitionPanel');
    panel.style.display = 'block';
    setTimeout(() => panel.classList.add('active'), 10);
  } catch (err) {
    showToast('Failed to load history: ' + err.message, 'error');
  } finally {
    setLoading(false);
  }
}

function renderTransition(t) {
  const time = new Date(t.created_at).toLocaleString();
  let diffHtml = '';

  if (t.action === 'add') {
    const data = t.new_data || {};
    diffHtml = `
      <div class="timeline-diff">
        <div class="diff-row">
          <span class="diff-field">Title Added</span>
          <div class="diff-single-val">${escapeHtml(data.title || '')}</div>
        </div>
        ${data.description ? `
        <div class="diff-row">
          <span class="diff-field">Description Added</span>
          <div class="diff-single-val">${escapeHtml(data.description)}</div>
        </div>` : ''}
      </div>
    `;
  } else if (t.action === 'delete') {
    const data = t.previous_data || {};
    diffHtml = `
      <div class="timeline-diff">
        <div class="diff-row">
          <span class="diff-field">Title Deleted</span>
          <div class="diff-single-val" style="text-decoration: line-through; opacity: 0.6;">${escapeHtml(data.title || '')}</div>
        </div>
        ${data.description ? `
        <div class="diff-row">
          <span class="diff-field">Description Deleted</span>
          <div class="diff-single-val" style="text-decoration: line-through; opacity: 0.6;">${escapeHtml(data.description)}</div>
        </div>` : ''}
      </div>
    `;
  } else if (t.action === 'update') {
    const prev = t.previous_data || {};
    const curr = t.new_data || {};
    const titleChanged = prev.title !== curr.title;
    const descChanged = prev.description !== curr.description;

    let changes = [];
    if (titleChanged) {
      changes.push(`
        <div class="diff-row">
          <span class="diff-field">Title Updated</span>
          <div class="diff-vals">
            <div class="diff-old">${escapeHtml(prev.title || '')}</div>
            <div class="diff-new">${escapeHtml(curr.title || '')}</div>
          </div>
        </div>
      `);
    }
    if (descChanged) {
      changes.push(`
        <div class="diff-row">
          <span class="diff-field">Description Updated</span>
          <div class="diff-vals">
            <div class="diff-old">${escapeHtml(prev.description || '')}</div>
            <div class="diff-new">${escapeHtml(curr.description || '')}</div>
          </div>
        </div>
      `);
    }

    if (changes.length === 0) {
      changes.push(`<div class="diff-single-val">Metadata or parameters updated without text content changes.</div>`);
    }
    diffHtml = `<div class="timeline-diff">${changes.join('')}</div>`;
  }

  return `
    <div class="timeline-item ${t.action}">
      <div class="timeline-marker"></div>
      <div class="timeline-content">
        <div class="timeline-header">
          <span class="timeline-badge ${t.action}">${t.action}</span>
          <span class="timeline-time">${time}</span>
        </div>
        ${diffHtml}
      </div>
    </div>
  `;
}

function closeTransitions() {
  const panel = $('transitionPanel');
  panel.classList.remove('active');
  setTimeout(() => panel.style.display = 'none', 250);
}

// ====== EVENT HANDLERS ======
// Click events on log list items
$('logsList').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;

  const logId = btn.dataset.id;
  const action = btn.dataset.action;

  if (action === 'edit') {
    setLoading(true);
    try {
      const { data, error } = await supabaseClient
        .from('logs')
        .select('*')
        .eq('id', logId)
        .single();
      if (error) throw error;
      openEditModal(data);
    } catch (err) {
      showToast('Failed to load log: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  } else if (action === 'delete') {
    openDeleteConfirm(logId);
  } else if (action === 'transitions') {
    openTransitions(logId);
  }
});

// Search & Sort Inputs
$('searchInput').addEventListener('input', (e) => {
  searchQuery = e.target.value.trim();
  renderAndFilterLogs();
});

$('sortSelect').addEventListener('change', (e) => {
  sortBy = e.target.value;
  renderAndFilterLogs();
});

// Form Submits
$('signupForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const email = $('signupEmail').value.trim();
  const password = $('signupPassword').value;
  signUp(email, password);
});

$('loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const email = $('loginEmail').value.trim();
  const password = $('loginPassword').value;
  signIn(email, password);
});

$('forgotForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const email = $('forgotEmail').value.trim();
  sendPasswordReset(email);
});

$('logForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('logTitle').value.trim();
  const description = $('logDescription').value.trim();
  const logId = $('logId').value;
  if (!title) return;
  saveLog(title, description, logId);
});

// Button Clicks
$('logoutBtn').addEventListener('click', signOut);
$('addLogBtn').addEventListener('click', openAddModal);
$('emptyStateAddBtn').addEventListener('click', openAddModal);

$('modalCloseBtn').addEventListener('click', closeModal);
$('modalCancelBtn').addEventListener('click', closeModal);
$('logModal').addEventListener('click', (e) => {
  if (e.target === $('logModal')) closeModal();
});

$('confirmDeleteBtn').addEventListener('click', confirmDelete);
$('confirmCancelBtn').addEventListener('click', closeDeleteConfirm);
$('confirmModal').addEventListener('click', (e) => {
  if (e.target === $('confirmModal')) closeDeleteConfirm();
});

$('transitionCloseBtn').addEventListener('click', closeTransitions);
$('transitionPanel').addEventListener('click', (e) => {
  if (e.target === $('transitionPanel')) closeTransitions();
});

$('goToSignInBtn').addEventListener('click', () => {
  pendingEmail = null;
  showView('auth');
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
  document.querySelectorAll('.auth-form').forEach((f) => f.classList.remove('active'));
  $('signInTabBtn').classList.add('active');
  $('loginForm').classList.add('active');
});

$('resendVerificationBtn').addEventListener('click', resendVerification);

$('forgotBtn').addEventListener('click', () => {
  document.querySelectorAll('.auth-form').forEach((f) => f.classList.remove('active'));
  $('forgotForm').classList.add('active');
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
});

$('backToLoginBtn').addEventListener('click', () => {
  document.querySelectorAll('.auth-form').forEach((f) => f.classList.remove('active'));
  $('loginForm').classList.add('active');
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
  $('signInTabBtn').classList.add('active');
  $('forgotError').textContent = '';
  $('forgotSuccess').textContent = '';
});

// ====== AUTH STATE LISTENER ======
supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_IN' && session) {
    pendingEmail = null;
    const user = session.user;
    if (user.email_confirmed_at) {
      currentUser = user;
      showView('dashboard');
      setupDashboardUser(user);
      loadLogs();
    } else {
      showView('verification');
    }
  } else if (event === 'SIGNED_OUT') {
    currentUser = null;
    pendingEmail = null;
    showView('auth');
  }
});

// ====== INITIALIZE ======
async function init() {
  setLoading(true);
  await handleAuthCallback();
  setLoading(false);
}

init();
