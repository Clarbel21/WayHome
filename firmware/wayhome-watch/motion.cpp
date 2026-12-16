#include "motion.h"
#include <math.h>

namespace motion {
namespace {
float level = 0.0f;       // fast activity (g away from still)
float slow = 0.0f;        // effort, slow rise and fall
uint32_t lastMs = 0;
uint32_t peaks[8] = {};   // times of hard jolts
uint8_t peakIndex = 0;
uint32_t coolUntil = 0;
bool shake = false;
uint32_t shakeAt = 0;
constexpr float JOLT_G = 1.4f;        // |a| - 1 g above this = a hard jolt
constexpr uint32_t SHAKE_WINDOW_MS = 900;
constexpr uint8_t SHAKE_JOLTS = 4;
}  // namespace

void sample(float x, float y, float z, uint32_t nowMs) {
  const float dev = fabsf(sqrtf(x * x + y * y + z * z) - 1.0f);
  const float dt = lastMs ? (nowMs - lastMs) / 1000.0f : 0.04f;
  lastMs = nowMs;
  level += (dev - level) * fminf(1.0f, dt * 3.0f);  // ~0.3 s smoothing
  // Walking is about 0.15-0.3 g, brisk arm movement 0.5 g+.
  const float target = fminf(1.0f, level / 0.45f);
  // Rise in ~8 s, settle in ~30 s: like a real pulse after effort.
  const float rate = target > slow ? dt / 8.0f : dt / 30.0f;
  slow += (target - slow) * fminf(1.0f, rate);

  if (dev > JOLT_G) {
    peaks[peakIndex++ % 8] = nowMs;
    uint8_t recent = 0;
    for (uint32_t t : peaks)
      if (t && nowMs - t < SHAKE_WINDOW_MS) recent++;
    if (recent >= SHAKE_JOLTS && (int32_t)(nowMs - coolUntil) >= 0) {
      shake = true;
      shakeAt = nowMs;
      coolUntil = nowMs + 4000;
      for (uint32_t &t : peaks) t = 0;
    }
  }
}

float effort() { return slow; }

bool takeShake() {
  // Only a fresh shake counts, so a shake on another screen can't fire later.
  const bool s = shake && lastMs - shakeAt < 500;
  shake = false;
  return s;
}
}  // namespace motion
