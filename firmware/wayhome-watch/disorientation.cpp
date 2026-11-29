#include "disorientation.h"

#include <Arduino.h>

#include "ble_service.h"
#include "watch_state.h"
#include "watch_ui.h"

// Starter stub (owner: Ilyas). Fill in begin()/tick() with the demo trigger
// (a button press or a shake from the IMU). trigger() is complete as-is.
namespace disorient {

void begin() {}

void tick() {}

void trigger(uint8_t source) {
  if (watch.bleConnected) {
    ble::publishCheckIn(0x0D, source);  // the website decides (src/disorientation/)
  } else {
    ui::showCheckIn();  // offline fallback
  }
}

}  // namespace disorient
