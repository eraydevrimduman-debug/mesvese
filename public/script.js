
async function loadPosts() {
  const postsContainer = document.getElementById('posts');
  if (!postsContainer) return;

  try {
    const response = await fetch('/api/posts');
    if (!response.ok) throw new Error('Yazılar yüklenemedi.');

    const posts = await response.json();
    if (!Array.isArray(posts)) throw new Error('Yazı formatı geçersiz.');

    postsContainer.replaceChildren();

    if (posts.length === 0) {
      postsContainer.textContent = 'Henüz yayımlanmış yazı yok.';
      return;
    }

    posts.forEach(post => {
      const article = document.createElement('article');
      article.className = 'post';

      const category = document.createElement('span');
      category.className = 'category';
      category.textContent = post.category || 'Meseleler';

      const title = document.createElement('h3');
      const titleLink = document.createElement('a');
      titleLink.href = `/yazi.html?slug=${encodeURIComponent(post.slug)}`;
      titleLink.textContent = post.title || 'Başlıksız';
      titleLink.className = 'post-title-link';
      title.appendChild(titleLink);

      const excerpt = document.createElement('p');
      excerpt.textContent = post.excerpt || '';

      article.append(category, title, excerpt);
      postsContainer.appendChild(article);
    });

  } catch (error) {
    postsContainer.textContent = 'Yazılar şu anda yüklenemiyor.';
    console.error(error);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  loadPosts();
});

