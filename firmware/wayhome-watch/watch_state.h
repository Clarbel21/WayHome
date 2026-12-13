#pragma once
#include <Arduino.h>

// Wear motion input measured on-device from the QMI8658 IMU.
// Encoded on BLE as: 0 = unknown, 1 = yes, 2 = no.
enum class WearMotion : uint8_t { Unknown = 0, Yes = 1, No = 2 };

// Attachment kinds, indexed to match the WayHome web app strings.
enum class Attachment : uint8_t { Wristwatch = 0, Pendant = 1, Clip = 2 };

// Built-in landmark photos compiled into the firmware, in initialLandmarks
// order. Byte2 of watch_state selects one of these; 255 means "no photo".
// 0-3 follow initialLandmarks in src/store.ts; 4 is the stage script's blue gate.
constexpr uint8_t BUILTIN_LANDMARK_COUNT = 5;

inline const char *attachmentName(Attachment a) {
  switch (a) {
    case Attachment::Pendant: return "pendant";
    case Attachment::Clip: return "clip";
    default: return "wristwatch";
  }
}

// Shared watch state: written by the sensors and BLE callbacks, read by the UI.
// Fields touched from NimBLE callbacks are volatile; UI refreshes happen in loop().
struct WatchState {
  uint8_t batteryPercent = 0;       // 0-100 from AXP2101
  bool batteryValid = false;        // false when no battery detected
  bool charging = false;
  volatile uint8_t gpsProgress = 0; // route step index 0-6 (simulated GPS)
  WearMotion wearMotion = WearMotion::Unknown;
  volatile uint8_t attachmentRaw = 0;  // Attachment as uint8_t
  volatile bool bleConnected = false;
  volatile bool sosActive = false;
  // Web sent a check-in request (companion characteristic, 0x01). The UI
  // consumes this flag in sync() and shows the "How are you feeling?" screen.
  volatile bool checkInPending = false;
  // Screen mirror from the web app (watch_state characteristic): the web
  // watch's current screen, so the AMOLED shows the same thing.
  // 0 home, 1 check-in question, 2 help options, 3 guided route,
  // 4 emergency, 5 acknowledged, 6 other (check the app), 7 "Not yet"
  // during guidance (offer "I see it now"), 255 none yet.
  // 8 = watch taken off (quiet prompt and SOS).
  volatile uint8_t remoteScreen = 255;
  volatile uint8_t remotePosition = 0;
  // Current landmark stop (0-3) sent in watch_state byte2, so the route
  // screen shows the same photo as the web watch. Starts at the first stop.
  volatile uint8_t remoteLandmark = 0;
  // Turn at this stop, from byte2 bits 4–5: 0 straight, 1 left, 2 right.
  volatile uint8_t remoteTurn = 0;
  // Who the web is calling, from byte2 bits 6–7: 0 none, 1 Jamie, 2 Sam, 3 Mei.
  volatile uint8_t remoteContact = 0;
  // From the web (byte0 bit 7): outside the safe zone right now.
  volatile bool outsideZone = false;
  // Caregiver message (T4): "Sender|text" from the web; empty = none.
  char messageText[64] = {0};
  volatile bool messagePending = false;
  volatile bool watchStatePending = false;
  // Wearer first name from the web (watch_state payload, bytes 3+). The UI
  // greets "Hello, <name>." like the web watch home.
  char wearerName[16] = "";
  // Companion name ("Sprout" unless the caregiver renamed it), same payload
  // as "Wearer|Companion".
  char companionName[16] = "";
  volatile bool wearerNameDirty = false;
  // Stage script mode (src/script/scriptWatch.ts): the web chooses every line
  // Momo says (companion 0x20). Screen changes play no automatic clip, ring
  // or call recording. Cleared when Bluetooth disconnects.
  volatile bool scriptMode = false;
  char scriptClip[24] = {0};
  volatile bool scriptClipPending = false;

  Attachment attachment() const { return (Attachment)attachmentRaw; }
  void setAttachment(Attachment a) { attachmentRaw = (uint8_t)a; }
};

extern WatchState watch;
