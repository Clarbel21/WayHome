#include "arrow_pop.h"

namespace arrowpop {
namespace {
struct Pop {
  lv_obj_t *disc;
  lv_obj_t *shaft;
  lv_obj_t *head;
  int32_t cx, cy, size;
  int8_t dir;
  lv_point_precise_t s[2], h[3];
};

// Arrow drawn in a box of the disc's size, pointing dir.
void set_points(Pop *p) {
  const int32_t c = p->size / 2, r = p->size * 3 / 10, k = p->size / 5;
  // Up arrow, then rotated for left/right.
  lv_point_precise_t s[2] = {{c, c + r}, {c, c - r}};
  lv_point_precise_t h[3] = {{c - k, c - r + k}, {c, c - r}, {c + k, c - r + k}};
  lv_point_precise_t *pts[5] = {&s[0], &s[1], &h[0], &h[1], &h[2]};
  for (lv_point_precise_t *pt : pts) {
    const int32_t dx = (int32_t)pt->x - c, dy = (int32_t)pt->y - c;
    if (p->dir == LEFT) { pt->x = c + dy; pt->y = c - dx; }
    else if (p->dir == RIGHT) { pt->x = c - dy; pt->y = c + dx; }
  }
  for (int i = 0; i < 2; i++) p->s[i] = s[i];
  for (int i = 0; i < 3; i++) p->h[i] = h[i];
  lv_line_set_points(p->shaft, p->s, 2);
  lv_line_set_points(p->head, p->h, 3);
}

// One cycle per second: pop in at the centre (0-180 ms grows), hold, glide
// 44 px toward the turn (300-800 ms), then vanish until the next pop.
void step(void *var, int32_t t) {
  Pop *p = static_cast<Pop *>(var);
  if (t >= 820) {
    lv_obj_add_flag(p->disc, LV_OBJ_FLAG_HIDDEN);
    return;
  }
  lv_obj_remove_flag(p->disc, LV_OBJ_FLAG_HIDDEN);
  const int32_t grow = t < 180 ? 70 + t * 30 / 180 : 100;  // percent
  int32_t move = 0;
  if (t > 300) {
    const int32_t u = (t - 300) * 1024 / 520;            // 0..1024
    move = 44 * (1024 * 1024 - (1024 - u) * (1024 - u)) / (1024 * 1024);  // ease out
  }
  const int32_t d = p->size * grow / 100;
  const int32_t dx = p->dir == LEFT ? -move : p->dir == RIGHT ? move : 0;
  const int32_t dy = p->dir == UP ? -move : 0;
  lv_obj_set_size(p->disc, d, d);
  lv_obj_set_pos(p->disc, p->cx - d / 2 + dx, p->cy - d / 2 + dy);
  const int32_t off = (d - p->size) / 2;
  lv_obj_set_pos(p->shaft, off, off);
  lv_obj_set_pos(p->head, off, off);
}
}  // namespace

lv_obj_t *create(lv_obj_t *parent, int32_t cx, int32_t cy, int32_t size) {
  Pop *p = new Pop{};
  p->cx = cx; p->cy = cy; p->size = size; p->dir = HIDE;
  p->disc = lv_obj_create(parent);
  lv_obj_set_size(p->disc, size, size);
  lv_obj_set_pos(p->disc, cx - size / 2, cy - size / 2);
  lv_obj_set_style_radius(p->disc, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(p->disc, lv_color_hex(0x0f231b), 0);
  lv_obj_set_style_bg_opa(p->disc, LV_OPA_80, 0);
  lv_obj_set_style_border_color(p->disc, lv_color_hex(0xeef2e2), 0);
  lv_obj_set_style_border_width(p->disc, 4, 0);
  lv_obj_set_style_pad_all(p->disc, 0, 0);
  lv_obj_remove_flag(p->disc, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_remove_flag(p->disc, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_flag(p->disc, LV_OBJ_FLAG_EVENT_BUBBLE);
  lv_obj_t *lines[2];
  for (auto &l : lines) {
    l = lv_line_create(p->disc);
    lv_obj_set_style_line_width(l, size / 10, 0);
    lv_obj_set_style_line_color(l, lv_color_hex(0xfffefa), 0);
    lv_obj_set_style_line_rounded(l, true, 0);
    lv_obj_remove_flag(l, LV_OBJ_FLAG_CLICKABLE);
  }
  p->shaft = lines[0];
  p->head = lines[1];
  lv_obj_set_user_data(p->disc, p);
  lv_obj_add_flag(p->disc, LV_OBJ_FLAG_HIDDEN);
  return p->disc;
}

void show(lv_obj_t *pop, int8_t dir) {
  if (pop == nullptr) return;
  Pop *p = static_cast<Pop *>(lv_obj_get_user_data(pop));
  if (p == nullptr || p->dir == dir) return;
  p->dir = dir;
  lv_anim_delete(p, step);
  if (dir == HIDE) {
    lv_obj_add_flag(p->disc, LV_OBJ_FLAG_HIDDEN);
    return;
  }
  set_points(p);
  lv_anim_t a;
  lv_anim_init(&a);
  lv_anim_set_var(&a, p);
  lv_anim_set_exec_cb(&a, step);
  lv_anim_set_values(&a, 0, 1000);
  lv_anim_set_duration(&a, 1000);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_start(&a);
}
}  // namespace arrowpop
