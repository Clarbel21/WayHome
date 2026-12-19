#pragma once

// Talk to Momo: press the BOOT button once, Momo listens (about 6 s) and
// understands a short fixed list of phrases, offline, with Espressif's
// speech recognition (ESP-SR). For now: "Guide me home" -> the watch shows
// the route (garden -> bakery -> blue gate) with the popping arrow.
// Needs the speech model in the flash "model" partition (partitions.csv).
namespace voice {
void begin();  // after audio::begin() (shares its I2S port with the mics)
void tick();   // from loop(), LVGL thread: BOOT button, results, screen
}  // namespace voice
