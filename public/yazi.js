
document.addEventListener('DOMContentLoaded', async () => {
  const title = document.getElementById('article-title');
  const category = document.getElementById('article-category');
  const author = document.getElementById('article-author');
  const date = document.getElementById('article-date');
  const body = document.getElementById('article-body');
  const message = document.getElementById('article-message');

  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  const params = new URLSearchParams(window.location.search);
  const slug = params.get('slug');

  if (!slug) {
    title.textContent = 'Yazı bulunamadı';
    message.textContent = 'Geçerli bir yazı bağlantısı bulunamadı.';
    return;
  }

  try {
    const response = await fetch(
      `/api/posts/${encodeURIComponent(slug)}`
    );

    if (!response.ok) {
      throw new Error('Yazı bulunamadı veya henüz yayımlanmadı.');
    }

    const post = await response.json();

    title.textContent = post.title || 'Başlıksız';
    category.textContent = post.category || 'Meseleler';
    author.textContent = post.author_name || '';
    body.textContent = post.body || '';

    if (post.published_at) {
      date.textContent = new Date(post.published_at).toLocaleDateString(
        'tr-TR',
        { year: 'numeric', month: 'long', day: 'numeric' }
      );
    }

    document.title = `${post.title} | Mesvese`;

  } catch (error) {
    title.textContent = 'Yazı görüntülenemedi';
    message.textContent = error.message;
    console.error(error);
  }
});
