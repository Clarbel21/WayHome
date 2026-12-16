#include "momo_fx.h"

namespace momofx {
namespace {
constexpr uint32_t SKIN = 0xa8b077;   // Momo's face around the eyes
constexpr uint32_t EYE = 0x203829;
constexpr int32_t EYE_Y = 356, EYE_LX = 158, EYE_RX = 250;

lv_obj_t *box(lv_obj_t *parent, int32_t x, int32_t y, int32_t w, int32_t h, uint32_t color,
              int32_t radius) {
  lv_obj_t *o = lv_obj_create(parent);
  lv_obj_set_pos(o, x, y);
  lv_obj_set_size(o, w, h);
  lv_obj_set_style_radius(o, radius, 0);
  lv_obj_set_style_bg_color(o, lv_color_hex(color), 0);
  lv_obj_set_style_border_width(o, 0, 0);
  lv_obj_set_style_pad_all(o, 0, 0);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE);
  return o;
}

lv_obj_t *layer(lv_obj_t *parent, int32_t x, int32_t y, int32_t w, int32_t h) {
  lv_obj_t *o = box(parent, x, y, w, h, 0, 0);
  lv_obj_set_style_bg_opa(o, LV_OPA_TRANSP, 0);
  lv_obj_add_flag(o, LV_OBJ_FLAG_HIDDEN);
  return o;
}

lv_obj_t *curve(lv_obj_t *parent, int32_t size, int32_t width, uint32_t color, int32_t a0,
                int32_t a1) {
  lv_obj_t *a = lv_arc_create(parent);
  lv_obj_set_size(a, size, size);
  lv_arc_set_bg_angles(a, a0, a1);
  lv_arc_set_angles(a, a0, a1);
  lv_obj_remove_style(a, nullptr, LV_PART_KNOB);
  lv_obj_set_style_arc_opa(a, LV_OPA_TRANSP, LV_PART_MAIN);
  lv_obj_set_style_arc_width(a, width, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(a, lv_color_hex(color), LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(a, true, LV_PART_INDICATOR);
  lv_obj_set_style_pad_all(a, 0, 0);
  lv_obj_clear_flag(a, LV_OBJ_FLAG_CLICKABLE);
  return a;
}

// ---- phone ----
struct Phone {
  lv_obj_t *root, *waveSmall, *waveBig;
  lv_timer_t *timer;
  uint8_t state, step;
};

void phone_tick(lv_timer_t *t) {
  Phone *p = static_cast<Phone *>(lv_timer_get_user_data(t));
  if (p->state != 1) return;
  p->step = (p->step + 1) % 8;
  // Buzz twice, rest: a ringing phone. Waves grow out from the phone.
  const int32_t jiggle = p->step < 4 ? (p->step % 2 ? 3 : -3) : 0;
  lv_obj_set_x(p->root, 268 + jiggle);
  if (p->step % 4 == 1) lv_obj_clear_flag(p->waveSmall, LV_OBJ_FLAG_HIDDEN);
  if (p->step % 4 == 2) lv_obj_clear_flag(p->waveBig, LV_OBJ_FLAG_HIDDEN);
  if (p->step % 4 == 0) {
    lv_obj_add_flag(p->waveSmall, LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(p->waveBig, LV_OBJ_FLAG_HIDDEN);
  }
}

// ---- dizzy ----
struct Dizzy {
  lv_obj_t *root;
  lv_obj_t *swirl[4];
  lv_obj_t *star[3];
};
void dizzy_spin(void *var, int32_t v) {
  Dizzy *d = static_cast<Dizzy *>(var);
  for (int i = 0; i < 4; i++) lv_arc_set_rotation(d->swirl[i], (v * (i % 2 ? 2 : 1)) % 360);
  for (int i = 0; i < 3; i++) {
    const int32_t a = (v * 2 + i * 120) % 360;
    // Ellipse around the top of her head.
    const int32_t x = 205 + 100 * lv_trigo_sin(a + 90) / LV_TRIGO_SIN_MAX - 9;
    const int32_t y = 212 + 22 * lv_trigo_sin(a) / LV_TRIGO_SIN_MAX - 9;
    lv_obj_set_pos(d->star[i], x, y);
  }
}

void sway_exec(void *var, int32_t v) {
  // v: 0..1000 over the sway; three swings that fade out.
  const int32_t amp = 14 * (1000 - v) / 1000;
  lv_obj_set_x(static_cast<lv_obj_t *>(var),
               amp * lv_trigo_sin((v * 1080 / 1000) % 360) / LV_TRIGO_SIN_MAX);
}
}  // namespace

lv_obj_t *phoneCreate(lv_obj_t *momo) {
  Phone *p = new Phone{};
  p->root = layer(momo, 268, 292, 110, 150);
  // Phone held against her right cheek, her little hand under it.
  lv_obj_t *body = box(p->root, 14, 8, 48, 88, 0x1b2621, 12);
  lv_obj_set_style_border_width(body, 3, 0);
  lv_obj_set_style_border_color(body, lv_color_hex(0x0d1511), 0);
  box(body, 5, 9, 32, 58, 0x5fae63, 6);
  box(p->root, 2, 76, 52, 40, 0x9fb06c, 20);
  p->waveSmall = curve(p->root, 40, 4, 0xeef2e2, 300, 60);
  lv_obj_set_pos(p->waveSmall, 50, 18);
  p->waveBig = curve(p->root, 70, 4, 0xeef2e2, 305, 55);
  lv_obj_set_pos(p->waveBig, 38, 3);
  lv_obj_add_flag(p->waveSmall, LV_OBJ_FLAG_HIDDEN);
  lv_obj_add_flag(p->waveBig, LV_OBJ_FLAG_HIDDEN);
  p->timer = lv_timer_create(phone_tick, 110, p);
  lv_obj_set_user_data(p->root, p);
  return p->root;
}

void phoneShow(lv_obj_t *phone, uint8_t state) {
  if (phone == nullptr) return;
  Phone *p = static_cast<Phone *>(lv_obj_get_user_data(phone));
  if (p->state == state) return;
  p->state = state;
  p->step = 0;
  lv_obj_set_x(p->root, 268);
  lv_obj_add_flag(p->waveSmall, LV_OBJ_FLAG_HIDDEN);
  lv_obj_add_flag(p->waveBig, LV_OBJ_FLAG_HIDDEN);
  if (state == 0) lv_obj_add_flag(p->root, LV_OBJ_FLAG_HIDDEN);
  else lv_obj_clear_flag(p->root, LV_OBJ_FLAG_HIDDEN);
}

lv_obj_t *dizzyCreate(lv_obj_t *momo) {
  Dizzy *d = new Dizzy{};
  d->root = layer(momo, 0, 0, 410, 502);
  const int32_t eyes[2] = {EYE_LX, EYE_RX};
  for (int e = 0; e < 2; e++) {
    lv_obj_t *cover = box(d->root, eyes[e] - 19, EYE_Y - 19, 38, 38, SKIN, LV_RADIUS_CIRCLE);
    d->swirl[e * 2] = curve(cover, 30, 3, EYE, 0, 270);
    lv_obj_center(d->swirl[e * 2]);
    d->swirl[e * 2 + 1] = curve(cover, 14, 3, EYE, 0, 250);
    lv_obj_center(d->swirl[e * 2 + 1]);
  }
  for (int i = 0; i < 3; i++) d->star[i] = box(d->root, 0, 0, 18, 18, 0xf2d36b, LV_RADIUS_CIRCLE);
  lv_obj_set_user_data(d->root, d);
  return d->root;
}

void dizzyShow(lv_obj_t *dizzy, bool on) {
  if (dizzy == nullptr) return;
  Dizzy *d = static_cast<Dizzy *>(lv_obj_get_user_data(dizzy));
  const bool shown = !lv_obj_has_flag(d->root, LV_OBJ_FLAG_HIDDEN);
  if (on == shown) return;
  lv_anim_delete(d, dizzy_spin);
  if (!on) {
    lv_obj_add_flag(d->root, LV_OBJ_FLAG_HIDDEN);
    return;
  }
  lv_obj_clear_flag(d->root, LV_OBJ_FLAG_HIDDEN);
  lv_anim_t a;
  lv_anim_init(&a);
  lv_anim_set_var(&a, d);
  lv_anim_set_exec_cb(&a, dizzy_spin);
  lv_anim_set_values(&a, 0, 359);
  lv_anim_set_duration(&a, 1000);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_start(&a);
}

void sway(lv_obj_t *momo, uint32_t ms) {
  if (momo == nullptr) return;
  lv_anim_delete(momo, sway_exec);
  lv_anim_t a;
  lv_anim_init(&a);
  lv_anim_set_var(&a, momo);
  lv_anim_set_exec_cb(&a, sway_exec);
  lv_anim_set_values(&a, 0, 1000);
  lv_anim_set_duration(&a, ms);
  lv_anim_set_completed_cb(&a, [](lv_anim_t *x) { lv_obj_set_x(static_cast<lv_obj_t *>(x->var), 0); });
  lv_anim_start(&a);
}
}  // namespace momofx
