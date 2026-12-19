#include "id_tag.h"
#include <Arduino.h>
#include <SD.h>
#include <HWCDC.h>
#include <string.h>

extern HWCDC USBSerial;

// File format (one setting per line, # starts a comment):
//   name=Mary Tan
//   note=Dementia
//   contact=Sam (son) | +86 138 0000 0001
// Up to 3 contact lines. Latin letters only (the watch font has no Chinese).
namespace idtag {
namespace {

Tag tag = {"Mary Tan",
           "Dementia",
           {{"Sam (son)", "+86 138 0000 0001"}, {"Lily (daughter)", "+86 139 0000 0002"}},
           2};

void trim(char *s) {
  char *start = s;
  while (*start == ' ' || *start == '\t') start++;
  if (start != s) memmove(s, start, strlen(start) + 1);
  size_t n = strlen(s);
  while (n && (s[n - 1] == ' ' || s[n - 1] == '\t' || s[n - 1] == '\r')) s[--n] = 0;
}

void copy(char *dest, size_t size, const char *src) {
  strncpy(dest, src, size - 1);
  dest[size - 1] = 0;
}

}  // namespace

void load() {
  File f = SD.open("/wayhome/id-tag.txt");
  if (!f) {
    USBSerial.println("[IDTAG] /wayhome/id-tag.txt missing - showing defaults");
    return;
  }
  Tag next = {};
  bool any = false;
  char line[128];
  while (f.available()) {
    const size_t n = f.readBytesUntil('\n', line, sizeof(line) - 1);
    line[n] = 0;
    // Skip a UTF-8 byte-order mark (Notepad may add one).
    if ((uint8_t)line[0] == 0xEF && (uint8_t)line[1] == 0xBB && (uint8_t)line[2] == 0xBF)
      memmove(line, line + 3, strlen(line + 3) + 1);
    trim(line);
    if (!line[0] || line[0] == '#') continue;
    char *eq = strchr(line, '=');
    if (!eq) continue;
    *eq = 0;
    char *key = line, *value = eq + 1;
    trim(key);
    trim(value);
    if (!strcasecmp(key, "name")) {
      copy(next.name, sizeof(next.name), value);
      any = true;
    } else if (!strcasecmp(key, "note")) {
      copy(next.note, sizeof(next.note), value);
      any = true;
    } else if (!strcasecmp(key, "contact") && next.contactCount < MAX_CONTACTS) {
      Contact &c = next.contacts[next.contactCount];
      char *bar = strchr(value, '|');
      if (bar) {
        *bar = 0;
        char *phone = bar + 1;
        trim(phone);
        copy(c.phone, sizeof(c.phone), phone);
      }
      trim(value);
      copy(c.who, sizeof(c.who), value);
      next.contactCount++;
      any = true;
    }
  }
  f.close();
  if (any) {
    tag = next;
    USBSerial.printf("[IDTAG] loaded: %s, %u contacts\n", tag.name, tag.contactCount);
  }
}

const Tag &get() { return tag; }

}  // namespace idtag
