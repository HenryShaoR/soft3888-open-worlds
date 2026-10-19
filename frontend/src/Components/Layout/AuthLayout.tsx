import type { ReactNode } from "react";

export const authFieldClassName =
  "w-full rounded-xl border border-white/[0.08] bg-white/[0.065] px-4 py-3.5 text-base text-text-primary outline-none transition placeholder:text-text-subtle hover:bg-white/[0.08] focus:border-brand-primary/40 focus:bg-white/[0.09] focus:ring-4 focus:ring-brand-primary/10";

export const authFieldErrorClassName =
  "w-full rounded-xl border border-red-300/40 bg-white/[0.065] px-4 py-3.5 text-base text-text-primary outline-none transition placeholder:text-text-subtle hover:bg-white/[0.08] focus:border-red-300/50 focus:bg-white/[0.09] focus:ring-4 focus:ring-red-400/[0.08]";

export const authLabelClassName =
  "mb-2 block text-xs font-medium tracking-wide text-text-secondary";

export const authButtonClassName =
  "mt-2 w-full rounded-xl border border-white/[0.08] bg-brand-100 px-4 py-3.5 text-sm font-semibold text-dark-950 shadow-md transition hover:bg-brand-50 hover:shadow-lg focus:outline-none focus:ring-4 focus:ring-brand-primary/20 active:scale-[0.99] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed";

export type AuthLayoutProps = {
  heading: ReactNode;
  subheading: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
};

export default function AuthLayout({
  heading,
  subheading,
  title,
  subtitle,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-surface-base text-white">
      {/* Atmospheric background, kept in sync with the login and register pages */}
      <div className="absolute inset-0">
        <div
          className="
            absolute inset-0
            bg-[radial-gradient(circle_at_18%_22%,rgba(81,67,123,0.30),transparent_32%),
                radial-gradient(circle_at_78%_64%,rgba(25,79,93,0.20),transparent_36%),
                radial-gradient(circle_at_55%_105%,rgba(116,69,57,0.18),transparent_38%),
                linear-gradient(135deg,var(--color-surface-base)_0%,var(--color-dark-900)_46%,var(--color-dark-950)_100%)]
          "
        />

        <div
          className="
            absolute left-[12%] top-[17%]
            h-56 w-56 rounded-full
            bg-brand-200/10
            blur-3xl
            md:h-80 md:w-80
          "
        />

        <div
          className="
            absolute -bottom-24 -left-[5%]
            h-[48%] w-[65%]
            rotate-[-5deg]
            bg-black/70
            [clip-path:polygon(0_80%,12%_57%,23%_69%,38%_24%,53%_65%,65%_42%,79%_71%,100%_53%,100%_100%,0_100%)]
          "
        />

        <div
          className="
            absolute -bottom-28 right-[-8%]
            h-[46%] w-[64%]
            bg-black/80
            [clip-path:polygon(0_63%,14%_42%,27%_68%,43%_32%,55%_56%,72%_23%,83%_50%,100%_38%,100%_100%,0_100%)]
          "
        />

        <div
          className="
            absolute inset-0
            bg-[radial-gradient(circle_at_center,transparent_20%,rgba(3,4,7,0.28)_68%,rgba(2,3,5,0.78)_100%)]
          "
        />
      </div>

      <div className="relative z-10 flex min-h-screen items-center px-6 py-12 lg:px-16 xl:px-24">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-center lg:justify-between gap-16">
          <div
            className="
              pointer-events-none absolute
              h-[36rem] w-[36rem]
              rounded-full
              bg-brand-400/[0.06]
              blur-3xl
            "
          />

          <div className="hidden w-full max-w-2xl lg:block">
            <div className="mb-7 flex items-center gap-3">
              <img
                src="/src/assets/react.svg"
                alt="OpenWorld logo"
                className="h-10 w-10 object-contain"
              />

              <span className="text-2xl font-semibold text-text-primary">
                OpenWorld
              </span>
            </div>

            {heading}

            <p className="mt-4 max-w-xl text-sm sm:text-base leading-6 text-text-muted">
              {subheading}
            </p>
          </div>

          <section
            className="
              relative w-full max-w-md
              overflow-hidden
              rounded-3xl
              border border-white/[0.09]
              bg-surface-card/75
              px-7 py-8
              shadow-2xl
              backdrop-blur-2xl
              sm:px-10 sm:py-10
            "
          >
            <div
              className="
                pointer-events-none
                absolute -left-20 -top-24
                h-64 w-64
                rounded-full
                bg-brand-300/[0.08]
                blur-3xl
              "
            />

            <div className="relative">
              <div className="mb-8 text-center">
                <h1 className="text-2xl font-medium tracking-tight text-text-primary">
                  {title}
                </h1>

                <p className="mt-2 text-sm leading-6 text-text-muted">
                  {subtitle}
                </p>
              </div>

              {children}

              {footer && (
                <p className="mt-7 text-center text-sm text-text-subtle">
                  {footer}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
