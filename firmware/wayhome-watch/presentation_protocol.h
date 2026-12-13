#pragma once
#include <stdint.h>
#include <stddef.h>
namespace presentation_protocol {
constexpr uint8_t VERSION=1, WORRIED=1, URGENT=2, BLOCKED=4, REDUCED=8, BLINK=16, OWNED=32, PAUSED=64, CLEAR=128;
// clip: recorded line to speak (catalog index + 1, 0 = silence); voiceToken changes per playback.
constexpr uint8_t VOICE_CAPABLE=32; // capability pose bit: this firmware speaks the lines
// call: staged phone call in the top two bits of the slide byte (0 none, 1 ringing, 2 connected, 3 police).
constexpr uint8_t CALL_CAPABLE=16;   // capability pose bit: this firmware shows the call card
constexpr uint8_t CALL_NONE=0, CALL_RINGING=1, CALL_CONNECTED=2, CALL_POLICE=3;
struct Frame {uint8_t command=1,slide=0,visual=0,mouth=0,flags=0,clip=0,voiceToken=0,call=0;uint32_t session=0,revision=0,pack=0;};
inline uint32_t u32(const uint8_t *b){return uint32_t(b[0])|(uint32_t(b[1])<<8)|(uint32_t(b[2])<<16)|(uint32_t(b[3])<<24);}
inline void put32(uint8_t *b,uint32_t n){for(unsigned i=0;i<4;i++)b[i]=n>>(i*8);}
inline bool decode(const uint8_t *b,size_t n,uint32_t pack,Frame &f){
 if(n!=20||b[0]!=VERSION||b[1]>2||u32(b+16)!=pack||!u32(b+2)||!u32(b+6)||b[13]>4||b[14]>8)return false;
 f.command=b[1];f.session=u32(b+2);f.revision=u32(b+6);f.clip=b[10];f.voiceToken=b[11];f.slide=b[12]&63;f.call=b[12]>>6;f.visual=b[13];f.mouth=b[14];f.flags=b[15];f.pack=u32(b+16);return true;
}
inline void event(uint8_t *b,uint8_t type,const Frame &f,uint16_t sequence,uint8_t status,uint8_t pose){
 for(unsigned i=0;i<20;i++)b[i]=0;b[0]=VERSION;b[1]=type;put32(b+2,f.session);put32(b+6,f.revision);b[10]=sequence;b[11]=sequence>>8;b[12]=f.visual;b[13]=status;put32(b+14,f.pack);b[18]=f.slide;b[19]=pose;
}
inline bool revisionAtLeast(uint32_t next,uint32_t old){return int32_t(next-old)>=0;}
}
