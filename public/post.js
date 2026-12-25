
document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('postForm');
  if (!form) return;

  const message = document.getElementById('postMessage');
  const button = form.querySelector('button[type="submit"]');

  if (!button || !message) return;

  // Oturum kontrolü
  try {
    const authResponse = await fetch('/api/auth/me', {
      credentials: 'same-origin'
    });

    if (!authResponse.ok) {
      window.location.href = '/giris';
      return;
    }
  } catch {
    message.textContent = 'Oturum kontrolü yapılamadı. Sayfayı yenile.';
    return;
  }

  // Yazıyı gönder
  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (!form.reportValidity()) return;

    button.disabled = true;
    button.textContent = 'Gönderiliyor...';
    message.textContent = '';

    const data = {
      title: form.title.value.trim(),
      category: form.category.value,
      excerpt: form.excerpt.value.trim(),
      body: form.body.value.trim()
    };

    try {
      const response = await fetch('/api/posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'same-origin',
        body: JSON.stringify(data)
      });

      let result;

      try {
        result = await response.json();
      } catch {
        throw new Error('Sunucudan geçerli bir yanıt alınamadı.');
      }

      if (!response.ok) {
        throw new Error(result.error || 'Yazı gönderilemedi.');
      }

      message.textContent =
        'Yazın editör onayına gönderildi. Hesabım sayfasından durumunu takip edebilirsin.';

      form.reset();

    } catch (error) {
      message.textContent = error.message || 'Bir hata oluştu.';
    } finally {
      button.disabled = false;
      button.textContent = 'Editör Onayına Gönder';
    }
  });
});
