#include "presentation_watch.h"
#include "presentation_protocol.h"
#include "presentation_assets.h"
#include "watch_state.h"
#include "watch_audio.h"
#include "ble_service.h"
#include "watch_ui.h"
#include "arrow_pop.h"
#include "momo_fx.h"
#include "motion.h"
#include "haptic.h"
#include <Arduino.h>
#include <NimBLEDevice.h>
#include <SD.h>
#include <lvgl.h>
#include <esp_heap_caps.h>
#include <HWCDC.h>
extern HWCDC USBSerial;
namespace presentation {
using namespace presentation_protocol;
namespace {
NimBLECharacteristic *channel=nullptr;
portMUX_TYPE mux=portMUX_INITIALIZER_UNLOCKED;
Frame incoming,current;bool pending=false;
bool enabled=false,mediaReady=false,lost=false,localSosPending=false,waiting=false;
uint32_t lastFrameAt=0,pressAt=0,localSosRevision=0;bool pressing=false,holdSent=false;
// Momo stays in the middle (ID tag left, heartbeat right; pages follow the
// finger); the opposite swipe, any new cue, or an SOS brings Momo back.
bool peek=false,gestured=false;
uint16_t sequence=0;uint8_t status=1,retiredIndex=0,spokenClip=0,spokenToken=0;uint32_t retired[8]={};
uint8_t *pixels=nullptr,*cache[PRESENTATION_ASSET_COUNT]={};
lv_obj_t *screen=nullptr,*image=nullptr,*notice=nullptr,*edge=nullptr,*arrow=nullptr,*fxPhone=nullptr,*fxDizzy=nullptr;
uint32_t dizzyUntil=0;
// Momo's storyboard acts (SD /wayhome/momo/act-1..6.raw, 410x502 RGB565):
// 0 lift, 1 call, 2 listen (phone); 3 sway, 4 wobble, 5 settle (shake).
// Without them the drawn phone / dizzy overlays stand in.
constexpr int ACT_COUNT=6;constexpr uint32_t ACT_BYTES=410U*502U*2U;
uint8_t *acts[ACT_COUNT]={};lv_image_dsc_t actDesc[ACT_COUNT]={};bool actsReady=false;
int shownAct=-1;uint32_t shakeAt=0;bool shaking=false;
void loadActs(){
 for(int i=0;i<ACT_COUNT;i++){
  char path[40];snprintf(path,sizeof(path),"/wayhome/momo/act-%d.raw",i+1);File f=SD.open(path);
  if(!f||f.size()!=ACT_BYTES){USBSerial.printf("[MOMO] %s missing - drawn acts instead\n",path);return;}
  acts[i]=(uint8_t*)heap_caps_malloc(ACT_BYTES,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);if(!acts[i])return;
  if(f.read(acts[i],ACT_BYTES)!=int(ACT_BYTES))return;
  actDesc[i].header={LV_IMAGE_HEADER_MAGIC,LV_COLOR_FORMAT_RGB565,0,410,502,820,0};actDesc[i].data_size=ACT_BYTES;actDesc[i].data=acts[i];
 }
 actsReady=true;USBSerial.println("[MOMO] storyboard acts loaded");
}
// Staged call card at the top of the screen; Momo (or the location photo) stays visible below.
lv_obj_t *callCard=nullptr,*callIcon=nullptr,*callIconLabel=nullptr,*callName=nullptr,*callStatus=nullptr;
uint8_t shownCall=0;uint32_t callAt=0,callSecond=0xffffffffU;
// Status at Momo's top-left: a dot (green = website connected, grey = not),
// a battery icon and the percentage.
lv_obj_t *statusBar=nullptr,*statusDot=nullptr,*statusBattery=nullptr;
int lastStatusLink=-1,lastStatusBattery=-2;
// "Guide me home" said to Momo (voice_cmd.cpp): the watch walks the route on
// its own, with the stage photos and popping arrow: 1 garden, 2 bakery,
// 3 blue gate. Tap or side button = next; after the gate, back to Momo.
// Any new website cue or an SOS ends it.
uint8_t voiceRoute=0;
uint8_t shownVisual(){return voiceRoute?voiceRoute:current.visual;}
lv_image_dsc_t descriptor={};
int lastVisual=-1,lastVariant=-1,lastMouth=-1,lastBlink=-1;
// Idle breathing, like the website's Momo (5.8 s cycle): the face rises and
// settles by a few pixels. Whole pixels only, so the screen redraws just a
// few times per breath instead of every frame (a scaled image would lag).
bool breathing=false;
void breathY(void *obj,int32_t v){lv_obj_set_y((lv_obj_t*)obj,v);}
void breathe(bool on){
 if(!image||on==breathing)return;breathing=on;lv_anim_delete(image,breathY);
 if(!on){lv_obj_set_y(image,0);return;}
 lv_anim_t a;lv_anim_init(&a);lv_anim_set_var(&a,image);lv_anim_set_exec_cb(&a,breathY);
 lv_anim_set_values(&a,4,0);lv_anim_set_duration(&a,2900);lv_anim_set_reverse_duration(&a,2900);
 lv_anim_set_repeat_count(&a,LV_ANIM_REPEAT_INFINITE);lv_anim_set_path_cb(&a,lv_anim_path_ease_in_out);lv_anim_start(&a);
}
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
 loadActs();
 for(unsigned i=0;i<PRESENTATION_ASSET_COUNT;i++){
  const auto &a=PRESENTATION_ASSETS[i];
  if(a.kind!=3){cache[i]=(uint8_t*)heap_caps_malloc(a.bytes,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);if(!cache[i])return;}
  if(!load(i,cache[i])){USBSerial.printf("[PRESENTATION] media missing/changed: %s\n",a.name);return;}
 }
 mediaReady=true;status=0;
}
void send(uint8_t type){if(!channel)return;uint8_t bytes[20];Frame f=current;f.pack=PRESENTATION_PACK;
 const uint8_t pose=type==128?(watch.sosActive?128:0)|(localSosPending?64:0)|VOICE_CAPABLE|CALL_CAPABLE:(current.mouth&15)|((current.flags&BLINK)?16:0);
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
 if(voiceRoute&&!enabled){voiceRoute=0;holdSent=true;pressing=false;watch.sosActive=true;ble::publishSos();ui::showSos();return;}
 holdSent=true;pressing=false;localSosPending=true;localSosRevision=current.revision;watch.sosActive=true;waiting=true;
 ble::publishSos();voiceRoute=0;lastVisual=-1;current.visual=0;current.mouth=0;current.flags|=WORRIED|URGENT|BLOCKED;
}
void touch(lv_event_t *event){
 switch(lv_event_get_code(event)){
  case LV_EVENT_PRESSED:pressing=true;holdSent=false;gestured=false;pressAt=millis();break;
  case LV_EVENT_GESTURE:{
   // Any swipe is never a tap (so never Next).
   const lv_dir_t dir=lv_indev_get_gesture_dir(lv_indev_active());
   gestured=true;pressing=false;lv_indev_wait_release(lv_indev_active());
   if((dir==LV_DIR_LEFT||dir==LV_DIR_RIGHT)&&enabled&&!lost&&!localSosPending&&!watch.sosActive){
    peek=true;watch.remoteScreen=0;
    // Pages: ID tag | Momo | heartbeat, and the screen moves with the finger
    // like phone pages: finger to the right pulls in the ID tag from the
    // left; finger to the left pulls in the heartbeat from the right.
    if(dir==LV_DIR_RIGHT)ui::slideIdTag();else ui::slideHome(true);
   }
   break;
  }
  case LV_EVENT_PRESS_LOST:pressing=false;break;
  case LV_EVENT_RELEASED:{const bool tap=pressing&&!holdSent&&!gestured&&millis()-pressAt>=40&&millis()-pressAt<3000;pressing=false;if(tap)advanceButton();break;}
  default:break;
 }
}
void build(){
 screen=lv_obj_create(nullptr);lv_obj_set_style_bg_color(screen,lv_color_hex(0x20372b),0);lv_obj_set_style_pad_all(screen,0,0);lv_obj_remove_flag(screen,LV_OBJ_FLAG_SCROLLABLE);
 descriptor.header={LV_IMAGE_HEADER_MAGIC,LV_COLOR_FORMAT_RGB565,0,410,502,820,0};descriptor.data_size=410U*502U*2U;descriptor.data=pixels;
 image=lv_image_create(screen);lv_image_set_src(image,&descriptor);lv_obj_set_pos(image,0,0);lv_obj_remove_flag(image,LV_OBJ_FLAG_CLICKABLE);
 lv_obj_remove_flag(image,LV_OBJ_FLAG_SCROLLABLE);
 // Momo's little acts: a phone at her cheek on calls, dizzy after a shake.
 fxPhone=momofx::phoneCreate(image);fxDizzy=momofx::dizzyCreate(image);
 edge=lv_obj_create(screen);lv_obj_set_size(edge,410,502);lv_obj_set_style_bg_opa(edge,LV_OPA_TRANSP,0);lv_obj_set_style_border_width(edge,2,0);lv_obj_set_style_border_color(edge,lv_color_hex(0xe68170),0);lv_obj_remove_flag(edge,LV_OBJ_FLAG_CLICKABLE);lv_obj_add_flag(edge,LV_OBJ_FLAG_HIDDEN);
 statusBar=lv_obj_create(screen);lv_obj_set_size(statusBar,LV_SIZE_CONTENT,LV_SIZE_CONTENT);lv_obj_align(statusBar,LV_ALIGN_TOP_LEFT,36,20);
 lv_obj_set_style_radius(statusBar,LV_RADIUS_CIRCLE,0);lv_obj_set_style_bg_color(statusBar,lv_color_hex(0x0f231b),0);lv_obj_set_style_bg_opa(statusBar,LV_OPA_60,0);lv_obj_set_style_border_width(statusBar,0,0);
 lv_obj_set_style_pad_hor(statusBar,14,0);lv_obj_set_style_pad_ver(statusBar,6,0);lv_obj_set_style_pad_column(statusBar,10,0);
 lv_obj_set_flex_flow(statusBar,LV_FLEX_FLOW_ROW);lv_obj_set_flex_align(statusBar,LV_FLEX_ALIGN_CENTER,LV_FLEX_ALIGN_CENTER,LV_FLEX_ALIGN_CENTER);
 lv_obj_remove_flag(statusBar,LV_OBJ_FLAG_SCROLLABLE);lv_obj_remove_flag(statusBar,LV_OBJ_FLAG_CLICKABLE);
 statusDot=lv_obj_create(statusBar);lv_obj_set_size(statusDot,14,14);lv_obj_set_style_radius(statusDot,LV_RADIUS_CIRCLE,0);lv_obj_set_style_border_width(statusDot,0,0);lv_obj_set_style_bg_color(statusDot,lv_color_hex(0x9aa89b),0);
 lv_obj_remove_flag(statusDot,LV_OBJ_FLAG_SCROLLABLE);lv_obj_remove_flag(statusDot,LV_OBJ_FLAG_CLICKABLE);
 statusBattery=lv_label_create(statusBar);lv_obj_set_style_text_font(statusBattery,&lv_font_montserrat_20,0);lv_obj_set_style_text_color(statusBattery,lv_color_hex(0xeef2e2),0);lv_label_set_text(statusBattery,LV_SYMBOL_BATTERY_EMPTY "  --");
 callCard=lv_obj_create(screen);lv_obj_set_size(callCard,370,LV_SIZE_CONTENT);lv_obj_align(callCard,LV_ALIGN_TOP_MID,0,54);
 lv_obj_set_style_radius(callCard,30,0);lv_obj_set_style_bg_color(callCard,lv_color_hex(0x0f231b),0);lv_obj_set_style_bg_opa(callCard,LV_OPA_80,0);lv_obj_set_style_border_width(callCard,0,0);lv_obj_set_style_pad_all(callCard,16,0);
 lv_obj_remove_flag(callCard,LV_OBJ_FLAG_SCROLLABLE);lv_obj_remove_flag(callCard,LV_OBJ_FLAG_CLICKABLE);lv_obj_add_flag(callCard,LV_OBJ_FLAG_HIDDEN);
 callIcon=lv_obj_create(callCard);lv_obj_set_size(callIcon,60,60);lv_obj_align(callIcon,LV_ALIGN_LEFT_MID,0,0);lv_obj_set_style_radius(callIcon,LV_RADIUS_CIRCLE,0);lv_obj_set_style_border_width(callIcon,0,0);lv_obj_remove_flag(callIcon,LV_OBJ_FLAG_SCROLLABLE);lv_obj_remove_flag(callIcon,LV_OBJ_FLAG_CLICKABLE);
 callIconLabel=lv_label_create(callIcon);lv_obj_set_style_text_font(callIconLabel,&lv_font_montserrat_28,0);lv_obj_set_style_text_color(callIconLabel,lv_color_white(),0);lv_obj_center(callIconLabel);
 callName=lv_label_create(callCard);lv_obj_set_width(callName,270);lv_obj_set_pos(callName,76,0);lv_label_set_long_mode(callName,LV_LABEL_LONG_WRAP);lv_obj_set_style_text_font(callName,&lv_font_montserrat_24,0);lv_obj_set_style_text_color(callName,lv_color_hex(0xeef2e2),0);
 callStatus=lv_label_create(callCard);lv_obj_set_width(callStatus,270);lv_obj_align_to(callStatus,callName,LV_ALIGN_OUT_BOTTOM_LEFT,0,4);lv_obj_set_style_text_font(callStatus,&lv_font_montserrat_18,0);lv_obj_set_style_text_color(callStatus,lv_color_hex(0xc4d1b8),0);
 // Route photos (1 garden, 2 bakery, 3 blue gate) get the popping arrow.
 arrow=arrowpop::create(screen,205,251,150);
 notice=lv_label_create(screen);lv_obj_set_width(notice,350);lv_obj_align(notice,LV_ALIGN_CENTER,0,120);lv_obj_set_style_text_align(notice,LV_TEXT_ALIGN_CENTER,0);lv_obj_set_style_text_color(notice,lv_color_hex(0xf2e5d3),0);lv_label_set_text(notice,"");
 lv_obj_add_event_cb(screen,touch,LV_EVENT_ALL,nullptr);
}
void showCall(uint8_t call){
 if(call==CALL_RINGING)audio::ringStart();else audio::ringStop();
 shownCall=call;callSecond=0xffffffffU;if(call==CALL_CONNECTED)callAt=millis();
 if(!callCard)return;
 if(!call){lv_obj_add_flag(callCard,LV_OBJ_FLAG_HIDDEN);return;}
 lv_obj_remove_flag(callCard,LV_OBJ_FLAG_HIDDEN);
 lv_obj_set_style_bg_color(callIcon,lv_color_hex(call==CALL_POLICE?0xc2544a:0x5fae63),0);
 lv_label_set_text(callIconLabel,call==CALL_POLICE?LV_SYMBOL_BELL:LV_SYMBOL_CALL);
 lv_label_set_text(callName,call==CALL_POLICE?"Sam is calling the police":"Sam");
 lv_label_set_text(callStatus,call==CALL_RINGING?"Calling...":call==CALL_CONNECTED?"0:00":"Your location was sent");
 lv_obj_align_to(callStatus,callName,LV_ALIGN_OUT_BOTTOM_LEFT,0,4);
}
void tickCall(){
 const uint8_t want=enabled&&!lost?current.call:CALL_NONE;
 if(want!=shownCall)showCall(want);
 if(shownCall==CALL_CONNECTED&&callStatus){const uint32_t sec=(millis()-callAt)/1000;if(sec!=callSecond){callSecond=sec;char t[12];snprintf(t,sizeof(t),"%lu:%02lu",(unsigned long)(sec/60),(unsigned long)(sec%60));lv_label_set_text(callStatus,t);}}
}
int find(uint8_t kind,uint8_t variant,uint8_t pose){for(unsigned i=0;i<PRESENTATION_ASSET_COUNT;i++){const auto &a=PRESENTATION_ASSETS[i];if(a.kind==kind&&a.variant==variant&&a.pose==pose)return int(i);}return -1;}
bool patch(int index){
 if(index<0||!cache[index])return false;
 const auto &a=PRESENTATION_ASSETS[index];
 for(unsigned y=0;y<a.h;y++){
  memcpy(pixels+((a.y+y)*410U+a.x)*2U,cache[index]+y*a.w*2U,a.w*2U);
 }
 if(image){
  // Absolute screen coordinates: follow the image's breathing offset.
  lv_area_t box;lv_obj_get_coords(image,&box);
  const lv_area_t area={box.x1+a.x,box.y1+a.y,box.x1+a.x+a.w-1,box.y1+a.y+a.h-1};
  lv_obj_invalidate_area(image,&area);
 }
 return true;
}
void draw(){
 if(!mediaReady||!pixels){status=1;return;}
 const uint8_t variant=(current.flags&WORRIED)?1:0,blink=(current.flags&BLINK)?1:0;
 const uint8_t vis=shownVisual();
 const bool baseChanged=lastVisual!=vis || (!vis&&lastVariant!=variant);
 if(baseChanged){const int index=vis?find(3,0,vis):find(0,variant,0);if(index<0){status=2;return;}
  if(vis){if(!load(index,pixels)){
   const int safe=find(0,1,0);if(safe>=0&&cache[safe])memcpy(pixels,cache[safe],410U*502U*2U);
   if(!screen)build();lv_obj_invalidate(image);status=1;lastVisual=-1;return;
  }}else memcpy(pixels,cache[index],410U*502U*2U);
  lastVisual=vis;lastVariant=variant;lastMouth=-1;lastBlink=-1;
 }
 if(!vis){
  if(lastMouth!=current.mouth){if(!patch(find(1,variant,current.mouth))){status=1;return;}lastMouth=current.mouth;}
  if(lastBlink!=blink){if(!patch(find(2,variant,blink))){status=1;return;}lastBlink=blink;}
 }
 if(!screen)build();
 // The image descriptor stays bound to the live RGB565 buffer. A new scene
 // redraws the base image; unchanged poses and heartbeats don't repaint it.
 if(baseChanged)lv_obj_invalidate(image);
 status=0;
}
}
void attach(NimBLEService *service){
 prepare();channel=service->createCharacteristic("5a9c1f2e-4a0a-4c31-9a48-d1b7f30e6c21",NIMBLE_PROPERTY::READ|NIMBLE_PROPERTY::WRITE|NIMBLE_PROPERTY::NOTIFY);channel->setCallbacks(new Callbacks());send(128);
}
bool active(){return enabled||voiceRoute;}
bool startVoiceRoute(){
 if(!mediaReady||watch.sosActive||localSosPending)return false;
 if(!enabled)lost=false;  // no website: nothing to reconnect, just walk
 peek=false;voiceRoute=1;draw();
 USBSerial.println("[VOICE] guide home: garden");return true;
}
void endPeek(bool fromRight){
 peek=false;
 if(screen)lv_screen_load_anim(screen,fromRight?LV_SCR_LOAD_ANIM_MOVE_LEFT:LV_SCR_LOAD_ANIM_MOVE_RIGHT,200,0,false);
}
bool peeking(){return enabled&&peek;}
const void *actPicture(int i){return actsReady&&i>=0&&i<ACT_COUNT?&actDesc[i]:nullptr;}
const void *momoPicture(){
 // Calm Momo face from the SD presentation pack (already in PSRAM), for the
 // everyday Talk screen. Mouth closed, eyes open; nullptr if the SD is missing.
 static lv_image_dsc_t face={};const int base=find(0,0,0);
 if(!mediaReady||base<0||!cache[base])return nullptr;
 static uint8_t *still=nullptr;
 if(!still){still=(uint8_t*)heap_caps_malloc(410U*502U*2U,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);if(!still)return nullptr;
  memcpy(still,cache[base],410U*502U*2U);
  const int mouth=find(1,0,0),eyes=find(2,0,0);uint8_t *saved=pixels;pixels=still;patch(mouth);patch(eyes);pixels=saved;}
 face.header={LV_IMAGE_HEADER_MAGIC,LV_COLOR_FORMAT_RGB565,0,410,502,820,0};face.data_size=410U*502U*2U;face.data=still;
 return &face;
}
void disconnected(){lost=true;pressing=false;waiting=true;}
void advanceButton(){
 if(voiceRoute){
  static const char *const names[]={"","bakery","blue gate"};
  if(++voiceRoute>3){voiceRoute=0;USBSerial.println("[VOICE] guide home: done");}
  else USBSerial.printf("[VOICE] guide home: %s\n",names[voiceRoute-1]);
  draw();
  if(!voiceRoute&&!enabled)ui::showHome();
  return;
 }
 if(!enabled||!watch.bleConnected||lost||waiting||status||current.flags&(PAUSED|BLOCKED))return;waiting=true;sequence++;send(130);}
bool tick(){
 // A legacy/offline SOS must survive opting into presentation mode. Only an
 // urgent frame may take ownership; a fresh opening/reset cannot clear it.
 if(!enabled){localSosPending=watch.sosActive;if(localSosPending)localSosRevision=current.revision;}
 Frame f;bool received=false;portENTER_CRITICAL(&mux);if(pending){f=incoming;pending=false;received=true;}portEXIT_CRITICAL(&mux);
 if(received){
  if(f.command==0){if(enabled&&f.session==current.session){enabled=false;showCall(CALL_NONE);pressing=false;watch.remoteScreen=watch.sosActive?4:0;watch.watchStatePending=true;}return enabled;}
  const bool newSession=f.session!=current.session;
  if(newSession){for(uint32_t old:retired)if(old==f.session)return enabled;}
  const bool canStart=!enabled||lost||(f.command==2&&(f.flags&CLEAR)&&!localSosPending);
  if((newSession&&!canStart)||(!newSession&&!revisionAtLeast(f.revision,current.revision)))return enabled;
  if(localSosPending&&(!(f.flags&URGENT)||(!newSession&&!revisionAtLeast(f.revision,localSosRevision+1)))){if(enabled)send(129);return enabled;}
  if(newSession){if(current.session)retired[retiredIndex++%8]=current.session;sequence=0;waiting=false;lastVisual=-1;}
  if(f.revision!=current.revision){waiting=false;peek=false;voiceRoute=0;}
  if(newSession||(f.flags&URGENT))peek=false;
  const bool wasEnabled=enabled&&!newSession;
  current=f;enabled=true;lost=false;lastFrameAt=millis();
  if(current.flags&URGENT){watch.sosActive=true;localSosPending=false;}
  else if((current.flags&CLEAR)&&!localSosPending)watch.sosActive=false;
  // Momo speaks the website's recorded line from the SD card
  // (/wayhome/voice/pres-NN.wav). Mouth poses keep arriving from the website's
  // playback clock, so face and voice stay together. Only a new line (or a
  // stop) touches the speaker; mouth-only frames leave it playing.
  if(!wasEnabled||current.clip!=spokenClip||current.voiceToken!=spokenToken){
   spokenClip=current.clip;spokenToken=current.voiceToken;
   if(!wasEnabled||!current.clip)audio::stopAll();
   if(current.clip){char name[12];snprintf(name,sizeof(name),"pres-%02u",unsigned(current.clip-1));audio::say(name);}
  }
  draw();send(129);
 }
 if(!enabled&&!voiceRoute)return false;
 if(voiceRoute&&(watch.sosActive||localSosPending)){voiceRoute=0;lastVisual=-1;draw();if(!enabled){ui::showSos();return false;}}
 if(watch.sosActive&&!(current.flags&URGENT)&&!localSosPending){peek=false;localSosPending=true;localSosRevision=current.revision;current.visual=0;current.flags|=WORRIED|URGENT|BLOCKED;lastVisual=-1;draw();}
 if(pressing&&!holdSent&&millis()-pressAt>=3000){sos();draw();}
 if(enabled&&(!watch.bleConnected||millis()-lastFrameAt>3000))lost=true;
 tickCall();
 breathe(!peek&&!lost&&!status&&shownVisual()==0&&!(current.flags&URGENT));
 {const bool face=!peek&&!lost&&!status&&shownVisual()==0;const uint32_t now=millis();
  // Shake the bracelet hard: Momo sways, wobbles dizzily, then settles (3 s).
  if(motion::takeShake()&&face&&!(current.flags&URGENT)&&!localSosPending){
   shaking=true;shakeAt=now;momofx::sway(image,1900);haptic::nudge();
   if(!actsReady){dizzyUntil=now+3000;if(!dizzyUntil)dizzyUntil=1;momofx::dizzyShow(fxDizzy,true);}
  }
  if(shaking&&(now-shakeAt>=3000||!face))shaking=false;
  if(dizzyUntil&&((int32_t)(now-dizzyUntil)>=0||!face)){dizzyUntil=0;momofx::dizzyShow(fxDizzy,false);}
  int act=-1;
  if(actsReady&&face){
   if(shaking){const uint32_t t=now-shakeAt;act=t<450?3:t<1000?4:t<1400?3:t<1900?4:5;}
   else if(current.call==CALL_RINGING)act=((now/700)%2)?1:0;          // lift, call, lift...
   else if(current.call==CALL_CONNECTED)act=((now%2400)<600)?1:2;     // listen, chatting now and then
  }
  if(act!=shownAct){shownAct=act;lv_image_set_src(image,act<0?&descriptor:&actDesc[act]);lv_obj_invalidate(image);}
  momofx::phoneShow(fxPhone,!actsReady&&face?(current.call==CALL_RINGING?1:current.call==CALL_CONNECTED?2:0):0);
 }
 {const uint8_t v=shownVisual();const bool route=!peek&&!lost&&!status&&!localSosPending&&!(current.flags&URGENT)&&current.call==CALL_NONE&&v>=1&&v<=3;
  arrowpop::show(arrow,route?(v==1?arrowpop::UP:arrowpop::LEFT):arrowpop::HIDE);}
 if(peek)return false; // the everyday screens run until the next cue
 if(screen){
  if(lv_screen_active()!=screen)lv_screen_load(screen);
  const char *message=lost?"Reconnect the website":status?"Check the watch SD card":"";
  if(strcmp(lv_label_get_text(notice),message)!=0)lv_label_set_text_static(notice,message);
  {const int link=watch.bleConnected&&!lost?1:0;
   const int pct=watch.batteryValid?int(watch.batteryPercent)+(watch.charging?1000:0):-1;
   if(link!=lastStatusLink){lastStatusLink=link;lv_obj_set_style_bg_color(statusDot,lv_color_hex(link?0x5fd08f:0x9aa89b),0);}
   if(pct!=lastStatusBattery){lastStatusBattery=pct;
    if(pct<0)lv_label_set_text(statusBattery,LV_SYMBOL_BATTERY_EMPTY "  --");
    else{const int v=pct%1000;
     const char *icon=v>=88?LV_SYMBOL_BATTERY_FULL:v>=63?LV_SYMBOL_BATTERY_3:v>=38?LV_SYMBOL_BATTERY_2:v>=13?LV_SYMBOL_BATTERY_1:LV_SYMBOL_BATTERY_EMPTY;
     lv_label_set_text_fmt(statusBattery,"%s%s  %d%%",icon,watch.charging?LV_SYMBOL_CHARGE:"",v);}}}
  const bool showEdge=lost||localSosPending;
  if(showEdge&&lv_obj_has_flag(edge,LV_OBJ_FLAG_HIDDEN))lv_obj_remove_flag(edge,LV_OBJ_FLAG_HIDDEN);
  if(!showEdge&&!lv_obj_has_flag(edge,LV_OBJ_FLAG_HIDDEN))lv_obj_add_flag(edge,LV_OBJ_FLAG_HIDDEN);
 }
 return true;
}
}
