"use client";

import { useState } from "react";
import { Icon, type IconName } from "./icon";
import { FLAGS, LANGUAGES } from "./languages";
import { useDialog } from "./modal";
import { TEXT_SIZES, TINTS, THEMES, usePrefs, writePrefs, type TextSize, type Theme, type Tint } from "./prefs";
import { useToast } from "./toast";

const THEME_LABEL: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };
const THEME_ICON: Record<Theme, IconName> = { light: "sun", dark: "moon", system: "monitor" };
const TINT_LABEL: Record<Tint, string> = { green: "Green", teal: "Teal", blue: "Blue", plum: "Plum", amber: "Amber" };
const SIZE_LABEL: Record<TextSize, string> = { s: "Small", m: "Default", l: "Large" };

const SECTIONS = [
  { id: "look", label: "Appearance", icon: "sliders2" },
  { id: "lang", label: "Language", icon: "globe" },
] as const;

function LanguageSection({ current, say }: Readonly<{ current: string; say: (text: string) => void }>) {
  return (
    <section className="stsec">
      <h3>Language</h3>
      <p>The panel is only available in English for now.</p>
      <div className="stlangs">
        {LANGUAGES.map((language) => (
          <button
            key={language.id}
            type="button"
            lang={language.id}
            aria-pressed={current === language.id}
            onClick={() => {
              writePrefs({ lang: language.id });
              say(`Language: ${language.name}`);
            }}
          >
            <svg
              className="stflag"
              viewBox="0 0 3 2"
              preserveAspectRatio="none"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: FLAGS[language.flag] }}
            />
            <span>{language.name}</span>
            <Icon name="check" className="stok" />
          </button>
        ))}
      </div>
    </section>
  );
}

/** The Settings window, opened from the sidebar. Choices apply at once and stay in this browser. */
export function SettingsDialog({ onClose }: Readonly<{ onClose: () => void }>) {
  const prefs = usePrefs();
  const toast = useToast();
  const { dialog, onKeyDown } = useDialog(onClose);
  const [section, setSection] = useState<(typeof SECTIONS)[number]["id"]>("look");
  const say = (text: string) => toast.ok(text, { key: "prefs" });

  return (
    <div className="stov" onKeyDown={onKeyDown}>
      <button type="button" className="stbd" aria-label="Close settings" tabIndex={-1} onClick={onClose} />
      <div ref={dialog} className="stm" role="dialog" aria-modal="true" aria-label="Settings" tabIndex={-1}>
        <header>
          <h2>Settings</h2>
          <button type="button" className="icb" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <div className="stbody">
          <nav className="stnav" aria-label="Settings sections">
            {SECTIONS.map((item) => (
              <button key={item.id} type="button" aria-pressed={section === item.id} onClick={() => setSection(item.id)}>
                <Icon name={item.icon} />
                {item.label}
              </button>
            ))}
          </nav>
          <div className="stpane">
            {section === "lang" ? (
              <LanguageSection current={prefs.lang} say={say} />
            ) : (
              <>
                <section className="stsec">
                  <h3>Theme</h3>
                  <p>System follows your device.</p>
                  <div className="stthemes">
                    {THEMES.map((theme) => (
                      <button
                        key={theme}
                        type="button"
                        className={`stth v-${theme}`}
                        aria-pressed={prefs.theme === theme}
                        onClick={() => {
                          writePrefs({ theme });
                          say(`Theme: ${THEME_LABEL[theme]}`);
                        }}
                      >
                        <span className="stprev" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        <span className="stlab">
                          <Icon name={THEME_ICON[theme]} />
                          {THEME_LABEL[theme]}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
                <section className="stsec">
                  <h3>Tint</h3>
                  <p>The accent colour of the panel.</p>
                  <div className="sttints">
                    {TINTS.map((tint) => (
                      <button
                        key={tint}
                        type="button"
                        className={`sttint t-${tint}`}
                        aria-pressed={prefs.tint === tint}
                        onClick={() => {
                          writePrefs({ tint });
                          say(`Tint: ${TINT_LABEL[tint]}`);
                        }}
                      >
                        <i />
                        <span>{TINT_LABEL[tint]}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section className="stsec">
                  <h3>Text size</h3>
                  <p>Applies to the content of each page.</p>
                  <div className="stsizes">
                    {TEXT_SIZES.map((size) => (
                      <button
                        key={size}
                        type="button"
                        className={`z-${size}`}
                        aria-pressed={prefs.size === size}
                        onClick={() => {
                          writePrefs({ size });
                          say(`Text size: ${SIZE_LABEL[size]}`);
                        }}
                      >
                        {SIZE_LABEL[size]}
                      </button>
                    ))}
                  </div>
                </section>
                <section className="stsec strow">
                  <div>
                    <h3>Reduce motion</h3>
                    <p>Turns off animations and transitions.</p>
                  </div>
                  <button
                    type="button"
                    className="switch"
                    role="switch"
                    aria-checked={prefs.calm}
                    aria-label="Reduce motion"
                    onClick={() => {
                      writePrefs({ calm: !prefs.calm });
                      say(prefs.calm ? "Animations on" : "Animations reduced");
                    }}
                  >
                    <span className="k" />
                  </button>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
