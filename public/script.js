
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

function getVisitorId() {
  const key = 'mesvese_visitor_id';

  try {
    let id = localStorage.getItem(key);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    if (!window.mesveseVisitorId) {
      window.mesveseVisitorId = crypto.randomUUID();
    }
    return window.mesveseVisitorId;
  }
}

const visitorId = getVisitorId();

async function getJSON(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.headers || {}),
      'X-Visitor-ID': visitorId
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${data.error || 'İstek başarısız.'}`);
  }

  return data;
}

function createPostItem(post, container) {
  const item = document.createElement('article');
  item.className = 'post-item';
  item.dataset.postId = String(post.id);

  const title = document.createElement('button');
  title.className = 'post-item-title';
  title.type = 'button';
  title.textContent = post.title || 'Başlıksız';
  title.addEventListener('click', () => showPost(post.id));

  const meta = document.createElement('p');
  meta.className = 'post-item-meta';
  meta.textContent = `${post.author_name || 'Mesvese'} · ${Number(post.like_count || 0)} beğeni`;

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

  posts.forEach(post => createPostItem(post, container));
}

function findPost(postId) {
  return [...latestPosts, ...popularPosts].find(
    post => String(post.id) === String(postId)
  );
}

function showPost(postId) {
  const post = findPost(postId);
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
  meta.textContent = `${post.author_name || 'Mesvese'} · ${formatDate(post.published_at || post.created_at)}`;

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
    item.classList.toggle(
      'selected',
      item.dataset.postId === String(postId)
    );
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
  const button = document.querySelector('#reader .like-button');
  if (button) button.disabled = true;

  try {
    const result = await getJSON(
      `/api/posts/${encodeURIComponent(postId)}/like`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      }
    );

    const updatePost = post => {
      if (String(post.id) === String(postId)) {
        post.like_count = result.like_count;
        post.liked_by_me = result.liked;
      }
    };

    latestPosts.forEach(updatePost);
    popularPosts.forEach(updatePost);

    popularPosts.sort((a, b) =>
      Number(b.like_count || 0) - Number(a.like_count || 0)
    );

    renderList(latestPosts, 'latest-posts');
    renderList(popularPosts, 'popular-posts');

    showPost(postId);
  } catch (error) {
    alert(`Beğeni hatası: ${error.message}`);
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
      fetch('/api/auth/me', {
        credentials: 'same-origin'
      }).then(response =>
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
    if (reader) {
      reader.textContent = `Yazılar yüklenemedi: ${error.message}`;
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  loadHome();
});

