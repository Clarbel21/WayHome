#pragma once
#include <lvgl.h>

// Big route arrow that pops up once a second and glides toward the turn
// (like the website's bracelet). Position-only animation: no opacity or
// scale layers, which are slow on this board.
namespace arrowpop {
enum Dir : int8_t { HIDE = -1, UP = 0, LEFT = 1, RIGHT = 2 };
// A dark disc of the given diameter, centred at (cx, cy) on parent.
lv_obj_t *create(lv_obj_t *parent, int32_t cx, int32_t cy, int32_t size);
// Show the arrow pointing dir (restarts the pop), or hide it. Cheap when
// the direction is unchanged.
void show(lv_obj_t *pop, int8_t dir);
}  // namespace arrowpop
