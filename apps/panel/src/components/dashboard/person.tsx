import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

/** Photo de profil (ou initiales) suivie d'un nom : la façon unique de montrer un membre. */
export function Person({
  name,
  avatarUrl,
  className,
  children,
}: Readonly<{ name: string; avatarUrl: string | null; className?: string; children?: React.ReactNode }>) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <Avatar className="size-6">
        {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
        <AvatarFallback className="text-[10px] font-medium">
          {name
            .replace(/^Member …/, "")
            .slice(0, 2)
            .toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <span className="truncate font-medium">{name}</span>
      {children}
    </span>
  );
}
