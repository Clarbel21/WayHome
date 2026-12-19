#include "watch_ui.h"
#include "presentation_watch.h"
#include "watch_audio.h"
#include "watch_state.h"
#include "watch_hal.h"
#include "ble_service.h"
#include "landmark_images.h"
#include "quiz_images.h"
#include "emoji_images.h"
#include "arrow_pop.h"
#include "motion.h"
#include "momo_fx.h"
#include "id_tag.h"
#include <HWCDC.h>

extern HWCDC USBSerial;  // defined in wayhome-watch.ino

// WayHome watch UI, mirroring the web app's wearer screen
// (src/components/Wearable.tsx + src/upgrade.css "wearer home hierarchy"):
// warm cream background, sage/forest palette, big rounded tiles.
namespace {

// Dark "Momo" palette (matches the presentation screen: deep forest green,
// soft light text, tinted buttons). Light/dark roles are swapped from the old
// cream palette, so each name keeps its job: CREAM is the screen, SURFACE a
// card, INK the main text, FOREST the accent button, PALE a secondary button.
constexpr uint32_t CREAM = 0x1c3027;       // screen background (was cream)
constexpr uint32_t INK = 0xeef2e2;         // main text
constexpr uint32_t FOREST = 0xbfd8aa;      // accent buttons / banner (light sage)
constexpr uint32_t FOREST_LIGHT = 0x8fbf7f; // Sprout leaves, gradient
constexpr uint32_t SAGE_TEXT = 0xc4d1b8;   // secondary text
constexpr uint32_t MUTED = 0x9fb092;       // labels, battery
constexpr uint32_t PALE = 0x30493b;        // secondary buttons (light text on them)
constexpr uint32_t SUBTLE = 0x3b5747;      // subtitles
constexpr uint32_t PEACH = 0x5a4636;       // family tile
constexpr uint32_t PEACH_TEXT = 0xf5d9c2;
constexpr uint32_t LAVENDER = 0x403d63;    // talk tile
constexpr uint32_t LAVENDER_TEXT = 0xdcd8fb;
constexpr uint32_t MINT = 0x2f5446;        // memory tile
constexpr uint32_t MINT_TEXT = 0xcdeee0;
constexpr uint32_t SOS_BG = 0x5a2f33;      // SOS button (dark rose)
constexpr uint32_t SOS_TEXT = 0xffc9c9;
constexpr uint32_t SOS_BORDER = 0x8a4a50;
constexpr uint32_t SOS_HOLD_BG = 0xd7666d; // SOS while holding
constexpr uint32_t SOS_LIVE = 0x9f343e;    // SOS screen
constexpr uint32_t OK_GREEN = 0x5fd08f;    // connection dot
constexpr uint32_t SURFACE = 0x2a4334;     // cards and tiles (dark text on FOREST)
constexpr uint32_t WHITE = 0xfffefa;       // text/buttons on the red SOS screen

constexpr int32_t SCREEN_W = 410;
constexpr int32_t SCREEN_H = 502;

lv_obj_t *scrHome = nullptr;
lv_obj_t *scrTakenOff = nullptr;
// Demo-moment parity: safe-zone ladder (9–12), calm (13), no signal (21).
lv_obj_t *scrZone = nullptr;
lv_obj_t *lblZoneStep = nullptr;
lv_obj_t *lblZoneTitle = nullptr;
lv_obj_t *lblZoneStatus = nullptr;
lv_obj_t *btnZoneCall = nullptr;
lv_obj_t *btnZoneHome = nullptr;
lv_obj_t *scrCalm = nullptr;
lv_obj_t *scrOffline = nullptr;
// Caregiver message (T4) and Welcome home (code 14).
lv_obj_t *scrMessage = nullptr;
lv_obj_t *lblMessageFace = nullptr;
lv_obj_t *lblMessageLine = nullptr;
lv_obj_t *scrWelcome = nullptr;
lv_obj_t *scrRoute = nullptr;
lv_obj_t *scrCall = nullptr;
lv_obj_t *lblSosLine = nullptr;  // "Help is coming." / "Police are coming." (S2)
lv_obj_t *scrCallPick = nullptr;  // Call → "Who to call?" (lane C1)
lv_obj_t *scrCallMissed = nullptr;  // "No answer." → Try next (lane C2)
lv_obj_t *lblCallTitle = nullptr;

// Same people, order and colours as initialFamily in src/store.ts; the web
// maps the 0x0B index back to its own list.
struct CallContact {
  const char *name;
  uint32_t color;
};
const CallContact CALL_CONTACTS[3] = {
    {"Jamie", PEACH}, {"Sam", MINT}, {"Mei", LAVENDER}};
lv_obj_t *scrTalk = nullptr;
lv_obj_t *scrMemories = nullptr;
lv_obj_t *scrSettings = nullptr;
lv_obj_t *scrSos = nullptr;
lv_obj_t *scrCheckQ = nullptr;  // "How are you feeling?"
lv_obj_t *scrCheckH = nullptr;  // "How can I help?" (after "I'd like some help")
lv_obj_t *scrThanks = nullptr;  // acknowledged: "Thank you for telling me"
lv_obj_t *scrMirror = nullptr;  // generic: web shows a screen the watch lacks
lv_obj_t *scrMissed = nullptr;  // "Not yet" during guidance → "I see it now"

// Home widgets
lv_obj_t *lblClock = nullptr;
lv_obj_t *lblName = nullptr;
lv_obj_t *lblWeekday = nullptr;
lv_obj_t *lblBattery = nullptr;
lv_obj_t *lblBatteryIcon = nullptr;
lv_obj_t *dotBle = nullptr;
lv_obj_t *sosBtn = nullptr;
lv_obj_t *sosHoldBar = nullptr;
lv_obj_t *lblSosTitle = nullptr;
lv_obj_t *lblSosHint = nullptr;

// Route widgets, laid out like the web watch's guide screen: turn banner,
// photo, place name, I see it, Not yet | Call, I know my way, SOS.
lv_obj_t *imgLandmark = nullptr;
lv_obj_t *lblLandmarkName = nullptr;
lv_obj_t *lblTurn = nullptr;
lv_obj_t *lineArrowShaft = nullptr;
lv_obj_t *lineArrowHead = nullptr;
lv_obj_t *routeArrow = nullptr;  // the popping arrow (minimal Guide Home)
lv_obj_t *lblRouteClock = nullptr;
lv_obj_t *dotRouteBle = nullptr;

// Each SOS bar (home and route) has its own parts; the one being pressed
// becomes the active set used by the hold timer below.
struct SosParts {
  lv_obj_t *btn = nullptr;
  lv_obj_t *title = nullptr;
  lv_obj_t *hint = nullptr;
  lv_obj_t *bar = nullptr;
};
SosParts sosHome, sosRoute;

// Turn arrows (40x40 box), like the web's CornerUpLeft / CornerUpRight / ArrowUp.
const lv_point_precise_t ARROW_LEFT_SHAFT[] = {{32, 35}, {32, 15}, {7, 15}};
const lv_point_precise_t ARROW_LEFT_HEAD[] = {{16, 6}, {7, 15}, {16, 24}};
const lv_point_precise_t ARROW_RIGHT_SHAFT[] = {{8, 35}, {8, 15}, {33, 15}};
const lv_point_precise_t ARROW_RIGHT_HEAD[] = {{24, 6}, {33, 15}, {24, 24}};
const lv_point_precise_t ARROW_UP_SHAFT[] = {{20, 36}, {20, 6}, {20, 6}};
const lv_point_precise_t ARROW_UP_HEAD[] = {{10, 16}, {20, 6}, {30, 16}};

// Talk / Game / Call widgets
lv_obj_t *lblTalkReply = nullptr;
lv_obj_t *lblGamePrompt = nullptr;
lv_obj_t *lblGameStep = nullptr;
lv_obj_t *lblCallStatus = nullptr;
lv_obj_t *callPulse = nullptr;  // soft green ring behind the phone while ringing
// With the SD presentation pack: Momo fills the call screen and holds a phone.
lv_obj_t *imgCallMomo = nullptr, *callMomoPhone = nullptr, *callDisc = nullptr,
         *callPill = nullptr, *callEnd = nullptr;
bool callMomoTried = false;
bool callActs = false, callRinging = false;
int callActShown = -1;
// Ringing: lift, call, lift... On the call: listen, chatting now and then.
void call_act_tick(lv_timer_t *t) {
  LV_UNUSED(t);
  if (lv_screen_active() != scrCall) return;
  const uint32_t now = lv_tick_get();
  const int act = callRinging ? ((now / 700) % 2 ? 1 : 0) : ((now % 2400) < 600 ? 1 : 2);
  if (act == callActShown) return;
  callActShown = act;
  lv_image_set_src(imgCallMomo, presentation::actPicture(act));
}
void call_use_momo() {
  if (callMomoTried || imgCallMomo == nullptr) return;
  callMomoTried = true;
  // Best: the storyboard acts (Momo lifts and talks on her own phone).
  callActs = presentation::actPicture(0) != nullptr;
  const void *momo = callActs ? presentation::actPicture(0) : presentation::momoPicture();
  if (momo == nullptr) return;  // keep the plain green phone layout
  lv_image_set_src(imgCallMomo, momo);
  if (callActs) {
    callMomoPhone = nullptr;  // she already holds a phone in the pictures
    lv_timer_create(call_act_tick, 100, nullptr);
  }
  lv_obj_clear_flag(imgCallMomo, LV_OBJ_FLAG_HIDDEN);
  lv_obj_add_flag(callDisc, LV_OBJ_FLAG_HIDDEN);
  callPulse = nullptr;  // the phone in Momo's hand rings instead
  lv_obj_clear_flag(callPill, LV_OBJ_FLAG_HIDDEN);
  lv_obj_set_parent(lblCallTitle, callPill);
  lv_obj_set_parent(lblCallStatus, callPill);
  lv_obj_set_width(lblCallTitle, 320);
  lv_obj_set_width(lblCallStatus, 320);
  lv_obj_align(lblCallTitle, LV_ALIGN_TOP_MID, 0, 12);
  lv_obj_align(lblCallStatus, LV_ALIGN_TOP_MID, 0, 52);
  lv_obj_set_pos(callEnd, 85, 418);
  lv_obj_set_height(callEnd, 64);
  lv_obj_move_foreground(callEnd);
}

void call_pulse_size(void *obj, int32_t v) {
  lv_obj_set_size(static_cast<lv_obj_t *>(obj), v, v);
  lv_obj_align(static_cast<lv_obj_t *>(obj), LV_ALIGN_TOP_MID, 0, 160 - v / 2);
}

// One place for the call screen's status line; the ring pulses only while ringing.
void call_set_status(const char *text, bool ringing) {
  call_use_momo();
  callRinging = ringing;
  if (lblCallStatus != nullptr) lv_label_set_text(lblCallStatus, text);
  momofx::phoneShow(callMomoPhone, callMomoPhone && imgCallMomo &&
                                           !lv_obj_has_flag(imgCallMomo, LV_OBJ_FLAG_HIDDEN)
                                       ? (ringing ? 1 : 2)
                                       : 0);
  if (callPulse == nullptr) return;
  lv_anim_delete(callPulse, call_pulse_size);
  if (!ringing) {
    lv_obj_add_flag(callPulse, LV_OBJ_FLAG_HIDDEN);
    return;
  }
  lv_obj_clear_flag(callPulse, LV_OBJ_FLAG_HIDDEN);
  lv_anim_t a;
  lv_anim_init(&a);
  lv_anim_set_var(&a, callPulse);
  lv_anim_set_exec_cb(&a, call_pulse_size);
  lv_anim_set_values(&a, 136, 196);
  lv_anim_set_duration(&a, 900);
  lv_anim_set_reverse_duration(&a, 900);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_path_cb(&a, lv_anim_path_ease_in_out);
  lv_anim_start(&a);
}

// Settings widgets
lv_obj_t *btnAttachment[3] = {nullptr, nullptr, nullptr};

// SOS hold tracking (matches the web's 3-second hold)
constexpr uint32_t SOS_HOLD_MS = 3000;
constexpr uint32_t SLIDE_MS = 200;  // page slide between Momo and the 4 buttons
uint32_t sosPressStart = 0;
bool sosHolding = false;

// Cached state for sync()
uint8_t lastBattery = UINT8_MAX;
uint8_t lastLandmark = UINT8_MAX;
uint8_t lastTurn = UINT8_MAX;
uint8_t lastAttachment = 255;
bool lastBleConnected = false;

lv_obj_t *new_screen(uint32_t bg) {
  lv_obj_t *scr = lv_obj_create(NULL);
  lv_obj_set_style_bg_color(scr, lv_color_hex(bg), 0);
  return scr;
}

lv_obj_t *add_label(lv_obj_t *parent, const char *text, const lv_font_t *font,
                    uint32_t color) {
  lv_obj_t *lbl = lv_label_create(parent);
  lv_label_set_text(lbl, text);
  lv_obj_set_style_text_font(lbl, font, 0);
  lv_obj_set_style_text_color(lbl, lv_color_hex(color), 0);
  return lbl;
}

lv_obj_t *add_button(lv_obj_t *parent, int32_t x, int32_t y, int32_t w, int32_t h,
                     uint32_t bg, int32_t radius) {
  lv_obj_t *btn = lv_button_create(parent);
  lv_obj_set_pos(btn, x, y);
  lv_obj_set_size(btn, w, h);
  lv_obj_set_style_bg_color(btn, lv_color_hex(bg), 0);
  lv_obj_set_style_radius(btn, radius, 0);
  lv_obj_set_style_border_width(btn, 0, 0);
  lv_obj_set_style_shadow_width(btn, 0, 0);
  return btn;
}

void load_screen(lv_obj_t *scr) { lv_scr_load(scr); }

void trigger_sos() {
  watch.sosActive = true;
  ble::publishSos();
  load_screen(scrSos);
}

// Screens the watch opens before the web confirms (Go home, Call). If the
// web refuses — e.g. "Loses signal": guidance can't start — it never sends
// that screen, so after a short wait the watch goes back to whatever the web
// last showed instead of sitting on a screen with nothing behind it.
constexpr uint32_t CONFIRM_WAIT_MS = 2500;
uint32_t confirmDeadline = 0;
uint8_t confirmCode = 0;

void load_pending(lv_obj_t *scr, uint8_t expectCode) {
  confirmCode = expectCode;
  confirmDeadline = lv_tick_get() + CONFIRM_WAIT_MS;
  if (confirmDeadline == 0) confirmDeadline = 1;
  load_screen(scr);
}

// --- Home screen pieces (mirroring .wos-home in upgrade.css) ---

// Show the same landmark photo as the web watch for the current stop. Every
// widget is checked first: a NULL label once froze the watch at start-up.
void refresh_landmark_widgets() {
  uint8_t stop = watch.remoteLandmark;
  uint8_t turn = watch.remoteTurn;
  // Only touch the widgets when something changes: re-setting the same
  // 360x200 photo forces a full redraw on every Bluetooth update (lag).
  if (stop == lastLandmark && turn == lastTurn) return;
  bool photoChanged = stop != lastLandmark;
  lastLandmark = stop;
  lastTurn = turn;
  USBSerial.printf("[UI] landmark stop %u, turn %u\n",
                   stop == UINT8_MAX ? 255u : (unsigned)stop, (unsigned)turn);
  bool known = stop < BUILTIN_LANDMARK_COUNT;
  if (imgLandmark != nullptr && photoChanged) {
    if (known) {
      lv_image_set_src(imgLandmark, whLandmarkImages[stop].image);
      lv_obj_clear_flag(imgLandmark, LV_OBJ_FLAG_HIDDEN);
    } else {
      lv_obj_add_flag(imgLandmark, LV_OBJ_FLAG_HIDDEN);
    }
  }
  if (lblLandmarkName != nullptr) {
    lv_label_set_text(lblLandmarkName,
                      known ? whLandmarkImages[stop].name : "Look around");
  }
  if (lblTurn != nullptr) {
    lv_label_set_text(lblTurn, turn == 1   ? "Turn left"
                               : turn == 2 ? "Turn right"
                                           : "Go straight");
  }
  arrowpop::show(routeArrow, turn == 1   ? arrowpop::LEFT
                             : turn == 2 ? arrowpop::RIGHT
                                         : arrowpop::UP);
  if (lineArrowShaft != nullptr && lineArrowHead != nullptr) {
    lv_line_set_points(lineArrowShaft,
                       turn == 1 ? ARROW_LEFT_SHAFT
                       : turn == 2 ? ARROW_RIGHT_SHAFT : ARROW_UP_SHAFT, 3);
    lv_line_set_points(lineArrowHead,
                       turn == 1 ? ARROW_LEFT_HEAD
                       : turn == 2 ? ARROW_RIGHT_HEAD : ARROW_UP_HEAD, 3);
  }
}

void refresh_attachment_buttons() {
  for (int i = 0; i < 3; i++) {
    if (btnAttachment[i] == nullptr) continue;
    bool selected = ((uint8_t)watch.attachment() == i);
    lv_obj_set_style_bg_color(btnAttachment[i],
                              lv_color_hex(selected ? FOREST : PALE), 0);
    lv_obj_set_style_text_color(btnAttachment[i],
                                lv_color_hex(selected ? SURFACE : FOREST), 0);
  }
}

const char *battery_symbol(uint8_t percent) {
  if (percent > 80) return LV_SYMBOL_BATTERY_FULL;
  if (percent > 60) return LV_SYMBOL_BATTERY_3;
  if (percent > 40) return LV_SYMBOL_BATTERY_2;
  if (percent > 20) return LV_SYMBOL_BATTERY_1;
  return LV_SYMBOL_BATTERY_EMPTY;
}

void sos_set_holding_visual(bool holding) {
  if (sosBtn != nullptr)
    lv_obj_set_style_bg_color(sosBtn, lv_color_hex(holding ? SOS_HOLD_BG : SOS_BG), 0);
  if (lblSosTitle != nullptr)
    lv_obj_set_style_text_color(lblSosTitle, lv_color_hex(holding ? SURFACE : SOS_TEXT), 0);
  if (lblSosHint != nullptr)
    lv_obj_set_style_text_color(lblSosHint, lv_color_hex(holding ? SURFACE : SOS_TEXT), 0);
  if (sosHoldBar != nullptr)
    lv_obj_set_style_bg_color(sosHoldBar, lv_color_hex(holding ? 0xa44f56 : SOS_BORDER), 0);
  // Show the progress bar only while holding, in place of the hint text.
  if (sosHoldBar != nullptr && lblSosHint != nullptr) {
    if (holding) {
      lv_obj_clear_flag(sosHoldBar, LV_OBJ_FLAG_HIDDEN);
      lv_obj_add_flag(lblSosHint, LV_OBJ_FLAG_HIDDEN);
    } else {
      lv_obj_add_flag(sosHoldBar, LV_OBJ_FLAG_HIDDEN);
      lv_obj_clear_flag(lblSosHint, LV_OBJ_FLAG_HIDDEN);
    }
  }
}

// Sprout mascot avatar: sage disc with a two-leaf sprout.
lv_obj_t *make_sprout_avatar(lv_obj_t *parent, int32_t x, int32_t y) {
  lv_obj_t *avatar = lv_obj_create(parent);
  lv_obj_set_pos(avatar, x, y);
  lv_obj_set_size(avatar, 46, 46);
  lv_obj_set_style_radius(avatar, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(avatar, lv_color_hex(PALE), 0);
  lv_obj_set_style_border_width(avatar, 0, 0);
  lv_obj_set_style_pad_all(avatar, 0, 0);
  lv_obj_clear_flag(avatar, LV_OBJ_FLAG_SCROLLABLE);

  lv_obj_t *stem = lv_obj_create(avatar);
  lv_obj_set_pos(stem, 21, 20);
  lv_obj_set_size(stem, 4, 16);
  lv_obj_set_style_radius(stem, 2, 0);
  lv_obj_set_style_bg_color(stem, lv_color_hex(FOREST), 0);
  lv_obj_set_style_border_width(stem, 0, 0);

  lv_obj_t *leafL = lv_obj_create(avatar);
  lv_obj_set_pos(leafL, 6, 12);
  lv_obj_set_size(leafL, 14, 9);
  lv_obj_set_style_radius(leafL, 5, 0);
  lv_obj_set_style_bg_color(leafL, lv_color_hex(FOREST_LIGHT), 0);
  lv_obj_set_style_border_width(leafL, 0, 0);
  lv_obj_set_style_transform_rotation(leafL, 3200, 0);

  lv_obj_t *leafR = lv_obj_create(avatar);
  lv_obj_set_pos(leafR, 26, 12);
  lv_obj_set_size(leafR, 14, 9);
  lv_obj_set_style_radius(leafR, 5, 0);
  lv_obj_set_style_bg_color(leafR, lv_color_hex(FOREST_LIGHT), 0);
  lv_obj_set_style_border_width(leafR, 0, 0);
  lv_obj_set_style_transform_rotation(leafR, 3800, 0);
  return avatar;
}

// ---- Event callbacks ----

// Home tiles: 0 = Help me home (route), 1 = Call, 2 = Talk, 3 = Memories.
void talk_start();
void quiz_show();
extern uint8_t quizRound;
extern lv_obj_t *scrGamePick;

void tile_cb(lv_event_t *e) {
  if (lv_event_get_code(e) != LV_EVENT_CLICKED) return;
  int which = (int)(intptr_t)lv_event_get_user_data(e);
  USBSerial.printf("[UI] home tile %d tapped\n", which);
  switch (which) {
    case 0:
      // Tell the web app to start guided return (it applies its own
      // safety gates); the watch opens the route screen right away.
      ble::publishCheckIn(0x06, 0);
      refresh_landmark_widgets();
      load_pending(scrRoute, 3);
      break;
    case 1:
      // Call → pick a face first, like the web watch (lane C1).
      audio::say("who-to-call");
      load_screen(scrCallPick);
      break;
    case 2:
      talk_start();
      break;
    default:
      audio::say("which-game");
      load_screen(scrGamePick);  // "Which game?" Places / Faces
      break;
  }
}

void back_cb(lv_event_t *e) {
  LV_UNUSED(e);
  load_screen(scrHome);
}

void see_it_cb(lv_event_t *e) {
  LV_UNUSED(e);
  // Always tell the web: after one full walk the position stays at 6, and
  // skipping the command then made "I see it" dead on the second walk.
  if (watch.gpsProgress < 6) watch.gpsProgress++;
  // No gps notify here: guided-return steps on the web must pass its
  // safety gates, so the web reacts to the companion command instead.
  ble::syncGpsValue();
  ble::publishCheckIn(0x07, watch.gpsProgress);
  // The web advances guideIndex and mirrors the next photo back to us.
}

// "I know my way": end guidance on the web too (it mirrors home back).
void know_way_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x0A, 0);
  load_screen(scrHome);
}

void route_call_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x04, 1);  // same as the home Call tile
  if (lblCallTitle != nullptr) lv_label_set_text(lblCallTitle, "Calling family");
  call_set_status("Ringing...", true);
  audio::ringStart();  // ring now; the web confirms with code 17
  load_pending(scrCall, 17);
}

void not_yet_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x08, 0);  // web shows the "Not yet" state → code 7
}

void seen_now_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x09, 0);  // web resumes the walk → code 3
  load_pending(scrRoute, 3);
}

void missed_call_cb(lv_event_t *e);

void attachment_cb(lv_event_t *e) {
  if (lv_event_get_code(e) != LV_EVENT_CLICKED) return;
  int which = (int)(intptr_t)lv_event_get_user_data(e);
  watch.setAttachment((Attachment)which);
  ble::publishAttachment();
  refresh_attachment_buttons();
}

void settings_cb(lv_event_t *e) {
  LV_UNUSED(e);
  refresh_attachment_buttons();
  load_screen(scrSettings);
}

// Check-in answers, mirroring the web store's answerCheckIn/chooseAssistance
// flow (src/store.ts) — the web resolves the same states from our BLE notify.
void checkin_okay_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x02, 0);
  load_screen(scrHome);
}

void checkin_help_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x03, 0);
  load_screen(scrCheckH);
}

void checkin_assist_cb(lv_event_t *e) {
  int which = (int)(intptr_t)lv_event_get_user_data(e);
  ble::publishCheckIn(0x04, (uint8_t)which);
  if (which == 1) {
    call_set_status("Ringing...", true);
    audio::ringStart();  // ring now; the web confirms with code 17
    load_pending(scrCall, 17);
  } else {
    load_screen(scrHome);
  }
}

void missed_call_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x04, 1);
  call_set_status("Ringing...", true);
  audio::ringStart();  // ring now; the web confirms with code 17
  load_pending(scrCall, 17);
}

// Talk is like a call with Momo. She opens with one question, the same as
// the web watch: outside the safe zone "Hello! Shall I guide you home?",
// otherwise "Hi! Want to chat with me?" — answered with one of two big
// buttons (speech recognition on the chip comes later). Quiet for 7 s →
// "Are you still there?" once; quiet again → home (saves battery).
constexpr uint32_t TALK_IDLE_MS = 7000;
lv_timer_t *talkTimer = nullptr;
bool talkNudged = false;
bool talkOutside = false;
lv_obj_t *lblTalkYes = nullptr;
lv_obj_t *lblTalkNo = nullptr;
lv_obj_t *btnTalkYes = nullptr;
lv_obj_t *btnTalkNo = nullptr;
lv_obj_t *lblTalkListen = nullptr;
lv_obj_t *lblTalkHint = nullptr;
lv_obj_t *imgTalkMomo = nullptr;
lv_obj_t *talkAvatar = nullptr;
bool talkAsked = false;  // Momo's opening question is waiting for a tap

void talk_arm_timer() {
  if (talkTimer != nullptr) lv_timer_delete(talkTimer);
  talkTimer = lv_timer_create(
      [](lv_timer_t *t) {
        LV_UNUSED(t);
        talkTimer = nullptr;  // one-shot: LVGL deletes it after this call
        if (lv_screen_active() != scrTalk) return;
        if (!talkNudged) {
          talkNudged = true;
          if (lblTalkReply != nullptr) lv_label_set_text(lblTalkReply, "Are you still there?");
          audio::say("talk-still-there");
          talk_arm_timer();
        } else {
          USBSerial.println("[UI] talk: quiet -> home");
          load_screen(scrHome);
        }
      },
      TALK_IDLE_MS, nullptr);
  lv_timer_set_repeat_count(talkTimer, 1);
}

void talk_show_answers(bool show) {
  for (lv_obj_t *o : {btnTalkYes, btnTalkNo})
    if (o != nullptr) {
      if (show) lv_obj_clear_flag(o, LV_OBJ_FLAG_HIDDEN);
      else lv_obj_add_flag(o, LV_OBJ_FLAG_HIDDEN);
    }
  if (lblTalkHint != nullptr) {
    if (show) lv_obj_clear_flag(lblTalkHint, LV_OBJ_FLAG_HIDDEN);
    else lv_obj_add_flag(lblTalkHint, LV_OBJ_FLAG_HIDDEN);
  }
  if (lblTalkListen != nullptr) {
    if (show) lv_obj_add_flag(lblTalkListen, LV_OBJ_FLAG_HIDDEN);
    else lv_obj_clear_flag(lblTalkListen, LV_OBJ_FLAG_HIDDEN);
  }
}

void talk_start() {
  talkNudged = false;
  talkOutside = watch.outsideZone;
  if (lblTalkReply != nullptr)
    lv_label_set_text(lblTalkReply, talkOutside ? "Hello! Shall I guide you home?"
                                                : "Hi! Want to chat with me?");
  if (lblTalkYes != nullptr)
    lv_label_set_text(lblTalkYes, talkOutside ? LV_SYMBOL_HOME "  Guide me home"
                                              : "Let's chat");
  if (lblTalkNo != nullptr)
    lv_label_set_text(lblTalkNo, talkOutside ? "Just chat" : "Not now");
  // Momo fills the screen when the SD presentation pack is there.
  const void *momo = presentation::momoPicture();
  if (imgTalkMomo != nullptr && momo != nullptr) {
    lv_image_set_src(imgTalkMomo, momo);
    lv_obj_clear_flag(imgTalkMomo, LV_OBJ_FLAG_HIDDEN);
    if (talkAvatar != nullptr) lv_obj_add_flag(talkAvatar, LV_OBJ_FLAG_HIDDEN);
  }
  talkAsked = true;
  talk_show_answers(true);
  talk_arm_timer();
  audio::say(talkOutside ? "talk-ask-guide" : "talk-ask-chat");
  load_screen(scrTalk);
}

void talk_answer(bool yes);
// Yes (side 0) / No (side 1) to the opening question.
void talk_answer_cb(lv_event_t *e) {
  talk_answer((int)(intptr_t)lv_event_get_user_data(e) == 0);
}

void talk_answer(bool yes) {
  talkNudged = false;
  talkAsked = false;
  USBSerial.printf("[UI] talk answer: %s\n", yes ? "yes" : "no");
  if (talkOutside && yes) {
    audio::say("go-home");
    // Same as the Home tile: ask the web to start guided return.
    ble::publishCheckIn(0x06, 0);
    refresh_landmark_widgets();
    load_pending(scrRoute, 3);
    return;
  }
  if (!talkOutside && !yes) {
    audio::say("talk-bye");
    load_screen(scrHome);
    return;
  }
  if (lblTalkReply != nullptr) lv_label_set_text(lblTalkReply, "Lovely! What shall we talk about?");
  audio::say("talk-chat-start");
  talk_show_answers(false);
  talk_arm_timer();
}

// Minimal Talk: tap anywhere (or the side button) answers Momo's question
// with yes; while chatting a tap keeps Momo listening. Swipe right = bye.
void talk_tap_cb(lv_event_t *e) {
  LV_UNUSED(e);
  if (talkAsked) talk_answer(true);
  else talk_arm_timer();
}
void talk_back_cb(lv_event_t *e) {
  LV_UNUSED(e);
  talkAsked = false;
  audio::say("talk-bye");
  load_screen(scrHome);
}
// Game (G1 places, G2 faces): a picture, a question, two big names, then a
// kind line. Same cards and words as the web watch (src/game/*.ts); never
// says "wrong".
constexpr uint8_t QUIZ_ROUNDS = 4;
enum QuizDeck : uint8_t { DECK_PLACES = 0, DECK_FACES = 1, DECK_HAPPY = 2 };
uint8_t quizDeck = DECK_PLACES;
const char *const PLACE_NAMES[4] = {"Garden", "Bakery", "Library", "Home"};
const char *const PLACE_LOWER[4] = {"garden", "bakery", "library", "home"};
const lv_image_dsc_t *const PLACE_IMG[4] = {&wh_quiz_garden_img, &wh_quiz_bakery_img,
                                            &wh_quiz_library_img, &wh_quiz_home_img};
const char *const FACE_NAMES[3] = {"Jamie", "Sam", "Mei"};
const char *const HAPPY_NAMES[4] = {"Beach", "Park bench", "Old market", "Kitchen"};
const char *const HAPPY_LOWER[4] = {"beach", "park bench", "old market", "family kitchen"};
const lv_image_dsc_t *const HAPPY_IMG[4] = {&wh_quiz_place_beach_img, &wh_quiz_place_bench_img,
                                            &wh_quiz_place_market_img, &wh_quiz_place_kitchen_img};
// One short memory under each answer — same lines as src/i18n.ts.
const char *const PLACE_MEMORY[4] = {
    "You grow tomatoes here.", "Your favourite bakery. You love their muffins.",
    "You read the paper here on Sundays.", "Your home, with the blue door."};
const char *const FACE_MEMORY[3] = {"Your daughter. She visits every Sunday.",
                                    "Your son. You go fishing together.",
                                    "Your sister. She makes the best dumplings."};
const char *const HAPPY_MEMORY[4] = {"We swam here every summer.",
                                     "We watched ducks here.",
                                     "We bought fresh fruit here.",
                                     "We cooked together every Sunday."};
lv_obj_t *lblQuizMemory = nullptr;
const lv_image_dsc_t *const FACE_IMG[3] = {&wh_quiz_face_jamie_img, &wh_quiz_face_sam_img,
                                           &wh_quiz_face_mei_img};
uint8_t quizRound = 0;
lv_obj_t *scrGamePick = nullptr;
lv_obj_t *imgQuiz = nullptr;
lv_obj_t *lblQuizLine = nullptr;
lv_obj_t *btnQuiz[2] = {nullptr, nullptr};
lv_obj_t *lblQuizChoice[2] = {nullptr, nullptr};
lv_obj_t *btnQuizNext = nullptr;
lv_obj_t *lblQuizDone = nullptr;

// Answer and distractor for a round (indices into the deck's names).
void quiz_card(uint8_t round, uint8_t &answer, uint8_t &other) {
  if (quizDeck != DECK_FACES) {  // places and happy places: next one along
    answer = round % 4;
    other = (round + 1) % 4;
  } else {  // faces: Jamie, Sam, Mei, then Jamie vs Mei (no pair twice)
    answer = round % 3;
    other = (round + 1 + round / 3) % 3;
  }
}

// The correct name sits left on even rounds, right on odd ones.
uint8_t quiz_choice_id(uint8_t round, uint8_t side) {
  uint8_t answer, other;
  quiz_card(round, answer, other);
  bool answerLeft = (round % 2) == 0;
  return (side == 0) == answerLeft ? answer : other;
}

const char *quiz_name(uint8_t id) {
  return quizDeck == DECK_PLACES ? PLACE_NAMES[id]
         : quizDeck == DECK_FACES ? FACE_NAMES[id]
                                  : HAPPY_NAMES[id];
}

void quiz_show() {
  static char roundText[20];
  bool done = quizRound >= QUIZ_ROUNDS;
  uint8_t answer = 0, other = 0;
  if (!done) quiz_card(quizRound, answer, other);
  if (lblGameStep != nullptr) {
    snprintf(roundText, sizeof(roundText), "Round %u of %u", quizRound + 1u,
             (unsigned)QUIZ_ROUNDS);
    lv_label_set_text(lblGameStep, done ? "" : roundText);
  }
  if (imgQuiz != nullptr) {
    if (done) {
      lv_obj_add_flag(imgQuiz, LV_OBJ_FLAG_HIDDEN);
    } else {
      lv_image_set_src(imgQuiz, quizDeck == DECK_PLACES ? PLACE_IMG[answer]
                                : quizDeck == DECK_FACES ? FACE_IMG[answer]
                                                         : HAPPY_IMG[answer]);
      lv_obj_clear_flag(imgQuiz, LV_OBJ_FLAG_HIDDEN);
    }
  }
  if (lblQuizLine != nullptr)
    lv_label_set_text(lblQuizLine, done ? ""
                                   : quizDeck == DECK_PLACES ? "Which place is this?"
                                   : quizDeck == DECK_FACES  ? "Who is this?"
                                                             : "Which happy place?");
  if (lblQuizMemory != nullptr) lv_label_set_text(lblQuizMemory, "");
  for (uint8_t i = 0; i < 2; i++) {
    if (btnQuiz[i] == nullptr) continue;
    if (done) {
      lv_obj_add_flag(btnQuiz[i], LV_OBJ_FLAG_HIDDEN);
    } else {
      lv_label_set_text(lblQuizChoice[i], quiz_name(quiz_choice_id(quizRound, i)));
      lv_obj_clear_flag(btnQuiz[i], LV_OBJ_FLAG_HIDDEN);
    }
  }
  if (btnQuizNext != nullptr) lv_obj_add_flag(btnQuizNext, LV_OBJ_FLAG_HIDDEN);
  if (lblQuizDone != nullptr) {
    if (done) lv_obj_clear_flag(lblQuizDone, LV_OBJ_FLAG_HIDDEN);
    else lv_obj_add_flag(lblQuizDone, LV_OBJ_FLAG_HIDDEN);
  }
}

void quiz_choice_cb(lv_event_t *e) {
  uint8_t side = (uint8_t)(intptr_t)lv_event_get_user_data(e);
  if (quizRound >= QUIZ_ROUNDS) return;
  uint8_t answer, other;
  quiz_card(quizRound, answer, other);
  bool right = quiz_choice_id(quizRound, side) == answer;
  static char line[48];
  if (quizDeck == DECK_FACES)
    snprintf(line, sizeof(line), right ? "Yes! That's %s." : "That's %s.",
             FACE_NAMES[answer]);
  else
    snprintf(line, sizeof(line), right ? "Yes! That's the %s." : "That's the %s.",
             quizDeck == DECK_PLACES ? PLACE_LOWER[answer] : HAPPY_LOWER[answer]);
  if (lblQuizMemory != nullptr)
    lv_label_set_text(lblQuizMemory, quizDeck == DECK_PLACES ? PLACE_MEMORY[answer]
                                     : quizDeck == DECK_FACES ? FACE_MEMORY[answer]
                                                              : HAPPY_MEMORY[answer]);
  USBSerial.printf("[UI] quiz deck %u round %u: %s\n", (unsigned)quizDeck,
                   quizRound + 1u, right ? "right" : "gentle");
  if (lblQuizLine != nullptr) lv_label_set_text(lblQuizLine, line);
  audio::say(right ? "game-right" : "game-gentle");
  for (lv_obj_t *b : btnQuiz)
    if (b != nullptr) lv_obj_add_flag(b, LV_OBJ_FLAG_HIDDEN);
  if (btnQuizNext != nullptr) lv_obj_clear_flag(btnQuizNext, LV_OBJ_FLAG_HIDDEN);
}

// "Which game?" → Places or Faces.
void game_pick_cb(lv_event_t *e) {
  quizDeck = (uint8_t)(intptr_t)lv_event_get_user_data(e);
  quizRound = 0;
  quiz_show();
  load_screen(scrMemories);
}

void quiz_next_cb(lv_event_t *e) {
  LV_UNUSED(e);
  quizRound++;
  if (quizRound == QUIZ_ROUNDS) audio::say("well-done");
  quiz_show();
}

void checkin_back_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x05, 0);
  load_screen(scrCheckQ);
}

void sos_ok_cb(lv_event_t *e) {
  LV_UNUSED(e);
  watch.sosActive = false;
  load_screen(scrHome);
}

void sos_btn_event_cb(lv_event_t *e) {
  lv_event_code_t code = lv_event_get_code(e);
  if (code == LV_EVENT_PRESSED) {
    SosParts *p = (SosParts *)lv_event_get_user_data(e);
    if (p != nullptr) {
      sosBtn = p->btn;
      lblSosTitle = p->title;
      lblSosHint = p->hint;
      sosHoldBar = p->bar;
    }
    sosPressStart = lv_tick_get();
    sosHolding = true;
    sos_set_holding_visual(true);
  } else if (code == LV_EVENT_RELEASED || code == LV_EVENT_PRESS_LOST) {
    // Releasing early cancels; the 3 s trigger fires from the timer.
    sosHolding = false;
    if (sosHoldBar != nullptr) lv_bar_set_value(sosHoldBar, 0, LV_ANIM_OFF);
    sos_set_holding_visual(false);
  }
}

// Minimal screens (Guide Home, Talk): no buttons. Tap anywhere = the main
// answer, swipe right = back, hold anywhere for 3 s = SOS.
struct SimpleInput {
  lv_event_cb_t tap;
  lv_event_cb_t swipeRight;
};
lv_obj_t *simpleScreen = nullptr;
uint32_t simplePressAt = 0;
bool simplePressing = false, simpleGestured = false;

void simple_input_cb(lv_event_t *e) {
  const SimpleInput *in = static_cast<const SimpleInput *>(lv_event_get_user_data(e));
  switch (lv_event_get_code(e)) {
    case LV_EVENT_PRESSED:
      simplePressing = true;
      simpleGestured = false;
      simplePressAt = lv_tick_get();
      simpleScreen = lv_event_get_current_target_obj(e);
      break;
    case LV_EVENT_GESTURE:
      if (lv_indev_get_gesture_dir(lv_indev_active()) == LV_DIR_RIGHT) {
        simpleGestured = true;
        simplePressing = false;
        lv_indev_wait_release(lv_indev_active());
        if (in->swipeRight) in->swipeRight(e);
      }
      break;
    case LV_EVENT_PRESS_LOST:
      simplePressing = false;
      break;
    case LV_EVENT_RELEASED: {
      const bool tap = simplePressing && !simpleGestured &&
                       lv_tick_elaps(simplePressAt) < SOS_HOLD_MS;
      simplePressing = false;
      if (tap && in->tap) in->tap(e);
      break;
    }
    default:
      break;
  }
}

// Press tracking only (for hold-3-s SOS on screens with real buttons).
void simple_hold_cb(lv_event_t *e) {
  switch (lv_event_get_code(e)) {
    case LV_EVENT_PRESSED:
      simplePressing = true;
      simplePressAt = lv_tick_get();
      simpleScreen = lv_obj_get_screen(lv_event_get_current_target_obj(e));
      break;
    case LV_EVENT_RELEASED:
    case LV_EVENT_PRESS_LOST:
      simplePressing = false;
      break;
    default:
      break;
  }
}

void add_simple_input(lv_obj_t *scr, const SimpleInput *in) {
  lv_obj_add_event_cb(scr, simple_input_cb, LV_EVENT_ALL, (void *)in);
}

void sos_hold_timer_cb(lv_timer_t *timer) {
  LV_UNUSED(timer);
  if (simplePressing && lv_screen_active() == simpleScreen &&
      lv_tick_elaps(simplePressAt) >= SOS_HOLD_MS) {
    simplePressing = false;
    for (lv_indev_t *i = lv_indev_get_next(nullptr); i; i = lv_indev_get_next(i))
      if (lv_indev_get_type(i) == LV_INDEV_TYPE_POINTER) lv_indev_wait_release(i);
    trigger_sos();
  }
  if (!sosHolding) return;
  if (lv_obj_get_parent(sosBtn) != lv_screen_active()) {
    sosHolding = false;
    lv_bar_set_value(sosHoldBar, 0, LV_ANIM_OFF);
    sos_set_holding_visual(false);
    return;
  }
  uint32_t held = lv_tick_elaps(sosPressStart);
  if (sosHoldBar != nullptr)
    lv_bar_set_value(sosHoldBar, LV_MIN(held * 100 / SOS_HOLD_MS, 100), LV_ANIM_OFF);
  if (held >= SOS_HOLD_MS) {
    sosHolding = false;
    if (sosHoldBar != nullptr) lv_bar_set_value(sosHoldBar, 0, LV_ANIM_OFF);
    sos_set_holding_visual(false);
    trigger_sos();
  }
}

void clock_timer_cb(lv_timer_t *timer) {
  LV_UNUSED(timer);
  // The emoji home (11 Nov) has no weekday label any more: updating a missing
  // label made LVGL halt one second after start-up (screen frozen, no touch).
  if (lblClock) lv_label_set_text(lblClock, hal_clock_text());
  if (lblRouteClock) lv_label_set_text(lblRouteClock, hal_clock_text());
  if (lblWeekday) lv_label_set_text(lblWeekday, hal_weekday_text());
}

// ---- Screen construction ----

// SOS hold bar. compact = one row ("SOS  Hold for 3 seconds") like the web
// guide screen; otherwise two lines like the home screen.
void make_sos(lv_obj_t *parent, int32_t x, int32_t y, int32_t w, int32_t h,
              SosParts *p, bool compact) {
  p->btn = add_button(parent, x, y, w, h, SOS_BG, 18);
  lv_obj_set_style_border_color(p->btn, lv_color_hex(SOS_BORDER), 0);
  lv_obj_set_style_border_width(p->btn, 1, 0);
  lv_obj_set_style_pad_all(p->btn, 0, 0);
  p->title = add_label(p->btn, "SOS", &lv_font_montserrat_22, SOS_TEXT);
  p->hint = add_label(p->btn, "Hold for 3 seconds", &lv_font_montserrat_16, SOS_TEXT);
  p->bar = lv_bar_create(p->btn);
  lv_obj_set_size(p->bar, 150, 8);
  if (compact) {
    lv_obj_align(p->title, LV_ALIGN_LEFT_MID, 50, 0);
    lv_obj_align(p->hint, LV_ALIGN_LEFT_MID, 120, 0);
    lv_obj_align(p->bar, LV_ALIGN_LEFT_MID, 120, 0);
  } else {
    lv_obj_align(p->title, LV_ALIGN_TOP_MID, 0, 14);
    lv_obj_align(p->hint, LV_ALIGN_TOP_MID, 0, 48);
    lv_obj_align(p->bar, LV_ALIGN_TOP_MID, 0, 54);
  }
  lv_bar_set_range(p->bar, 0, 100);
  lv_obj_set_style_bg_color(p->bar, lv_color_hex(SOS_BORDER), 0);  // track
  lv_obj_set_style_bg_opa(p->bar, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(p->bar, lv_color_hex(SOS_LIVE), LV_PART_INDICATOR);
  lv_obj_set_style_radius(p->bar, 4, LV_PART_INDICATOR | LV_STATE_DEFAULT);
  lv_obj_add_flag(p->bar, LV_OBJ_FLAG_HIDDEN);  // shown only while holding
  lv_obj_add_event_cb(p->btn, sos_btn_event_cb, LV_EVENT_PRESSED, p);
  lv_obj_add_event_cb(p->btn, sos_btn_event_cb, LV_EVENT_RELEASED, p);
  lv_obj_add_event_cb(p->btn, sos_btn_event_cb, LV_EVENT_PRESS_LOST, p);
}

// Main screen, Apple-Watch-style: a heartbeat half-circle and one Call
// button, nothing else. The bracelet has no pulse sensor, so the number is
// simulated for the demo, but it follows real movement from the motion
// sensor: it rises while she moves and settles when she rests.
lv_obj_t *arcHeart = nullptr;
lv_obj_t *lblHeartBpm = nullptr;
lv_obj_t *dotHeart = nullptr;
int32_t heartBpm = 72;
int32_t heartRest = 70, heartAnimBpm = 0;

void heart_dot_size(void *obj, int32_t v) {
  lv_obj_set_size(static_cast<lv_obj_t *>(obj), v, v);
  lv_obj_align(static_cast<lv_obj_t *>(obj), LV_ALIGN_TOP_MID, -46, 156 - v / 2);
}

// One soft "beat" of the red dot per heartbeat.
void heart_beat_restart() {
  if (dotHeart == nullptr) return;
  lv_anim_delete(dotHeart, heart_dot_size);
  lv_anim_t a;
  lv_anim_init(&a);
  lv_anim_set_var(&a, dotHeart);
  lv_anim_set_exec_cb(&a, heart_dot_size);
  lv_anim_set_values(&a, 14, 22);
  lv_anim_set_duration(&a, 140);
  lv_anim_set_reverse_duration(&a, 220);
  heartAnimBpm = heartBpm;
  lv_anim_set_repeat_delay(&a, 60000 / heartBpm - 360);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_path_cb(&a, lv_anim_path_ease_out);
  lv_anim_start(&a);
}

// Resting about 70 bpm with a gentle drift; moving raises it (up to ~118)
// and it eases back down over half a minute, like a real pulse.
void heart_timer_cb(lv_timer_t *t) {
  LV_UNUSED(t);
  if (esp_random() % 4 == 0) heartRest = LV_CLAMP(66, heartRest + (int32_t)(esp_random() % 3) - 1, 74);
  const int32_t target = heartRest + (int32_t)(motion::effort() * 48.0f);
  if (heartBpm < target) heartBpm += LV_MIN(3, target - heartBpm);
  else if (heartBpm > target) heartBpm -= LV_MIN(2, heartBpm - target);
  if (lblHeartBpm) lv_label_set_text_fmt(lblHeartBpm, "%d", (int)heartBpm);
  if (arcHeart) lv_arc_set_value(arcHeart, heartBpm);
  if (LV_ABS(heartBpm - heartAnimBpm) >= 3) heart_beat_restart();
}

void show_id_tag(bool fromMomo);

void build_home_screen() {
  scrHome = new_screen(0x101d17);
  lv_obj_clear_flag(scrHome, LV_OBJ_FLAG_SCROLLABLE);

  arcHeart = lv_arc_create(scrHome);
  lv_obj_set_size(arcHeart, 320, 320);
  lv_obj_set_pos(arcHeart, 45, 100);
  lv_arc_set_rotation(arcHeart, 0);
  lv_arc_set_bg_angles(arcHeart, 180, 360);
  lv_arc_set_range(arcHeart, 0, 130);
  lv_arc_set_value(arcHeart, heartBpm);
  lv_obj_remove_style(arcHeart, nullptr, LV_PART_KNOB);
  lv_obj_clear_flag(arcHeart, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_arc_width(arcHeart, 22, LV_PART_MAIN);
  lv_obj_set_style_arc_width(arcHeart, 22, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(arcHeart, lv_color_hex(0x2a4334), LV_PART_MAIN);
  lv_obj_set_style_arc_color(arcHeart, lv_color_hex(0xe8727a), LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(arcHeart, true, LV_PART_MAIN);
  lv_obj_set_style_arc_rounded(arcHeart, true, LV_PART_INDICATOR);

  dotHeart = lv_obj_create(scrHome);
  lv_obj_set_style_radius(dotHeart, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(dotHeart, lv_color_hex(0xe8727a), 0);
  lv_obj_set_style_border_width(dotHeart, 0, 0);
  lv_obj_clear_flag(dotHeart, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_clear_flag(dotHeart, LV_OBJ_FLAG_SCROLLABLE);
  heart_dot_size(dotHeart, 14);
  lv_obj_t *heartWord = add_label(scrHome, "Heart", &lv_font_montserrat_22, 0xe8727a);
  lv_obj_align(heartWord, LV_ALIGN_TOP_MID, 12, 143);

  lblHeartBpm = add_label(scrHome, "72", &lv_font_montserrat_48, INK);
  lv_obj_set_width(lblHeartBpm, 200);
  lv_obj_set_style_text_align(lblHeartBpm, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(lblHeartBpm, LV_ALIGN_TOP_MID, 0, 186);
  lv_obj_set_style_transform_scale(lblHeartBpm, 256 * 3 / 2, 0);
  lv_obj_set_style_transform_pivot_x(lblHeartBpm, 100, 0);
  lv_obj_set_style_transform_pivot_y(lblHeartBpm, 28, 0);

  lv_obj_t *unit = add_label(scrHome, "beats per minute", &lv_font_montserrat_18, MUTED);
  lv_obj_align(unit, LV_ALIGN_TOP_MID, 0, 264);

  // The only button. Hold anywhere (the button too) for 3 s = SOS.
  lv_obj_t *call = add_button(scrHome, 55, 372, 300, 80, 0x5fae63, 40);
  lv_obj_t *callText = add_label(call, LV_SYMBOL_CALL "  Call family",
                                 &lv_font_montserrat_28, 0x0f231b);
  lv_obj_center(callText);
  lv_obj_add_event_cb(call, route_call_cb, LV_EVENT_CLICKED, nullptr);
  lv_obj_add_event_cb(call, simple_hold_cb, LV_EVENT_ALL, nullptr);
  lv_obj_add_event_cb(scrHome, simple_hold_cb, LV_EVENT_ALL, nullptr);

  lv_timer_create(heart_timer_cb, 1000, nullptr);
  heart_beat_restart();

  // During a presentation, a swipe either way slides back to Momo. The
  // swipe never also taps the tile it started on.
  lv_obj_add_event_cb(
      scrHome,
      [](lv_event_t *) {
        const lv_dir_t dir = lv_indev_get_gesture_dir(lv_indev_active());
        if (dir != LV_DIR_LEFT && dir != LV_DIR_RIGHT) return;
        simplePressing = false;
        lv_indev_wait_release(lv_indev_active());
        // Heartbeat is the right-hand page: finger to the right = back to
        // Momo (it comes in from the left, following the finger). Without a
        // presentation there is no Momo, so it goes straight to the ID tag.
        if (dir != LV_DIR_RIGHT) return;
        if (presentation::active()) presentation::endPeek(false);
        else show_id_tag(false);
      },
      LV_EVENT_GESTURE, nullptr);
}

// ID tag (like a pet's collar tag): the page left of Momo (finger to the right on Momo).
// Name, the note (e.g. "Dementia") and family phone numbers, big and plain,
// so a stranger who finds her can call her family. Values: SD card file
// /wayhome/id-tag.txt (see id_tag.h). Finger to the left = back; hold 3 s = SOS.
lv_obj_t *scrIdTag = nullptr;
bool idTagFromMomo = false;

void build_id_tag_screen() {
  const idtag::Tag &tag = idtag::get();
  scrIdTag = new_screen(0x101d17);
  lv_obj_set_style_pad_top(scrIdTag, 30, 0);
  lv_obj_set_style_pad_bottom(scrIdTag, 16, 0);
  lv_obj_set_style_pad_hor(scrIdTag, 20, 0);
  lv_obj_set_style_pad_row(scrIdTag, 10, 0);
  lv_obj_set_flex_flow(scrIdTag, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(scrIdTag, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                        LV_FLEX_ALIGN_CENTER);
  lv_obj_clear_flag(scrIdTag, LV_OBJ_FLAG_SCROLLABLE);

  add_label(scrIdTag, "MY NAME IS", &lv_font_montserrat_18, MUTED);
  lv_obj_t *name = add_label(scrIdTag, tag.name, &lv_font_montserrat_40, INK);
  lv_obj_set_width(name, 370);
  lv_label_set_long_mode(name, LV_LABEL_LONG_WRAP);
  lv_obj_set_style_text_align(name, LV_TEXT_ALIGN_CENTER, 0);
  // A long name that wraps gets a smaller font, so 3 contacts still fit.
  lv_obj_update_layout(name);
  if (lv_obj_get_height(name) > 60) lv_obj_set_style_text_font(name, &lv_font_montserrat_32, 0);

  if (tag.note[0]) {
    lv_obj_t *pill = lv_obj_create(scrIdTag);
    lv_obj_set_size(pill, LV_SIZE_CONTENT, LV_SIZE_CONTENT);
    lv_obj_set_style_radius(pill, LV_RADIUS_CIRCLE, 0);
    lv_obj_set_style_bg_color(pill, lv_color_hex(SOS_BG), 0);
    lv_obj_set_style_border_color(pill, lv_color_hex(SOS_BORDER), 0);
    lv_obj_set_style_border_width(pill, 2, 0);
    lv_obj_set_style_pad_hor(pill, 26, 0);
    lv_obj_set_style_pad_ver(pill, 8, 0);
    lv_obj_clear_flag(pill, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_clear_flag(pill, LV_OBJ_FLAG_CLICKABLE);
    add_label(pill, tag.note, &lv_font_montserrat_28, SOS_TEXT);
  }

  lv_obj_t *ask = add_label(scrIdTag, "If I seem lost, please call:",
                            &lv_font_montserrat_18, SAGE_TEXT);
  lv_obj_set_width(ask, 370);
  lv_label_set_long_mode(ask, LV_LABEL_LONG_WRAP);
  lv_obj_set_style_text_align(ask, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_style_pad_top(ask, 6, 0);

  for (uint8_t i = 0; i < tag.contactCount; i++) {
    lv_obj_t *card = lv_obj_create(scrIdTag);
    lv_obj_set_size(card, 370, LV_SIZE_CONTENT);
    lv_obj_set_style_radius(card, 24, 0);
    lv_obj_set_style_bg_color(card, lv_color_hex(SURFACE), 0);
    lv_obj_set_style_border_width(card, 0, 0);
    lv_obj_set_style_pad_ver(card, 8, 0);
    lv_obj_set_style_pad_hor(card, 14, 0);
    lv_obj_set_style_pad_row(card, 2, 0);
    lv_obj_set_flex_flow(card, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(card, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(card, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_clear_flag(card, LV_OBJ_FLAG_CLICKABLE);
    add_label(card, tag.contacts[i].who, &lv_font_montserrat_20, MUTED);
    lv_obj_t *phone = add_label(card, "", &lv_font_montserrat_30, INK);
    lv_label_set_text_fmt(phone, LV_SYMBOL_CALL "  %s", tag.contacts[i].phone);
  }

  // Hold anywhere for 3 s = SOS, like every other screen.
  lv_obj_add_event_cb(scrIdTag, simple_hold_cb, LV_EVENT_ALL, nullptr);
  lv_obj_add_event_cb(
      scrIdTag,
      [](lv_event_t *) {
        // ID tag is the left-hand page: finger to the left = back (Momo, or
        // the heartbeat screen without a presentation, comes in from the right).
        if (lv_indev_get_gesture_dir(lv_indev_active()) != LV_DIR_LEFT) return;
        simplePressing = false;
        lv_indev_wait_release(lv_indev_active());
        if (idTagFromMomo && presentation::active()) presentation::endPeek(true);
        else lv_screen_load_anim(scrHome, LV_SCR_LOAD_ANIM_MOVE_LEFT, SLIDE_MS, 0, false);
      },
      LV_EVENT_GESTURE, nullptr);
}

// Slide the ID tag in from the left.
void show_id_tag(bool fromMomo) {
  if (scrIdTag == nullptr) return;
  idTagFromMomo = fromMomo;
  lv_screen_load_anim(scrIdTag, LV_SCR_LOAD_ANIM_MOVE_RIGHT, SLIDE_MS, 0, false);
}

// Minimal Guide Home: only the landmark photo and a big arrow that pops up
// every second toward the turn. Tap anywhere (or press the side button) =
// "I see it"; swipe right = "I know my way" (back home); hold 3 s = SOS.
const SimpleInput ROUTE_INPUT = {see_it_cb, know_way_cb};

void build_route_screen() {
  scrRoute = new_screen(CREAM);
  lv_obj_clear_flag(scrRoute, LV_OBJ_FLAG_SCROLLABLE);

  // Full 360x200 photo, unscaled (scaling is slow on this board).
  imgLandmark = lv_image_create(scrRoute);
  lv_obj_set_pos(imgLandmark, 25, 60);
  lv_obj_set_size(imgLandmark, 360, 200);
  lv_obj_clear_flag(imgLandmark, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_clear_flag(imgLandmark, LV_OBJ_FLAG_SCROLLABLE);

  routeArrow = arrowpop::create(scrRoute, 205, 372, 140);

  lv_obj_t *hint = add_label(scrRoute, "Tap when you see it",
                             &lv_font_montserrat_16, MUTED);
  lv_obj_align(hint, LV_ALIGN_BOTTOM_MID, 0, -22);

  add_simple_input(scrRoute, &ROUTE_INPUT);
}

// "Not yet" screen (mirror code 7): calm line, "I see it now", Call family.
lv_obj_t *add_wrapped(lv_obj_t *parent, const char *text, const lv_font_t *font,
                      uint32_t color, int32_t y);

// "Yes, go home" (safe zone, no signal): ask the web to start the walk.
void zone_home_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x06, 0);
  refresh_landmark_widgets();
  load_pending(scrRoute, 3);
}
// "I'm okay here" on the safe-zone screen (web: zone decline, re-asks later).
void zone_decline_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x0C, 0);
  load_screen(scrHome);
}
// "Call family" from the safe-zone / calm / no-signal screens.
void zone_call_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x04, 1);
  call_set_status("Ringing...", true);
  load_pending(scrCall, 17);
}

// Safe-zone ladder, same as the web watch: step chip, one title, then
// Yes, go home / I'm okay here (steps 1–2) or Call family first (3–4).
void show_zone_step(uint8_t step) {
  static char stepText[16];
  snprintf(stepText, sizeof(stepText), "Step %u of 4", (unsigned)step);
  bool family = step >= 3;
  if (lblZoneStep != nullptr) lv_label_set_text(lblZoneStep, stepText);
  if (lblZoneTitle != nullptr)
    lv_label_set_text(lblZoneTitle, step == 1 ? "Go home?"
                                    : step == 2 ? "Still outside?"
                                    : step == 3 ? "Call family?"
                                                : "I alerted family");
  if (lblZoneStatus != nullptr) {
    if (family) lv_obj_clear_flag(lblZoneStatus, LV_OBJ_FLAG_HIDDEN);
    else lv_obj_add_flag(lblZoneStatus, LV_OBJ_FLAG_HIDDEN);
  }
  if (btnZoneCall != nullptr) {
    if (family) lv_obj_clear_flag(btnZoneCall, LV_OBJ_FLAG_HIDDEN);
    else lv_obj_add_flag(btnZoneCall, LV_OBJ_FLAG_HIDDEN);
  }
  if (btnZoneHome != nullptr) {
    lv_obj_set_style_bg_color(btnZoneHome, lv_color_hex(family ? PALE : FOREST), 0);
    lv_obj_t *l = lv_obj_get_child(btnZoneHome, 0);
    if (l != nullptr) lv_obj_set_style_text_color(l, lv_color_hex(family ? FOREST : SURFACE), 0);
  }
  if (lv_screen_active() != scrZone) load_screen(scrZone);
}

// OK on the message / Welcome home screen: close it on the web too (0x10).
void message_ok_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x10, 0);
  load_screen(scrHome);
}
void welcome_ok_cb(lv_event_t *e) {
  LV_UNUSED(e);
  ble::publishCheckIn(0x10, 1);
  load_screen(scrHome);
}

// "Jamie: I'm on my way." — one big line with the sender's initial.
void show_message(const char *raw) {
  static char sender[20];
  static char text[48];
  static char line[72];
  const char *bar = strchr(raw, '|');
  if (bar == nullptr) {
    sender[0] = '\0';
    strncpy(text, raw, sizeof(text) - 1);
  } else {
    size_t n = (size_t)(bar - raw) < sizeof(sender) - 1 ? (size_t)(bar - raw) : sizeof(sender) - 1;
    memcpy(sender, raw, n);
    sender[n] = '\0';
    strncpy(text, bar + 1, sizeof(text) - 1);
  }
  text[sizeof(text) - 1] = '\0';
  if (sender[0]) snprintf(line, sizeof(line), "%s: %s", sender, text);
  else snprintf(line, sizeof(line), "%s", text);
  static char initial[2];
  initial[0] = sender[0] ? sender[0] : 'M';
  initial[1] = '\0';
  if (lblMessageFace != nullptr) lv_label_set_text(lblMessageFace, initial);
  if (lblMessageLine != nullptr) lv_label_set_text(lblMessageLine, line);
  // Momo reads the four quick messages (voice clips); others get a short cue.
  const char *clip = strstr(text, "on my way") ? "msg-on-my-way"
                     : strstr(text, "Stay here") ? "msg-stay-here"
                     : strstr(text, "love you") ? "msg-love-you"
                     : strstr(text, "See you soon") ? "msg-see-you-soon"
                                                    : "msg-new";
  audio::say(clip);
  load_screen(scrMessage);
}

void build_message_screens() {
  scrMessage = new_screen(CREAM);
  lv_obj_clear_flag(scrMessage, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *face = lv_obj_create(scrMessage);
  lv_obj_set_size(face, 96, 96);
  lv_obj_align(face, LV_ALIGN_TOP_MID, 0, 40);
  lv_obj_set_style_radius(face, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(face, lv_color_hex(PEACH), 0);
  lv_obj_set_style_border_width(face, 0, 0);
  lv_obj_clear_flag(face, LV_OBJ_FLAG_SCROLLABLE);
  lblMessageFace = add_label(face, "J", &lv_font_montserrat_42, INK);
  lv_obj_center(lblMessageFace);
  lblMessageLine = add_wrapped(scrMessage, "", &lv_font_montserrat_30, INK, 160);
  lv_obj_t *ok = add_button(scrMessage, 35, 300, 340, 76, FOREST, 18);
  lv_obj_t *okText = add_label(ok, "OK", &lv_font_montserrat_30, SURFACE);
  lv_obj_center(okText);
  lv_obj_add_event_cb(ok, message_ok_cb, LV_EVENT_CLICKED, nullptr);

  scrWelcome = new_screen(CREAM);
  lv_obj_clear_flag(scrWelcome, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *house = lv_image_create(scrWelcome);
  lv_image_set_src(house, &wh_emoji_home_img);
  lv_obj_align(house, LV_ALIGN_TOP_MID, 0, 60);
  add_wrapped(scrWelcome, "Welcome home!", &lv_font_montserrat_34, FOREST, 160);
  lv_obj_t *wok = add_button(scrWelcome, 35, 300, 340, 76, FOREST, 18);
  lv_obj_t *wokText = add_label(wok, "OK", &lv_font_montserrat_30, SURFACE);
  lv_obj_center(wokText);
  lv_obj_add_event_cb(wok, welcome_ok_cb, LV_EVENT_CLICKED, nullptr);
}

void build_zone_screens() {
  // Safe zone (codes 9–12).
  scrZone = new_screen(CREAM);
  lv_obj_clear_flag(scrZone, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *pin = add_label(scrZone, LV_SYMBOL_GPS, &lv_font_montserrat_34, FOREST);
  lv_obj_align(pin, LV_ALIGN_TOP_MID, 0, 34);
  lblZoneStep = add_label(scrZone, "Step 1 of 4", &lv_font_montserrat_16, SAGE_TEXT);
  lv_obj_align(lblZoneStep, LV_ALIGN_TOP_MID, 0, 82);
  lblZoneTitle = add_label(scrZone, "Go home?", &lv_font_montserrat_34, INK);
  lv_obj_align(lblZoneTitle, LV_ALIGN_TOP_MID, 0, 110);
  lblZoneStatus = add_label(scrZone, "I alerted family - Demo", &lv_font_montserrat_16, MUTED);
  lv_obj_align(lblZoneStatus, LV_ALIGN_TOP_MID, 0, 156);
  btnZoneCall = add_button(scrZone, 35, 184, 340, 64, FOREST, 16);
  lv_obj_t *callText = add_label(btnZoneCall, LV_SYMBOL_CALL "  Call family", &lv_font_montserrat_22, SURFACE);
  lv_obj_center(callText);
  lv_obj_add_event_cb(btnZoneCall, zone_call_cb, LV_EVENT_CLICKED, nullptr);
  btnZoneHome = add_button(scrZone, 35, 258, 340, 64, FOREST, 16);
  lv_obj_t *homeText = add_label(btnZoneHome, LV_SYMBOL_HOME "  Yes, go home", &lv_font_montserrat_22, SURFACE);
  lv_obj_center(homeText);
  lv_obj_add_event_cb(btnZoneHome, zone_home_cb, LV_EVENT_CLICKED, nullptr);
  lv_obj_t *no = add_button(scrZone, 35, 332, 340, 56, CREAM, 16);
  lv_obj_t *noText = add_label(no, "I'm okay here", &lv_font_montserrat_20, SAGE_TEXT);
  lv_obj_center(noText);
  lv_obj_add_event_cb(no, zone_decline_cb, LV_EVENT_CLICKED, nullptr);

  // Calm (code 13): lost / off route, like the web's reorientation screen.
  scrCalm = new_screen(CREAM);
  lv_obj_clear_flag(scrCalm, LV_OBJ_FLAG_SCROLLABLE);
  make_sprout_avatar(scrCalm, 182, 50);
  add_wrapped(scrCalm, "I'm here with you.", &lv_font_montserrat_28, INK, 136);
  add_wrapped(scrCalm, "Breathe slowly.", &lv_font_montserrat_20, SAGE_TEXT, 180);
  lv_obj_t *calmCall = add_button(scrCalm, 35, 226, 340, 68, FOREST, 16);
  lv_obj_t *calmCallText = add_label(calmCall, LV_SYMBOL_CALL "  Call family", &lv_font_montserrat_22, SURFACE);
  lv_obj_center(calmCallText);
  lv_obj_add_event_cb(calmCall, zone_call_cb, LV_EVENT_CLICKED, nullptr);
  lv_obj_t *calmKnow = add_button(scrCalm, 35, 304, 340, 60, SURFACE, 16);
  lv_obj_set_style_border_color(calmKnow, lv_color_hex(0x4b6655), 0);
  lv_obj_set_style_border_width(calmKnow, 2, 0);
  lv_obj_t *calmKnowText = add_label(calmKnow, "I know my way", &lv_font_montserrat_20, FOREST);
  lv_obj_center(calmKnowText);
  lv_obj_add_event_cb(calmKnow, know_way_cb, LV_EVENT_CLICKED, nullptr);

  // No signal (code 21): one calm line + the actions that still work.
  scrOffline = new_screen(CREAM);
  lv_obj_clear_flag(scrOffline, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *wifi = add_label(scrOffline, LV_SYMBOL_WIFI, &lv_font_montserrat_42, MUTED);
  lv_obj_align(wifi, LV_ALIGN_TOP_MID, 0, 60);
  add_wrapped(scrOffline, "No signal right now", &lv_font_montserrat_28, INK, 130);
  lv_obj_t *offHome = add_button(scrOffline, 35, 200, 340, 70, FOREST, 16);
  lv_obj_t *offHomeText = add_label(offHome, LV_SYMBOL_HOME "  Go home", &lv_font_montserrat_22, SURFACE);
  lv_obj_center(offHomeText);
  lv_obj_add_event_cb(offHome, zone_home_cb, LV_EVENT_CLICKED, nullptr);
  lv_obj_t *offCall = add_button(scrOffline, 35, 282, 340, 70, PALE, 16);
  lv_obj_t *offCallText = add_label(offCall, LV_SYMBOL_CALL "  Call family", &lv_font_montserrat_22, FOREST);
  lv_obj_center(offCallText);
  lv_obj_add_event_cb(offCall, zone_call_cb, LV_EVENT_CLICKED, nullptr);
}

void build_missed_screen() {
  scrMissed = new_screen(CREAM);
  make_sprout_avatar(scrMissed, 182, 50);
  // Same as the web after H2 + Step 8: one calm line, then two choices.
  lv_obj_t *title = add_label(scrMissed, "Your family is helping.", &lv_font_montserrat_26, INK);
  lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 120);
  lv_obj_t *hint = add_label(scrMissed, "Demo", &lv_font_montserrat_18, MUTED);
  lv_obj_align(hint, LV_ALIGN_TOP_MID, 0, 160);

  lv_obj_t *seen = add_button(scrMissed, 35, 220, 340, 80, FOREST, 17);
  lv_obj_set_style_bg_grad_color(seen, lv_color_hex(FOREST_LIGHT), 0);
  lv_obj_set_style_bg_grad_dir(seen, LV_GRAD_DIR_VER, 0);
  lv_obj_t *seenText = add_label(seen, LV_SYMBOL_OK " I see it now", &lv_font_montserrat_24, SURFACE);
  lv_obj_center(seenText);
  lv_obj_add_event_cb(seen, seen_now_cb, LV_EVENT_CLICKED, nullptr);

  lv_obj_t *know = add_button(scrMissed, 35, 316, 340, 64, SURFACE, 14);
  lv_obj_set_style_border_color(know, lv_color_hex(0x4b6655), 0);
  lv_obj_set_style_border_width(know, 2, 0);
  lv_obj_t *knowText = add_label(know, "I know my way", &lv_font_montserrat_20, FOREST);
  lv_obj_center(knowText);
  lv_obj_add_event_cb(know, know_way_cb, LV_EVENT_CLICKED, nullptr);
}

lv_obj_t *add_back(lv_obj_t *scr) {
  lv_obj_t *back = add_button(scr, 35, 380, 340, 64, PALE, 14);
  lv_obj_t *backText = add_label(back, LV_SYMBOL_LEFT " Back", &lv_font_montserrat_20, FOREST);
  lv_obj_center(backText);
  lv_obj_add_event_cb(back, back_cb, LV_EVENT_CLICKED, nullptr);
  return back;
}

lv_obj_t *add_wrapped(lv_obj_t *parent, const char *text, const lv_font_t *font,
                      uint32_t color, int32_t y) {
  lv_obj_t *lbl = add_label(parent, text, font, color);
  lv_label_set_long_mode(lbl, LV_LABEL_LONG_WRAP);
  lv_obj_set_width(lbl, 360);
  lv_obj_set_style_text_align(lbl, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(lbl, LV_ALIGN_TOP_MID, 0, y);
  return lbl;
}

// Tap a face: the web asks that person (BLE 0x0B, byte1 = index).
void call_pick_cb(lv_event_t *e) {
  int i = (int)(intptr_t)lv_event_get_user_data(e);
  if (i < 0 || i > 2) return;
  USBSerial.printf("[UI] call %s\n", CALL_CONTACTS[i].name);
  static char voice[20];
  snprintf(voice, sizeof(voice), "calling-%s", i == 0 ? "jamie" : i == 1 ? "sam" : "mei");
  audio::say(voice);  // "Calling Sam." — the ring follows right after
  ble::publishCheckIn(0x0B, (uint8_t)i);
  static char title[32];
  snprintf(title, sizeof(title), "Calling %s", CALL_CONTACTS[i].name);
  if (lblCallTitle != nullptr) lv_label_set_text(lblCallTitle, title);
  call_set_status("Ringing...", true);
  audio::ringStart();  // ring now; the web confirms with code 17
  load_pending(scrCall, 17);
}

// Back from a call screen: end the request on the web too (0x0A → backToHome).
void call_back_cb(lv_event_t *e) {
  LV_UNUSED(e);
  audio::ringStop();
  call_set_status("", false);
  ble::publishCheckIn(0x0A, 0);
  load_screen(scrHome);
}

// "No answer" → "Try <next>": ring the next person in the list.
lv_obj_t *lblTryNext = nullptr;
uint8_t tryNextIndex = 0;
void try_next_cb(lv_event_t *e) {
  LV_UNUSED(e);
  USBSerial.printf("[UI] try %s\n", CALL_CONTACTS[tryNextIndex].name);
  static char voice[20];
  snprintf(voice, sizeof(voice), "calling-%s",
           tryNextIndex == 0 ? "jamie" : tryNextIndex == 1 ? "sam" : "mei");
  audio::say(voice);
  ble::publishCheckIn(0x0B, tryNextIndex);
}

// Mirror codes 17 ringing, 18 answered, 19 no answer. contact: 1-based.
void show_call_state(uint8_t code, uint8_t contact) {
  static char title[32];
  const char *who = "family";  // no real names on the bracelet
  if (code == 19) {
    audio::ringStop();
    tryNextIndex = contact >= 1 && contact <= 3 ? contact % 3 : 0;
    snprintf(title, sizeof(title), "Try %s", CALL_CONTACTS[tryNextIndex].name);
    if (lblTryNext != nullptr) lv_label_set_text(lblTryNext, title);
    load_screen(scrCallMissed);
    return;
  }
  if (code == 17) {
    snprintf(title, sizeof(title), "Calling %s", who);
    call_set_status("Ringing...", true);
    audio::ringStart();
  } else {
    snprintf(title, sizeof(title), "Family answered");
    call_set_status("Connected", false);
    audio::ringStop();
    if (contact >= 1 && contact <= 3) audio::playRecording(contact - 1);
  }
  if (lblCallTitle != nullptr) lv_label_set_text(lblCallTitle, title);
  if (lv_screen_active() != scrCall) load_screen(scrCall);
}

void build_call_missed_screen() {
  scrCallMissed = new_screen(CREAM);
  lv_obj_clear_flag(scrCallMissed, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *icon = add_label(scrCallMissed, LV_SYMBOL_CALL, &lv_font_montserrat_42, MUTED);
  lv_obj_align(icon, LV_ALIGN_TOP_MID, 0, 70);
  add_wrapped(scrCallMissed, "No answer", &lv_font_montserrat_30, INK, 130);
  add_wrapped(scrCallMissed, "Demo", &lv_font_montserrat_18, MUTED, 172);
  lv_obj_t *next = add_button(scrCallMissed, 35, 220, 340, 84, FOREST, 18);
  lblTryNext = add_label(next, "Try Jamie", &lv_font_montserrat_28, SURFACE);
  lv_obj_center(lblTryNext);
  lv_obj_add_event_cb(next, try_next_cb, LV_EVENT_CLICKED, nullptr);
  lv_obj_t *back = add_back(scrCallMissed);
  lv_obj_remove_event_cb(back, back_cb);
  lv_obj_add_event_cb(back, call_back_cb, LV_EVENT_CLICKED, nullptr);
}

// "Who to call?": three big faces (initial in a coloured circle + name).
void build_call_pick_screen() {
  scrCallPick = new_screen(CREAM);
  lv_obj_clear_flag(scrCallPick, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *title = add_label(scrCallPick, "Who to call?", &lv_font_montserrat_28, INK);
  lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 30);
  for (int i = 0; i < 3; i++) {
    lv_obj_t *btn = add_button(scrCallPick, 30, 78 + i * 92, 350, 82, PALE, 18);
    lv_obj_set_style_pad_all(btn, 0, 0);
    lv_obj_t *face = lv_obj_create(btn);
    lv_obj_set_size(face, 56, 56);
    lv_obj_align(face, LV_ALIGN_LEFT_MID, 16, 0);
    lv_obj_set_style_radius(face, LV_RADIUS_CIRCLE, 0);
    lv_obj_set_style_bg_color(face, lv_color_hex(CALL_CONTACTS[i].color), 0);
    lv_obj_set_style_border_width(face, 0, 0);
    lv_obj_set_style_pad_all(face, 0, 0);
    lv_obj_clear_flag(face, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_clear_flag(face, LV_OBJ_FLAG_SCROLLABLE);
    char initial[2] = {CALL_CONTACTS[i].name[0], '\0'};
    lv_obj_t *ini = add_label(face, initial, &lv_font_montserrat_28, INK);
    lv_obj_center(ini);
    lv_obj_t *name = add_label(btn, CALL_CONTACTS[i].name, &lv_font_montserrat_30, FOREST);
    lv_obj_align(name, LV_ALIGN_LEFT_MID, 90, 0);
    lv_obj_t *icon = add_label(btn, LV_SYMBOL_CALL, &lv_font_montserrat_24, FOREST);
    lv_obj_align(icon, LV_ALIGN_RIGHT_MID, -22, 0);
    lv_obj_add_event_cb(btn, call_pick_cb, LV_EVENT_CLICKED, (void *)(intptr_t)i);
  }
  add_back(scrCallPick);
}

// Call: the caregiver phone receives a family request for the picked person.
// Call screen, phone-style: a big green phone that pulses while ringing,
// who and how, and one red "End call". Hold anywhere 3 s = SOS (no bar).
void build_call_screen() {
  scrCall = new_screen(0x101d17);
  lv_obj_clear_flag(scrCall, LV_OBJ_FLAG_SCROLLABLE);
  imgCallMomo = lv_image_create(scrCall);
  lv_obj_set_pos(imgCallMomo, 0, 0);
  lv_obj_clear_flag(imgCallMomo, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_clear_flag(imgCallMomo, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_add_flag(imgCallMomo, LV_OBJ_FLAG_HIDDEN);
  callMomoPhone = momofx::phoneCreate(imgCallMomo);
  callPill = lv_obj_create(scrCall);
  lv_obj_set_size(callPill, 330, 92);
  lv_obj_align(callPill, LV_ALIGN_TOP_MID, 0, 30);
  lv_obj_set_style_radius(callPill, 28, 0);
  lv_obj_set_style_bg_color(callPill, lv_color_hex(0x0f231b), 0);
  lv_obj_set_style_bg_opa(callPill, LV_OPA_80, 0);
  lv_obj_set_style_border_width(callPill, 0, 0);
  lv_obj_set_style_pad_all(callPill, 0, 0);
  lv_obj_clear_flag(callPill, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_clear_flag(callPill, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_add_flag(callPill, LV_OBJ_FLAG_HIDDEN);

  callPulse = lv_obj_create(scrCall);
  lv_obj_set_style_radius(callPulse, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(callPulse, lv_color_hex(0x5fae63), 0);
  lv_obj_set_style_bg_opa(callPulse, LV_OPA_30, 0);
  lv_obj_set_style_border_width(callPulse, 0, 0);
  lv_obj_clear_flag(callPulse, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_clear_flag(callPulse, LV_OBJ_FLAG_SCROLLABLE);
  call_pulse_size(callPulse, 136);
  lv_obj_add_flag(callPulse, LV_OBJ_FLAG_HIDDEN);

  lv_obj_t *disc = callDisc = lv_obj_create(scrCall);
  lv_obj_set_size(disc, 132, 132);
  lv_obj_align(disc, LV_ALIGN_TOP_MID, 0, 94);
  lv_obj_set_style_radius(disc, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(disc, lv_color_hex(0x5fae63), 0);
  lv_obj_set_style_border_width(disc, 0, 0);
  lv_obj_clear_flag(disc, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_clear_flag(disc, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *icon = add_label(disc, LV_SYMBOL_CALL, &lv_font_montserrat_48, 0x0f231b);
  lv_obj_center(icon);

  lblCallTitle = add_wrapped(scrCall, "Calling family", &lv_font_montserrat_30, INK, 262);
  lblCallStatus = add_wrapped(scrCall, "Ringing...", &lv_font_montserrat_20, MUTED, 306);

  lv_obj_t *end = callEnd = add_button(scrCall, 85, 376, 240, 76, 0xd05a5a, 38);
  lv_obj_t *endText = add_label(end, "End call", &lv_font_montserrat_26, 0xfffefa);
  lv_obj_center(endText);
  lv_obj_add_event_cb(end, call_back_cb, LV_EVENT_CLICKED, nullptr);
  lv_obj_add_event_cb(end, simple_hold_cb, LV_EVENT_ALL, nullptr);
  lv_obj_add_event_cb(scrCall, simple_hold_cb, LV_EVENT_ALL, nullptr);
}

// Talk: Sprout's reply on top, four big topics, Back.
const SimpleInput TALK_INPUT = {talk_tap_cb, talk_back_cb};

void build_talk_screen() {
  scrTalk = new_screen(CREAM);
  lv_obj_clear_flag(scrTalk, LV_OBJ_FLAG_SCROLLABLE);
  // Momo's face fills the screen (set in talk_start); without the SD pack a
  // big sprout disc stands in.
  imgTalkMomo = lv_image_create(scrTalk);
  lv_obj_set_pos(imgTalkMomo, 0, 0);
  lv_obj_clear_flag(imgTalkMomo, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_flag(imgTalkMomo, LV_OBJ_FLAG_HIDDEN);
  talkAvatar = make_sprout_avatar(scrTalk, 182, 120);
  lv_obj_set_style_transform_scale(talkAvatar, 256 * 3, 0);
  lv_obj_set_style_transform_pivot_x(talkAvatar, 23, 0);
  lv_obj_set_style_transform_pivot_y(talkAvatar, 23, 0);
  lv_obj_clear_flag(talkAvatar, LV_OBJ_FLAG_CLICKABLE);

  // Momo's words on a dark band at the bottom, with one quiet hint.
  lv_obj_t *band = lv_obj_create(scrTalk);
  lv_obj_set_pos(band, 0, 396);
  lv_obj_set_size(band, 410, 106);
  lv_obj_set_style_bg_color(band, lv_color_hex(0x0f231b), 0);
  lv_obj_set_style_bg_opa(band, LV_OPA_80, 0);
  lv_obj_set_style_border_width(band, 0, 0);
  lv_obj_set_style_radius(band, 0, 0);
  lv_obj_set_style_pad_all(band, 0, 0);
  lv_obj_clear_flag(band, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_clear_flag(band, LV_OBJ_FLAG_CLICKABLE);
  lblTalkReply = add_label(band, "Hi! Want to chat with me?", &lv_font_montserrat_24, INK);
  lv_obj_set_width(lblTalkReply, 330);
  lv_label_set_long_mode(lblTalkReply, LV_LABEL_LONG_WRAP);
  lv_obj_set_style_text_align(lblTalkReply, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(lblTalkReply, LV_ALIGN_TOP_MID, 0, 12);
  lblTalkHint = add_label(band, "Tap to say yes", &lv_font_montserrat_16, MUTED);
  lv_obj_align(lblTalkHint, LV_ALIGN_BOTTOM_MID, 0, -20);
  lblTalkListen = add_label(band, LV_SYMBOL_AUDIO "  Listening...",
                            &lv_font_montserrat_18, OK_GREEN);
  lv_obj_align(lblTalkListen, LV_ALIGN_BOTTOM_MID, 0, -20);
  lv_obj_add_flag(lblTalkListen, LV_OBJ_FLAG_HIDDEN);
  add_simple_input(scrTalk, &TALK_INPUT);
}

// Game (G1): photo, "Which place is this?", two big names, then Next.
void build_game_screen() {
  scrMemories = new_screen(CREAM);
  lv_obj_clear_flag(scrMemories, LV_OBJ_FLAG_SCROLLABLE);
  lblGameStep = add_label(scrMemories, "Round 1 of 4", &lv_font_montserrat_18, SAGE_TEXT);
  lv_obj_align(lblGameStep, LV_ALIGN_TOP_MID, 0, 18);
  // 230x140 picture (places without name plaques, or a family face).
  imgQuiz = lv_image_create(scrMemories);
  lv_obj_set_pos(imgQuiz, 90, 42);
  lv_obj_set_size(imgQuiz, 230, 140);
  lblQuizLine = add_wrapped(scrMemories, "Which place is this?", &lv_font_montserrat_22, INK, 190);
  // Memory line under the answer ("Your favourite bakery. You love their muffins.").
  lblQuizMemory = add_wrapped(scrMemories, "", &lv_font_montserrat_18, SAGE_TEXT, 246);
  for (uint8_t i = 0; i < 2; i++) {
    btnQuiz[i] = add_button(scrMemories, 30 + i * 179, 240, 171, 72, SURFACE, 16);
    lv_obj_set_style_border_color(btnQuiz[i], lv_color_hex(0x5f8a6b), 0);
    lv_obj_set_style_border_width(btnQuiz[i], 2, 0);
    lblQuizChoice[i] = add_label(btnQuiz[i], PLACE_NAMES[i], &lv_font_montserrat_24, FOREST);
    lv_obj_center(lblQuizChoice[i]);
    lv_obj_add_event_cb(btnQuiz[i], quiz_choice_cb, LV_EVENT_CLICKED, (void *)(intptr_t)i);
  }
  btnQuizNext = add_button(scrMemories, 30, 304, 350, 68, FOREST, 16);
  lv_obj_t *nextText = add_label(btnQuizNext, "Next", &lv_font_montserrat_26, SURFACE);
  lv_obj_center(nextText);
  lv_obj_add_event_cb(btnQuizNext, quiz_next_cb, LV_EVENT_CLICKED, nullptr);
  lblQuizDone = add_label(scrMemories, LV_SYMBOL_OK "  Well done!", &lv_font_montserrat_34, FOREST);
  lv_obj_align(lblQuizDone, LV_ALIGN_TOP_MID, 0, 170);
  add_back(scrMemories);
  quiz_show();

  // "Which game?" picker, like the web watch (G2).
  scrGamePick = new_screen(CREAM);
  lv_obj_clear_flag(scrGamePick, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t *title = add_label(scrGamePick, "Which game?", &lv_font_montserrat_30, INK);
  lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 40);
  const char *decks[3] = {"Places", "Faces", "Happy places"};
  for (uint8_t i = 0; i < 3; i++) {
    lv_obj_t *b = add_button(scrGamePick, 30, 96 + i * 92, 350, 80, SURFACE, 18);
    lv_obj_set_style_border_color(b, lv_color_hex(0x5f8a6b), 0);
    lv_obj_set_style_border_width(b, 2, 0);
    lv_obj_t *l = add_label(b, decks[i], &lv_font_montserrat_26, FOREST);
    lv_obj_center(l);
    lv_obj_add_event_cb(b, game_pick_cb, LV_EVENT_CLICKED, (void *)(intptr_t)i);
  }
  add_back(scrGamePick);
}

void build_settings_screen() {
  scrSettings = new_screen(CREAM);

  lv_obj_t *title = add_label(scrSettings, "Settings", &lv_font_montserrat_24, INK);
  lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 28);

  lv_obj_t *section = add_label(scrSettings, "Attachment", &lv_font_montserrat_16, MUTED);
  lv_obj_align(section, LV_ALIGN_TOP_LEFT, 40, 70);

  const char *names[3] = {"Wristwatch", "Pendant", "Clothing clip"};
  for (int i = 0; i < 3; i++) {
    btnAttachment[i] = add_button(scrSettings, 35, 100 + i * 66, 340, 56, PALE, 13);
    lv_obj_t *text = add_label(btnAttachment[i], names[i], &lv_font_montserrat_16, FOREST);
    lv_obj_center(text);
    lv_obj_add_event_cb(btnAttachment[i], attachment_cb, LV_EVENT_CLICKED,
                        (void *)(intptr_t)i);
  }

  lv_obj_t *about = add_label(scrSettings, "WayHome watch v1", &lv_font_montserrat_14, MUTED);
  lv_obj_align(about, LV_ALIGN_TOP_MID, 0, 320);

  lv_obj_t *back = add_button(scrSettings, 35, 370, 340, 56, PALE, 13);
  lv_obj_t *backText = add_label(back, "Back", &lv_font_montserrat_16, FOREST);
  lv_obj_center(backText);
  lv_obj_add_event_cb(back, back_cb, LV_EVENT_CLICKED, nullptr);
}

void build_sos_screen() {
  scrSos = new_screen(SOS_LIVE);

  // Same words as the web watch after S1: one calm line, then "Demo".
  lblSosLine = add_label(scrSos, "Help is coming.", &lv_font_montserrat_34, WHITE);
  lv_obj_t *title = lblSosLine;
  lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 150);

  lv_obj_t *cap = add_label(scrSos, "Demo", &lv_font_montserrat_18, 0xf3d9db);
  lv_obj_align(cap, LV_ALIGN_TOP_MID, 0, 206);

  lv_obj_t *ok = add_button(scrSos, 35, 300, 340, 72, WHITE, 17);
  lv_obj_t *okText = add_label(ok, "I'm okay now", &lv_font_montserrat_18, SOS_LIVE);
  lv_obj_center(okText);
  lv_obj_add_event_cb(ok, sos_ok_cb, LV_EVENT_CLICKED, nullptr);
}

// Check-in screens (web "Send a check-in"): labels mirror src/i18n.ts.
void build_checkin_screens() {
  // Stage 1: "How are you feeling?" with the two large answers (.wos-answer).
  scrCheckQ = new_screen(CREAM);
  make_sprout_avatar(scrCheckQ, 182, 44);

  lv_obj_t *title = add_label(scrCheckQ, "How are you feeling?",
                              &lv_font_montserrat_24, INK);
  lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 104);

  lv_obj_t *okay = add_button(scrCheckQ, 35, 190, 340, 110, MINT, 17);
  lv_obj_t *okayText = add_label(okay, "I'm okay", &lv_font_montserrat_24, MINT_TEXT);
  lv_obj_center(okayText);
  lv_obj_add_event_cb(okay, checkin_okay_cb, LV_EVENT_CLICKED, nullptr);

  lv_obj_t *help = add_button(scrCheckQ, 35, 320, 340, 110, SOS_BG, 17);
  lv_obj_set_style_border_color(help, lv_color_hex(SOS_BORDER), 0);
  lv_obj_set_style_border_width(help, 1, 0);
  lv_obj_t *helpText = add_label(help, "Help me", &lv_font_montserrat_24, SOS_TEXT);
  lv_obj_center(helpText);
  lv_obj_add_event_cb(help, checkin_help_cb, LV_EVENT_CLICKED, nullptr);

  // Stage 2: "How can I help?" with the three assistance options.
  scrCheckH = new_screen(CREAM);

  lv_obj_t *hTitle = add_label(scrCheckH, "How can I help?",
                               &lv_font_montserrat_24, INK);
  lv_obj_align(hTitle, LV_ALIGN_TOP_MID, 0, 40);

  const char *labels[3] = {"Guide me home", "Call family", "I'm not sure"};
  const char *icons[3] = {LV_SYMBOL_HOME, LV_SYMBOL_CALL, LV_SYMBOL_GPS};
  for (int i = 0; i < 3; i++) {
    lv_obj_t *btn = add_button(scrCheckH, 35, 100 + i * 84, 340, 72, PALE, 15);
    lv_obj_t *icon = add_label(btn, icons[i], &lv_font_montserrat_18, FOREST);
    lv_obj_align(icon, LV_ALIGN_LEFT_MID, 18, 0);
    lv_obj_t *text = add_label(btn, labels[i], &lv_font_montserrat_20, FOREST);
    lv_obj_align(text, LV_ALIGN_LEFT_MID, 52, 0);
    lv_obj_add_event_cb(btn, checkin_assist_cb, LV_EVENT_CLICKED,
                        (void *)(intptr_t)i);
  }

  lv_obj_t *back = add_button(scrCheckH, 35, 372, 340, 56, PALE, 13);
  lv_obj_t *backText = add_label(back, LV_SYMBOL_LEFT " Go back",
                                 &lv_font_montserrat_16, FOREST);
  lv_obj_center(backText);
  lv_obj_add_event_cb(back, checkin_back_cb, LV_EVENT_CLICKED, nullptr);
}

// Mirror-only screens for web states the watch has no buttons for.
void build_mirror_screens() {
  scrTakenOff = new_screen(CREAM);
  make_sprout_avatar(scrTakenOff, 182, 112);
  lv_obj_t *wearPrompt = add_label(scrTakenOff, "Put me on?",
                                   &lv_font_montserrat_26, INK);
  lv_obj_align(wearPrompt, LV_ALIGN_TOP_MID, 0, 200);

  // Acknowledged: wearer answered "I'm okay" but safety checks block NORMAL.
  scrThanks = new_screen(CREAM);
  make_sprout_avatar(scrThanks, 182, 60);
  lv_obj_t *tTitle = add_label(scrThanks, "I'm here with you.",
                               &lv_font_montserrat_28, INK);
  lv_obj_align(tTitle, LV_ALIGN_TOP_MID, 0, 124);
  lv_obj_t *tNote = add_label(scrThanks,
                              "Let's wait for family.",
                              &lv_font_montserrat_20, SAGE_TEXT);
  lv_obj_align(tNote, LV_ALIGN_TOP_MID, 0, 168);
  lv_obj_set_style_text_align(tNote, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_style_text_line_space(tNote, 4, 0);

  // Generic fallback: the web watch shows a screen the firmware lacks.
  scrMirror = new_screen(CREAM);
  lv_obj_t *mTitle = add_label(scrMirror, LV_SYMBOL_HOME " Momo",
                               &lv_font_montserrat_24, INK);
  lv_obj_align(mTitle, LV_ALIGN_TOP_MID, 0, 150);
  lv_obj_t *mNote = add_label(scrMirror,
                              "One moment, please.",
                              &lv_font_montserrat_22, SAGE_TEXT);
  lv_obj_align(mNote, LV_ALIGN_TOP_MID, 0, 204);
  lv_obj_set_style_text_align(mNote, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_style_text_line_space(mNote, 4, 0);
}

}  // namespace

namespace ui {

bool init() {
  if (lv_display_get_default() == nullptr) return false;

  build_route_screen();
  build_call_screen();
  build_call_pick_screen();
  build_call_missed_screen();
  build_talk_screen();
  build_game_screen();
  build_settings_screen();
  build_sos_screen();
  build_checkin_screens();
  build_mirror_screens();
  build_missed_screen();
  build_zone_screens();
  build_message_screens();
  build_home_screen();
  build_id_tag_screen();

  // SOS is always one hold away: every screen gets the SOS bar at the
  // bottom (home and the guide screen already have their own).
  static SosParts sosBars[20];
  lv_obj_t *withSos[] = {scrGamePick, scrCallPick, scrTalk,
                         scrMemories, scrSettings, scrCheckQ,     scrCheckH,
                         scrMissed,   scrTakenOff, scrThanks,     scrMirror,
                         scrZone,     scrCalm,     scrOffline,    scrMessage,
                         scrWelcome};
  uint8_t n = 0;
  for (lv_obj_t *scr : withSos)
    if (scr != nullptr && n < 20) make_sos(scr, 42, 446, 326, 46, &sosBars[n++], true);

  lv_timer_create(sos_hold_timer_cb, 50, nullptr);
  lv_timer_create(clock_timer_cb, 1000, nullptr);

  refresh_landmark_widgets();
  refresh_attachment_buttons();
  load_screen(scrHome);
  return true;
}

void sync() {
  if (presentation::tick()) return;
  if (scrHome == nullptr) return;

  // Screen mirror from the web app: the AMOLED follows the web watch, and
  // its route position is the gate-checked source of truth while guidance
  // runs. Codes mirror src/services/ble.ts watchScreenCode().
  // The web didn't confirm a screen the watch opened locally: show the
  // web's current screen again (no new data needed, just re-apply it).
  // Peeking from a presentation: the presentation website never confirms the
  // everyday screens, so don't bounce back to home while she looks around.
  if (presentation::active()) confirmDeadline = 0;
  if (confirmDeadline != 0 && (int32_t)(lv_tick_get() - confirmDeadline) >= 0) {
    confirmDeadline = 0;
    bool confirmed = confirmCode == 17 ? (watch.remoteScreen >= 17 && watch.remoteScreen <= 19)
                                       : watch.remoteScreen == confirmCode;
    if (!confirmed && watch.bleConnected) {
      USBSerial.printf("[UI] web did not confirm (screen %u) - back to %u\n",
                       (unsigned)confirmCode, (unsigned)watch.remoteScreen);
      watch.watchStatePending = true;
    }
  }
  if (watch.watchStatePending) {
    watch.watchStatePending = false;
    uint8_t code = watch.remoteScreen;
    // A confirming screen arrived: stop waiting.
    if (confirmDeadline != 0 &&
        (confirmCode == 17 ? (code >= 17 && code <= 19) : code == confirmCode))
      confirmDeadline = 0;
    uint8_t pos = watch.remotePosition;
    if (pos != watch.gpsProgress) {
      watch.gpsProgress = pos;
      ble::syncGpsValue();
    }
    // byte2 can change with any mirror write: keep the route photo ready.
    refresh_landmark_widgets();
    lv_obj_t *sosScreen = code == 8 ? scrTakenOff : scrHome;
    if (lv_obj_get_parent(sosBtn) != sosScreen) {
      sosHolding = false;
      lv_bar_set_value(sosHoldBar, 0, LV_ANIM_OFF);
      sos_set_holding_visual(false);
      lv_obj_set_parent(sosBtn, sosScreen);
      lv_obj_set_pos(sosBtn, 34, 388);
    }
    if (code != 4 && code != 20) watch.sosActive = false;  // leaving the emergency screen
    if (code != 17) audio::ringStop();      // ring only while ringing
    // V1: Momo says the line for a screen once, when the web moves to it.
    static uint8_t lastVoiceCode = 255;
    static uint8_t lastSpokenStop = 255;
    bool entered = code != lastVoiceCode;
    lastVoiceCode = code;
    if (code != 3) lastSpokenStop = 255;
    if (code == 3 && watch.remoteLandmark != lastSpokenStop &&
        watch.remoteLandmark < BUILTIN_LANDMARK_COUNT) {
      lastSpokenStop = watch.remoteLandmark;
      static char line[12];
      snprintf(line, sizeof(line), "guide-%u", (unsigned)lastSpokenStop);
      audio::say(line);  // "Do you see the community garden? Go straight."
    }
    if (entered) {
      if (code == 1) audio::say("checkin");
      else if (code == 4) audio::say("sos");
      else if (code == 20) audio::say("police");
      else if (code == 5) audio::say("thanks");
      else if (code == 7) audio::say("not-yet");
      else if (code == 8) audio::say("put-me-on");
      else if (code == 19) audio::say("no-answer");
      else if (code >= 9 && code <= 12) {
        static char z[8];
        snprintf(z, sizeof(z), "zone-%u", (unsigned)(code - 8));
        audio::say(z);
      } else if (code == 13) audio::say("calm");
      else if (code == 14) audio::say("welcome-home");
      else if (code == 21) audio::say("offline");
    }
    switch (code) {
      case 0: load_screen(scrHome); break;
      case 1: load_screen(scrCheckQ); break;
      case 2: load_screen(scrCheckH); break;
      case 3: load_screen(scrRoute); break;
      case 4:
      case 20:  // S2: the caregiver called the police (demo)
        watch.sosActive = true;
        if (lblSosLine != nullptr)
          lv_label_set_text(lblSosLine, code == 20 ? "Police are coming." : "Help is coming.");
        load_screen(scrSos);
        break;
      case 5: load_screen(scrThanks); break;
      case 7: load_screen(scrMissed); break;
      case 8: load_screen(scrTakenOff); break;
      case 9:
      case 10:
      case 11:
      case 12:
        show_zone_step(code - 8);
        break;
      case 13: load_screen(scrCalm); break;
      case 14: load_screen(scrWelcome); break;
      case 21: load_screen(scrOffline); break;
      case 6: {
        // Family handover (and other web-only screens) arrive as code 6:
        // keep the wearer on Call / Talk / Game rather than a generic screen.
        lv_obj_t *now = lv_screen_active();
        if (now == scrCall) {
          if (lblCallStatus != nullptr)
            lv_label_set_text(lblCallStatus, "Your family knows.");
        } else if (now != scrTalk && now != scrMemories) {
          load_screen(scrMirror);
        }
        break;
      }
      // Call lane C2: ringing → answered / no answer (src/services/ble.ts).
      case 17:
      case 18:
      case 19:
        show_call_state(code, watch.remoteContact);
        break;
      default: break;  // 255 = nothing received yet
    }
  }

  if (watch.wearerNameDirty) {
    watch.wearerNameDirty = false;
    static char hello[48];
    const char *companion = watch.companionName[0] ? watch.companionName : "Momo";
    if (watch.wearerName[0])
      snprintf(hello, sizeof(hello), "Hi %s! I'm %s.", watch.wearerName, companion);
    else
      snprintf(hello, sizeof(hello), "I'm %s.", companion);
    if (lblName != nullptr) lv_label_set_text(lblName, hello);
  }

  // Caregiver message (T4): show it, or close it when the web clears it.
  if (watch.messagePending) {
    watch.messagePending = false;
    if (watch.messageText[0] == '\0') {
      if (lv_screen_active() == scrMessage) load_screen(scrHome);
    } else if (!watch.sosActive) {
      show_message(watch.messageText);
    }
  }

  // A check-in request (BLE 0x01) takes over the screen, like CHECK_IN mode
  // does on the web — except while an SOS is active, which wins on both ends.
  if (watch.checkInPending) {
    watch.checkInPending = false;
    if (!watch.sosActive && lv_screen_active() != scrTakenOff) {
      load_screen(scrCheckQ);
    }
  }

  uint8_t batteryNow = watch.batteryValid ? watch.batteryPercent : UINT8_MAX;
  if (batteryNow != lastBattery) {
    lastBattery = batteryNow;
    static char buf[8];
    if (watch.batteryValid) {
      snprintf(buf, sizeof(buf), "%u%%", (unsigned)watch.batteryPercent);
      if (lblBatteryIcon != nullptr)
        lv_label_set_text(lblBatteryIcon, battery_symbol(watch.batteryPercent));
      bool low = watch.batteryPercent <= 20;
      if (lblBattery != nullptr)
        lv_obj_set_style_text_color(lblBattery, lv_color_hex(low ? SOS_TEXT : MUTED), 0);
      if (lblBatteryIcon != nullptr)
        lv_obj_set_style_text_color(lblBatteryIcon, lv_color_hex(low ? SOS_TEXT : MUTED), 0);
    } else {
      snprintf(buf, sizeof(buf), "--%%");
      if (lblBatteryIcon != nullptr)
        lv_label_set_text(lblBatteryIcon, LV_SYMBOL_BATTERY_EMPTY);
    }
    if (lblBattery != nullptr) lv_label_set_text(lblBattery, buf);
  }

  // Route progress lives in watch.gpsProgress for BLE only; the route screen
  // shows the landmark photo instead of a progress bar.

  if ((uint8_t)watch.attachment() != lastAttachment) {
    lastAttachment = (uint8_t)watch.attachment();
    refresh_attachment_buttons();
  }

  if (watch.bleConnected != lastBleConnected) {
    lastBleConnected = watch.bleConnected;
    lv_obj_t *dots[2] = {dotBle, dotRouteBle};
    for (lv_obj_t *d : dots)
      if (d != nullptr)
        lv_obj_set_style_bg_color(d,
                                  lv_color_hex(watch.bleConnected ? OK_GREEN : 0x9aa89b),
                                  0);
  }
}

void showHome() { load_screen(scrHome); }

// Slide like phone pages: fromRight = the 4 buttons come in from the right.
void slideHome(bool fromRight) {
  lv_screen_load_anim(scrHome,
                      fromRight ? LV_SCR_LOAD_ANIM_MOVE_LEFT : LV_SCR_LOAD_ANIM_MOVE_RIGHT,
                      SLIDE_MS, 0, false);
}

void slideIdTag() { show_id_tag(true); }

void sideButton() {
  lv_obj_t *now = lv_screen_active();
  if (now == scrRoute) see_it_cb(nullptr);
  else if (now == scrTalk) talk_tap_cb(nullptr);
}

void showRoute() {
  refresh_landmark_widgets();
  load_screen(scrRoute);
}

void showSettings() {
  refresh_attachment_buttons();
  load_screen(scrSettings);
}

void showSos() { load_screen(scrSos); }

void startGuideHome() {
  ble::publishCheckIn(0x06, 0);
  refresh_landmark_widgets();
  load_pending(scrRoute, 3);
}

void showCheckIn() {
  if (watch.sosActive) return;  // SOS always wins, like a 0x01 request
  load_screen(scrCheckQ);
}

bool isGuidingHome() {
  lv_obj_t *active = lv_screen_active();
  return active == scrRoute || active == scrMissed;
}

}  // namespace ui
