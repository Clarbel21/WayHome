#pragma once

#include <stdint.h>

// Disorientation detection (owner: Ilyas). The watch only REPORTS; the website
// (src/disorientation/) decides what happens next and switches the screen.
//   trigger() sends ble::publishCheckIn(0x0D, source): 0 = button, 1 = shake.
// Offline fallback only: if !watch.bleConnected, trigger() may call
// ui::showCheckIn(). Never call ui:: from a BLE callback or another task.
// Reserved command codes: 0x0D–0x0F.
namespace disorient {
void begin();    // from setup(), after ble::begin()
void tick();     // from loop(): read the simulated trigger
void trigger(uint8_t source);  // detection fired: report to the web
}  // namespace disorient
