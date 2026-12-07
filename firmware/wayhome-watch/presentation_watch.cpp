#include "presentation_watch.h"
#include "presentation_protocol.h"
#include "presentation_assets.h"
#include "watch_state.h"
#include "watch_audio.h"
#include "ble_service.h"
#include <Arduino.h>
#include <NimBLEDevice.h>
#include <SD.h>
#include <lvgl.h>
#include <esp_heap_caps.h>
#include <HWCDC.h>
#include <atomic>
extern HWCDC USBSerial;
namespace presentation {
using namespace presentation_protocol;
namespace {
NimBLECharacteristic *channel=nullptr;
portMUX_TYPE mux=portMUX_INITIALIZER_UNLOCKED;
Frame incoming,current;bool pending=false;
bool enabled=false,mediaReady=false,lost=false,localSosPending=false,waiting=false;
uint32_t lastFrameAt=0,pressAt=0,localSosRevision=0;bool pressing=false,holdSent=false;
uint16_t sequence=0;uint8_t status=1,retiredIndex=0;uint32_t retired[8]={};
uint8_t spokenCues = 0;
std::atomic<bool> stopVoicePending{false};
constexpr const char *VOICE_CUES[] = {"hello", "checkin", "welcome-home"};
uint8_t *pixels=nullptr,*cache[PRESENTATION_ASSET_COUNT]={};
lv_obj_t *screen=nullptr,*image=nullptr,*notice=nullptr,*edge=nullptr;
lv_image_dsc_t descriptor={};
int lastVisual=-1,lastVariant=-1,lastMouth=-1,lastBlink=-1;
uint32_t crcStep(uint32_t c,const uint8_t *b,size_t n){for(size_t j=0;j<n;j++){c^=b[j];for(unsigned i=0;i<8;i++)c=(c>>1)^(0xedb88320U&-(c&1));}return c;}
void assetPath(char *path,size_t size,const char *name){snprintf(path,size,"/wayhome/presentation/%s",name);}
bool load(unsigned index,uint8_t *dest){
 const auto &a=PRESENTATION_ASSETS[index];char path[64];assetPath(path,sizeof(path),a.name);File f=SD.open(path);
 if(!f||f.size()!=a.bytes)return false;uint32_t crc=0xffffffffU,offset=0;uint8_t chunk[2048];
 while(offset<a.bytes){const size_t need=min(size_t(sizeof(chunk)),size_t(a.bytes-offset));if(f.read(chunk,need)!=int(need))return false;crc=crcStep(crc,chunk,need);if(dest)memcpy(dest+offset,chunk,need);offset+=need;}
 return (crc^0xffffffffU)==a.crc;
}
void prepare(){
 pixels=(uint8_t*)heap_caps_malloc(410U*502U*2U,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);if(!pixels)return;
 for(unsigned i=0;i<PRESENTATION_ASSET_COUNT;i++){
  const auto &a=PRESENTATION_ASSETS[i];
  if(a.kind!=3){cache[i]=(uint8_t*)heap_caps_malloc(a.bytes,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);if(!cache[i])return;}
  if(!load(i,cache[i])){USBSerial.printf("[PRESENTATION] media missing/changed: %s\n",a.name);return;}
 }
 mediaReady=true;status=0;
}
void send(uint8_t type){if(!channel)return;uint8_t bytes[20];Frame f=current;f.pack=PRESENTATION_PACK;
 const uint8_t pose=type==128?(watch.sosActive?128:0)|(localSosPending?64:0):(current.mouth&15)|((current.flags&BLINK)?16:0);
 if(type==128 && (!enabled||lost||!watch.bleConnected)){f.session=0;f.revision=0;}
 event(bytes,type,f,sequence,status,pose);channel->setValue(bytes,sizeof(bytes));if(type!=128 && watch.bleConnected)channel->notify();
}
class Callbacks:public NimBLECharacteristicCallbacks {
 void onRead(NimBLECharacteristic *,NimBLEConnInfo &)override{send(128);}
 void onWrite(NimBLECharacteristic *chr,NimBLEConnInfo &)override{
  const auto bytes=chr->getValue();Frame f;if(!decode(bytes.data(),bytes.size(),PRESENTATION_PACK,f))return;
  portENTER_CRITICAL(&mux);incoming=f;pending=true;portEXIT_CRITICAL(&mux);
 }
};
void sos(){
 holdSent=true;pressing=false;localSosPending=true;localSosRevision=current.revision;watch.sosActive=true;waiting=true;
 ble::publishSos();lastVisual=-1;current.visual=0;current.mouth=0;current.flags|=WORRIED|URGENT|BLOCKED;
}
void touch(lv_event_t *event){
 switch(lv_event_get_code(event)){
  case LV_EVENT_PRESSED:pressing=true;holdSent=false;pressAt=millis();break;
  case LV_EVENT_PRESS_LOST:pressing=false;break;
  case LV_EVENT_RELEASED:{const bool tap=pressing&&!holdSent&&millis()-pressAt>=40&&millis()-pressAt<3000;pressing=false;if(tap)advanceButton();break;}
  default:break;
 }
}
void build(){
 screen=lv_obj_create(nullptr);lv_obj_set_style_bg_color(screen,lv_color_hex(0x20372b),0);lv_obj_set_style_pad_all(screen,0,0);lv_obj_remove_flag(screen,LV_OBJ_FLAG_SCROLLABLE);
 descriptor.header={LV_IMAGE_HEADER_MAGIC,LV_COLOR_FORMAT_RGB565,0,410,502,820,0};descriptor.data_size=410U*502U*2U;descriptor.data=pixels;
 image=lv_image_create(screen);lv_image_set_src(image,&descriptor);lv_obj_set_pos(image,0,0);lv_obj_remove_flag(image,LV_OBJ_FLAG_CLICKABLE);
 edge=lv_obj_create(screen);lv_obj_set_size(edge,410,502);lv_obj_set_style_bg_opa(edge,LV_OPA_TRANSP,0);lv_obj_set_style_border_width(edge,2,0);lv_obj_set_style_border_color(edge,lv_color_hex(0xe68170),0);lv_obj_remove_flag(edge,LV_OBJ_FLAG_CLICKABLE);lv_obj_add_flag(edge,LV_OBJ_FLAG_HIDDEN);
 notice=lv_label_create(screen);lv_obj_set_width(notice,350);lv_obj_align(notice,LV_ALIGN_CENTER,0,120);lv_obj_set_style_text_align(notice,LV_TEXT_ALIGN_CENTER,0);lv_obj_set_style_text_color(notice,lv_color_hex(0xf2e5d3),0);lv_label_set_text(notice,"");
 lv_obj_add_event_cb(screen,touch,LV_EVENT_ALL,nullptr);
}
int find(uint8_t kind,uint8_t variant,uint8_t pose){for(unsigned i=0;i<PRESENTATION_ASSET_COUNT;i++){const auto &a=PRESENTATION_ASSETS[i];if(a.kind==kind&&a.variant==variant&&a.pose==pose)return int(i);}return -1;}
bool patch(int index){if(index<0||!cache[index])return false;const auto &a=PRESENTATION_ASSETS[index];for(unsigned y=0;y<a.h;y++)memcpy(pixels+((a.y+y)*410U+a.x)*2U,cache[index]+y*a.w*2U,a.w*2U);return true;}
void draw(){
 if(!mediaReady||!pixels){status=1;return;}
 const uint8_t variant=(current.flags&WORRIED)?1:0,blink=(current.flags&BLINK)?1:0;
 const bool baseChanged=lastVisual!=current.visual || (!current.visual&&lastVariant!=variant);
 if(baseChanged){const int index=current.visual?find(3,0,current.visual):find(0,variant,0);if(index<0){status=2;return;}
  if(current.visual){if(!load(index,pixels)){
   const int safe=find(0,1,0);if(safe>=0&&cache[safe])memcpy(pixels,cache[safe],410U*502U*2U);
   if(!screen)build();lv_obj_invalidate(image);status=1;lastVisual=-1;return;
  }}else memcpy(pixels,cache[index],410U*502U*2U);
  lastVisual=current.visual;lastVariant=variant;lastMouth=-1;lastBlink=-1;
 }
 if(!current.visual){
  if(lastMouth!=current.mouth){if(!patch(find(1,variant,current.mouth))){status=1;return;}lastMouth=current.mouth;}
  if(lastBlink!=blink){if(!patch(find(2,variant,blink))){status=1;return;}lastBlink=blink;}
 }
 if(!screen)build();
 // Pixel data has a stable address. Explicitly drop any decoder cache before redraw.
 lv_image_set_src(image,&descriptor);lv_obj_invalidate(image);
 status=0;
}
}
void attach(NimBLEService *service){
 prepare();channel=service->createCharacteristic("5a9c1f2e-4a0a-4c31-9a48-d1b7f30e6c21",NIMBLE_PROPERTY::READ|NIMBLE_PROPERTY::WRITE|NIMBLE_PROPERTY::NOTIFY);channel->setCallbacks(new Callbacks());send(128);
}
bool active(){return enabled;}
void disconnected(){lost=true;pressing=false;waiting=true;stopVoicePending=true;}
void advanceButton(){if(!enabled||!watch.bleConnected||lost||waiting||status||current.flags&(PAUSED|BLOCKED))return;waiting=true;sequence++;send(130);}
bool tick(){
 if (stopVoicePending.exchange(false) && enabled) audio::stopAll();
 // A legacy/offline SOS must survive opting into presentation mode. Only an
 // urgent frame may take ownership; a fresh opening/reset cannot clear it.
 if(!enabled){localSosPending=watch.sosActive;if(localSosPending)localSosRevision=current.revision;}
 Frame f;bool received=false;portENTER_CRITICAL(&mux);if(pending){f=incoming;pending=false;received=true;}portEXIT_CRITICAL(&mux);
 if(received){
  if(f.command==0){if(enabled&&f.session==current.session){audio::stopAll();enabled=false;pressing=false;watch.remoteScreen=watch.sosActive?4:0;watch.watchStatePending=true;}return enabled;}
  const bool newSession=f.session!=current.session;
  if(newSession){for(uint32_t old:retired)if(old==f.session)return enabled;}
  const bool canStart=!enabled||lost||(f.command==2&&(f.flags&CLEAR)&&!localSosPending);
  if((newSession&&!canStart)||(!newSession&&!revisionAtLeast(f.revision,current.revision)))return enabled;
  if(localSosPending&&(!(f.flags&URGENT)||(!newSession&&!revisionAtLeast(f.revision,localSosRevision+1)))){if(enabled)send(129);return enabled;}
  if (!enabled || newSession || f.slide != current.slide ||
      ((f.flags & (URGENT | PAUSED)) & ~current.flags)) audio::stopAll();
  if(newSession){if(current.session)retired[retiredIndex++%8]=current.session;sequence=0;waiting=false;lastVisual=-1;spokenCues=0;}
  if(f.revision!=current.revision)waiting=false;
  current=f;enabled=true;lost=false;lastFrameAt=millis();
  if(current.flags&URGENT){watch.sosActive=true;localSosPending=false;}
  else if((current.flags&CLEAR)&&!localSosPending)watch.sosActive=false;
  draw();send(129);
  if (!status && current.voiceCue && !(current.flags & (URGENT | PAUSED | BLOCKED))) {
    // Heartbeats and mouth frames can repeat a cue. Speak only once per run.
    const uint8_t index = current.voiceCue - 1;
    const uint8_t seen = 1 << index;
    if (!(spokenCues & seen)) {
      spokenCues |= seen;
      audio::say(VOICE_CUES[index]);
    }
  }
 }
 if(!enabled)return false;
 if(watch.sosActive&&!(current.flags&URGENT)&&!localSosPending){audio::stopAll();localSosPending=true;localSosRevision=current.revision;current.visual=0;current.flags|=WORRIED|URGENT|BLOCKED;lastVisual=-1;draw();}
 if(pressing&&!holdSent&&millis()-pressAt>=3000){audio::stopAll();sos();draw();}
 if(!watch.bleConnected||millis()-lastFrameAt>3000){if(!lost)audio::stopAll();lost=true;}
 if(screen){if(lv_screen_active()!=screen)lv_screen_load(screen);lv_label_set_text(notice,lost?"Reconnect the website":status?"Check the watch SD card":"");if(lost||localSosPending)lv_obj_remove_flag(edge,LV_OBJ_FLAG_HIDDEN);else lv_obj_add_flag(edge,LV_OBJ_FLAG_HIDDEN);}
 return true;
}
}
