import { Link } from "@tanstack/react-router";
import { MediaSlot } from "@/components/MediaSlot";
import { categoryImageMap, type Category } from "@florleve/shared/lib/catalog";

export function CategoryCard({ category }: { category: Category }) {
  const imageSrc = category.image ?? categoryImageMap[category.slug] ?? "/banner-01-home.png";

  return (
    <Link
      to="/categoria/$slug"
      params={{ slug: category.slug }}
      className="group block h-full w-full overflow-hidden rounded-[1.125rem] border border-[#EDE9FE] bg-white shadow-[0_4px_18px_rgba(40,35,46,0.04)] transition-all duration-200 hover:-translate-y-1 hover:border-[#A78BFA] hover:shadow-[0_14px_28px_rgba(109,40,217,0.08)]"
    >
      <MediaSlot
        ratio={4 / 5}
        rounded="none"
        imageSrc={imageSrc}
        alt={category.name.replace("Acessorios", "Acessórios")}
        className="border-0 border-b border-[#F1ECF8] transition-transform duration-300 group-hover:scale-[1.02]"
      />

      <div className="p-4">
        <h3 className="text-base font-semibold text-[#28232E] transition-colors group-hover:text-[#7C3AED]">
          {category.name.replace("Acessorios", "Acessórios")}
        </h3>

        <p className="mt-1 line-clamp-2 text-xs text-[#746C7C]">{category.description}</p>
      </div>
    </Link>
  );
}
