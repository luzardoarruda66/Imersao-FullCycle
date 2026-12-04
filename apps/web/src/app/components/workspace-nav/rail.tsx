import type { PersonProfile } from "@/lib/people";
import { RailNav } from "./rail-nav";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";

/** Trilho de seções: fundo `chrome`, logo no alto, as seções, e o tema e o avatar do usuário embaixo. */
export function Rail({ profile, markedAway }: { profile: PersonProfile; markedAway: boolean }) {
  return (
    <nav aria-label="Seções" className="flex w-rail shrink-0 flex-col items-center bg-chrome px-2 py-3">
      <div className="flex size-9 items-center justify-center rounded-card bg-sidebar-fg-strong text-small font-black text-sidebar">
        FC
      </div>
      <RailNav />
      <div className="flex-1" />
      <div className="flex flex-col items-center gap-3">
        <ThemeToggle />
        <UserMenu profile={profile} markedAway={markedAway} />
      </div>
    </nav>
  );
}
