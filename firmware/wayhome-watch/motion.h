#pragma once
#include <stdint.h>

// Motion from the QMI8658 accelerometer, fed ~25 times a second.
namespace motion {
// One accelerometer sample in g.
void sample(float x, float y, float z, uint32_t nowMs);
// 0..1: how much she has been moving lately. Rises while moving and settles
// back over about half a minute (drives the heartbeat).
float effort();
// True once after a hard shake (then a 4 s cool-down).
bool takeShake();
}  // namespace motion
