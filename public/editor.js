
document.addEventListener('DOMContentLoaded', async () => {
  const summary = document.getElementById('editorSummary');
  const usersContainer = document.getElementById('editorUsers');
  const message = document.getElementById('editorMessage');
  const logoutButton = document.getElementById('editorLogout');

  function showError(error) {
    message.textContent = error.message || 'Bir hata oluştu.';
  }

  async function readResponse(response) {
    try {
      return await response.json();
    } catch {
      throw new Error('Sunucudan geçerli bir yanıt alınamadı.');
    }
  }

  try {
    // Editör yetki kontrolü
    const authResponse = await fetch('/api/auth/me', {
      credentials: 'same-origin'
    });

    if (!authResponse.ok) {
      window.location.href = '/giris';
      return;
    }

    const authResult = await readResponse(authResponse);
    const user = authResult.user;

    if (!user || user.role !== 'editor') {
      document.body.textContent = 'Bu sayfaya erişim yetkiniz yok.';
      return;
    }

    // Yazı durumları
    const postsResponse = await fetch('/api/editor/posts', {
      credentials: 'same-origin'
    });

    const postsResult = await readResponse(postsResponse);

    if (!postsResponse.ok) {
      throw new Error(
        postsResult.error || 'Yayın bilgileri alınamadı.'
      );
    }

    // Backend doğrudan dizi döndürüyor.
    const posts = Array.isArray(postsResult)
      ? postsResult
      : (postsResult.posts || []);

    const counts = {
      pending: 0,
      published: 0,
      rejected: 0,
      draft: 0
    };

    posts.forEach(post => {
      if (Object.hasOwn(counts, post.status)) {
        counts[post.status]++;
      }
    });

    summary.replaceChildren();

    const labels = [
      ['pending', 'Onay bekleyen'],
      ['published', 'Yayımlanan'],
      ['rejected', 'Reddedilen'],
      ['draft', 'Düzenleme bekleyen']
    ];

    labels.forEach(([key, label]) => {
      const item = document.createElement('article');
      item.className = 'post';

      const heading = document.createElement('h3');
      heading.textContent = counts[key];

      const description = document.createElement('p');
      description.textContent = label;

      item.append(heading, description);
      summary.appendChild(item);
    });

    // Üyeler
    const usersResponse = await fetch('/api/editor/users', {
      credentials: 'same-origin'
    });

    const usersResult = await readResponse(usersResponse);

    if (!usersResponse.ok) {
      throw new Error(
        usersResult.error || 'Üye listesi alınamadı.'
      );
    }

    // Backend doğrudan dizi döndürüyor.
    const users = Array.isArray(usersResult)
      ? usersResult
      : (usersResult.users || []);

    usersContainer.replaceChildren();

    if (users.length === 0) {
      usersContainer.textContent = 'Henüz üye bulunmuyor.';
    } else {
      users.forEach(user => {
        const item = document.createElement('article');
        item.className = 'post';

        const name = document.createElement('h3');
        name.textContent = user.name || 'İsimsiz kullanıcı';

        const details = document.createElement('p');
        details.textContent =
          (user.email || 'E-posta yok') + ' · ' +
          (user.role === 'editor' ? 'Editör' : 'Okur-Yazar') +
          ' · ' + (user.status || 'Bilinmiyor');

        item.append(name, details);
        usersContainer.appendChild(item);
      });
    }

  } catch (error) {
    showError(error);
  }

  // Çıkış işlemi
  logoutButton.addEventListener('click', async (event) => {
    event.preventDefault();

    logoutButton.style.pointerEvents = 'none';
    message.textContent = 'Çıkış yapılıyor...';

    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });

      if (!response.ok) {
        throw new Error('Çıkış işlemi tamamlanamadı.');
      }

      window.location.href = '/giris';

    } catch (error) {
      showError(error);
      logoutButton.style.pointerEvents = '';
    }
  });
});

