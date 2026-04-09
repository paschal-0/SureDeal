import Link from "next/link";
import type { ReactNode } from "react";
import { CircleHelp, History, Link2Off, Lightbulb, SearchX, ShieldAlert } from "lucide-react";

type EmptyStateVariant = "no-records" | "no-results" | "no-permission" | "no-linked-data";

type EmptyStateAction = {
  label: string;
  href: string;
};

type EmptyStateCardProps = {
  variant: EmptyStateVariant;
  title: string;
  description: string;
  primaryAction: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  helperText?: ReactNode;
  helperLink?: {
    label: string;
    href: string;
  };
};

export function EmptyStateCard({
  variant,
  title,
  description,
  primaryAction,
  secondaryAction,
  helperText,
  helperLink,
}: EmptyStateCardProps) {
  return (
    <div className="py-12">
      <div className="relative mx-auto w-full max-w-3xl">
        <div className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center opacity-40">
          <div className="h-96 w-96 rounded-full bg-gradient-to-tr from-[#C8F542]/30 to-[#73FCCF]/30 blur-3xl" />
        </div>

        <div className="group relative overflow-hidden rounded-[28px] bg-white dark:bg-[#111A42] p-12 text-center shadow-[0_12px_44px_rgba(25,28,24,0.05)] md:p-20">
          <div className="pointer-events-none absolute right-6 top-6 opacity-5">
            <div className="font-mono text-[8px] leading-none text-[#191C18] dark:text-[#EFF2EB]">
              • • • • •
              <br />
              • • • • •
              <br />
              • • • • •
              <br />
              • • • • •
            </div>
          </div>

          <div className="mb-8 inline-flex h-24 w-24 items-center justify-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227]">
            {variant === "no-records" ? (
              <History className="h-11 w-11 text-[#4F6600]/40 transition-transform duration-500 group-hover:scale-110" />
            ) : null}
            {variant === "no-results" ? (
              <SearchX className="h-11 w-11 text-[#4F6600]/40 transition-transform duration-500 group-hover:scale-110" />
            ) : null}
            {variant === "no-permission" ? (
              <ShieldAlert className="h-11 w-11 text-[#4F6600]/40 transition-transform duration-500 group-hover:scale-110" />
            ) : null}
            {variant === "no-linked-data" ? (
              <Link2Off className="h-11 w-11 text-[#4F6600]/40 transition-transform duration-500 group-hover:scale-110" />
            ) : null}
          </div>

          <div className="mx-auto max-w-md space-y-4">
            <h3 className="font-headline text-3xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-4xl">{title}</h3>
            <p className="text-sm leading-relaxed text-[#444935] dark:text-[#9EA8CC] md:text-base">{description}</p>
          </div>

          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Link
              href={primaryAction.href}
              className="rounded-full bg-[#C8F542] px-8 py-3.5 text-sm font-bold text-[#566E00] transition-all duration-300 hover:bg-gradient-to-r hover:from-[#C8F542] hover:to-[#73FCCF]"
            >
              {primaryAction.label}
            </Link>
            {secondaryAction ? (
              <Link
                href={secondaryAction.href}
                className="rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-8 py-3.5 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
              >
                {secondaryAction.label}
              </Link>
            ) : null}
          </div>
        </div>

        {helperText ? (
          <div className="mx-auto mt-10 flex max-w-xl items-start gap-4 rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227]/60 p-4 text-left">
            <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#73FCCF]">
              <Lightbulb className="h-4 w-4 text-[#00513D]" />
            </div>
            <div>
              <p className="font-label text-xs font-bold uppercase tracking-[0.18em] text-[#006C52]">Pro Tip</p>
              <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC]">
                {helperText}{" "}
                {helperLink ? (
                  <Link href={helperLink.href} className="font-bold text-[#006C52] hover:underline">
                    {helperLink.label}
                  </Link>
                ) : null}
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyStateInlinePermission({ ctaHref = "/unauthorized" }: { ctaHref?: string }) {
  return (
    <div className="rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-[#F2F4ED] dark:bg-[#0B1227] p-5">
      <div className="mb-2 flex items-center gap-2 text-[#93000A]">
        <CircleHelp className="h-4 w-4" />
        <span className="font-semibold">No permission to view this dataset.</span>
      </div>
      <Link href={ctaHref} className="text-sm font-semibold text-[#006C52] hover:underline">
        Return to allowed area
      </Link>
    </div>
  );
}

