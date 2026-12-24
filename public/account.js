
document.addEventListener('DOMContentLoaded', async () => {
  const userName = document.getElementById('userName');
  const myPosts = document.getElementById('myPosts');
  const accountMessage = document.getElementById('accountMessage');
  const logoutButton = document.getElementById('logoutButton');

  const profileForm = document.getElementById('profileForm');
  const profileName = document.getElementById('profileName');
  const profileBio = document.getElementById('profileBio');
  const profileMessage = document.getElementById('profileMessage');

  try {
    const response = await fetch('/api/auth/me', {
      credentials: 'same-origin'
    });

    if (!response.ok) {
      window.location.href = '/giris';
      return;
    }

    const result = await response.json();

    if (!result.user) {
      window.location.href = '/giris';
      return;
    }

    userName.textContent = result.user.name || 'Okur-Yazar';

    // PROFİL BİLGİLERİNİ YÜKLE
    const profileResponse = await fetch('/api/account', {
      credentials: 'same-origin'
    });

    if (!profileResponse.ok) {
      throw new Error('Profil bilgileri yüklenemedi.');
    }

    const profileResult = await profileResponse.json();
    const profile = profileResult.user;

    if (profileName) profileName.value = profile.name || '';
    if (profileBio) profileBio.value = profile.bio || '';

    // YAZILARI YÜKLE
    const postsResponse = await fetch('/api/my/posts', {
      credentials: 'same-origin'
    });

    if (!postsResponse.ok) {
      throw new Error('Yazılar yüklenemedi.');
    }

    const postsResult = await postsResponse.json();

    const posts = Array.isArray(postsResult)
      ? postsResult
      : (postsResult.posts || []);

    myPosts.replaceChildren();

    if (posts.length === 0) {
      myPosts.textContent = 'Henüz gönderilmiş bir yazın yok.';
    } else {
      posts.forEach(post => {
        const article = document.createElement('article');
        article.className = 'post';

        const title = document.createElement('h3');
        title.textContent = post.title || 'Başlıksız';

        const status = document.createElement('p');

        const statusLabels = {
          draft: 'Düzeltme bekliyor',
          pending: 'Editör onayında',
          published: 'Yayımlandı',
          rejected: 'Reddedildi'
        };

        status.textContent =
          'Durum: ' + (statusLabels[post.status] || post.status);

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

  // PROFİLİ KAYDET
  if (profileForm) {
    profileForm.addEventListener('submit', async event => {
      event.preventDefault();

      profileMessage.textContent = 'Kaydediliyor...';

      try {
        const response = await fetch('/api/account', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            name: profileName.value,
            bio: profileBio.value
          })
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || 'Profil kaydedilemedi.');
        }

        userName.textContent = result.user.name;
        profileMessage.textContent = 'Profilin başarıyla kaydedildi.';

      } catch (error) {
        profileMessage.textContent = error.message;
      }
    });
  }

  // ÇIKIŞ YAP
  if (logoutButton) {
    logoutButton.addEventListener('click', async event => {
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
  }
});
