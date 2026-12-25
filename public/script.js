
function normalizeText(value) {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFC')
    .trim();
}

async function loadPosts() {
  const postsContainer = document.getElementById('posts');
  if (!postsContainer) return;

  const params = new URLSearchParams(window.location.search);
  const selectedCategory = params.get('category') || '';
  const searchQuery = normalizeText(params.get('q') || '');

  try {
    const apiParams = new URLSearchParams();

    if (selectedCategory) {
      apiParams.set('category', selectedCategory);
    }

    const apiUrl = apiParams.toString()
      ? `/api/posts?${apiParams.toString()}`
      : '/api/posts';

    const response = await fetch(apiUrl);

    if (!response.ok) {
      throw new Error('Yazılar yüklenemedi.');
    }

    const posts = await response.json();

    if (!Array.isArray(posts)) {
      throw new Error('Yazı formatı geçersiz.');
    }

    const filteredPosts = posts.filter(post => {
      if (!searchQuery) return true;

      const searchableText = normalizeText([
        post.title,
        post.excerpt,
        post.category,
        post.author_name
      ].join(' '));

      return searchableText.includes(searchQuery);
    });

    postsContainer.replaceChildren();

    if (filteredPosts.length === 0) {
      const emptyMessage = document.createElement('p');

      if (searchQuery) {
        emptyMessage.textContent = 'Aramanızla eşleşen yazı bulunamadı.';
      } else if (selectedCategory) {
        emptyMessage.textContent = 'Bu kategoride henüz yayımlanmış yazı yok.';
      } else {
        emptyMessage.textContent = 'Henüz yayımlanmış yazı yok.';
      }

      postsContainer.appendChild(emptyMessage);
      return;
    }

    filteredPosts.forEach(post => {
      const article = document.createElement('article');
      article.className = 'post';

      const category = document.createElement('span');
      category.className = 'category';
      category.textContent = post.category || 'Mesele';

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

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  loadPosts();
});

