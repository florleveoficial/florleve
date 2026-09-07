import { Link } from "@tanstack/react-router";

export type LegalSection = {
  title: string;
  paragraphs?: string[];
  list?: string[];
  link?: { label: string; to: string };
};

export function LegalPage({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: string[];
  sections: LegalSection[];
}) {
  return (
    <main className="container-page py-14 md:py-20">
      <div className="mx-auto max-w-3xl">
        <header className="space-y-4 text-center">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-foreground md:text-5xl">
            {title}
          </h1>
          <div className="mx-auto max-w-xl space-y-2">
            {intro.map((p, i) => (
              <p key={i} className="text-base leading-relaxed text-muted-foreground">
                {p}
              </p>
            ))}
          </div>
        </header>

        <div className="mt-12 space-y-10">
          {sections.map((section) => (
            <section key={section.title} className="space-y-3">
              <h2 className="font-display text-xl font-semibold text-foreground md:text-2xl">
                {section.title}
              </h2>
              {section.paragraphs?.map((p, i) => (
                <p key={i} className="text-sm leading-relaxed text-muted-foreground md:text-base">
                  {p}
                </p>
              ))}
              {section.list && (
                <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground md:text-base">
                  {section.list.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              )}
              {section.link && (
                <p className="text-sm leading-relaxed text-muted-foreground md:text-base">
                  <Link
                    to={section.link.to}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {section.link.label}
                  </Link>
                </p>
              )}
            </section>
          ))}
        </div>

        <div className="mt-14 text-center">
          <Link
            to="/produtos"
            className="inline-flex items-center justify-center rounded-full bg-primary px-8 py-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Voltar às compras
          </Link>
        </div>
      </div>
    </main>
  );
}
