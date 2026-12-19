#pragma once
#include <stdint.h>

// The wearer's ID tag (like a pet's collar tag): name, a short note and up to
// three family contacts, so anyone who finds her can call her family.
// Values come from the SD card file /wayhome/id-tag.txt (edit it in Notepad);
// without the file the defaults below are shown.
namespace idtag {

constexpr uint8_t MAX_CONTACTS = 3;

struct Contact {
  char who[40];    // e.g. "Sam (son)"
  char phone[32];  // e.g. "+86 138 0000 0001"
};

struct Tag {
  char name[48];
  char note[48];
  Contact contacts[MAX_CONTACTS];
  uint8_t contactCount;
};

// Read /wayhome/id-tag.txt (call once after the SD card is mounted).
void load();
const Tag &get();

}  // namespace idtag
