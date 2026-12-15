#pragma once
#include <stdint.h>

// Vibration motor on the Waveshare ESP32-S3-Touch-AMOLED-2.06: GPIO18,
// simple on/off (same pin as Waveshare's factory VibrationTest app).
// Call only from loop() (not from a Bluetooth callback or another task).
namespace haptic {
void begin();
// Two short taps on the wrist: Momo is talking to you.
void nudge();
// Phone-style buzzing (on 0.4 s, off 0.6 s) until ring(false).
void ring(bool on);
// Advance the current pattern; call every loop().
void tick();
}  // namespace haptic
