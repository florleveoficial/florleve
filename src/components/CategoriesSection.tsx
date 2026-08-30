import { Link } from "@tanstack/react-router";
import { CategoryCard } from "@/components/CategoryCard";
import type { Category } from "@/lib/catalog";

type CategoriesSectionProps = {
  categories: Category[];
};

export function CategoriesSection({
  categories,
}: CategoriesSectionProps) {
  return (
    <section className="w-full overflow-hidden py-10 md:py-14">
      <div className="container-page">

        {/* Cabeçalho */}
        <div className="mb-6 flex items-end justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[#7C3AED]">
              Navegue por
            </span>

            <h2 className="mt-2 text-3xl font-semibold text-[#28232F]">
              Categorias
            </h2>
          </div>

          <Link
            to="/produtos"
            className="text-sm font-medium text-[#7C3AED] transition-colors hover:text-[#6D28D9]"
          >
            Ver tudo
          </Link>
        </div>

        {/* MOBILE: CARROSSEL / DESKTOP: 3 COLUNAS */}
        <div
          className="
            flex
            gap-3
            overflow-x-auto
            overscroll-x-contain
            scroll-smooth
            snap-x
            snap-mandatory
            pb-3

            md:grid
            md:grid-cols-3
            md:gap-5
            md:overflow-visible
            md:pb-0

            [&::-webkit-scrollbar]:hidden
            [-ms-overflow-style:none]
            [scrollbar-width:none]
          "
        >
          {categories.map((category) => (
            <div
              key={category.slug}
              className="
                w-[72%]
                min-w-[72%]
                flex-none
                snap-start

                sm:w-[45%]
                sm:min-w-[45%]

                md:w-auto
                md:min-w-0
              "
            >
              <CategoryCard category={category} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}