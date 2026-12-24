
document.addEventListener('DOMContentLoaded', async () => {
  const userName = document.getElementById('userName');
  const myPosts = document.getElementById('myPosts');
  const accountMessage = document.getElementById('accountMessage');
  const logoutButton = document.getElementById('logoutButton');

  // Kullanıcı bilgilerini yükle
  try {
    const response = await fetch('/api/auth/me', {
      credentials: 'same-origin'
    });

    if (!response.ok) {
      window.location.href = '/giris';
      return;
    }

    const result = await response.json();
    const user = result.user;

    userName.textContent = user.name || 'Okur-Yazar';

    // Kullanıcının yazılarını yükle
    const postsResponse = await fetch('/api/my/posts', {
      credentials: 'same-origin'
    });

    if (!postsResponse.ok) {
      throw new Error('Yazılar yüklenemedi.');
    }

    const postsResult = await postsResponse.json();
    const posts = postsResult.posts || [];

    myPosts.replaceChildren();

    if (posts.length === 0) {
      myPosts.textContent = 'Henüz gönderilmiş bir yazın yok.';
    } else {
      posts.forEach(post => {
        const article = document.createElement('article');
        article.className = 'post';

        const title = document.createElement('h3');
        title.textContent = post.title;

        const status = document.createElement('p');
        const statusLabels = {
          draft: 'Düzenleme bekliyor',
          pending: 'Editör onayında',
          published: 'Yayımlandı',
          rejected: 'Reddedildi'
        };
        status.textContent = 'Durum: ' + (statusLabels[post.status] || post.status);

        const excerpt = document.createElement('p');
        excerpt.textContent = post.excerpt || '';

        article.append(title, status, excerpt);

        if (post.editor_note) {
          const note = document.createElement('p');
          note.textContent = 'Editör notu: ' + post.editor_note;
          article.appendChild(note);
        }

        myPosts.appendChild(article);
      });
    }

  } catch (error) {
    accountMessage.textContent = error.message;
  }

  // Çıkış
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
