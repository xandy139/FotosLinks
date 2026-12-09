(() => {
  const state = {
    user: null,
    baseUrl: '',
    storage: '',
    links: [],
    search: '',
  };

  const loginView = document.getElementById('login-view');
  const appView = document.getElementById('app-view');
  const loginForm = document.getElementById('login-form');
  const loginUsername = document.getElementById('login-username');
  const loginPassword = document.getElementById('login-password');
  const loginError = document.getElementById('login-error');
  const loginSubmit = document.getElementById('login-submit');

  const currentUserEl = document.getElementById('current-user');
  const storagePill = document.getElementById('storage-pill');
  const storageWarning = document.getElementById('storage-warning');
  const logoutBtn = document.getElementById('logout-btn');

  const createForm = document.getElementById('create-form');
  const createSlug = document.getElementById('create-slug');
  const createTitle = document.getElementById('create-title');
  const createUrl = document.getElementById('create-url');
  const createError = document.getElementById('create-error');
  const createSubmit = document.getElementById('create-submit');
  const slugPreview = document.getElementById('slug-preview');

  const searchInput = document.getElementById('search-input');
  const refreshBtn = document.getElementById('refresh-btn');
  const linksCount = document.getElementById('links-count');
  const totalClicksEl = document.getElementById('total-clicks');
  const linksEmpty = document.getElementById('links-empty');
  const linksList = document.getElementById('links-list');

  const editModal = document.getElementById('edit-modal');
  const editForm = document.getElementById('edit-form');
  const editId = document.getElementById('edit-id');
  const editSlug = document.getElementById('edit-slug');
  const editSlugPreview = document.getElementById('edit-slug-preview');
  const editTitle = document.getElementById('edit-title');
  const editUrl = document.getElementById('edit-url');
  const editActive = document.getElementById('edit-active');
  const editError = document.getElementById('edit-error');
  const editSubmit = document.getElementById('edit-submit');
  const editClose = document.getElementById('edit-close');
  const editCancel = document.getElementById('edit-cancel');

  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function getBaseUrl() {
    return (state.baseUrl || window.location.origin).replace(/\/+$/, '');
  }

  function normalizeSlug(raw) {
    return String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '');
  }

  function buildFullLink(slug) {
    return `${getBaseUrl()}/${slug}`;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2800);
  }

  function showError(el, message) {
    if (!message) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden');
  }

  function formatDate(isoDate) {
    if (!isoDate) return '';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return isoDate;
    return date.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });

    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (res.status === 401 && path !== '/api/login' && path !== '/api/me') {
      showLogin();
      throw new Error(data.error || 'Sessão expirada. Faça login novamente.');
    }

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao processar a solicitação.');
    }

    return data;
  }

  function updateCreatePreview() {
    const normalized = normalizeSlug(createSlug.value) || 'seu-nome';
    slugPreview.textContent = buildFullLink(normalized);
  }

  function updateEditPreview() {
    const normalized = normalizeSlug(editSlug.value) || 'seu-nome';
    editSlugPreview.textContent = buildFullLink(normalized);
  }

  function updateStorageStatus() {
    if (state.storage === 'vercel-blob') {
      storagePill.textContent = 'JSON • Vercel Blob';
      storagePill.classList.remove('hidden');
      showError(storageWarning, '');
    } else if (state.storage === 'local-json') {
      storagePill.textContent = 'JSON • Local';
      storagePill.classList.remove('hidden');
      showError(storageWarning, '');
    } else if (state.storage === 'unconfigured-vercel') {
      storagePill.classList.add('hidden');
      showError(
        storageWarning,
        'Vercel Blob ainda não conectado. No painel do seu projeto na Vercel, vá em Storage -> Create -> Blob e faça um redeploy.'
      );
    }
  }

  function showLogin() {
    state.user = null;
    appView.classList.add('hidden');
    loginView.classList.remove('hidden');
    loginPassword.value = '';
    showError(loginError, '');
    loginUsername.focus();
  }

  function showApp() {
    loginView.classList.add('hidden');
    appView.classList.remove('hidden');
    currentUserEl.textContent = `Olá, ${state.user}`;
    updateStorageStatus();
    updateCreatePreview();
  }

  async function copyToClipboard(text, buttonEl) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const temp = document.createElement('textarea');
        temp.value = text;
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        temp.remove();
      }
      showToast('Link copiado para a área de transferência!');
      if (buttonEl) {
        const original = buttonEl.textContent;
        buttonEl.textContent = 'Copiado!';
        buttonEl.classList.add('btn-copied');
        setTimeout(() => {
          buttonEl.textContent = original;
          buttonEl.classList.remove('btn-copied');
        }, 1600);
      }
    } catch {
      showToast('Não foi possível copiar automaticamente.');
    }
  }

  function renderLinks() {
    const q = state.search.trim().toLowerCase();
    const filtered = state.links.filter((item) => {
      if (!q) return true;
      return (
        item.slug.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.target_url.toLowerCase().includes(q)
      );
    });

    linksCount.textContent = String(state.links.length);
    const totalClicks = state.links.reduce(
      (sum, item) => sum + (Number(item.clicks) || 0),
      0
    );
    totalClicksEl.textContent =
      totalClicks === 1 ? '1 clique' : `${totalClicks} cliques`;
    linksList.innerHTML = '';

    if (filtered.length === 0) {
      linksEmpty.classList.remove('hidden');
      const titleEl = linksEmpty.querySelector('.empty-title');
      const subEl = linksEmpty.querySelector('.empty-sub');
      if (state.links.length === 0) {
        titleEl.textContent = 'Nenhum link cadastrado ainda';
        subEl.textContent = 'Crie o seu primeiro link personalizado no formulário acima.';
      } else {
        titleEl.textContent = 'Nenhum resultado encontrado';
        subEl.textContent = 'Tente buscar por outro nome ou descrição.';
      }
      return;
    }

    linksEmpty.classList.add('hidden');

    for (const item of filtered) {
      const fullUrl = buildFullLink(item.slug);

      const card = document.createElement('article');
      card.className = `link-item${item.active ? '' : ' is-inactive'}`;

      const info = document.createElement('div');
      info.className = 'link-info';

      const top = document.createElement('div');
      top.className = 'link-top';

      const shortLink = document.createElement('a');
      shortLink.className = 'short-url';
      shortLink.href = fullUrl;
      shortLink.target = '_blank';
      shortLink.rel = 'noopener noreferrer';
      shortLink.textContent = fullUrl;

      const status = document.createElement('span');
      status.className = `status-badge ${item.active ? 'status-active' : 'status-inactive'}`;
      status.textContent = item.active ? 'Ativo' : 'Inativo';

      top.append(shortLink, status);
      info.append(top);

      if (item.title) {
        const titleEl = document.createElement('div');
        titleEl.className = 'link-title';
        titleEl.textContent = item.title;
        info.append(titleEl);
      }

      const targetLink = document.createElement('a');
      targetLink.className = 'target-url';
      targetLink.href = item.target_url;
      targetLink.target = '_blank';
      targetLink.rel = 'noopener noreferrer';
      targetLink.title = item.target_url;
      targetLink.textContent = item.target_url;
      info.append(targetLink);

      const meta = document.createElement('div');
      meta.className = 'link-meta';

      const clicksCount = Number(item.clicks) || 0;
      const clicksBadge = document.createElement('span');
      clicksBadge.className = 'clicks-pill';
      clicksBadge.textContent =
        clicksCount === 1 ? '1 clique' : `${clicksCount} cliques`;

      const dateSpan = document.createElement('span');
      dateSpan.textContent = `Criado em ${formatDate(item.created_at)}`;

      meta.append(clicksBadge, dateSpan);
      info.append(meta);

      const actions = document.createElement('div');
      actions.className = 'link-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-secondary btn-sm';
      copyBtn.textContent = 'Copiar link';
      copyBtn.addEventListener('click', () => copyToClipboard(fullUrl, copyBtn));

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-ghost btn-sm';
      editBtn.textContent = 'Editar';
      editBtn.addEventListener('click', () => openEditModal(item));

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-ghost btn-sm';
      toggleBtn.textContent = item.active ? 'Desativar' : 'Ativar';
      toggleBtn.addEventListener('click', () => toggleActive(item));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger-ghost btn-sm';
      deleteBtn.textContent = 'Excluir';
      deleteBtn.addEventListener('click', () => removeLink(item));

      actions.append(copyBtn, editBtn, toggleBtn, deleteBtn);
      card.append(info, actions);
      linksList.append(card);
    }
  }

  async function loadLinks() {
    try {
      const data = await api('/api/links');
      state.links = data.links || [];
      renderLinks();
    } catch (err) {
      showError(storageWarning, err.message);
    }
  }

  async function toggleActive(item) {
    try {
      const data = await api(`/api/links/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !item.active }),
      });
      state.links = state.links.map((l) => (l.id === item.id ? data.link : l));
      renderLinks();
      showToast(data.link.active ? 'Link ativado.' : 'Link desativado.');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function removeLink(item) {
    const ok = window.confirm(
      `Excluir o link personalizado "/${item.slug}"? Quem tiver esse link deixará de acessar a pasta por ele.`
    );
    if (!ok) return;

    try {
      await api(`/api/links/${item.id}`, { method: 'DELETE' });
      state.links = state.links.filter((l) => l.id !== item.id);
      renderLinks();
      showToast('Link excluído.');
    } catch (err) {
      showToast(err.message);
    }
  }

  function openEditModal(item) {
    editId.value = String(item.id);
    editSlug.value = item.slug;
    editTitle.value = item.title;
    editUrl.value = item.target_url;
    editActive.checked = Boolean(item.active);
    showError(editError, '');
    updateEditPreview();
    editModal.classList.remove('hidden');
    editSlug.focus();
  }

  function closeEditModal() {
    editModal.classList.add('hidden');
    showError(editError, '');
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(loginError, '');
    loginSubmit.disabled = true;

    try {
      const data = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({
          username: loginUsername.value,
          password: loginPassword.value,
        }),
      });
      state.user = data.user;
      state.baseUrl = data.baseUrl || '';
      state.storage = data.storage || '';
      showApp();
      await loadLinks();
    } catch (err) {
      showError(loginError, err.message);
    } finally {
      loginSubmit.disabled = false;
    }
  });

  logoutBtn.addEventListener('click', async () => {
    try {
      await api('/api/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    showLogin();
  });

  createSlug.addEventListener('input', updateCreatePreview);
  editSlug.addEventListener('input', updateEditPreview);

  createForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(createError, '');
    createSubmit.disabled = true;

    try {
      const data = await api('/api/links', {
        method: 'POST',
        body: JSON.stringify({
          slug: createSlug.value,
          title: createTitle.value,
          target_url: createUrl.value,
        }),
      });
      state.links.unshift(data.link);
      createForm.reset();
      updateCreatePreview();
      renderLinks();
      showToast(`Link /${data.link.slug} criado com sucesso!`);
    } catch (err) {
      showError(createError, err.message);
    } finally {
      createSubmit.disabled = false;
    }
  });

  searchInput.addEventListener('input', () => {
    state.search = searchInput.value;
    renderLinks();
  });

  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    try {
      await loadLinks();
      showToast('Contadores atualizados.');
    } finally {
      refreshBtn.disabled = false;
    }
  });

  editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError(editError, '');
    editSubmit.disabled = true;

    const id = Number(editId.value);
    try {
      const data = await api(`/api/links/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          slug: editSlug.value,
          title: editTitle.value,
          target_url: editUrl.value,
          active: editActive.checked,
        }),
      });
      state.links = state.links.map((l) => (l.id === id ? data.link : l));
      renderLinks();
      closeEditModal();
      showToast('Link atualizado com sucesso!');
    } catch (err) {
      showError(editError, err.message);
    } finally {
      editSubmit.disabled = false;
    }
  });

  editClose.addEventListener('click', closeEditModal);
  editCancel.addEventListener('click', closeEditModal);
  editModal.addEventListener('click', (e) => {
    if (e.target === editModal) closeEditModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !editModal.classList.contains('hidden')) {
      closeEditModal();
    }
  });

  async function init() {
    try {
      const me = await api('/api/me');
      state.user = me.user;
      state.baseUrl = me.baseUrl || '';
      state.storage = me.storage || '';
      showApp();
      await loadLinks();
    } catch {
      showLogin();
    }
  }

  init();
})();
