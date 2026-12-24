const accountStyles = document.createElement('style');
accountStyles.textContent = `
#auth-modal[hidden], #public-site[hidden], #app-shell[hidden], #auth-modal [hidden] { display: none !important; }
#auth-modal { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; overflow-y: auto; padding: 20px; background: rgba(5, 8, 7, .78); backdrop-filter: blur(12px); }
.auth-card { position: relative; width: min(100%, 460px); max-height: calc(100vh - 40px); overflow-y: auto; margin: auto; padding: 42px; border: 1px solid rgba(255,255,255,.12); border-radius: 20px; background: #111613; color: #f3f5ef; box-shadow: 0 24px 100px rgba(0,0,0,.5); }
.auth-card h2 { margin: 10px 0; font-size: clamp(30px, 7vw, 42px); letter-spacing: -.05em; }
.auth-card > p { color: #aab4aa; line-height: 1.6; }
.auth-eyebrow { color: #c4f36a !important; font-size: 11px; font-weight: 800; letter-spacing: .14em; }
.auth-close { position: absolute; top: 16px; right: 18px; border: 0; background: none; color: #aab4aa; font-size: 25px; cursor: pointer; }
.auth-card form, .auth-reset-fields { display: grid; gap: 12px; margin-top: 24px; }
.auth-card label { display: grid; gap: 7px; color: #c5cdc5; font-size: 13px; }
.auth-card input { width: 100%; padding: 13px 14px; border: 1px solid #343d37; border-radius: 9px; outline: none; background: #0c100e; color: #f3f5ef; font: inherit; }
.auth-card input:focus { border-color: #c4f36a; }
.auth-submit, .auth-reset-fields button { width: 100%; margin-top: 5px; padding: 14px; border: 0; border-radius: 9px; background: #c4f36a; color: #11160b; font: inherit; font-weight: 800; cursor: pointer; }
.auth-options { display: flex; justify-content: space-between; gap: 12px; margin-top: 18px; }
.auth-options button { padding: 0; border: 0; background: none; color: #c4f36a; font: inherit; font-size: 13px; cursor: pointer; }
#auth-msg { min-height: 22px; margin: 16px 0 0; color: #c4f36a; font-size: 13px; overflow-wrap: anywhere; }
#auth-msg.error { color: #ff9a8b; }
.account-panel { margin-top: 20px; padding: 20px; border: 1px solid #343d37; border-radius: 12px; background: #111613; }
.account-panel h3 { margin-top: 0; }
.checkout-field { display: grid; gap: 7px; max-width: 420px; margin-top: 12px; color: #c5cdc5; font-size: 13px; }
.checkout-field input { width: 100%; padding: 11px 12px; border: 1px solid #343d37; border-radius: 8px; background: #0c100e; color: #f3f5ef; font: inherit; }
.account-plan { color: #c4f36a; font-weight: 700; }
.account-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
.account-actions button, .account-panel button { padding: 10px 14px; border: 1px solid #58634f; border-radius: 8px; background: transparent; color: #f3f5ef; font: inherit; cursor: pointer; }
.account-panel [data-plan="pro"] { border-color: #c4f36a; color: #c4f36a; }
.account-status { min-height: 20px; color: #c4f36a; }
@media (max-width: 520px) { .auth-card { padding: 34px 24px 26px; } .auth-options { flex-direction: column; } }
`;
document.head.append(accountStyles);

document.body.insertAdjacentHTML('beforeend', `
<div id="auth-modal" hidden>
  <div class="auth-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
    <button class="auth-close" type="button" aria-label="Fechar">&times;</button>
    <p class="auth-eyebrow">CLAQUETE / SUA CONTA</p>
    <h2 id="auth-title">Entre no seu estúdio.</h2>
    <p id="auth-subtitle">Acesse sua conta para continuar criando.</p>
    <form id="auth-form">
      <label>E-mail<input id="auth-email" type="email" autocomplete="email" required></label>
      <label>Senha<input id="auth-password" type="password" autocomplete="current-password" minlength="10" required></label>
      <button class="auth-submit" id="auth-submit" type="submit">Entrar</button>
    </form>
    <div class="auth-reset-fields" id="auth-reset-fields" hidden>
      <label>Nova senha<input id="auth-new-password" type="password" autocomplete="new-password" minlength="10" required></label>
      <button id="auth-reset-submit" type="button">Salvar nova senha</button>
    </div>
    <div class="auth-options" id="auth-options">
      <button id="auth-forgot" type="button">Esqueci minha senha</button>
      <button id="auth-toggle" type="button">Criar conta e testar 7 dias</button>
    </div>
    <p id="auth-msg" role="status" aria-live="polite"></p>
  </div>
</div>`);

$('app-main').insertAdjacentHTML('beforeend', `
<section id="auto">
  <h2>Seu plano, no seu ritmo.</h2>
  <div class="account-panel">
    <h3>Assinatura</h3>
    <p id="account-plan" class="account-plan"></p>
    <p id="account-period"></p>
    <label class="checkout-field">Nome do pagador<input id="checkout-name" autocomplete="name" required></label>
    <label class="checkout-field">CPF do pagador<input id="checkout-document" inputmode="numeric" autocomplete="off" placeholder="Somente para concluir o pagamento" required></label>
    <div class="account-actions"><button type="button" data-plan="pro">Continuar com o Pro · R$ 60/mês</button></div>
    <p id="account-status" class="account-status" role="status"></p>
  </div>
  <div class="account-panel">
    <h3>Conta</h3><p id="account-email"></p>
    <p>As configurações e o status do seu acesso ficam vinculados à sua conta.</p>
  </div>
</section>`);

let authMode = 'login';
let currentUser = null;
let currentSubscription = null;
let trialTimer = null;

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || result.erro || 'Não foi possível concluir a solicitação.');
  return result;
}

function authMessage(message = '', isError = false) {
  const output = $('auth-msg');
  output.textContent = message;
  output.classList.toggle('error', isError);
}

function setAuthMode(mode) {
  authMode = mode;
  const reset = mode === 'reset';
  $('auth-form').hidden = reset;
  $('auth-options').hidden = reset;
  $('auth-reset-fields').hidden = !reset;
  $('auth-title').textContent = mode === 'register' ? 'Seu estúdio começa aqui.' : reset ? 'Escolha uma nova senha.' : 'Entre no seu estúdio.';
  $('auth-subtitle').textContent = mode === 'register' ? 'Crie sua conta e comece com 7 dias grátis.' : reset ? 'Defina uma senha nova para sua conta.' : 'Acesse sua conta para continuar criando.';
  $('auth-submit').textContent = mode === 'register' ? 'Criar conta grátis' : 'Entrar';
  $('auth-password').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  $('auth-toggle').textContent = mode === 'register' ? 'Já tenho uma conta' : 'Criar conta e testar 7 dias';
  $('auth-forgot').hidden = mode === 'register';
  authMessage();
}

function openAuth(mode = 'login') {
  setAuthMode(mode);
  $('auth-modal').hidden = false;
  setTimeout(() => $(mode === 'reset' ? 'auth-new-password' : 'auth-email').focus(), 0);
}

function closeAuth() {
  $('auth-modal').hidden = true;
  authMessage();
}

function localDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

window.claqueteCanUse = () => {
  const periodEnds = localDate(currentSubscription?.current_period_end);
  const isPro = currentSubscription?.plan === 'pro' &&
    currentSubscription.status === 'active' &&
    periodEnds &&
    periodEnds.getTime() > Date.now();
  const trialEnds = localDate(currentSubscription?.trial_ends_at);
  return Boolean(currentUser && (isPro || (currentSubscription?.status === 'trialing' && trialEnds && trialEnds.getTime() > Date.now())));
};

function showApp(user, subscription) {
  currentUser = user;
  currentSubscription = subscription || {};
  clearTimeout(trialTimer);
  $('public-site').hidden = true;
  $('app-shell').hidden = false;
  $('app-user-label').textContent = user.email;
  $('account-email').textContent = user.email;

  const trialEnds = localDate(currentSubscription.trial_ends_at);
  const periodEnds = localDate(currentSubscription.current_period_end);
  const isPro = currentSubscription.plan === 'pro' &&
    currentSubscription.status === 'active' &&
    periodEnds &&
    periodEnds.getTime() > Date.now();
  $('account-plan').textContent = isPro ? 'Plano Pro ativo' : currentSubscription.status === 'trialing' ? 'Teste grátis ativo' : 'Acesso expirado';
  $('account-period').textContent = isPro && periodEnds
    ? `Acesso válido até ${periodEnds.toLocaleDateString('pt-BR')}.`
    : currentSubscription.status === 'trialing' && trialEnds
      ? `Seu teste termina em ${trialEnds.toLocaleDateString('pt-BR')}.`
      : 'Escolha o plano Pro para continuar usando o estúdio.';
  const hasAccess = isPro || (currentSubscription.status === 'trialing' && trialEnds && trialEnds.getTime() > Date.now());
  if (!hasAccess) {
    location.hash = 'auto';
  } else if (!['painel', 'editor', 'agenda', 'thumbs', 'auto'].includes(location.hash.slice(1))) {
    history.replaceState(null, '', `${location.pathname}${location.search}#painel`);
  }
  go();

  const accessEnds = isPro ? periodEnds : currentSubscription.status === 'trialing' ? trialEnds : null;
  if (accessEnds) {
    trialTimer = setTimeout(async () => {
      try {
        const fresh = await api('/api/session');
        if (fresh.authenticated) showApp(fresh.user, fresh.subscription);
        else leaveApp();
      } catch (error) {
        leaveApp();
        $('landing-status').textContent = error.message;
      }
    }, Math.max(0, accessEnds.getTime() - Date.now() + 1000));
  }
}

function leaveApp() {
  clearTimeout(trialTimer);
  currentUser = null;
  currentSubscription = null;
  $('app-shell').hidden = true;
  $('public-site').hidden = false;
  if (['painel', 'editor', 'agenda', 'thumbs', 'auto'].includes(location.hash.slice(1))) {
    history.replaceState(null, '', `${location.pathname}${location.search}#inicio`);
  }
}

document.querySelectorAll('[data-auth]').forEach(button => button.addEventListener('click', () => openAuth(button.dataset.auth)));
$('auth-modal').addEventListener('click', event => {
  if (event.target === $('auth-modal') || event.target.closest('.auth-close')) closeAuth();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('auth-modal').hidden) closeAuth();
});
$('auth-toggle').addEventListener('click', () => setAuthMode(authMode === 'register' ? 'login' : 'register'));
$('auth-forgot').addEventListener('click', async () => {
  const email = $('auth-email').value.trim();
  if (!email) {
    authMessage('Informe seu e-mail para solicitar a recuperação.', true);
    $('auth-email').focus();
    return;
  }
  try {
    const result = await api('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) });
    if (result.resetUrl) {
      authMessage('Link de recuperação local:');
      const link = document.createElement('a');
      link.href = result.resetUrl;
      link.textContent = 'Abrir redefinição de senha';
      $('auth-msg').append(document.createElement('br'), link);
    } else {
      authMessage('Se o e-mail estiver cadastrado, você receberá as instruções de recuperação.');
    }
  } catch (error) {
    authMessage(error.message, true);
  }
});

$('auth-form').addEventListener('submit', async event => {
  event.preventDefault();
  const isRegister = authMode === 'register';
  const email = $('auth-email').value.trim();
  const password = $('auth-password').value;
  const path = isRegister ? '/api/auth/register' : '/api/auth/login';
  const button = $('auth-submit');
  button.disabled = true;
  authMessage(isRegister ? 'Criando sua conta…' : 'Entrando…');
  try {
    const result = await api(path, { method: 'POST', body: JSON.stringify({ email, password }) });
    closeAuth();
    showApp(result.user, result.subscription);
  } catch (error) {
    authMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
});

$('auth-reset-submit').addEventListener('click', async () => {
  const token = new URLSearchParams(location.search).get('reset');
  const password = $('auth-new-password').value;
  if (!token) {
    authMessage('O link de recuperação está incompleto ou expirou.', true);
    return;
  }
  try {
    await api('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token, password }) });
    history.replaceState(null, '', location.pathname);
    leaveApp();
    setAuthMode('login');
    authMessage('Senha alterada. Agora você já pode entrar.');
    $('auth-modal').hidden = false;
  } catch (error) {
    authMessage(error.message, true);
  }
});

async function startProCheckout() {
  const status = $('account-status');
  status.textContent = 'Preparando o checkout seguro…';
  try {
    const result = await api('/api/subscription/checkout', {
      method: 'POST',
      body: JSON.stringify({ name: $('checkout-name').value.trim(), document: $('checkout-document').value })
    });
    if (!result.url) throw new Error('A Vexa Pay não retornou um endereço de pagamento.');
    location.assign(result.url);
  } catch (error) {
    status.textContent = error.message;
  }
}

document.querySelector('[data-plan="pro"]').addEventListener('click', startProCheckout);
$('appLogout').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    leaveApp();
  } catch (error) {
    $('account-status').textContent = error.message;
  }
});

async function startSession() {
  try {
    const result = await api('/api/session');
    if (result.authenticated) showApp(result.user, result.subscription);
    else leaveApp();
  } catch (error) {
    leaveApp();
    $('landing-status').textContent = error.message;
  }
}

const resetToken = new URLSearchParams(location.search).get('reset');
if (resetToken) openAuth('reset');
startSession();
