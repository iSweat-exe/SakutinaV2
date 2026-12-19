import { LogOut } from "runeicons-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getPanelUser } from "@/lib/user";

/** Utilisateur connecté, avec la déconnexion en POST. Lit la session : à rendre dans un <Suspense>. */
export async function UserMenu() {
  const user = await getPanelUser();

  if (!user) {
    return null;
  }

  return (
    <div className="flex items-center gap-3 overflow-hidden rounded-lg border p-2 [html[data-sidebar=collapsed]_.app-shell_&]:flex-col [html[data-sidebar=collapsed]_.app-shell_&]:p-[3px] [html[data-sidebar=collapsed]_.app-shell_&]:gap-1">
      <Avatar className="shrink-0">
        {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
        <AvatarFallback>{user.name.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="sb-label flex min-w-0 flex-1 flex-col [html[data-sidebar=collapsed]_.app-shell_&]:hidden">
        <span className="truncate text-sm font-medium">{user.name}</span>
        <span className="truncate text-xs text-muted-foreground">{user.handle}</span>
      </div>
      <form action="/auth/signout" method="post">
        <Button
          type="submit"
          variant="ghost"
          size="icon"
          className="[html[data-sidebar=collapsed]_.app-shell_&]:size-8"
          aria-label="Log out"
        >
          <LogOut />
        </Button>
      </form>
    </div>
  );
}

export function UserMenuFallback() {
  return <Skeleton className="h-14 w-full" />;
}
