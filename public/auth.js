
document.addEventListener('DOMContentLoaded', () => {

  // GİRİŞ
  const loginForm = document.getElementById('loginForm');

  if (loginForm) {
    const message = document.getElementById('message');
    const button = loginForm.querySelector('button[type="submit"]');

    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      message.textContent = '';
      button.disabled = true;
      button.textContent = 'Giriş yapılıyor...';

      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            email: loginForm.email.value.trim(),
            password: loginForm.password.value
          })
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || 'Giriş yapılamadı.');
        }

        window.location.href = '/hesabim';

      } catch (error) {
        message.textContent = error.message;
      } finally {
        button.disabled = false;
        button.textContent = 'Giriş Yap';
      }
    });
  }

  // KAYIT
  const registerForm = document.getElementById('registerForm');

  if (registerForm) {
    const message = document.getElementById('message');
    const button = registerForm.querySelector('button[type="submit"]');

    registerForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      message.textContent = '';

      const name = registerForm.name.value.trim();
      const email = registerForm.email.value.trim();
      const password = registerForm.password.value;
      const passwordConfirm = registerForm.passwordConfirm.value;

      if (password !== passwordConfirm) {
        message.textContent = 'Şifreler birbiriyle eşleşmiyor.';
        return;
      }

      if (password.length < 8) {
        message.textContent = 'Şifre en az 8 karakter olmalı.';
        return;
      }

      button.disabled = true;
      button.textContent = 'Hesap oluşturuluyor...';

      try {
        const response = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ name, email, password })
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || 'Üyelik oluşturulamadı.');
        }

        window.location.href = '/giris';

      } catch (error) {
        message.textContent = error.message;
      } finally {
        button.disabled = false;
        button.textContent = 'Üyeliği Oluştur';
      }
    });
  }

});
