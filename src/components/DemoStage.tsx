import { useEffect, useState } from "react";
import {
  Footprints,
  MapPinOff,
  PauseCircle,
  SatelliteDish,
  Watch,
  WifiOff,
  BatteryLow,
  ShieldAlert,
  RotateCcw,
  Home,
  Route,
  MapPinned,
  FastForward,
  MessageCircleCheck,
} from "lucide-react";
import { navigable, useStore } from "../store";
import { useLang, type Lang } from "../i18n";
import { useZone } from "../zone/store";
import { PresenterStory } from "./PresenterStory";
import { usePresenterSession } from "./presenterSession";

type Moment = {
  id: string;
  label: Record<Lang, string>;
  watch: Record<Lang, string>;
  icon: typeof Home;
  run: () => void;
  allowedInSos?: boolean;
  needsCalm?: boolean;
  tone?: "sos";
};

// One-click presenter moments. Each calls an existing store action, so every
// guard (SOS precedence, blocked reset, wear inference) still applies.
export function DemoStage({ presenter = false }: { presenter?: boolean } = {}) {
  const s = useStore();
  const lang = useLang((l) => l.lang);
  const [last, setLast] = useState<Moment | null>(null);
  const sos = s.mode === "EMERGENCY_SIMULATED";
  const zone = useZone();
  const presenting = usePresenterSession((s) => presenter && s.view !== null);
  const incidentOpen = sos || (!!s.incident && s.incident.stage !== "resolved");
  // Guidance moments begin from a clean scenario so leftover readings from earlier
  // moments (route deviation, removal, weak GPS, open family request...) can't block
  // "Take me home". Never possible during an open SOS: that must be resolved first.
  const fresh = (start: () => void) => () => {
    if (incidentOpen) return;
    s.reset();
    start();
  };
  const moments: Moment[] = [
    {
      id: "zone-out",
      label: { en: "Walk out of safe zone", id: "Keluar zona aman" },
      watch: {
        en: "The dot crosses the radius. The watch vibrates and asks “Go home?”. The phone shows the escalation ladder.",
        id: "Titik melewati radius. Jam bergetar dan bertanya “Mau pulang?”. Ponsel menampilkan tahap eskalasi.",
      },
      icon: Route,
      run: fresh(() => useZone.getState().wanderOut()),
      needsCalm: true,
    },
    {
      id: "zone-lost",
      label: { en: "Lost far from home", id: "Tersesat jauh" },
      watch: {
        en: "Jumps well outside the zone. Tap “Yes, go home” to start landmark-by-landmark guidance.",
        id: "Langsung jauh di luar zona. Ketuk “Ya, pulang” untuk panduan tempat demi tempat.",
      },
      icon: MapPinned,
      run: fresh(() => useZone.getState().lostFar()),
      needsCalm: true,
    },
    {
      id: "zone-ffwd",
      label: { en: "+8 min", id: "+8 mnt" },
      watch: {
        en: "Advances the active demo clock by eight minutes on both screens.",
        id: "Maju satu tahap di kedua layar: jam bergetar lagi, lalu menawarkan “Telepon keluarga?”, lalu memberi tahu pendamping.",
      },
      icon: FastForward,
      run: () => {
        if (sos) s.advanceSosClock(8);
        else zone.fastForward(8);
      },
      allowedInSos: true,
    },
    {
      id: "walk",
      label: { en: "Walk home", id: "Jalan pulang" },
      watch: {
        en: "Watch shows the first familiar landmark. Phone tracks each stop.",
        id: "Jam menunjukkan tempat pertama. Ponsel mengikuti setiap tempat.",
      },
      icon: Footprints,
      run: fresh(() => useStore.getState().chooseAssistance("home")),
      needsCalm: true,
    },
    {
      id: "deviation",
      label: { en: "Wanders off route", id: "Keluar rute" },
      watch: {
        en: "Watch switches to a calm breathe-with-me screen and offers family. Phone turns amber and explains why.",
        id: "Jam beralih ke layar tenang untuk bernapas bersama dan menawarkan keluarga. Ponsel berubah kuning dan menjelaskan alasannya.",
      },
      icon: MapPinOff,
      run: () => s.simulateScenario("deviation"),
    },
    {
      id: "inactivity",
      label: { en: "Stops moving", id: "Berhenti bergerak" },
      watch: {
        en: "A calm check-in. Rest is possible, so nothing is escalated yet.",
        id: "Sapaan tenang. Mungkin sedang istirahat, jadi belum ada eskalasi.",
      },
      icon: PauseCircle,
      run: () => s.simulateScenario("inactivity"),
    },
    {
      id: "gps",
      label: { en: "Weak GPS", id: "GPS lemah" },
      watch: {
        en: "The watch checks in instead of guessing a route. Phone shows low GPS confidence.",
        id: "Jam menanyakan kabar alih-alih menebak rute. Ponsel menunjukkan GPS lemah.",
      },
      icon: SatelliteDish,
      run: () => s.simulateScenario("gps"),
    },
    {
      id: "remove",
      label: { en: "Takes it off", id: "Dilepas" },
      watch: {
        en: "Watch asks to be put back on. Phone offers Find My.",
        id: "Jam meminta dipakai lagi. Ponsel menawarkan Find My.",
      },
      icon: Watch,
      run: () => s.event("REMOVE"),
      allowedInSos: true,
    },
    {
      id: "offline",
      label: { en: "Loses signal", id: "Sinyal hilang" },
      watch: {
        en: "The watch drops to a calm Offline screen — Home, Call and SOS still work, and no check-in arrives. The phone shows the last known place and holds a check-in until the watch reconnects.",
        id: "Jam masuk ke layar Offline yang tenang — Home, Call, dan SOS tetap bekerja, dan tidak ada sapaan yang masuk. Ponsel menampilkan lokasi terakhir dan menahan sapaan sampai jam tersambung lagi.",
      },
      icon: WifiOff,
      run: () => s.event("DISCONNECT"),
      allowedInSos: true,
    },
    {
      id: "battery",
      label: { en: "Low battery", id: "Baterai lemah" },
      watch: {
        en: "Battery icon turns red. Phone suggests charging tonight.",
        id: "Ikon baterai merah. Ponsel menyarankan mengisi daya.",
      },
      icon: BatteryLow,
      run: () => {
        useStore.setState({ battery: 12 });
        s.recordActivity("Battery low (12%) · simulated reading");
      },
      allowedInSos: true,
    },
    {
      id: "sos",
      label: { en: "SOS", id: "SOS" },
      watch: {
        en: "Watch turns red and shows who has seen it. Phone asks for acknowledgment.",
        id: "Jam menjadi merah dan menunjukkan siapa yang sudah melihat. Ponsel meminta konfirmasi.",
      },
      icon: ShieldAlert,
      run: () => s.event("SOS"),
      allowedInSos: true,
      tone: "sos",
    },
    {
      id: "arrives-home",
      label: { en: "Arrives home", id: "Tiba di rumah" },
      watch: {
        en: "The last familiar place is reached. The watch says “Welcome home.” and the phone shows All calm with a short summary.",
        id: "Tempat terakhir tercapai. Jam mengucap “Selamat datang di rumah.” dan ponsel menampilkan Semua tenang serta ringkasan singkat.",
      },
      icon: Home,
      run: fresh(() => {
        useStore.getState().chooseAssistance("home");
        // Complete the real guided-return flow: every "I see it" advances a
        // stop, and the last one ends the walk with the welcome-home screen.
        const stops = useStore.getState().landmarks.filter(navigable).length;
        for (let i = 0; i < stops; i += 1) useStore.getState().nextLandmark();
      }),
      needsCalm: true,
    },
    {
      id: "family-reply",
      label: { en: "Family calls back", id: "Keluarga membalas" },
      watch: {
        en: "Jamie answers the family request. The watch shows “Jamie Chen replied.” and the phone marks the request done.",
        id: "Jamie membalas permintaan keluarga. Jam menampilkan “Jamie Chen sudah membalas.” dan ponsel menandai permintaan selesai.",
      },
      icon: MessageCircleCheck,
      run: fresh(() => {
        useStore.getState().chooseAssistance("family");
        const request = useStore.getState().familyRequest;
        if (!request) return;
        useStore.getState().respondFamily(request.id, "acknowledge");
        useStore.getState().respondFamily(request.id, "respond");
      }),
      needsCalm: true,
    },
  ];
  return (
    <div className="demo-stage">
      <div
        className="demo-stage-chips"
        role="toolbar"
        aria-label="Demo moments"
      >
        {presenter && <PresenterStory onStart={() => setLast(null)} />}
        {!presenting && (
          <>
            <span className="demo-stage-label">
              {lang === "id" ? "Coba momen" : "Try a moment"}
            </span>
            {moments.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`demo-chip ${m.tone ?? ""} ${m.id.startsWith("zone") ? "zone" : ""} ${last?.id === m.id ? "active" : ""}`}
                disabled={
                  (sos && !m.allowedInSos) ||
                  (m.needsCalm && incidentOpen) ||
                  (m.id === "zone-ffwd" &&
                    (sos
                      ? s.incident?.stage !== "active" || !s.incident.sosSafety
                      : !zone.active))
                }
                title={
                  m.needsCalm && incidentOpen
                    ? "Resolve and verify the SOS first (Help received on the watch)"
                    : undefined
                }
                onClick={() => {
                  m.run();
                  setLast(m);
                }}
              >
                <m.icon size={15} aria-hidden="true" />
                {m.label[lang]}
              </button>
            ))}
            <button
              type="button"
              className="demo-chip reset"
              disabled={
                sos || (!!s.incident && s.incident.stage !== "resolved")
              }
              title={
                sos
                  ? "Resolve and verify the SOS in Emergency Assistance first"
                  : undefined
              }
              onClick={() => {
                s.reset();
                setLast(null);
              }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              {lang === "id" ? "Atur ulang" : "Reset demo"}
            </button>
          </>
        )}
      </div>
      {!presenting && (
        <p className="demo-stage-caption" aria-live="polite">
          {last
            ? last.watch[lang]
            : incidentOpen && !sos
              ? lang === "id"
                ? "SOS sebelumnya belum diverifikasi. Selesaikan di Bantuan Darurat sebelum memulai perjalanan pulang."
                : "An earlier SOS still needs verification. Finish it in Emergency Assistance before starting a walk home."
              : sos
                ? lang === "id"
                  ? "SOS aktif. Konfirmasi di ponsel, lalu selesaikan di jam setelah bantuan tiba."
                  : "SOS is active. Acknowledge on the phone, then resolve on the watch once help has arrived."
                : lang === "id"
                  ? "Klik satu momen dan lihat jam serta ponsel bereaksi bersama."
                  : "Click a moment and watch both devices respond together."}
        </p>
      )}
    </div>
  );
}

export function LangSwitch() {
  const { lang, setLang } = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <div className="lang-switch" role="group" aria-label="Language">
      {(["en", "id"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          lang={l}
        >
          {l === "en" ? "EN" : "ID"}
        </button>
      ))}
    </div>
  );
}
