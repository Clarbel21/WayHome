#include "voice_cmd.h"
#include "watch_audio.h"
#include "presentation_watch.h"
#include "watch_ui.h"
#include "haptic.h"
#include <Arduino.h>
#include <ESP_I2S.h>
#include <ESP_SR.h>
#include <HWCDC.h>
#include <lvgl.h>
#include <Preferences.h>
#include <esp_heap_caps.h>

extern HWCDC USBSerial;

namespace voice {
namespace {

constexpr int PIN_BOOT = 0;          // BOOT button (free to read after start-up)
constexpr uint32_t LISTEN_MS = 8000; // safety: stop listening after this long

enum Command { CMD_GUIDE_HOME = 0 };
// Several ways to say it; the model matches the closest one.
const sr_cmd_t commands[] = {
    {CMD_GUIDE_HOME, "guide me home"},
    {CMD_GUIDE_HOME, "take me home"},
    {CMD_GUIDE_HOME, "i want to go home"},
    {CMD_GUIDE_HOME, "go home"},
};

bool ready = false, started = false, crashedBefore = false, listening = false, lastBoot = true;
uint32_t bootChangedAt = 0, listenAt = 0, hintUntil = 0;
// Set by the speech task, read in tick() (LVGL is not thread-safe).
volatile int heard = -1;  // command id, or -2 = nothing understood
lv_obj_t *pill = nullptr, *pillText = nullptr;

void onEvent(sr_event_t event, int command_id, int phrase_id) {
  if (event == SR_EVENT_COMMAND) heard = command_id;
  else if (event == SR_EVENT_TIMEOUT) heard = -2;
}

// "Listening..." pill on the top layer, so it shows over Momo or any screen.
void showPill(const char *text, uint32_t color) {
  if (!pill) {
    pill = lv_obj_create(lv_layer_top());
    lv_obj_set_size(pill, LV_SIZE_CONTENT, LV_SIZE_CONTENT);
    lv_obj_align(pill, LV_ALIGN_BOTTOM_MID, 0, -30);
    lv_obj_set_style_radius(pill, LV_RADIUS_CIRCLE, 0);
    lv_obj_set_style_bg_opa(pill, LV_OPA_90, 0);
    lv_obj_set_style_border_width(pill, 0, 0);
    lv_obj_set_style_pad_hor(pill, 24, 0);
    lv_obj_set_style_pad_ver(pill, 12, 0);
    lv_obj_remove_flag(pill, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_remove_flag(pill, LV_OBJ_FLAG_CLICKABLE);
    pillText = lv_label_create(pill);
    lv_obj_set_style_text_font(pillText, &lv_font_montserrat_24, 0);
    lv_obj_set_style_text_color(pillText, lv_color_hex(0x0f231b), 0);
  }
  lv_obj_set_style_bg_color(pill, lv_color_hex(color), 0);
  lv_label_set_text(pillText, text);
  lv_obj_remove_flag(pill, LV_OBJ_FLAG_HIDDEN);
}
void hidePill() {
  if (pill) lv_obj_add_flag(pill, LV_OBJ_FLAG_HIDDEN);
}

void stopListening() {
  listening = false;
  ESP_SR.setMode(SR_MODE_OFF);
  ESP_SR.pause();
}

// Start the speech engine on the first BOOT press, not at power-on, so the
// watch always starts normally. A flag in flash notes "starting"; if the
// watch restarts during the start, the next boot knows and says so instead.
void startEngine() {
  started = true;
  I2SClass *port = audio::micPort();
  if (!port) {
    USBSerial.println("[VOICE] no microphones - voice commands off");
    return;
  }
  Preferences prefs;
  prefs.begin("voice", false);
  prefs.putBool("starting", true);
  prefs.end();
  USBSerial.printf("[VOICE] starting speech engine (free RAM %u KB, PSRAM %u KB)\n",
                   (unsigned)(heap_caps_get_free_size(MALLOC_CAP_INTERNAL) / 1024),
                   (unsigned)(heap_caps_get_free_size(MALLOC_CAP_SPIRAM) / 1024));
  port->setTimeout(1000);
  ESP_SR.onEvent(onEvent);
  ready = ESP_SR.begin(*port, commands, sizeof(commands) / sizeof(commands[0]),
                       SR_CHANNELS_STEREO, SR_MODE_OFF, "MN");
  prefs.begin("voice", false);
  prefs.putBool("starting", false);
  prefs.end();
  USBSerial.printf("[VOICE] speech recognition %s (free RAM %u KB, PSRAM %u KB)\n",
                   ready ? "ready" : "failed (is the speech model flashed?)",
                   (unsigned)(heap_caps_get_free_size(MALLOC_CAP_INTERNAL) / 1024),
                   (unsigned)(heap_caps_get_free_size(MALLOC_CAP_SPIRAM) / 1024));
}

void listen() {
  if (!started && !crashedBefore) {
    showPill("Waking up Momo's ears...", 0xbfd8aa);
    lv_refr_now(nullptr);
    startEngine();
  }
  if (!ready) {
    showPill(crashedBefore ? "Voice crashed - send log" : "Voice not ready", 0xe8c37a);
    hintUntil = millis() + 2500;
    return;
  }
  audio::stopAll();  // Momo stays quiet so she hears you, not herself
  heard = -1;
  ESP_SR.resume();
  ESP_SR.setMode(SR_MODE_COMMAND);
  listening = true;
  listenAt = millis();
  haptic::nudge();
  showPill(LV_SYMBOL_AUDIO "  Listening...", 0xbfd8aa);
  USBSerial.println("[VOICE] listening");
}

}  // namespace

void begin() {
  pinMode(PIN_BOOT, INPUT_PULLUP);
  lastBoot = digitalRead(PIN_BOOT);
  Preferences prefs;
  prefs.begin("voice", false);
  crashedBefore = prefs.getBool("starting", false);
  // Try again after one safe boot: clear the note, keep voice off this time.
  if (crashedBefore) prefs.putBool("starting", false);
  prefs.end();
  USBSerial.println(crashedBefore
                        ? "[VOICE] the watch restarted while starting voice last time - voice off this boot"
                        : "[VOICE] press BOOT and say \"Guide me home\"");
}

void tick() {
  const uint32_t now = millis();
  // BOOT press (falling edge, 40 ms debounce).
  const bool boot = digitalRead(PIN_BOOT);
  if (boot != lastBoot && now - bootChangedAt > 40) {
    bootChangedAt = now;
    lastBoot = boot;
    if (!boot && !listening) listen();
  }
  if (hintUntil && (int32_t)(now - hintUntil) >= 0) {
    hintUntil = 0;
    hidePill();
  }
  if (!listening) return;
  const int got = heard;
  if (got == -1 && now - listenAt < LISTEN_MS) return;
  heard = -1;
  stopListening();
  if (got == CMD_GUIDE_HOME) {
    USBSerial.println("[VOICE] heard: guide me home");
    hidePill();
    // The stage photos with the arrow; without the SD photo pack, the
    // everyday Guide Home screen instead.
    if (!presentation::startVoiceRoute()) ui::startGuideHome();
  } else {
    USBSerial.println("[VOICE] nothing understood");
    showPill("Sorry, try again", 0xe8c37a);
    hintUntil = now + 2500;
  }
}

}  // namespace voice
