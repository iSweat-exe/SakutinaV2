import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { number } from "@/lib/format";
import type { Job } from "@/lib/panel-db/jobs/jobs-schema";

const UNITS: Record<string, string> = {
  voice_minutes: "minutes in voice",
  messages: "messages",
  work: "shifts",
  casino_plays: "casino games",
  market_trades: "stock trades",
};

/** The 20 challenges of a job: what each asks for and what it pays. `current` highlights the level being worked on. */
export function LevelTable({ job, current }: Readonly<{ job: Job; current?: number }>) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Level</TableHead>
          <TableHead className="text-right">{UNITS[job.metric] ?? job.metric}</TableHead>
          <TableHead className="text-right">XP</TableHead>
          <TableHead className="text-right">Coins</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {job.levels.map((level) => (
          <TableRow key={level.level} data-state={current === level.level ? "selected" : undefined}>
            <TableCell>{level.level}</TableCell>
            <TableCell className="text-right tabular-nums">{number(level.target)}</TableCell>
            <TableCell className="text-right tabular-nums">{number(level.xp)}</TableCell>
            <TableCell className="text-right tabular-nums">{number(level.coins)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
