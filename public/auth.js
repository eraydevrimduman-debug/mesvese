
document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('loginForm');

  if (!loginForm) return;

  const message = document.getElementById('message');
  const button = loginForm.querySelector('button[type="submit"]');

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    message.textContent = '';
    button.disabled = true;
    button.textContent = 'Giriş yapılıyor...';

    const email = loginForm.email.value.trim();
    const password = loginForm.password.value;

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Giriş yapılamadı.');
      }

      window.location.href = '/hesabim';
    } catch (error) {
      message.textContent = error.message || 'Bir hata oluştu.';
    } finally {
      button.disabled = false;
      button.textContent = 'Giriş Yap';
    }
  });
});
