#include "haptic.h"
#include <Arduino.h>

namespace haptic {
namespace {
constexpr uint8_t MOTOR_PIN = 18;
// A pattern is a list of on/off durations in ms, starting with "on".
const uint16_t NUDGE[] = {180, 120, 180};
const uint16_t RING[] = {400, 600};
const uint16_t *steps = nullptr;
uint8_t count = 0, step = 0;
bool repeat = false, ready = false;
uint32_t stepAt = 0;
void motor(bool on) {
  if (ready) digitalWrite(MOTOR_PIN, on ? HIGH : LOW);
}
void play(const uint16_t *pattern, uint8_t n, bool loop) {
  steps = pattern;
  count = n;
  step = 0;
  repeat = loop;
  stepAt = millis();
  motor(true);
}
}  // namespace

void begin() {
  digitalWrite(MOTOR_PIN, LOW);  // preload low before enabling the output
  pinMode(MOTOR_PIN, OUTPUT);
  digitalWrite(MOTOR_PIN, LOW);
  ready = true;
}
void nudge() {
  if (steps == RING) return;  // a ringing call already buzzes
  play(NUDGE, sizeof(NUDGE) / sizeof(NUDGE[0]), false);
}
void ring(bool on) {
  if (on) {
    if (steps != RING) play(RING, sizeof(RING) / sizeof(RING[0]), true);
  } else if (steps == RING) {
    steps = nullptr;
    motor(false);
  }
}
void tick() {
  if (!steps || millis() - stepAt < steps[step]) return;
  stepAt = millis();
  if (++step >= count) {
    if (!repeat) {
      steps = nullptr;
      motor(false);
      return;
    }
    step = 0;
  }
  motor(step % 2 == 0);  // even steps vibrate, odd steps rest
}
}  // namespace haptic
