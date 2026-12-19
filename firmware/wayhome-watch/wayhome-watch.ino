/*
 * WayHome "Sprout" watch firmware
 * Board: Waveshare ESP32-S3-Touch-AMOLED-2.06
 *
 * LVGL watch UI + NimBLE GATT server streaming the WayHome DeviceEvent
 * contract (GPS progress / SOS / battery / wear motion / attachment) to the
 * web app over Web Bluetooth. See firmware/wayhome-watch/README.md.
 *
 * Build settings: ESP32S3 Dev Module, Flash 16MB, Partition
 * "16M Flash (3MB APP/9.9MB FATFS)", PSRAM "OPI PSRAM", USB CDC On Boot "Enabled".
 */

#include "haptic.h"
#include <Wire.h>
#include <Arduino.h>
#include "pin_config.h"

// Board pins from the Waveshare ESP32-S3-Touch-AMOLED-2.06 docs. Set here so an
// older pin_config.h in someone's Arduino libraries cannot move the I2C bus or
// the touch pins.
#undef IIC_SDA
#undef IIC_SCL
#undef TP_INT
#undef TP_RESET
#define IIC_SDA 15
#define IIC_SCL 14
#define TP_INT 38
#define TP_RESET 9
#include <lvgl.h>

#include "Arduino_GFX_Library.h"
#include "lv_conf.h"

// The WayHome UI needs more than LVGL's default 64 KB pool: when that pool runs
// out, LVGL halts forever and the screen freezes (touch stops, Bluetooth still
// works). Use the lv_conf.h from the WayHome zip, which sets LV_STDLIB_CLIB.
#if LV_USE_STDLIB_MALLOC == LV_STDLIB_BUILTIN && LV_MEM_SIZE < (192 * 1024U)
#error "Copy lv_conf.h from the WayHome zip into Documents/Arduino/libraries (LVGL memory too small: the watch would freeze)."
#endif

#include "XPowersLib.h"
#include "SensorQMI8658.hpp"
#include "motion.h"
#include "SensorPCF85063.hpp"

#include "HWCDC.h"

#include "watch_state.h"
#include "watch_hal.h"
#include "presentation_watch.h"
#include "ble_service.h"
#include "watch_ui.h"
#include "watch_audio.h"
#include "id_tag.h"
#include "voice_cmd.h"
#include "disorientation.h"

WatchState watch;

HWCDC USBSerial;

uint32_t screenWidth;
uint32_t screenHeight;
uint32_t bufSize;
lv_display_t *disp;
lv_color_t *disp_draw_buf;

#define DIRECT_RENDER_MODE

Arduino_DataBus *bus = new Arduino_ESP32QSPI(
  LCD_CS /* CS */, LCD_SCLK /* SCK */, LCD_SDIO0 /* SDIO0 */, LCD_SDIO1 /* SDIO1 */,
  LCD_SDIO2 /* SDIO2 */, LCD_SDIO3 /* SDIO3 */);

Arduino_GFX *gfx = new Arduino_CO5300(bus, LCD_RESET /* RST */,
                                      0 /* rotation */, LCD_WIDTH, LCD_HEIGHT,
                                      22 /* col_offset1 */,
                                      0 /* row_offset1 */,
                                      0 /* col_offset2 */,
                                      0 /* row_offset2 */);

// LVGL calls this instead of a silent while(1) when an internal check fails
// (lv_conf.h from firmware/lvgl-config), so a freeze names its cause.
extern "C" void wayhome_lvgl_halt(const char *file, int line) {
  while (true) {
    USBSerial.printf("[LVGL] halted at %s:%d - please report this line\n", file, line);
    delay(5000);
  }
}

// ---- Touch (FT3168 at 0x38), read directly over I2C ----
// Same method as the touch-test sketch that worked on the board: no touch
// library, so library versions on the PC cannot break touch.
constexpr uint8_t TOUCH_ADDR = 0x38;

bool touch_read(uint8_t reg, uint8_t *buf, size_t n) {
  Wire.beginTransmission(TOUCH_ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)TOUCH_ADDR, (int)n) != (int)n) return false;
  for (size_t i = 0; i < n; i++) buf[i] = Wire.read();
  return true;
}

void touch_begin() {
  pinMode(TP_INT, INPUT_PULLUP);
  pinMode(TP_RESET, OUTPUT);
  digitalWrite(TP_RESET, LOW);
  delay(20);
  digitalWrite(TP_RESET, HIGH);
  delay(300);
  uint8_t id = 0;
  if (touch_read(0xA3, &id, 1))
    USBSerial.printf("Touch ready (chip id 0x%02x)\n", id);
  else
    USBSerial.println("Touch chip not answering at 0x38");
}

XPowersPMU power;
SensorQMI8658 qmi;
SensorPCF85063 rtc;

bool rtcOk = false;
bool imuOk = false;

// ---- IMU wear-motion detection (1 Hz) ----
// Deviation from 1g, smoothed; sustained stillness reads as "no motion".
constexpr float MOTION_ACTIVE_G = 0.12f;
constexpr uint32_t MOTION_ACTIVE_WINDOW_MS = 45000;  // active in last 45 s => Yes
constexpr uint32_t MOTION_SETTLE_MS = 10000;         // hold off right after boot
constexpr uint32_t MOTION_DEBOUNCE_MS = 60000;       // web logs an alert per wear push
uint32_t bootMs = 0;
uint32_t lastActiveMs = 0;
uint32_t lastWearPushMs = 0;
float motionEma = 0.0f;
bool wearPendingPush = false;

// Fast read (~25 Hz) for the heartbeat effort and shake detection; the 1 Hz
// wear logic below uses the latest sample.
float lastDev = 0.0f;
void imu_poll() {
  if (!imuOk) return;
  float x, y, z;
  if (!qmi.getDataReady() || !qmi.getAccelerometer(x, y, z)) return;
  motion::sample(x, y, z, millis());
  lastDev = fabsf(sqrtf(x * x + y * y + z * z) - 1.0f);
}

void imu_task_1hz() {
  if (!imuOk) return;
  const float dev = lastDev;
  motionEma = 0.3f * dev + 0.7f * motionEma;
  if (motionEma > MOTION_ACTIVE_G) lastActiveMs = millis();

  if (millis() - bootMs < MOTION_SETTLE_MS) return;

  WearMotion m =
    (millis() - lastActiveMs < MOTION_ACTIVE_WINDOW_MS) ? WearMotion::Yes : WearMotion::No;
  if (m != watch.wearMotion) {
    watch.wearMotion = m;
    wearPendingPush = true;
  }
  // Rate-limited push so the caregiver alert list does not flood.
  if (wearPendingPush && millis() - lastWearPushMs > MOTION_DEBOUNCE_MS) {
    lastWearPushMs = millis();
    wearPendingPush = false;
    ble::publishWearMotion();
  }
}

// ---- Battery (60 s) ----
void battery_task() {
  bool valid = power.isBatteryConnect();
  uint8_t pct = 0;
  if (valid) {
    int raw = power.getBatteryPercent();
    pct = (uint8_t)constrain(raw, 0, 100);
  }
  bool changed = (valid != watch.batteryValid) ||
                 (valid && abs((int)pct - (int)watch.batteryPercent) >= 2);
  watch.batteryValid = valid;
  watch.batteryPercent = pct;
  watch.charging = power.isCharging();
  if (changed) ble::publishBattery();
}

// ---- RTC ----
void rtc_setup() {
  if (!rtc.begin(Wire, IIC_SDA, IIC_SCL)) {
    USBSerial.println("PCF85063 init failed - clock shows --:--");
    return;
  }
  rtcOk = true;
  RTC_DateTime now = rtc.getDateTime();
  if (now.getYear() < 2024) {
    // Flash an unset RTC from compile time (no NTP yet; demo only).
    const char *months[] = { "Jan", "Feb", "Mar", "Apr", "May", "Jun",
                             "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" };
    int mo = 0;
    for (int i = 0; i < 12; i++) {
      if (strncmp(__DATE__, months[i], 3) == 0) mo = i + 1;
    }
    // __DATE__ is "Mmm dd yyyy" (day space-padded): month 0..2, day 4..5, year 7..10
    rtc.setDateTime((uint16_t)atoi(__DATE__ + 7), (uint8_t)mo, (uint8_t)atoi(__DATE__ + 4),
                    (uint8_t)atoi(__TIME__), (uint8_t)atoi(__TIME__ + 3),
                    (uint8_t)atoi(__TIME__ + 6));
    USBSerial.println("RTC flashed from compile time");
  }
}

const char *hal_clock_text() {
  static char buf[12];
  if (!rtcOk) return "--:--";
  RTC_DateTime dt = rtc.getDateTime();
  unsigned h = dt.getHour();
  const char *ampm = h < 12 ? "AM" : "PM";
  h = h % 12;
  if (h == 0) h = 12;
  snprintf(buf, sizeof(buf), "%u:%02u %s", h, (unsigned)dt.getMinute(), ampm);
  return buf;
}

const char *hal_weekday_text() {
  if (!rtcOk) return "";
  RTC_DateTime dt = rtc.getDateTime();
  int m = dt.getMonth(), y = dt.getYear(), q = dt.getDay();
  if (m < 3) {
    m += 12;
    y -= 1;
  }
  int k = y % 100, j = y / 100;
  int h = (q + (13 * (m + 1)) / 5 + k + k / 4 + j / 4 + 5 * j) % 7;  // 0 = Saturday
  static const char *days[7] = { "Saturday", "Sunday", "Monday", "Tuesday",
                                 "Wednesday", "Thursday", "Friday" };
  return days[h];
}

// ---- LVGL plumbing (from Waveshare example 06) ----

uint32_t millis_cb(void) {
  return millis();
}

#ifdef DIRECT_RENDER_MODE
// Rows LVGL changed since the last push; -1 = nothing to send.
int32_t dirtyY1 = -1, dirtyY2 = -1;
#endif

void my_disp_flush(lv_display_t *disp, const lv_area_t *area, uint8_t *px_map) {
#ifdef DIRECT_RENDER_MODE
  if (dirtyY1 < 0 || area->y1 < dirtyY1) dirtyY1 = area->y1;
  if (area->y2 > dirtyY2) dirtyY2 = area->y2;
#else
  uint32_t w = lv_area_get_width(area);
  uint32_t h = lv_area_get_height(area);
  gfx->draw16bitRGBBitmap(area->x1, area->y1, (uint16_t *)px_map, w, h);
#endif
  lv_disp_flush_ready(disp);
}

// Swipe rescue: LVGL only sees a swipe if it samples the finger several
// times while it moves. A quick flick, or a moment when the screen is busy
// redrawing, can leave it with one or two samples, so the swipe was missed
// (and on Momo it even counted as a tap = Next). We remember where the finger
// went down; if it is lifted after a clear sideways move, we report one extra
// "still pressed" point further along that direction before the release, so
// LVGL always recognises the swipe. (Up/down is left alone: lists scroll.)
constexpr int32_t SWIPE_MIN_TRAVEL = 45;   // px of finger travel that counts as a swipe
constexpr uint32_t SWIPE_MAX_MS = 1200;    // longer presses are holds, not swipes
bool touchDown = false;
int32_t touchStartX = 0, touchStartY = 0, touchLastX = 0, touchLastY = 0;
uint32_t touchStartMs = 0;

void my_touchpad_read(lv_indev_t *indev, lv_indev_data_t *data) {
  // Registers 0x02..0x06: finger count, X high/low, Y high/low.
  uint8_t r[5];
  uint8_t fingers = 0;
  int32_t x = 0, y = 0;
  if (touch_read(0x02, r, 5)) {
    fingers = r[0] & 0x0F;
    x = ((r[1] & 0x0F) << 8) | r[2];
    y = ((r[3] & 0x0F) << 8) | r[4];
  }
  if (fingers > 0 && fingers <= 2) {
    if (!touchDown) {
      touchDown = true;
      touchStartX = x;
      touchStartY = y;
      touchStartMs = millis();
    }
    touchLastX = x;
    touchLastY = y;
    data->state = LV_INDEV_STATE_PR;
    data->point.x = x;
    data->point.y = y;
    return;
  }
  if (touchDown) {
    touchDown = false;
    const int32_t dx = touchLastX - touchStartX, dy = touchLastY - touchStartY;
    const int32_t ax = LV_ABS(dx), ay = LV_ABS(dy);
    const bool sideways = ax >= SWIPE_MIN_TRAVEL && ax * 2 > ay * 3;
    if (sideways && millis() - touchStartMs < SWIPE_MAX_MS) {
      // One extra pressed sample 80 px further on; the release follows on
      // the next read (the finger is already up, so fingers stays 0).
      data->state = LV_INDEV_STATE_PR;
      data->point.x = LV_CLAMP(0, touchLastX + (dx > 0 ? 80 : -80), (int32_t)screenWidth - 1);
      data->point.y = touchLastY;
      return;
    }
  }
  data->state = LV_INDEV_STATE_REL;
}

void rounder_event_cb(lv_event_t *e) {
  lv_area_t *area = (lv_area_t *)lv_event_get_param(e);
  // 2-pixel alignment keeps the QSPI burst writes happy.
  area->x1 = (area->x1 >> 1) << 1;
  area->y1 = (area->y1 >> 1) << 1;
  area->x2 = ((area->x2 >> 1) << 1) + 1;
  area->y2 = ((area->y2 >> 1) << 1) + 1;
}

void setup() {
  USBSerial.begin(115200);
  // Wait at most 5 ms for the laptop to read the log (default 100 ms): with
  // the cable in but no serial monitor open, each print stalled the watch.
  // (0 ms dropped most log lines even with the monitor open.)
  USBSerial.setTxTimeoutMs(5);
  USBSerial.println("WayHome Sprout watch");

  // Display
  if (!gfx->begin()) {
    USBSerial.println("gfx->begin() failed!");
  }
  gfx->fillScreen(RGB565_BLACK);

  Wire.begin(IIC_SDA, IIC_SCL, 400000);

  // Touch
  touch_begin();

  // PMIC (explicit begin: the shipped example relies on the default ctor)
  if (!power.begin(Wire, AXP2101_SLAVE_ADDRESS, IIC_SDA, IIC_SCL)) {
    USBSerial.println("AXP2101 init failed - battery readings unavailable");
  }
  power.disableIRQ(XPOWERS_AXP2101_ALL_IRQ);
  power.clearIrqStatus();
  power.enableIRQ(XPOWERS_AXP2101_PKEY_SHORT_IRQ);
  power.enableTemperatureMeasure();
  power.enableBattDetection();
  power.enableVbusVoltageMeasure();
  power.enableBattVoltageMeasure();
  power.enableSystemVoltageMeasure();

  // RTC
  rtc_setup();

  // IMU: low-power accelerometer only (gyro off saves power)
  if (qmi.begin(Wire, QMI8658_L_SLAVE_ADDRESS, IIC_SDA, IIC_SCL)) {
    // 8 g range and 128 Hz so a hard shake isn't clipped or missed.
    qmi.configAccelerometer(SensorQMI8658::ACC_RANGE_8G,
                            SensorQMI8658::ACC_ODR_LOWPOWER_128Hz,
                            SensorQMI8658::LPF_MODE_0);
    qmi.enableAccelerometer();
    imuOk = true;
  } else {
    USBSerial.println("QMI8658 init failed - wear motion stays unknown");
  }

  disorient::begin();  // disorientation detection (Ilyas)

  // Speaker (ES8311): set up now, while nothing else uses the I2C bus.
  audio::begin();
  idtag::load();  // ID tag values from the SD card (mounted by audio::begin)
  haptic::begin();

  // First battery read so BLE reads/notifications start accurate.
  battery_task();

  // BLE GATT server ("Sprout Watch")
  ble::begin();

  // LVGL
  lv_init();
  lv_tick_set_cb(millis_cb);

  screenWidth = gfx->width();
  screenHeight = gfx->height();

#ifdef DIRECT_RENDER_MODE
  bufSize = screenWidth * screenHeight;
#else
  bufSize = screenWidth * 50;
#endif

  disp_draw_buf = (lv_color_t *)heap_caps_malloc(bufSize * 2, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
  if (!disp_draw_buf) {
    disp_draw_buf = (lv_color_t *)heap_caps_malloc(bufSize * 2, MALLOC_CAP_8BIT);
  }
  if (!disp_draw_buf) {
    USBSerial.println("LVGL disp_draw_buf allocate failed!");
    return;
  }

  disp = lv_display_create(screenWidth, screenHeight);
  lv_display_set_flush_cb(disp, my_disp_flush);
#ifdef DIRECT_RENDER_MODE
  lv_display_set_buffers(disp, disp_draw_buf, NULL, bufSize * 2, LV_DISPLAY_RENDER_MODE_DIRECT);
#else
  lv_display_set_buffers(disp, disp_draw_buf, NULL, bufSize * 2, LV_DISPLAY_RENDER_MODE_PARTIAL);
#endif

  lv_indev_t *indev = lv_indev_create();
  lv_indev_set_type(indev, LV_INDEV_TYPE_POINTER);
  lv_indev_set_read_cb(indev, my_touchpad_read);
  // Sample the finger every 10 ms (default 33 ms) so swipes are seen reliably.
  lv_timer_set_period(lv_indev_get_read_timer(indev), 10);
  lv_display_add_event_cb(disp, rounder_event_cb, LV_EVENT_INVALIDATE_AREA, NULL);

  // WayHome UI
  ui::init();
  voice::begin();  // BOOT + "Guide me home"; speech engine starts on the first press

  bootMs = millis();
  lastActiveMs = millis();
  USBSerial.println("Setup done - touch the screen to see [TOUCH] lines");
}

void loop() {
  lv_task_handler();
  haptic::tick();
  // The PMIC exposes short power-key clicks. Long power holds keep their
  // hardware power behavior; touchscreen holds remain the three-second SOS.
  static uint32_t lastKeyPoll = 0;
  static bool wasPresenting = false;
  const bool presenting = presentation::active();
  if (presenting != wasPresenting) {
    constexpr uint32_t presentationRefreshMs = 16;
    lv_timer_set_period(lv_display_get_refr_timer(disp),
                        presenting ? presentationRefreshMs : LV_DEF_REFR_PERIOD);
    power.clearIrqStatus();
    lastKeyPoll = millis();
  }
  wasPresenting = presenting;
  if (millis() - lastKeyPoll >= 50) {
    lastKeyPoll = millis();
    power.getIrqStatus();
    if (power.isPekeyShortPressIrq()) {
      // Presenting: next slide. Everyday screens (or a peek): the side
      // button answers the minimal Guide Home / Talk screens.
      if (presenting && !presentation::peeking()) presentation::advanceButton();
      else ui::sideButton();
    }
    power.clearIrqStatus();
  }
  disorient::tick();  // same thread as LVGL, so it may call ui::
  voice::tick();     // BOOT button + spoken commands

#ifdef DIRECT_RENDER_MODE
  // Send only the rows that changed, and only when something changed.
  // Pushing the whole 410x502 frame every loop made the watch lag.
  if (dirtyY1 >= 0) {
    int32_t y1 = dirtyY1, y2 = dirtyY2;
    dirtyY1 = dirtyY2 = -1;
    gfx->draw16bitRGBBitmap(0, y1, (uint16_t *)disp_draw_buf + y1 * screenWidth,
                            screenWidth, y2 - y1 + 1);
  }
#endif

  static uint32_t lastImuMs = 0;
  static uint32_t lastPollMs = 0;
  static uint32_t lastBatteryMs = 0;
  uint32_t now = millis();
  if (now - lastPollMs >= 40) {
    lastPollMs = now;
    imu_poll();
  }
  if (now - lastImuMs >= 1000) {
    lastImuMs = now;
    imu_task_1hz();
  }
  if (now - lastBatteryMs >= 60000) {
    lastBatteryMs = now;
    battery_task();
  }

  ble::loopTick();
  ui::sync();

  // Heartbeat: if these lines stop, the main loop (and touch) has frozen.
  static uint32_t lastBeatMs = 0;
  if (now - lastBeatMs >= 5000) {
    lastBeatMs = now;
    USBSerial.printf("[LOOP] running - free RAM %u KB, free PSRAM %u KB\n",
                     (unsigned)(heap_caps_get_free_size(MALLOC_CAP_INTERNAL) / 1024),
                     (unsigned)(heap_caps_get_free_size(MALLOC_CAP_SPIRAM) / 1024));
  }

  delay(2);
}
