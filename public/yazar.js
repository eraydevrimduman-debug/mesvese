document.addEventListener("DOMContentLoaded", async () => {
  const authorName = document.getElementById("authorName");
  const authorBio = document.getElementById("authorBio");
  const authorPosts = document.getElementById("authorPosts");

  const params = new URLSearchParams(window.location.search);
  const authorId = params.get("id");

  if (!authorId) {
    authorName.textContent = "Yazar bulunamadı";
    authorPosts.textContent = "Geçerli bir yazar profili belirtilmedi.";
    return;
  }

  try {
    const response = await fetch(
      `/api/authors/${encodeURIComponent(authorId)}`
    );

    if (!response.ok) {
      throw new Error("Yazar profili bulunamadı.");
    }

    const result = await response.json();

    authorName.textContent = result.author.name;
    authorBio.textContent =
      result.author.bio || "Bu yazar henüz biyografisini paylaşmadı.";

    document.title = `${result.author.name} | Mesvese`;

    authorPosts.replaceChildren();

    if (!result.posts || result.posts.length === 0) {
      authorPosts.textContent = "Bu yazarın henüz yayımlanmış yazısı bulunmuyor.";
      authorPosts.className = "author-empty";
      return;
    }

    result.posts.forEach(post => {
      const article = document.createElement("article");
      article.className = "author-post";

      const meta = document.createElement("div");
      meta.className = "author-post-meta";

      const date = post.published_at
        ? new Date(post.published_at).toLocaleDateString("tr-TR")
        : "";

      meta.textContent = `${post.category} · ${date}`;

      const title = document.createElement("h3");
      const link = document.createElement("a");

      link.href = `/yazi.html?slug=${encodeURIComponent(post.slug)}`;
      link.textContent = post.title;

      title.appendChild(link);

      const excerpt = document.createElement("p");
      excerpt.textContent = post.excerpt || "";

      article.append(meta, title, excerpt);
      authorPosts.appendChild(article);
    });

  } catch (error) {
    authorName.textContent = "Profil yüklenemedi";
    authorPosts.textContent = error.message;
  }
});
