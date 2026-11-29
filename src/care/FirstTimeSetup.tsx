import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Heart,
  House,
  MapPin,
  Sparkles,
} from "lucide-react";
import { callableFamily, useStore, validCompanionName } from "../store";
import { useZone } from "../zone/store";
import { ZoneMap } from "../zone/ZoneViews";

/**
 * Caregiver phone setup. Five calm questions, one at a time; all typing stays
 * on the phone. A cookie marks the run as seen so the flow appears once, and
 * Care tools can reopen it. Skipping a step keeps that step's saved value.
 */
const SEEN_COOKIE = "wayhome-setup-seen";

export function hasSeenSetup(): boolean {
  if (typeof document === "undefined") return true;
  return document.cookie
    .split(";")
    .some((part) => part.trim() === `${SEEN_COOKIE}=1`);
}

function markSetupSeen() {
  if (typeof document === "undefined") return;
  document.cookie = `${SEEN_COOKIE}=1; path=/; max-age=31536000; samesite=lax`;
}

const STEP_LABELS = [
  "Wearer's name",
  "Companion",
  "Family to call",
  "Home & safety",
  "All set",
] as const;

export function FirstTimeSetup({
  reopened,
  onFinish,
}: {
  /** Reopened from Care tools: finish returns to the tools list. */
  reopened: boolean;
  onFinish: () => void;
}) {
  const s = useStore();
  const z = useZone();
  const [step, setStep] = useState(0);
  const [wearer, setWearer] = useState(s.settings.wearer);
  const [companion, setCompanion] = useState(
    reopened ? s.settings.companionName : "Momo",
  );
  const [family, setFamily] = useState<string[]>(
    () => callableFamily(s).map((c) => c.id),
  );
  const radiusAtStart = useRef(z.radiusM);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    root.current?.closest(".phone-scroll")?.scrollTo({ top: 0 });
  }, [step]);

  const finish = () => {
    markSetupSeen();
    onFinish();
  };

  const next = () => {
    if (step === 0) {
      const clean = wearer.trim();
      if (!clean) return;
      s.settingsUpdate({ wearer: clean });
    } else if (step === 1) {
      if (!validCompanionName(companion)) return;
      s.saveCompanionName(companion);
    } else if (step === 2) {
      if (!family.length || !s.saveCallFamily(family)) return;
    } else if (step === 4) {
      finish();
      return;
    }
    setStep((current) => Math.min(4, current + 1));
  };

  const skip = () => {
    if (step === 3) z.setRadius(radiusAtStart.current);
    if (step === 4) {
      finish();
      return;
    }
    setStep((current) => Math.min(4, current + 1));
  };

  const toggleFamily = (id: string) =>
    setFamily((current) =>
      current.includes(id)
        ? current.filter((person) => person !== id)
        : [...current, id],
    );

  const homeName =
    s.landmarks.find((l) => l.id === "home")?.name ?? "Home";
  const chosenNames = callableFamily(s).map((c) => c.name).join(", ");
  const canContinue =
    step === 0
      ? wearer.trim().length > 0
      : step === 1
        ? validCompanionName(companion) !== null
        : step === 2
          ? family.length > 0
          : true;

  return (
    <section
      className="cph-setup"
      ref={root}
      aria-label="First-time setup"
      data-step={step}
    >
      <div className="cph-setup-head">
        <span className="cph-setup-kicker">FIRST-TIME SETUP</span>
        <h3>{reopened ? "Set things up" : "Let's set things up"}</h3>
        <div
          className="cph-setup-dots"
          role="img"
          aria-label={`Step ${step + 1} of ${STEP_LABELS.length}: ${STEP_LABELS[step]}`}
        >
          {STEP_LABELS.map((label, i) => (
            <span
              key={label}
              className={`${i === step ? "current" : ""} ${i < step ? "done" : ""}`}
            />
          ))}
        </div>
      </div>

      <div className="cph-setup-card">
        <p className="cph-setup-step">
          Step {step + 1} of {STEP_LABELS.length} · {STEP_LABELS[step]}
        </p>

        {step === 0 && (
          <>
            <House size={26} aria-hidden="true" />
            <h4>What should we call the wearer?</h4>
            <p>Only the first name shows on the watch.</p>
            <input
              className="cph-setup-input"
              aria-label="Wearer's name"
              value={wearer}
              maxLength={24}
              onChange={(e) => setWearer(e.target.value)}
              placeholder="Alex Chen"
            />
          </>
        )}

        {step === 1 && (
          <>
            <Sparkles size={26} aria-hidden="true" />
            <h4>What is your companion's name?</h4>
            <p>Momo says hello on the watch.</p>
            <input
              className="cph-setup-input"
              aria-label="Companion name"
              value={companion}
              maxLength={24}
              onChange={(e) => setCompanion(e.target.value)}
              placeholder="Momo"
            />
          </>
        )}

        {step === 2 && (
          <>
            <Heart size={26} aria-hidden="true" />
            <h4>Who can the wearer call?</h4>
            <p>Choose from your family list.</p>
            <div className="cph-setup-family" role="group" aria-label="Family to call">
              {s.familyContacts.slice(0, 3).map((person) => {
                const picked = family.includes(person.id);
                return (
                  <button
                    key={person.id}
                    type="button"
                    aria-pressed={picked}
                    className={`cph-setup-person${picked ? " is-picked" : ""}`}
                    onClick={() => toggleFamily(person.id)}
                  >
                    <span
                      className="cph-setup-avatar"
                      style={{ background: person.color }}
                      aria-hidden="true"
                    >
                      {person.name.slice(0, 1)}
                    </span>
                    <span className="cph-setup-person-text">
                      <strong>{person.name}</strong>
                      <small>{person.relation}</small>
                    </span>
                    {picked && <Check size={16} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {!family.length && (
              <p className="cph-setup-hint">Pick at least one person.</p>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <MapPin size={26} aria-hidden="true" />
            <h4>How far from home is safe?</h4>
            <div className="cph-setup-home">
              <House size={16} aria-hidden="true" />
              <span>
                <small>Home base</small>
                <strong>{homeName}</strong>
              </span>
            </div>
            <div className="cph-zone cph-setup-zone">
              <ZoneMap />
            </div>
          </>
        )}

        {step === 4 && (
          <div className="cph-setup-done">
            <span className="cph-setup-done-icon" aria-hidden="true">
              <Check size={30} />
            </span>
            <h4>All set</h4>
            <p>
              {s.settings.wearer} will call {chosenNames || "your family"}.
            </p>
            <p>
              {s.settings.companionName} says hello · {z.radiusM} m safe zone
            </p>
          </div>
        )}
      </div>

      <div className="cph-setup-actions">
        <button
          type="button"
          className="cph-setup-next"
          onClick={next}
          disabled={!canContinue}
        >
          {step === 4 ? "All set" : "Next"} <ArrowRight size={17} />
        </button>
        <button type="button" className="cph-setup-skip" onClick={skip}>
          Skip
        </button>
      </div>
    </section>
  );
}
