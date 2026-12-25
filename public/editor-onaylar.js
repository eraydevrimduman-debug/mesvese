
document.addEventListener('DOMContentLoaded', async () => {
  const list = document.getElementById('approvalList');
  const message = document.getElementById('approvalMessage');

  const categories = [
    'Mesele',
    'Vesvese',
    'Kurmaca',
    'İnceleme'
  ];

  async function readResponse(response) {
    try {
      return await response.json();
    } catch {
      throw new Error('Sunucudan geçerli bir yanıt alınamadı.');
    }
  }

  async function checkEditor() {
    const response = await fetch('/api/auth/me', {
      credentials: 'same-origin'
    });

    if (!response.ok) {
      window.location.href = '/giris';
      return false;
    }

    const result = await readResponse(response);

    if (!result.user || result.user.role !== 'editor') {
      document.body.textContent = 'Bu sayfaya erişim yetkiniz yok.';
      return false;
    }

    return true;
  }

  async function loadPosts() {
    list.textContent = 'Yazılar yükleniyor...';
    message.textContent = '';

    try {
      const response = await fetch('/api/editor/posts?status=pending', {
        credentials: 'same-origin'
      });

      const result = await readResponse(response);

      if (!response.ok) {
        throw new Error(result.error || 'Yazılar alınamadı.');
      }

      const posts = Array.isArray(result)
        ? result
        : (result.posts || []);

      list.replaceChildren();

      if (posts.length === 0) {
        list.textContent = 'Şu anda onay bekleyen yazı yok.';
        return;
      }

      posts.forEach(post => {
        const article = document.createElement('article');
        article.className = 'post';

        const category = document.createElement('span');
        category.className = 'category';
        category.textContent = post.category || 'Mesele';

        const title = document.createElement('h2');
        title.textContent = post.title || 'Başlıksız';

        const excerpt = document.createElement('p');
        excerpt.textContent = post.excerpt || '';

        const author = document.createElement('p');
        author.textContent = 'Yazar: ' + (post.author_name || 'Bilinmiyor');

        const body = document.createElement('p');
        body.textContent = post.body || '';
        body.style.whiteSpace = 'pre-wrap';

        // Kategori düzenleme alanı
        const categoryLabel = document.createElement('label');
        categoryLabel.textContent = 'Yazı kategorisi';

        const categorySelect = document.createElement('select');

        categories.forEach(name => {
          const option = document.createElement('option');
          option.value = name;
          option.textContent = name;
          categorySelect.appendChild(option);
        });

        categorySelect.value = categories.includes(post.category)
          ? post.category
          : 'Mesele';

        const saveCategory = document.createElement('button');
        saveCategory.type = 'button';
        saveCategory.textContent = 'Kategoriyi Kaydet';

        saveCategory.addEventListener('click', () => {
          updateCategory(post.id, categorySelect.value, saveCategory);
        });

        const noteLabel = document.createElement('label');
        noteLabel.textContent = 'Editör notu / açıklaması';

        const note = document.createElement('textarea');
        note.rows = 3;
        note.maxLength = 2000;
        note.placeholder = 'Yazara iletilecek not...';

        note.value = post.editor_note || '';

        const actions = document.createElement('div');
        actions.className = 'editor-actions';

        const publish = document.createElement('button');
        publish.type = 'button';
        publish.textContent = 'Yayımla';

        publish.addEventListener('click', () => {
          updatePost(post.id, 'published', note.value);
        });

        const revise = document.createElement('button');
        revise.type = 'button';
        revise.textContent = 'Düzeltme İste';

        revise.addEventListener('click', () => {
          if (!note.value.trim()) {
            message.textContent =
              'Düzeltme isteği için editör notu yazmalısın.';
            return;
          }

          updatePost(post.id, 'draft', note.value);
        });

        const reject = document.createElement('button');
        reject.type = 'button';
        reject.textContent = 'Reddet';

        reject.addEventListener('click', () => {
          if (!note.value.trim()) {
            message.textContent =
              'Reddetme gerekçesini yazmalısın.';
            return;
          }

          updatePost(post.id, 'rejected', note.value);
        });

        actions.append(publish, revise, reject);

        article.append(
          category,
          title,
          excerpt,
          author,
          body,
          categoryLabel,
          categorySelect,
          saveCategory,
          noteLabel,
          note,
          actions
        );

        list.appendChild(article);
      });

    } catch (error) {
      list.textContent = error.message;
    }
  }

  async function updateCategory(id, category, button) {
    message.textContent = 'Kategori güncelleniyor...';
    button.disabled = true;

    try {
      const response = await fetch(
        '/api/editor/posts/' + encodeURIComponent(id),
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json'
          },
          credentials: 'same-origin',
          body: JSON.stringify({ category })
        }
      );

      const result = await readResponse(response);

      if (!response.ok) {
        throw new Error(result.error || 'Kategori güncellenemedi.');
      }

      message.textContent = 'Yazı kategorisi güncellendi.';
      await loadPosts();

    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
    }
  }

  async function updatePost(id, status, editor_note) {
    message.textContent = 'İşlem yapılıyor...';

    try {
      const response = await fetch(
        '/api/editor/posts/' + encodeURIComponent(id),
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json'
          },
          credentials: 'same-origin',
          body: JSON.stringify({ status, editor_note })
        }
      );

      const result = await readResponse(response);

      if (!response.ok) {
        throw new Error(result.error || 'İşlem tamamlanamadı.');
      }

      message.textContent = 'Yazı durumu güncellendi.';
      await loadPosts();

    } catch (error) {
      message.textContent = error.message;
    }
  }

  try {
    if (await checkEditor()) {
      await loadPosts();
    }
  } catch (error) {
    message.textContent = error.message;
  }
});
