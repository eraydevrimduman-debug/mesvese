
document.addEventListener('DOMContentLoaded', async () => {
  const summary = document.getElementById('editorSummary');
  const usersContainer = document.getElementById('editorUsers');
  const message = document.getElementById('editorMessage');
  const logoutButton = document.getElementById('editorLogout');

  function showError(error) {
    message.textContent = error.message || 'Bir hata oluştu.';
  }

  try {
    const authResponse = await fetch('/api/auth/me', {
      credentials: 'same-origin'
    });

    if (!authResponse.ok) {
      window.location.href = '/giris';
      return;
    }

    const authResult = await authResponse.json();
    const user = authResult.user;

    if (user.role !== 'editor') {
      document.body.textContent = 'Bu sayfaya erişim yetkiniz yok.';
      return;
    }

    // Yazı durumları
    const postsResponse = await fetch('/api/editor/posts', {
      credentials: 'same-origin'
    });

    if (!postsResponse.ok) {
      throw new Error('Yayın bilgileri alınamadı.');
    }

    const postsResult = await postsResponse.json();
    const posts = postsResult.posts || [];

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

    if (!usersResponse.ok) {
      throw new Error('Üye listesi alınamadı.');
    }

    const usersResult = await usersResponse.json();
    const users = usersResult.users || [];

    usersContainer.replaceChildren();

    if (users.length === 0) {
      usersContainer.textContent = 'Henüz üye bulunmuyor.';
    } else {
      users.forEach(user => {
        const item = document.createElement('article');
        item.className = 'post';

        const name = document.createElement('h3');
        name.textContent = user.name;

        const details = document.createElement('p');
        details.textContent =
          user.email + ' · ' +
          (user.role === 'editor' ? 'Editör' : 'Okur-Yazar') +
          ' · ' + user.status;

        item.append(name, details);
        usersContainer.appendChild(item);
      });
    }

  } catch (error) {
    showError(error);
  }

  logoutButton.addEventListener('click', async (event) => {
    event.preventDefault();

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
    } finally {
      window.location.href = '/giris';
    }
  });
});
