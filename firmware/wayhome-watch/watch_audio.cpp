#include "watch_audio.h"
#include "haptic.h"

#include <Arduino.h>
#include <ESP_I2S.h>
#include <FFat.h>
#include <SD.h>
#include <SPI.h>
#include <HWCDC.h>
#include <Wire.h>
#include <math.h>

extern HWCDC USBSerial;

namespace {

constexpr uint8_t ES8311_ADDR = 0x18;
constexpr int PIN_MCLK = 16, PIN_BCLK = 41, PIN_WS = 45, PIN_DOUT = 40;
// Microphones: ES7210 ADC (I2C 0x40) sends MIC1/MIC2 on the same I2S clocks.
constexpr int PIN_DIN = 42;
constexpr uint8_t ES7210_ADDR = 0x40;
bool micReady = false;
constexpr int PIN_PA = 46;
// Micro-SD slot (SPI mode): own SPI bus so it never touches the display.
constexpr int PIN_SD_SCK = 2, PIN_SD_MISO = 3, PIN_SD_MOSI = 1, PIN_SD_CS = 17;
SPIClass sdSpi(HSPI);
bool sdReady = false;
constexpr uint32_t RATE = 16000;

I2SClass i2s;
bool ready = false;
bool fsReady = false;

enum class Job : uint8_t { Idle, Ring, Recording, Say };
volatile Job job = Job::Idle;
volatile uint8_t recordingIndex = 0;
volatile bool ringAfterSay = false;
char sayPath[48] = {0};
volatile uint32_t sayToken = 0;  // bumps when a newer line replaces the old one
TaskHandle_t task = nullptr;

bool codecWrite(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(ES8311_ADDR);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission() == 0;
}

// Minimal ES8311 playback setup: slave mode, MCLK from pin (256 x 16 kHz),
// 16-bit I2S in, DAC to the speaker output. Values follow Espressif's
// es8311 driver for 4.096 MHz MCLK / 16 kHz.
bool codecInit() {
  if (!codecWrite(0x00, 0x1F)) return false;  // reset
  delay(20);
  const uint8_t seq[][2] = {
      {0x00, 0x00}, {0x00, 0x80},               // power on, slave
      {0x01, 0x3F},                             // MCLK from pin, clocks on
      {0x02, 0x00}, {0x05, 0x00},               // pre-div 1, x1; adc/dac div 1
      {0x03, 0x10}, {0x04, 0x10},               // ADC / DAC oversampling
      {0x07, 0x00}, {0x08, 0xFF},               // LRCK divider
      {0x06, 0x03},                             // BCLK divider
      {0x09, 0x0C}, {0x0A, 0x0C},               // 16-bit I2S in / out
      {0x0B, 0x00}, {0x0C, 0x00},
      {0x10, 0x1F}, {0x11, 0x7F},
      {0x0D, 0x01},                             // analog power up
      {0x0E, 0x02},
      {0x12, 0x00},                             // DAC power up
      {0x13, 0x10},                             // speaker / HP drive on
      {0x1C, 0x6A}, {0x37, 0x08},               // bypass EQ
      {0x32, 0xBF},                             // DAC volume 0 dB
      {0x31, 0x00},                             // unmute
      {0x45, 0x00},
  };
  for (auto &r : seq)
    if (!codecWrite(r[0], r[1])) return false;
  return true;
}

bool micWrite(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(ES7210_ADDR);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission() == 0;
}
uint8_t micRead(uint8_t reg) {
  Wire.beginTransmission(ES7210_ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return 0;
  if (Wire.requestFrom((int)ES7210_ADDR, 1) != 1) return 0;
  return Wire.read();
}

// ES7210 for MIC1 + MIC2 as plain 16-bit stereo I2S, slave, MCLK 4.096 MHz
// (256 x 16 kHz) from the ESP32. Same steps as Espressif's esp_codec_dev
// es7210 driver (open -> set_fs -> enable), 30 dB mic gain.
bool micInit() {
  const uint8_t open[][2] = {
      {0x00, 0xFF}, {0x00, 0x41},               // reset
      {0x01, 0x3F},                             // clocks off while setting up
      {0x09, 0x30}, {0x0A, 0x30},               // state / power-on cycles
      {0x23, 0x2A}, {0x22, 0x0A}, {0x20, 0x0A}, {0x21, 0x2A},  // high-pass filters
      {0x08, 0x00},                             // slave mode
      {0x40, 0x43},                             // analog power, VMID
      {0x41, 0x70}, {0x42, 0x70},               // mic bias 2.87 V
      {0x07, 0x20},                             // OSR
      {0x02, 0xC1},                             // clock divider for 256 fs
      {0x43, 0x1A}, {0x44, 0x1A},               // MIC1/2 on, 30 dB
      {0x45, 0x00}, {0x46, 0x00},               // MIC3/4 off
      {0x4C, 0xFF},                             // MIC3/4 power down
      {0x12, 0x00},                             // plain I2S, no TDM
      {0x11, 0x60},                             // 16-bit, I2S format
  };
  for (auto &r : open)
    if (!micWrite(r[0], r[1])) return false;
  // Enable: MIC1/2 clocks on, power up, then start.
  const uint8_t clockOff = micRead(0x01) & ~0x0B;
  const uint8_t start[][2] = {
      {0x01, clockOff}, {0x06, 0x00}, {0x40, 0x43},
      {0x47, 0x08}, {0x48, 0x08}, {0x49, 0x08}, {0x4A, 0x08},
      {0x4B, 0x00},                             // MIC1/2 bias, ADC, PGA on
      {0x40, 0x43}, {0x00, 0x71}, {0x00, 0x41},
  };
  for (auto &r : start)
    if (!micWrite(r[0], r[1])) return false;
  return true;
}

void writeSilence(int ms) {
  static int16_t zero[64] = {0};
  int frames = RATE * ms / 1000;
  while (frames > 0 && job != Job::Idle) {
    int n = frames > 32 ? 32 : frames;
    i2s.write((uint8_t *)zero, n * 4);
    frames -= n;
  }
}

// Two-frequency tone (like a phone ring), stereo frames, stops early if the
// job changes.
void writeTone(float f1, float f2, int ms, int16_t amp) {
  int16_t buf[64];
  int frames = RATE * ms / 1000;
  static uint32_t n = 0;
  while (frames > 0 && job == Job::Ring) {
    int k = frames > 32 ? 32 : frames;
    for (int i = 0; i < k; i++, n++) {
      float t = (float)n / RATE;
      int16_t v = (int16_t)(amp * 0.5f *
                            (sinf(2 * PI * f1 * t) + sinf(2 * PI * f2 * t)));
      buf[2 * i] = v;
      buf[2 * i + 1] = v;
    }
    i2s.write((uint8_t *)buf, k * 4);
    frames -= k;
  }
}

void chime() {
  Job prev = job;
  job = Job::Ring;  // let writeTone run
  writeTone(660, 660, 150, 6000);
  writeTone(880, 880, 200, 6000);
  job = prev;
}

// Stream a 16 kHz mono 16-bit WAV while `keep` stays true.
bool streamWav(fs::FS &fs, const char *path, Job keep, uint32_t token) {
  File f = fs.open(path);
  if (!f) return false;
  f.seek(44);  // plain PCM WAV header (make_voice.sh writes exactly 44 bytes)
  int16_t mono[128];
  int16_t stereo[256];
  while (job == keep && sayToken == token && f.available()) {
    int got = f.read((uint8_t *)mono, sizeof(mono)) / 2;
    for (int i = 0; i < got; i++) stereo[2 * i] = stereo[2 * i + 1] = mono[i];
    i2s.write((uint8_t *)stereo, got * 4);
  }
  f.close();
  return true;
}

void playFile(uint8_t index) {
  static const char *const names[3] = {"jamie", "sam", "mei"};
  char sdPath[40];
  snprintf(sdPath, sizeof(sdPath), "/wayhome/calls/%s.wav", names[index % 3]);
  if (sdReady && streamWav(SD, sdPath, Job::Recording, sayToken)) {
    USBSerial.printf("[AUDIO] played %s\n", sdPath);
    return;
  }
  char path[20];
  snprintf(path, sizeof(path), "/call-%u.wav", (unsigned)index);
  File f = fsReady ? FFat.open(path) : File();
  if (!f) {
    USBSerial.printf("[AUDIO] %s not found - short chime instead\n", path);
    chime();
    return;
  }
  USBSerial.printf("[AUDIO] playing %s\n", path);
  f.seek(44);  // plain PCM WAV header
  int16_t mono[128];
  int16_t stereo[256];
  while (job == Job::Recording && f.available()) {
    int got = f.read((uint8_t *)mono, sizeof(mono)) / 2;
    for (int i = 0; i < got; i++) stereo[2 * i] = stereo[2 * i + 1] = mono[i];
    i2s.write((uint8_t *)stereo, got * 4);
  }
  f.close();
}

void audioTask(void *) {
  for (;;) {
    Job j = job;
    if (j == Job::Idle) {
      digitalWrite(PIN_PA, LOW);
      vTaskDelay(pdMS_TO_TICKS(30));
      continue;
    }
    digitalWrite(PIN_PA, HIGH);
    if (j == Job::Ring) {
      writeTone(400, 450, 400, 8000);
      writeSilence(200);
      writeTone(400, 450, 400, 8000);
      writeSilence(2000);
    } else if (j == Job::Say) {
      uint32_t token = sayToken;
      char path[48];
      strncpy(path, sayPath, sizeof(path));
      if (!sdReady || !streamWav(SD, path, Job::Say, token))
        USBSerial.printf("[AUDIO] %s missing (SD card %s)\n", path,
                         sdReady ? "ok" : "not found");
      if (job == Job::Say && sayToken == token) {
        job = ringAfterSay ? Job::Ring : Job::Idle;
        ringAfterSay = false;
      }
    } else {
      playFile(recordingIndex);
      if (job == Job::Recording) job = Job::Idle;
    }
  }
}

}  // namespace

namespace audio {

void begin() {
  pinMode(PIN_PA, OUTPUT);
  digitalWrite(PIN_PA, LOW);
  if (!codecInit()) {
    USBSerial.println("[AUDIO] ES8311 did not answer - no sound");
    return;
  }
  i2s.setPins(PIN_BCLK, PIN_WS, PIN_DOUT, PIN_DIN, PIN_MCLK);
  if (!i2s.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_16BIT,
                 I2S_SLOT_MODE_STEREO)) {
    USBSerial.println("[AUDIO] I2S start failed - no sound");
    return;
  }
  // The clocks run now, so the microphone chip can start.
  micReady = micInit();
  USBSerial.printf("[AUDIO] microphones %s\n", micReady ? "ready" : "not answering (ES7210)");
  fsReady = FFat.begin(false);
  sdSpi.begin(PIN_SD_SCK, PIN_SD_MISO, PIN_SD_MOSI, PIN_SD_CS);
  sdReady = SD.begin(PIN_SD_CS, sdSpi, 20000000);
  USBSerial.printf("[AUDIO] ready (SD card %s, voice %s)\n",
                   sdReady ? "found" : "not found",
                   sdReady && SD.exists("/wayhome/voice/hello.wav") ? "found" : "missing");
  ready = true;
  xTaskCreatePinnedToCore(audioTask, "audio", 4096, nullptr, 1, &task, 0);
}

void ringStart() {
  haptic::ring(true);  // the wrist buzzes with the ring, even without the codec
  if (!ready || job == Job::Ring) return;
  if (job == Job::Say) {  // let Momo finish "Calling Jamie." first
    ringAfterSay = true;
    return;
  }
  USBSerial.println("[AUDIO] ring");
  job = Job::Ring;
}

I2SClass *micPort() { return ready && micReady ? &i2s : nullptr; }

void stopAll() { haptic::ring(false); ringAfterSay=false; sayToken++; job=Job::Idle; }

void ringStop() {
  haptic::ring(false);
  ringAfterSay = false;
  if (job == Job::Ring) job = Job::Idle;
}

void say(const char *name) {
  if (name == nullptr) return;
  haptic::nudge();  // two taps: Momo is talking to you
  if (!ready) return;
  snprintf(sayPath, sizeof(sayPath), "/wayhome/voice/%s.wav", name);
  USBSerial.printf("[AUDIO] say %s\n", name);
  ringAfterSay = false;
  sayToken++;
  job = Job::Say;
}

void playRecording(uint8_t index) {
  if (!ready) return;
  ringAfterSay = false;
  sayToken++;
  recordingIndex = index;
  job = Job::Recording;
}

}  // namespace audio
