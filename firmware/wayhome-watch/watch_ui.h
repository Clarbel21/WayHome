#pragma once
#include <lvgl.h>

// WayHome watch UI (LVGL 9). Screens are built once at init and reused;
// ui::sync() applies WatchState changes to widgets from the main loop.
namespace ui {

// Build all screens and load the home screen. Returns false if LVGL
// is not ready (display not created yet).
bool init();

// Apply WatchState changes (battery, BLE state, route progress, attachment,
// clock) to the widgets. Cheap when nothing changed; call from loop().
void sync();

// Screen navigation (also used by SOS trigger logic).
void showHome();
// Slide to the 4 buttons like phone pages (fromRight: they enter from the right).
void slideHome(bool fromRight);
// Swipe left on Momo: slide in the ID tag from the left (swipe right = back).
void slideIdTag();
void showRoute();
void showSettings();
void showSos();
// Short side-button press outside the presentation: "I see it" on Guide
// Home, answer Momo on Talk; nothing elsewhere.
void sideButton();

// Hooks for add-on modules (e.g. disorientation.cpp). Call them only from
// loop() / a module's tick() — never from a Bluetooth callback or another
// FreeRTOS task (LVGL is not thread-safe).
// Start guide home: same as "Yes, go home" (asks the web, shows the route).
void startGuideHome();
// Show the existing "How are you feeling?" check-in (offline fallback; when
// connected, let the web start it so both screens match).
void showCheckIn();
// True while the guide-home route or the "Not yet" screen is showing.
bool isGuidingHome();

}  // namespace ui
