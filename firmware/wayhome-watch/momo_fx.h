#pragma once
#include <lvgl.h>

// Little acts drawn over the full-screen Momo picture (410x502). Every
// overlay is a child of the Momo image, so it moves with her breathing and
// sway. Small widgets only: cheap to redraw on this board.
namespace momofx {
// Momo holds a phone to her cheek.
lv_obj_t *phoneCreate(lv_obj_t *momo);
// 0 = hidden, 1 = ringing (phone buzzes, sound waves), 2 = on the call (still).
void phoneShow(lv_obj_t *phone, uint8_t state);
// Dizzy Momo: swirly eyes and stars circling her head.
lv_obj_t *dizzyCreate(lv_obj_t *momo);
void dizzyShow(lv_obj_t *dizzy, bool on);
// Momo sways side to side for ms, fading out (moves the image itself).
void sway(lv_obj_t *momo, uint32_t ms);
}  // namespace momofx
