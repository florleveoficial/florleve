import { createFileRoute, redirect } from "@tanstack/react-router";

// URL antiga /produto/$slug -> nova canônica /produtos/$slug (301).
// Mantém bookmarks e links antigos com um redirect permanente, sem perder
// autoridade de SEO.
export const Route = createFileRoute("/produto/$slug")({
  loader: async ({ params }) => {
    throw redirect({
      to: "/produtos/$slug",
      params: { slug: params.slug },
      statusCode: 301,
      replace: true,
    });
  },
  head: () => ({
    meta: [{ title: "Produto — Flor Leve" }, { name: "robots", content: "noindex" }],
  }),
});
