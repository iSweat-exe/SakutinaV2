"use client";

import { STEP_OPTIONS, WINDOW_OPTIONS, stepDurations, stepWithAction } from "@/lib/panel-db/automod/automod-format";
import { LADDER_LIMITS, type Step } from "@/lib/panel-db/automod/automod-schema";
import { Dropdown, Icon } from "@/v2";
import { Stepper } from "./stepper";

export function Ladder({
  steps,
  windowHours,
  onChange,
}: Readonly<{
  steps: readonly Step[];
  windowHours: number;
  onChange: (steps: readonly Step[], windowHours: number, message: string) => void;
}>) {
  const replace = (index: number, step: Step) =>
    onChange(
      steps.map((item, position) => (position === index ? step : item)),
      windowHours,
      "Ladder updated",
    );
  const last = steps.at(-1)?.at ?? 0;
  const canAdd = steps.length < LADDER_LIMITS.steps && last < LADDER_LIMITS.at;

  return (
    <section aria-label="Escalation ladder">
      <div className="sh nxsh">
        <div>
          <h2 className="t">Escalation ladder</h2>
          <p>
            Offences add up per member across every rule and filter that follows the ladder. Each step starts at the offence count you set.
          </p>
        </div>
        <div className="nxdd">
          <Dropdown
            label="Counting period"
            value={String(windowHours)}
            onChange={(value) =>
              onChange(
                steps,
                Number(value),
                `Offences count ${WINDOW_OPTIONS.find((option) => option.value === value)!.label.toLowerCase()}`,
              )
            }
            options={WINDOW_OPTIONS}
          />
        </div>
      </div>
      {steps.map((step, index) => (
        <div key={index} className="nxrow nxstep">
          <span className="grow">
            <b>Step {index + 1}</b>
          </span>
          <Stepper
            label="Offences"
            value={step.at}
            min={index ? steps[index - 1]!.at + 1 : 1}
            max={index < steps.length - 1 ? steps[index + 1]!.at - 1 : LADDER_LIMITS.at}
            step={1}
            text={String(step.at)}
            onChange={(at) => replace(index, { ...step, at })}
          />
          <div className="nxdd">
            <Dropdown
              label="Sanction"
              value={step.action}
              onChange={(action) => replace(index, stepWithAction(step, action))}
              options={STEP_OPTIONS}
            />
          </div>
          {step.action === "warn" ? (
            <span className="nxdd nxgap" />
          ) : (
            <div className="nxdd">
              <Dropdown
                label="Duration"
                value={step.minutes === null ? "perm" : String(step.minutes)}
                onChange={(value) => replace(index, { ...step, minutes: value === "perm" ? null : Number(value) })}
                options={stepDurations(step)}
              />
            </div>
          )}
          <button
            type="button"
            className="nxx"
            aria-label="Remove step"
            onClick={() =>
              onChange(
                steps.filter((_, position) => position !== index),
                windowHours,
                "Step removed",
              )
            }
          >
            <Icon name="x" />
          </button>
        </div>
      ))}
      <div className="nxrow">
        <button
          type="button"
          className="btn sm soft"
          disabled={!canAdd}
          onClick={() =>
            onChange([...steps, { at: Math.min(LADDER_LIMITS.at, last + 2), action: "mute", minutes: 1_440 }], windowHours, "Step added")
          }
        >
          <Icon name="plus" />
          Add step
        </button>
      </div>
    </section>
  );
}
