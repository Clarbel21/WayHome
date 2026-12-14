import { useStore, navigable } from "../store";
import {
  CHURCH_ID,
  DEFAULT_ROUTE,
  storyPlaces,
  useVoiceSession,
  useVoicePreferences,
  prepareChurch,
  restartSupport,
  shortPress,
  receiveVoice,
} from "./voiceModel";

/** Presenter/caregiver tools deliberately live outside the wearer's display. */
export function VoiceControls({
  routeLocked = false,
  onRetryRoute = restartSupport,
  showRouteControls = true,
}: {
  routeLocked?: boolean;
  onRetryRoute?: () => void;
  showRouteControls?: boolean;
}) {
  const core = useStore();
  const voice = useVoiceSession();
  const prefs = useVoicePreferences();
  const church = core.landmarks.find((l) => l.id === CHURCH_ID);
  const home = core.landmarks.find((l) => l.id === "story-home");
  return (
    <details className="voice-controls" open>
      <summary>
        {showRouteControls ? "Voice & route controls" : "Voice controls"}{" "}
        <span>Demo</span>
      </summary>
      <div className="voice-controls-body">
        <p className="voice-runtime-status" role="status">
          Voice: {voice.audio}. Microphone: {voice.microphone}.{" "}
          {voice.paused ? "Paused." : ""}
        </p>
        <label>
          <input
            type="checkbox"
            checked={prefs.inputMode === "live"}
            onChange={(event) => {
              useVoicePreferences.setState({
                inputMode: event.target.checked ? "live" : "theatre",
              });
            }}
          />{" "}
          Optional live microphone mode (not needed for the performance)
        </label>
        <p>
          No screen tapping. Press the side button to talk or confirm the
          pictured place. Hold for 3 seconds for SOS.
        </p>
        <div className="voice-tools-actions">
          <button
            type="button"
            onClick={() => {
              useVoicePreferences.setState({ voiceEnabled: true });
              useVoiceSession.setState({ paused: false });
              shortPress();
            }}
          >
            Enable voice & microphone
          </button>
          <button
            type="button"
            onClick={() => useVoiceSession.setState({ paused: true })}
          >
            Pause voice & microphone
          </button>
        </div>
        {voice.line && (
          <p className="voice-spoken-line">
            <strong>Spoken line</strong> {voice.line}
          </p>
        )}
        {voice.blocked && (
          <p role="status" className="voice-route-blocked">
            Directions paused: {voice.blocked}
          </p>
        )}
        <details className="voice-answer-simulator">
          <summary>Spoken-answer simulator</summary>
          <p>
            Presenter fallback only; these buttons simulate speech, not a
            microphone result.
          </p>
          <div className="voice-tools-actions">
            <button
              type="button"
              disabled={voice.phase === "idle" || voice.paused}
              onClick={() => receiveVoice("I'm lost")}
            >
              Simulate saying: I'm lost
            </button>
            <button
              type="button"
              disabled={voice.phase === "idle" || voice.paused}
              onClick={() => receiveVoice("I'm not okay")}
            >
              Simulate saying: I'm not okay
            </button>
            <button
              type="button"
              disabled={voice.phase === "idle" || voice.paused}
              onClick={() => receiveVoice("yes")}
            >
              Simulate saying: yes
            </button>
            <button
              type="button"
              disabled={voice.phase === "idle" || voice.paused}
              onClick={() => receiveVoice("no")}
            >
              Simulate saying: no
            </button>
            <button
              type="button"
              disabled={!!core.incident && core.incident.stage !== "resolved"}
              onClick={() => core.event("CHECK")}
            >
              Simulate possible-disorientation check-in
            </button>
          </div>
        </details>
        {showRouteControls && (
          <>
            <details className="voice-route-review" open>
              <summary>Review the three photo landmarks</summary>
              <p>
                AI-generated fictional places. Review each image and
                instruction, then separately approve it for navigation. These
                approvals never certify the wearer is safe.
              </p>
              {storyPlaces.map((place) => {
                const landmark = core.landmarks.find((l) => l.id === place.id);
                return (
                  landmark && (
                    <div className="journey-route-card" key={place.id}>
                      <img src={landmark.photo} alt={landmark.name} />
                      <strong>{landmark.name}</strong>
                      <p>{landmark.instruction}</p>
                      <label>
                        <input
                          type="checkbox"
                          checked={landmark.approved}
                          onChange={(e) =>
                            core.saveLandmark({
                              ...landmark,
                              approved: e.target.checked,
                            })
                          }
                        />
                        Approve {landmark.name} for navigation
                      </label>
                    </div>
                  )
                );
              })}
              <button
                type="button"
                disabled={routeLocked}
                onClick={() =>
                  useVoicePreferences.setState({ routeIds: DEFAULT_ROUTE })
                }
              >
                Use three-photo route
              </button>
              {voice.phase === "waiting" && (
                <button type="button" onClick={onRetryRoute}>
                  Retry reviewed route with SOS still active
                </button>
              )}
            </details>
            <details className="voice-route-review">
              <summary>Review the fictional church route</summary>
              <p>
                This generated place belongs to a staged route. It is not a real
                location reading. Review its image and instruction separately
                before navigation use.
              </p>
              <img
                src={`${import.meta.env.BASE_URL}story/church-landmark-v1.png`}
                alt="Fictional stone church with a square bell tower and green arched door"
              />
              {!church ? (
                <button type="button" onClick={prepareChurch}>
                  Add church as an unapproved draft
                </button>
              ) : (
                <>
                  <p>
                    <strong>Instruction:</strong> {church.instruction}
                  </p>
                  <label>
                    <input
                      type="checkbox"
                      checked={church.approved}
                      onChange={(event) =>
                        core.saveLandmark({
                          ...church,
                          approved: event.target.checked,
                        })
                      }
                    />{" "}
                    Separately approve this landmark for navigation
                  </label>
                  <button
                    type="button"
                    disabled={
                      routeLocked ||
                      !navigable(church) ||
                      !home ||
                      !navigable(home)
                    }
                    onClick={() => {
                      useVoicePreferences.setState({
                        routeIds: [CHURCH_ID, "story-home"],
                      });
                      restartSupport();
                    }}
                  >
                    Use reviewed church & home route
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={routeLocked}
                onClick={() => {
                  useVoicePreferences.setState({
                    routeIds: DEFAULT_ROUTE,
                  });
                  restartSupport();
                }}
              >
                Use existing familiar route
              </button>
              <p className="voice-route-selection">
                Selected:{" "}
                {prefs.routeIds
                  .map(
                    (id) =>
                      core.landmarks.find((l) => l.id === id)?.name ||
                      "Missing landmark",
                  )
                  .join(" → ")}
              </p>
            </details>
          </>
        )}
        <p className="voice-prototype-note">
          Browser speech may need microphone permission and internet access. No
          recordings or transcripts are saved by WayHome. Location, help
          requests and guidance are simulated; real watch firmware is unchanged.
          Recognition never resolves SOS.
        </p>
      </div>
    </details>
  );
}
