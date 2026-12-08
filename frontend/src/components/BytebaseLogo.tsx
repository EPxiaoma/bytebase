import { useNavigate } from "@/app/router";
import { RouterLink } from "@/components/RouterLink";
import { useRecentVisit } from "@/hooks/useAppState";
import { cn } from "@/lib/utils";

type Props = {
  /** Optional route name — when set, the logo is wrapped in a link that records the visit. */
  readonly redirect?: string;
  readonly className?: string;
  readonly builtinTheme?: "light" | "dark";
};

// Internal edition renders plain text brand title without any icon or Bytebase branding.
export function BytebaseLogo({ className, redirect }: Props) {
  const { record } = useRecentVisit();
  const navigate = useNavigate();

  const content = (
    <span className="h-full w-full select-none flex flex-row items-center px-1 text-base font-semibold tracking-tight text-main whitespace-nowrap">
      数据库同步平台
    </span>
  );

  return (
    <div
      className={cn(
        "h-10 shrink-0 flex items-center overflow-hidden",
        className
      )}
    >
      {redirect ? (
        <RouterLink
          to={{ name: redirect }}
          className="h-full w-full cursor-pointer no-underline"
          onClick={() => {
            const route = navigate.resolve({ name: redirect });
            record(route.fullPath);
          }}
        >
          {content}
        </RouterLink>
      ) : (
        content
      )}
    </div>
  );
}
