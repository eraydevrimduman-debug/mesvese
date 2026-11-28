fetch('posts.json')
  .then(response => response.json())
  .then(posts => {
    document.getElementById('posts').innerHTML = posts.map(post => `
      <article class="post">
        <span class="category">${post.category}</span>
        <h3>${post.title}</h3>
        <p>${post.excerpt}</p>
      </article>`).join('');
  })
  .catch(() => {
    document.getElementById('posts').textContent = 'Yazılarımız yakında burada.';
  });
document.getElementById('year').textContent = new Date().getFullYear();
