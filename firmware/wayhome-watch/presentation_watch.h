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
bool active();
void endPeek(); // back to Momo from the everyday screens (swipe left on home).
}
