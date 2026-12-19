#pragma once
#include <stdint.h>
#include <stddef.h>
class NimBLEService;
namespace presentation {
// Isolated, opt-in display channel. Never rewrites GPS, wear or core incident history.
void attach(NimBLEService *service);
bool tick(); // true while the presentation owns the native screen (including lost-link view).
void disconnected();
void advanceButton(); // short PMIC side-key press; face tap uses the same event.
bool active(); // a website presentation, or the watch walking "Guide me home" on its own
// "Guide me home" (voice): garden -> bakery -> blue gate photos with the arrow;
// tap / side button = next. False without the SD photo pack.
bool startVoiceRoute();
void endPeek(bool fromRight); // slide back to Momo from the 4 buttons (a swipe either way).
const void *momoPicture();
const void *actPicture(int i); // storyboard act 0-5 (lift, call, listen, sway, wobble, settle) or nullptr. // calm Momo face (410x502) or nullptr without the SD pack.
bool peeking(); // true while the everyday screens are peeked at during a presentation.
}
