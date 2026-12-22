"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/v2/icon";
import { animateDice, animatePane, animateStep, isStill } from "./landing-motion";

/** The interactive examples of the landing page. Nothing here reads or changes anything. */

const END = 12;
const HITS: Readonly<Record<string, readonly [number, number]>> = {
  announcements: [1, 8],
  general: [2, 9],
  media: [3, 10],
  rules: [4, 11],
};
const EVENTS: readonly (readonly [number, string, string, IconName, string])[] = [
  [1, "03:12:04", "bad", "trash", "mod_alex deleted #announcements"],
  [2, "03:12:05", "bad", "trash", "mod_alex deleted #general"],
  [3, "03:12:06", "bad", "trash", "mod_alex deleted #media"],
  [4, "03:12:07", "bad", "trash", "mod_alex deleted #rules"],
  [5, "03:12:07", "act", "shield", "Limit passed: 4 deletions in 60 seconds"],
  [6, "03:12:08", "act", "lock", "mod_alex loses every role and is banned"],
  [7, "03:12:09", "", "rot", "Restoring from the last snapshot"],
  [12, "03:12:31", "good", "check", "4 channels restored. Owner alerted."],
];
const GROUPS: readonly (readonly [string, readonly string[], IconName])[] = [
  ["Information", ["rules", "announcements"], "hash"],
  ["Chat", ["general", "media", "off-topic"], "hash"],
  ["Voice", ["Lounge", "Gaming"], "volume"],
];

export function AttackDemo() {
  const [step, setStep] = useState(0);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const run = (next: number) => {
      if (isStill()) {
        setStep(END);
        return;
      }
      setStep(next);
      const wait = next === 0 ? 1600 : next === END ? 6000 : next === 5 ? 1200 : 750;
      timer = setTimeout(() => run(next === END ? 0 : next + 1), wait);
    };
    // Deferred: the first state is the server render.
    timer = setTimeout(() => run(turn === 0 ? 0 : 1), 0);
    return () => clearTimeout(timer);
  }, [turn]);

  const status =
    step === 0 ? "Watching" : step <= 5 ? "Under attack" : step === 6 ? "Attacker stopped" : step < END ? "Restoring…" : "Server restored";
  const state = (name: string) => {
    const hit = HITS[name];
    return !hit || step < hit[0] ? "" : step < hit[1] ? "gone" : "back";
  };

  return (
    <div className={step >= 1 && step <= 5 ? "demo bad" : "demo"} role="group" aria-label="Example: Sakutina stopping an attack">
      <div className="dh">
        <b>Your server</b>
        <span className="st" role="status">
          <i />
          {status}
        </span>
      </div>
      <div className="db">
        <div className="chs" aria-hidden="true">
          {GROUPS.map(([group, names, icon]) => (
            <div key={group} className="contents">
              <div className="cat">{group}</div>
              {names.map((name) => (
                <div key={name} className={`ch ${state(name)}`}>
                  <Icon name={icon} />
                  <s>{name}</s>
                  <Icon name="check" className="ok" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="log">
          {step === 0 && <p className="idle">All quiet. Sakutina is watching admin actions.</p>}
          {EVENTS.filter(([at]) => at <= step).map(([at, time, kind, icon, text]) => (
            <div key={at} className={`ev ${kind}`}>
              <time>{time}</time>
              <Icon name={icon} />
              <span>{text}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="df">
        <span>Channels, roles and permissions come back. Deleted messages can’t.</span>
        <button type="button" className="btn sec" onClick={() => setTurn((value) => value + 1)}>
          <Icon name="rot" />
          Replay
        </button>
      </div>
    </div>
  );
}

const Box = () => (
  <span className="bx">
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  </span>
);

const Title = ({ icon, children }: Readonly<{ icon: IconName; children: string }>) => (
  <h3>
    <Icon name={icon} />
    {children}
  </h3>
);

function RaidCard() {
  const [raid, setRaid] = useState(false);
  const bars = [14, 22, 10, 18, 26, 16, 20, 14, 22, 12, 18, 24];
  const spike = [62, 88, 100, 92, 74];

  return (
    <article className="cell">
      <div className="viz">
        <div className="joins" aria-hidden="true">
          {bars.map((height, i) => (
            <i key={i} className={raid && i > 6 ? "x" : ""} style={{ height: `${raid && i > 6 ? spike[i - 7] : height}%` }} />
          ))}
        </div>
        <div className="vl" role="status">
          <span>Joins per minute</span>
          <b className={raid ? "bad" : ""}>{raid ? "Server locked" : "Calm"}</b>
        </div>
        <button type="button" className="try" onClick={() => setRaid(!raid)}>
          <Icon name="users" />
          {raid ? "Lift the lockdown" : "Simulate a raid"}
        </button>
      </div>
      <Title icon="shield">Anti-Raid</Title>
      <p>Spots a burst of new accounts, locks channels and raises verification.</p>
    </article>
  );
}

const reasonOf = (text: string) => {
  if (/(https?:\/\/|www\.|\.(com|gg|io|net|example)\b)/i.test(text)) return "Link";
  if (/free nitro|scam/i.test(text)) return "Banned word";
  const shouting = text.replace(/[^A-Za-z]/g, "").length > 6 && text === text.toUpperCase();
  return shouting || /(.)\1{5,}/.test(text) ? "Spam" : "";
};

function AutoModCard() {
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<{ text: string; why: string } | null>(null);
  const [hits, setHits] = useState(0);
  const send = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const why = reasonOf(text);
    setDraft("");
    setSent({ text, why });
    if (why) setHits(hits + 1);
  };
  const tone = !sent ? "" : sent.why ? "bad" : "okk";
  const stage = ["Deleted, warning", "Deleted, 10 min timeout", "Deleted, 1 h timeout"][Math.min(hits, 3) - 1];
  const verdict = !sent ? "Send something to see what happens." : sent.why ? `${sent.why}. ${stage}` : "Looks fine, message stays.";

  return (
    <article className="cell">
      <div className="viz">
        <form
          className="say"
          onSubmit={(event) => {
            event.preventDefault();
            send(draft);
          }}
        >
          <input
            className="in"
            type="text"
            aria-label="Write a test message"
            placeholder="Write a test message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" className="try">
            Send
          </button>
        </form>
        <div className="ex">
          <button type="button" onClick={() => send("claim it at discord-gift.example")}>
            A link
          </button>
          <button type="button" onClick={() => send("JOIN MY SERVER RIGHT NOW")}>
            Shouting
          </button>
          <button type="button" onClick={() => send("free nitro for everyone")}>
            Banned word
          </button>
        </div>
        <div className="out" role="status">
          {sent && <p className={`msg ${tone}`}>{sent.text}</p>}
          <div className={`res ${tone}`}>
            <Icon name="gavel" />
            {verdict}
          </div>
        </div>
      </div>
      <Title icon="gavel">Auto-Mod</Title>
      <p>Spam, links, banned words and your own regex, with actions that escalate.</p>
    </article>
  );
}

const SIGNALS = [
  ["age", "Account created this week", 38],
  ["names", "Many name changes", 32],
  ["idle", "No activity in 30 days", 14],
] as const;

function VerificationCard() {
  const [on, setOn] = useState<Record<string, boolean>>({ age: true, names: true });
  const score = SIGNALS.reduce((total, [key, , weight]) => total - (on[key] ? weight : 0), 92);
  const tone = score >= 70 ? "ok" : score >= 35 ? "" : "bad";

  return (
    <article className="cell">
      <div className="viz">
        <div className={`sc ${tone}`} role="status">
          <b>{score}</b>
          <span>/ 100 reliability</span>
          <em>{score >= 70 ? "Trusted" : score >= 35 ? "To review" : "Flagged"}</em>
        </div>
        <div className={`meter ${tone}`}>
          <i style={{ width: `${score}%` }} />
        </div>
        <div className="sig">
          {SIGNALS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={on[key] ? "chk on" : "chk"}
              aria-pressed={!!on[key]}
              onClick={() => setOn({ ...on, [key]: !on[key] })}
            >
              <Box />
              {label}
            </button>
          ))}
        </div>
      </div>
      <Title icon="eye">Verification</Title>
      <p>A CAPTCHA gate at the door, and a risk score that flags suspicious accounts.</p>
    </article>
  );
}

export const ProtectionCards = () => (
  <div className="tri">
    <RaidCard />
    <AutoModCard />
    <VerificationCard />
  </div>
);

const NODES: readonly (readonly [IconName, string, string])[] = [
  ["door", "When", "A member joins"],
  ["clock", "Then", "Wait 10 minutes"],
  ["users", "Then", "Give a role"],
  ["message", "Then", "Say welcome"],
];
const NARRATION = [
  "A new member joined.",
  "Waiting (10 minutes, sped up here).",
  "Role “Member” given.",
  "Welcome message posted.",
  "Done. The whole flow ran on its own.",
];

export function FlowDemo() {
  const [run, setRun] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);

  useEffect(() => () => clearInterval(timer.current), []);
  useEffect(() => {
    if (ref.current && run >= 0 && run < 4) animateStep(ref.current, run);
  }, [run]);

  const start = () => {
    clearInterval(timer.current);
    if (isStill()) {
      setRun(4);
      return;
    }
    let next = 0;
    setRun(next);
    timer.current = setInterval(() => {
      setRun(++next);
      if (next >= 4) clearInterval(timer.current);
    }, 800);
  };

  return (
    <div ref={ref}>
      <div className="flow" role="group" aria-label="Example flow">
        {NODES.map(([icon, when, label], i) => (
          <div key={label} className="contents">
            {i > 0 && (
              <span className="wire">
                <i className="spark" aria-hidden="true" />
              </span>
            )}
            <div className={run >= i ? "node lit" : "node"}>
              <span className="tl">
                <Icon name={icon} />
              </span>
              <span>
                <small>{when}</small>
                <b>{label}</b>
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="runb">
        <button type="button" className="btn sec" onClick={start}>
          <Icon name="bolt" />
          {run >= 4 ? "Run it again" : "Run this flow"}
        </button>
        <p role="status">{NARRATION[run] ?? "Press run to watch it step by step."}</p>
      </div>
    </div>
  );
}

const FEATURES = [
  ["eco", "coins", "A living economy", "Jobs, a shop, a member market and virtual trading."],
  ["dice", "dice", "Casino", "Seven games paid in server coins, with limits you set."],
  ["xp", "trophy", "Levels, quests, achievements", "Activity earns XP and fills a profile card."],
  ["tk", "ticket", "Tickets", "A button to ask for help, a private channel to answer."],
  ["role", "users", "Reaction roles", "Members pick their own roles."],
  ["emb", "pen", "Embed editor", "Compose rich messages visually."],
] as const;
const SHOP = [
  ["Profile badge", 300],
  ["Custom color", 500],
] as const;
const COLORS = [
  ["#2B5846", "Green"],
  ["#2C5282", "Blue"],
  ["#6B3A68", "Plum"],
  ["#8A5314", "Amber"],
] as const;

export function CommunityDemo() {
  const [tab, setTab] = useState<(typeof FEATURES)[number][0]>("eco");
  const [coins, setCoins] = useState(250);
  const [owned, setOwned] = useState<Record<string, boolean>>({});
  const [dice, setDice] = useState<readonly [number, number]>([3, 4]);
  const [diceText, setDiceText] = useState("Roll two dice.");
  const [progress, setProgress] = useState({ xp: 70, level: 4 });
  const [ticket, setTicket] = useState(false);
  const [roles, setRoles] = useState<Record<string, boolean>>({ Gamer: true });
  const [embed, setEmbed] = useState<{ title: string; text: string; color: string }>({
    title: "Movie night",
    text: "Friday at 9 p.m. in the Lounge.",
    color: "#2B5846",
  });
  const ref = useRef<HTMLDivElement>(null);
  const firstTab = useRef(tab);
  const firstDice = useRef(dice);

  useEffect(() => {
    if (ref.current && firstTab.current !== tab) {
      firstTab.current = tab;
      animatePane(ref.current);
    }
  }, [tab]);
  useEffect(() => {
    if (ref.current && firstDice.current !== dice) animateDice(ref.current);
  }, [dice]);

  const roll = () => {
    if (coins < 50) {
      setDiceText("Not enough coins. Work a shift first.");
      return;
    }
    const a = 1 + Math.floor(Math.random() * 6);
    const b = 1 + Math.floor(Math.random() * 6);
    const win = a + b >= 8;
    setDice([a, b]);
    setCoins(coins + (win ? 50 : -50));
    setDiceText(`${a + b}${win ? ": you win 50 coins." : ": you lose 50 coins."}`);
  };
  const chat = () => {
    const xp = progress.xp + 15;
    setProgress(xp >= 100 ? { xp: 0, level: progress.level + 1 } : { ...progress, xp });
  };
  const picked = Object.keys(roles).filter((name) => roles[name]);

  return (
    <div className="play" ref={ref}>
      <div className="pl" role="tablist" aria-label="Community features">
        {FEATURES.map(([id, icon, title, text]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? "pt on" : "pt"}
            onClick={() => setTab(id)}
          >
            <Icon name={icon} />
            <span>
              <b>{title}</b>
              <small>{text}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="stage" role="tabpanel">
        <div className="pane" key={tab}>
          {tab === "eco" && (
            <>
              <div className="big">
                <b>{coins}</b>
                <span>coins in your wallet</span>
              </div>
              <button type="button" className="go2" onClick={() => setCoins(coins + 120)}>
                <Icon name="coins" />
                Work a shift
              </button>
              <div className="rows">
                {SHOP.map(([name, price]) => (
                  <div className="row" key={name}>
                    <span className="grow">{name}</span>
                    <span className="num">{price}</span>
                    <button
                      type="button"
                      className="try"
                      onClick={() => {
                        if (owned[name] || coins < price) return;
                        setCoins(coins - price);
                        setOwned({ ...owned, [name]: true });
                      }}
                    >
                      {owned[name] ? "Owned" : coins < price ? `Need ${price - coins}` : "Buy"}
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
          {tab === "dice" && (
            <>
              <div className="dice" aria-hidden="true">
                <span>{dice[0]}</span>
                <span>{dice[1]}</span>
              </div>
              <p className="say2" role="status">
                {diceText}
              </p>
              <button type="button" className="go2" onClick={roll}>
                <Icon name="dice" />
                Bet 50 coins
              </button>
              <p className="hint">{coins} coins left. Win on 8 or more.</p>
            </>
          )}
          {tab === "xp" && (
            <>
              <div className="big">
                <b>Level {progress.level}</b>
                <span>{progress.xp} / 100 XP</span>
              </div>
              <div className="meter ok">
                <i style={{ width: `${progress.xp}%` }} />
              </div>
              <p className="say2" role="status">
                {progress.xp === 0 ? `Level up! You reached level ${progress.level}.` : "Each message earns XP."}
              </p>
              <button type="button" className="go2" onClick={chat}>
                <Icon name="message" />
                Send a message
              </button>
            </>
          )}
          {tab === "tk" &&
            (ticket ? (
              <>
                <div className="chan">
                  <Icon name="lock" />
                  ticket-0042
                </div>
                <p className="bubble">Hi, a staff member will be with you shortly. What happened?</p>
                <button type="button" className="go2 quiet" onClick={() => setTicket(false)}>
                  Close ticket
                </button>
              </>
            ) : (
              <>
                <p className="say2">Need help? Press the button and a private channel opens.</p>
                <button type="button" className="go2" onClick={() => setTicket(true)}>
                  <Icon name="ticket" />
                  Open a ticket
                </button>
              </>
            ))}
          {tab === "role" && (
            <>
              <p className="say2">Pick your roles.</p>
              <div className="roles">
                {["Gamer", "Artist", "Movie nights"].map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={roles[name] ? "chk on" : "chk"}
                    aria-pressed={!!roles[name]}
                    onClick={() => setRoles({ ...roles, [name]: !roles[name] })}
                  >
                    <Box />
                    {name}
                  </button>
                ))}
              </div>
              <p className="hint" role="status">
                {picked.length ? `You have: ${picked.join(", ")}.` : "No role yet."}
              </p>
            </>
          )}
          {tab === "emb" && (
            <>
              <input
                className="in"
                type="text"
                aria-label="Embed title"
                value={embed.title}
                onChange={(event) => setEmbed({ ...embed, title: event.target.value })}
              />
              <input
                className="in"
                type="text"
                aria-label="Embed text"
                value={embed.text}
                onChange={(event) => setEmbed({ ...embed, text: event.target.value })}
              />
              <div className="swa" role="group" aria-label="Embed color">
                {COLORS.map(([color, name]) => (
                  <button
                    key={color}
                    type="button"
                    className={embed.color === color ? "on" : ""}
                    style={{ background: color }}
                    aria-label={name}
                    aria-pressed={embed.color === color}
                    onClick={() => setEmbed({ ...embed, color })}
                  />
                ))}
              </div>
              <div className="emb" style={{ borderLeftColor: embed.color }}>
                <b>{embed.title}</b>
                <span>{embed.text}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
