function normalizeText(value) {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFC')
    .trim();
}

let latestPosts = [];
let popularPosts = [];
let currentUser = null;
let selectedPostId = null;

async function getJSON(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${data.error || 'İstek başarısız.'}`);
  }

  return data;
}

function createPostItem(post, container, index) {
  const item = document.createElement('article');
  item.className = 'post-item';

  const title = document.createElement('button');
  title.className = 'post-item-title';
  title.textContent = post.title || 'Başlıksız';
  title.type = 'button';
  title.addEventListener('click', () => showPost(post.id));

  const meta = document.createElement('p');
  meta.className = 'post-item-meta';
  meta.textContent = `${post.author_name || 'Mesvese'} · ${post.like_count || 0} beğeni`;

  item.append(title, meta);
  container.appendChild(item);
}

function renderList(posts, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.replaceChildren();

  if (!posts.length) {
    container.textContent = 'Henüz yazı yok.';
    return;
  }

  posts.forEach((post, index) => createPostItem(post, container, index));
}

function showPost(postId) {
  const post = [...latestPosts, ...popularPosts]
    .find(item => String(item.id) === String(postId));

  if (!post) return;

  selectedPostId = postId;

  const reader = document.getElementById('reader');
  if (!reader) return;

  reader.replaceChildren();

  const category = document.createElement('p');
  category.className = 'reader-category';
  category.textContent = post.category || '';

  const title = document.createElement('h1');
  title.textContent = post.title || 'Başlıksız';

  const meta = document.createElement('p');
  meta.className = 'reader-meta';
  meta.textContent = `${post.author_name || 'Mesvese'} · ${formatDate(post.created_at)}`;

  const body = document.createElement('div');
  body.className = 'reader-body';
  body.textContent = post.body || post.content || post.excerpt || '';

  const actions = document.createElement('div');
  actions.className = 'reader-actions';

  const likeButton = document.createElement('button');
  likeButton.className = 'like-button';
  likeButton.type = 'button';
  updateLikeButton(likeButton, post);
  likeButton.addEventListener('click', () => toggleLike(post.id));

  actions.appendChild(likeButton);
  reader.append(category, title, meta, actions, body);

  document.querySelectorAll('.post-item').forEach(item => {
    item.classList.remove('selected');
  });

  document.querySelectorAll('.post-item-title').forEach(button => {
    const item = button.closest('.post-item');
    if (item && button.textContent === post.title) {
      item.classList.add('selected');
    }
  });
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('tr-TR');
}

function updateLikeButton(button, post) {
  const count = Number(post.like_count || 0);
  button.textContent = post.liked_by_me
    ? `♥ Beğendin · ${count}`
    : `♡ Beğen · ${count}`;
  button.classList.toggle('is-liked', Boolean(post.liked_by_me));
}

async function toggleLike(postId) {
  if (!currentUser) {
    window.location.href = '/giris';
    return;
  }

  try {
    const result = await getJSON(`/api/posts/${encodeURIComponent(postId)}/like`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });

    const updatePost = post => {
      if (String(post.id) === String(postId)) {
        post.like_count = result.like_count;
        post.liked_by_me = result.liked;
      }
    };

    latestPosts.forEach(updatePost);
    popularPosts.forEach(updatePost);

    renderList(latestPosts, 'latest-posts');
    renderList(popularPosts, 'popular-posts');

    const updatedPost = [...latestPosts, ...popularPosts]
      .find(post => String(post.id) === String(postId));

    if (updatedPost) showPost(postId);
  } catch (error) {
    alert('Beğeni işlemi gerçekleştirilemedi.');
    console.error(error);
  }
}

async function loadHome() {
  try {
    const params = new URLSearchParams(window.location.search);
    const category = params.get('category') || '';
    const search = normalizeText(params.get('q') || '');

    const [posts, popular, userResponse] = await Promise.all([
      getJSON('/api/posts'),
      getJSON('/api/posts/popular'),
      fetch('/api/auth/me').then(response =>
        response.ok ? response.json() : null
      ).catch(() => null)
    ]);

    latestPosts = Array.isArray(posts) ? posts : [];
    popularPosts = Array.isArray(popular) ? popular : [];
    currentUser = userResponse?.user || userResponse || null;

    const filterPosts = list => list.filter(post => {
      const categoryMatch = !category || post.category === category;
      const searchable = normalizeText([
        post.title,
        post.excerpt,
        post.category,
        post.author_name
      ].join(' '));

      return categoryMatch && (!search || searchable.includes(search));
    });

    latestPosts = filterPosts(latestPosts);
    popularPosts = filterPosts(popularPosts);

    renderList(latestPosts, 'latest-posts');
    renderList(popularPosts, 'popular-posts');

    if (latestPosts.length) {
      showPost(latestPosts[0].id);
    } else {
      const reader = document.getElementById('reader');
      if (reader) reader.textContent = 'Gösterilecek yazı bulunamadı.';
    }
  } catch (error) {
    console.error(error);
    const reader = document.getElementById('reader');
    if (reader) reader.textContent = 'Yazılar şu anda yüklenemiyor.';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  loadHome();
});
