import { GoalCalculator } from "@/components/docs/goal-calculator";
import { Code, P, UL } from "@/components/docs/prose";
import type { DocPage } from "./types";

export const progression: DocPage = {
  slug: "progression",
  title: "XP, quests and jobs",
  summary: "Levels, achievements, quests and jobs give members something to aim for.",
  sections: [
    {
      id: "xp",
      title: "XP and levels",
      body: (
        <P>
          Members earn XP by chatting, being in voice, reacting and winning events, with a delay between gains and a daily cap so that
          nobody can farm it. <Code>/me xp</Code> shows your level and rank. Administrators can announce level-ups in a channel and tune the
          rates from the XP &amp; levels page.
        </P>
      ),
    },
    {
      id: "achievements",
      title: "Achievements",
      body: (
        <P>
          Achievements unlock automatically from what you do on the server. <Code>/me achievements</Code> lists them; the dashboard shows
          how rare each one is.
        </P>
      ),
    },
    {
      id: "quests",
      title: "Quests",
      body: (
        <>
          <UL>
            <li>
              <strong>Daily and weekly quests</strong>: three of each, drawn for you. <Code>/me quests</Code> shows your progress.
            </li>
            <li>
              <strong>Community quest</strong>: one goal per week for the whole server (for example “send enough messages together”). When
              it is reached, the reserve pays everyone who took part.
            </li>
          </UL>
          <P>
            The community goal adapts to the size of the server: it counts the <strong>human members only, bots excluded</strong>. The first
            50 members count fully, the next 450 count for half, and the goal never goes under the level of a 5-member server. A small
            server gets a goal it can reach, and a large server is not given an impossible one just because most of its members are quiet.
          </P>
          <GoalCalculator />
        </>
      ),
    },
    {
      id: "jobs",
      title: "Jobs",
      body: (
        <P>
          Pick a job with <Code>/me job</Code>. It levels up as you play and changes what <Code>/economy work</Code> pays.
        </P>
      ),
    },
  ],
};
